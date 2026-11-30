// @ts-nocheck
const SUPABASE_URL = "https://beyykzogvaemjvecbzkf.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_JDxS16gwlyg9SxF0T2owYg_KKZqE9Gy";
const TABLE_NAME = "whatsapp_pending_verifications";

const SELECT_FIELDS = [
  "id",
  "token",
  "auth_id",
  "email",
  "phone_number",
  "whatsapp_jid",
  "service_type",
  "plan_label",
  "recipient_phone",
  "amount",
  "meta",
  "status",
  "result_message",
  "expires_at",
  "verified_at",
  "created_at",
].join(", ");

const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
    detectSessionInUrl: false,
  },
});

const refreshBtn = document.getElementById("refreshBtn");
const liveCounter = document.getElementById("liveCounter");
const searchInput = document.getElementById("searchInput");
const clearSearchBtn = document.getElementById("clearSearchBtn");
const statusSelect = document.getElementById("statusSelect");
const serviceSelect = document.getElementById("serviceSelect");
const limitSelect = document.getElementById("limitSelect");
const alertBox = document.getElementById("alertBox");
const ledgerBody = document.getElementById("ledgerBody");

const statTotal = document.getElementById("statTotal");
const statAmount = document.getElementById("statAmount");
const statCompleted = document.getElementById("statCompleted");
const statActive = document.getElementById("statActive");
const statFailed = document.getElementById("statFailed");

const drawerOverlay = document.getElementById("drawerOverlay");
const closeDrawerBtn = document.getElementById("closeDrawerBtn");
const drawerTitle = document.getElementById("drawerTitle");
const drawerContent = document.getElementById("drawerContent");

let allRecords = [];
let visibleRecords = [];

function esc(val) {
  const el = document.createElement("div");
  el.textContent = val === undefined || val === null ? "" : String(val);
  return el.innerHTML;
}

function fmtMoney(num) {
  return `₦${Number(num || 0).toLocaleString("en-NG", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function fmtDate(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleString("en-NG", {
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function fmtSpeed(ms) {
  if (typeof ms !== "number" || Number.isNaN(ms) || ms < 0) return "—";
  if (ms < 1000) return `${ms} ms`;
  return `${(ms / 1000).toFixed(1)} s`;
}

function parseMeta(raw) {
  if (raw && typeof raw === "object" && !Array.isArray(raw)) return raw;
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) return parsed;
    } catch {
      return {};
    }
  }
  return {};
}

function normalizeRecord(row) {
  const meta = parseMeta(row.meta);
  const createdMs = Date.parse(row.created_at || "");
  const verifiedMs = row.verified_at ? Date.parse(row.verified_at) : NaN;
  const expiresMs = row.expires_at ? Date.parse(row.expires_at) : NaN;

  const speedMs =
    Number.isFinite(createdMs) && Number.isFinite(verifiedMs)
      ? Math.max(0, verifiedMs - createdMs)
      : null;

  const rawStatus = String(row.status || "pending").toLowerCase();
  const isExpired =
    rawStatus === "expired" ||
    (rawStatus === "pending" && Number.isFinite(expiresMs) && expiresMs < Date.now());

  const status = isExpired && rawStatus === "pending" ? "expired" : rawStatus;
  const token = String(row.token || "");

  return {
    ...row,
    meta,
    status,
    speedMs,
    tokenShort: token ? `${token.slice(0, 8)}...${token.slice(-4)}` : "—",
    idShort: row.id ? `${String(row.id).slice(0, 8)}...` : "—",
  };
}

function showAlert(msg) {
  if (!alertBox) return;
  if (!msg) {
    alertBox.textContent = "";
    alertBox.classList.add("hidden");
    return;
  }
  alertBox.textContent = msg;
  alertBox.classList.remove("hidden");
}

function updateStats(list) {
  let sum = 0;
  let completed = 0;
  let active = 0;
  let failed = 0;

  for (const r of list) {
    sum += Number(r.amount || 0);
    if (r.status === "completed") completed += 1;
    else if (r.status === "pending" || r.status === "verified" || r.status === "processing") active += 1;
    else if (r.status === "failed" || r.status === "expired") failed += 1;
  }

  if (statTotal) statTotal.textContent = String(list.length);
  if (statAmount) statAmount.textContent = fmtMoney(sum);
  if (statCompleted) statCompleted.textContent = String(completed);
  if (statActive) statActive.textContent = String(active);
  if (statFailed) statFailed.textContent = String(failed);
  if (liveCounter) liveCounter.textContent = `${list.length} Shown · ${allRecords.length} Fetched`;
}

function renderRows(list) {
  if (!ledgerBody) return;

  if (!list.length) {
    ledgerBody.innerHTML =
      `<tr><td colspan="10" class="loading-row">No matching verification records found.</td></tr>`;
    return;
  }

  ledgerBody.innerHTML = list
    .map((r, i) => `
      <tr>
        <td class="mono">${i + 1}</td>
        <td>
          <div class="mono" title="${esc(r.token)}">${esc(r.tokenShort)}</div>
          <div class="sub-line mono" title="${esc(r.id)}">ID ${esc(r.idShort)}</div>
        </td>
        <td>
          <div>${esc(r.email || "—")}</div>
          <div class="sub-line mono" title="${esc(r.auth_id)}">${esc(String(r.auth_id || "").slice(0, 12))}</div>
        </td>
        <td>
          <div><strong>To:</strong> <span class="mono">${esc(r.recipient_phone || "—")}</span></div>
          <div class="sub-line"><strong>From:</strong> <span class="mono">${esc(r.phone_number || "—")}</span></div>
          <div class="sub-line mono">${esc(r.whatsapp_jid || "")}</div>
        </td>
        <td>
          <div><strong>${esc(r.plan_label || "—")}</strong></div>
          <div class="sub-line">${esc(r.service_type || "—")}${r.meta?.network ? ` · ${esc(r.meta.network)}` : ""}</div>
        </td>
        <td class="amount-cell">${esc(fmtMoney(r.amount))}</td>
        <td>
          <span class="pill pill-${esc(r.status)}">${esc(r.status)}</span>
          ${r.result_message ? `<div class="sub-line">${esc(r.result_message)}</div>` : ""}
        </td>
        <td class="mono">${esc(fmtSpeed(r.speedMs))}</td>
        <td>
          <div><strong>C:</strong> ${esc(fmtDate(r.created_at))}</div>
          <div class="sub-line"><strong>V:</strong> ${esc(fmtDate(r.verified_at))}</div>
          <div class="sub-line"><strong>E:</strong> ${esc(fmtDate(r.expires_at))}</div>
        </td>
        <td>
          <button type="button" class="btn-chip inspect-trigger" data-idx="${i}">View</button>
        </td>
      </tr>
    `)
    .join("");
}

function applyClientFilters() {
  const q = (searchInput?.value || "").trim().toLowerCase();
  const statusVal = statusSelect?.value || "ALL";
  const serviceVal = serviceSelect?.value || "ALL";

  if (clearSearchBtn) {
    clearSearchBtn.classList.toggle("hidden", !q);
  }

  visibleRecords = allRecords.filter((r) => {
    if (statusVal !== "ALL" && r.status !== statusVal) return false;
    if (serviceVal !== "ALL" && String(r.service_type || "").toUpperCase() !== serviceVal) return false;

    if (q) {
      const hay = [
        r.id,
        r.token,
        r.auth_id,
        r.email,
        r.phone_number,
        r.whatsapp_jid,
        r.recipient_phone,
        r.service_type,
        r.plan_label,
        r.status,
        r.result_message,
        JSON.stringify(r.meta || {}),
      ]
        .join(" ")
        .toLowerCase();

      if (!hay.includes(q)) return false;
    }

    return true;
  });

  renderRows(visibleRecords);
  updateStats(visibleRecords);
}

function openDrawer(record) {
  if (!drawerOverlay || !drawerContent || !drawerTitle) return;

  drawerTitle.textContent = record.plan_label || record.tokenShort;
  drawerContent.innerHTML = `
    <div class="kv-table">
      <span class="kv-k">ID</span>
      <span class="kv-v mono">${esc(record.id)}</span>

      <span class="kv-k">Token</span>
      <span class="kv-v mono">${esc(record.token)}</span>

      <span class="kv-k">Auth ID</span>
      <span class="kv-v mono">${esc(record.auth_id)}</span>

      <span class="kv-k">Email</span>
      <span class="kv-v">${esc(record.email)}</span>

      <span class="kv-k">Sender Phone</span>
      <span class="kv-v mono">${esc(record.phone_number)}</span>

      <span class="kv-k">WhatsApp JID</span>
      <span class="kv-v mono">${esc(record.whatsapp_jid)}</span>

      <span class="kv-k">Recipient Phone</span>
      <span class="kv-v mono">${esc(record.recipient_phone)}</span>

      <span class="kv-k">Service Type</span>
      <span class="kv-v">${esc(record.service_type)}</span>

      <span class="kv-k">Plan Label</span>
      <span class="kv-v">${esc(record.plan_label)}</span>

      <span class="kv-k">Amount</span>
      <span class="kv-v"><strong>${esc(fmtMoney(record.amount))}</strong></span>

      <span class="kv-k">Status</span>
      <span class="kv-v"><span class="pill pill-${esc(record.status)}">${esc(record.status)}</span></span>

      <span class="kv-k">Result Message</span>
      <span class="kv-v">${esc(record.result_message || "—")}</span>

      <span class="kv-k">Created At</span>
      <span class="kv-v">${esc(fmtDate(record.created_at))}</span>

      <span class="kv-k">Verified At</span>
      <span class="kv-v">${esc(fmtDate(record.verified_at))}</span>

      <span class="kv-k">Expires At</span>
      <span class="kv-v">${esc(fmtDate(record.expires_at))}</span>
    </div>

    <div>
      <div class="eyebrow" style="margin-bottom: 8px;">META JSONB PAYLOAD</div>
      <pre class="code-block">${esc(JSON.stringify(record.meta, null, 2))}</pre>
    </div>
  `;

  drawerOverlay.classList.remove("hidden");
}

function closeDrawer() {
  if (!drawerOverlay) return;
  drawerOverlay.classList.add("hidden");
}

async function fetchAllRecords() {
  showAlert("");
  const rowLimit = Number(limitSelect?.value || 100);
  if (refreshBtn) refreshBtn.disabled = true;

  try {
    const { data, error } = await db
      .from(TABLE_NAME)
      .select(SELECT_FIELDS)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(rowLimit);

    if (error) {
      showAlert(`Supabase query failed: ${error.message}`);
      allRecords = [];
      applyClientFilters();
      return;
    }

    allRecords = (Array.isArray(data) ? data : []).map(normalizeRecord);
    applyClientFilters();
  } catch (err) {
    console.error("[WhatsAppVerifications] Fetch error:", err);
    showAlert("Unexpected error loading whatsapp_pending_verifications.");
  } finally {
    if (refreshBtn) refreshBtn.disabled = false;
  }
}

refreshBtn?.addEventListener("click", fetchAllRecords);
limitSelect?.addEventListener("change", fetchAllRecords);
statusSelect?.addEventListener("change", applyClientFilters);
serviceSelect?.addEventListener("change", applyClientFilters);
searchInput?.addEventListener("input", applyClientFilters);

clearSearchBtn?.addEventListener("click", () => {
  if (!searchInput) return;
  searchInput.value = "";
  applyClientFilters();
  searchInput.focus();
});

ledgerBody?.addEventListener("click", (e) => {
  const trigger = e.target.closest(".inspect-trigger");
  if (!trigger) return;
  const idx = Number(trigger.getAttribute("data-idx"));
  if (Number.isInteger(idx) && visibleRecords[idx]) {
    openDrawer(visibleRecords[idx]);
  }
});

closeDrawerBtn?.addEventListener("click", closeDrawer);
drawerOverlay?.addEventListener("click", (e) => {
  if (e.target === drawerOverlay) closeDrawer();
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") closeDrawer();
});

document.addEventListener("DOMContentLoaded", fetchAllRecords);