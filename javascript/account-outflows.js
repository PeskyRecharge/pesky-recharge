// @ts-nocheck
const SUPABASE_URL = "https://beyykzogvaemjvecbzkf.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_JDxS16gwlyg9SxF0T2owYg_KKZqE9Gy";
const OUTFLOW_TABLE = "purchase_transactions";

const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
    detectSessionInUrl: false,
  },
});

const syncOutflowsBtn = document.getElementById("syncOutflowsBtn");
const outflowCounter = document.getElementById("outflowCounter");
const outflowSearch = document.getElementById("outflowSearch");
const clearOutflowSearch = document.getElementById("clearOutflowSearch");
const debitFilter = document.getElementById("debitFilter");
const typeFilter = document.getElementById("typeFilter");
const networkFilter = document.getElementById("networkFilter");
const rowLimitFilter = document.getElementById("rowLimitFilter");
const outflowAlert = document.getElementById("outflowAlert");
const outflowBody = document.getElementById("outflowBody");

const totalDebitedEl = document.getElementById("totalDebitedEl");
const dataDebitedEl = document.getElementById("dataDebitedEl");
const airtimeDebitedEl = document.getElementById("airtimeDebitedEl");
const debitedCountEl = document.getElementById("debitedCountEl");
const nonDeductedCountEl = document.getElementById("nonDeductedCountEl");

const outflowDrawer = document.getElementById("outflowDrawer");
const closeOutflowDrawer = document.getElementById("closeOutflowDrawer");
const outflowDrawerTitle = document.getElementById("outflowDrawerTitle");
const outflowDrawerBody = document.getElementById("outflowDrawerBody");

let fetchedOutflows = [];
let filteredOutflows = [];

function esc(val) {
  const el = document.createElement("div");
  el.textContent = val === undefined || val === null ? "" : String(val);
  return el.innerHTML;
}

function fmtNaira(amount) {
  return `₦${Number(amount || 0).toLocaleString("en-NG", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function fmtTime(iso) {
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

function normalizeOutflow(row) {
  const status = String(row.status || "").toLowerCase();
  const charged = Number(row.charged_amount ?? row.amount ?? 0);
  const isDebited = status === "completed" && charged > 0;
  const purchaseType = String(row.purchase_type || "").toLowerCase();
  const network = String(row.network || "").toUpperCase();

  return {
    ...row,
    status,
    purchaseType,
    network,
    moneyOut: isDebited ? charged : 0,
    faceAmount: Number(row.amount || 0),
    isDebited,
  };
}

function showAlert(message) {
  if (!outflowAlert) return;
  if (!message) {
    outflowAlert.textContent = "";
    outflowAlert.classList.add("hidden");
    return;
  }
  outflowAlert.textContent = message;
  outflowAlert.classList.remove("hidden");
}

function updateSummary(rows) {
  let totalOut = 0;
  let dataOut = 0;
  let airtimeOut = 0;
  let debitedCount = 0;
  let nonDeductedCount = 0;

  for (const r of rows) {
    if (r.isDebited) {
      totalOut += r.moneyOut;
      debitedCount += 1;
      if (r.purchaseType === "data") dataOut += r.moneyOut;
      if (r.purchaseType === "airtime") airtimeOut += r.moneyOut;
    } else {
      nonDeductedCount += 1;
    }
  }

  if (totalDebitedEl) totalDebitedEl.textContent = fmtNaira(totalOut);
  if (dataDebitedEl) dataDebitedEl.textContent = fmtNaira(dataOut);
  if (airtimeDebitedEl) airtimeDebitedEl.textContent = fmtNaira(airtimeOut);
  if (debitedCountEl) debitedCountEl.textContent = String(debitedCount);
  if (nonDeductedCountEl) nonDeductedCountEl.textContent = String(nonDeductedCount);
  if (outflowCounter) {
    outflowCounter.textContent = `${rows.length} Shown · ${fetchedOutflows.length} Fetched`;
  }
}

function renderOutflows(rows) {
  if (!outflowBody) return;

  if (!rows.length) {
    outflowBody.innerHTML =
      `<tr><td colspan="9" class="loading-row">No account outflow records match your filter.</td></tr>`;
    return;
  }

  outflowBody.innerHTML = rows
    .map((r, idx) => {
      const bundleText =
        r.data_bundle ||
        (r.data_size && r.data_unit ? `${r.data_size} ${r.data_unit}` : null) ||
        `${r.network || ""} ${r.purchaseType === "airtime" ? "Airtime" : "Purchase"}`.trim();

      return `
        <tr>
          <td class="mono">${idx + 1}</td>
          <td>
            <div><strong>${esc((r.purchaseType || "ORDER").toUpperCase())}</strong></div>
            <div class="sub-line">${esc(r.network || "—")}</div>
          </td>
          <td>
            <div class="mono"><strong>${esc(r.phone_number || "—")}</strong></div>
            <div class="sub-line mono" title="${esc(r.user_id || "")}">User ${esc(String(r.user_id || "").slice(0, 10) || "—")}</div>
          </td>
          <td>
            <div>${esc(bundleText || "—")}</div>
            ${r.validity ? `<div class="sub-line">Validity: ${esc(r.validity)}</div>` : ""}
          </td>
          <td class="debit-amount ${r.isDebited ? "" : "zero"}">
            ${r.isDebited ? `-${esc(fmtNaira(r.moneyOut))}` : fmtNaira(0)}
          </td>
          <td>
            <span class="pill pill-${esc(r.status || "pending")}">${esc(r.status || "unknown")}</span>
            <div class="sub-line">${r.isDebited ? "Deducted from wallet" : "Not deducted"}</div>
          </td>
          <td class="mono">${esc(r.provider_reference || r.id || "—")}</td>
          <td>${esc(fmtTime(r.created_at))}</td>
          <td>
            <button type="button" class="btn-chip inspect-outflow" data-idx="${idx}">View</button>
          </td>
        </tr>
      `;
    })
    .join("");
}

function applyFilters() {
  const q = (outflowSearch?.value || "").trim().toLowerCase();
  const debitMode = debitFilter?.value || "DEBITED_ONLY";
  const typeVal = typeFilter?.value || "ALL";
  const netVal = networkFilter?.value || "ALL";

  if (clearOutflowSearch) {
    clearOutflowSearch.classList.toggle("hidden", !q);
  }

  filteredOutflows = fetchedOutflows.filter((r) => {
    if (debitMode === "DEBITED_ONLY" && !r.isDebited) return false;
    if (debitMode === "NON_DEBITED" && r.isDebited) return false;
    if (typeVal !== "ALL" && r.purchaseType !== typeVal) return false;
    if (netVal !== "ALL" && r.network !== netVal) return false;

    if (q) {
      const hay = [
        r.id,
        r.user_id,
        r.purchase_type,
        r.phone_number,
        r.network,
        r.data_plan_id,
        r.data_bundle,
        r.validity,
        r.provider_reference,
        r.status,
      ]
        .join(" ")
        .toLowerCase();

      if (!hay.includes(q)) return false;
    }

    return true;
  });

  renderOutflows(filteredOutflows);
  updateSummary(filteredOutflows);
}

function openOutflowDrawer(row) {
  if (!outflowDrawer || !outflowDrawerTitle || !outflowDrawerBody) return;

  outflowDrawerTitle.textContent = `${(row.purchaseType || "Order").toUpperCase()} · ${row.phone_number || ""}`;
  outflowDrawerBody.innerHTML = `
    <div class="kv-table">
      <span class="kv-k">Transaction ID</span>
      <span class="kv-v mono">${esc(row.id || "—")}</span>

      <span class="kv-k">User ID</span>
      <span class="kv-v mono">${esc(row.user_id || "—")}</span>

      <span class="kv-k">Purchase Type</span>
      <span class="kv-v">${esc(row.purchase_type || "—")}</span>

      <span class="kv-k">Network</span>
      <span class="kv-v">${esc(row.network || "—")}</span>

      <span class="kv-k">Recipient Phone</span>
      <span class="kv-v mono">${esc(row.phone_number || "—")}</span>

      <span class="kv-k">Money Out (Debited)</span>
      <span class="kv-v"><strong>${row.isDebited ? `-${esc(fmtNaira(row.moneyOut))}` : fmtNaira(0)}</strong></span>

      <span class="kv-k">Order Amount</span>
      <span class="kv-v">${esc(fmtNaira(row.faceAmount))}</span>

      <span class="kv-k">Bundle / Plan</span>
      <span class="kv-v">${esc(row.data_bundle || "—")}</span>

      <span class="kv-k">Reference</span>
      <span class="kv-v mono">${esc(row.provider_reference || "—")}</span>

      <span class="kv-k">Status</span>
      <span class="kv-v"><span class="pill pill-${esc(row.status || "pending")}">${esc(row.status || "unknown")}</span></span>

      <span class="kv-k">Created At</span>
      <span class="kv-v">${esc(fmtTime(row.created_at))}</span>
    </div>

    <div>
      <div class="eyebrow" style="margin-bottom: 8px;">RAW ROW SNAPSHOT</div>
      <pre class="code-block">${esc(JSON.stringify(row, null, 2))}</pre>
    </div>
  `;

  outflowDrawer.classList.remove("hidden");
}

function closeOutflowDrawer() {
  if (!outflowDrawer) return;
  outflowDrawer.classList.add("hidden");
}

async function fetchOutflows() {
  showAlert("");
  const limit = Number(rowLimitFilter?.value || 150);
  if (syncOutflowsBtn) syncOutflowsBtn.disabled = true;

  try {
    const { data, error } = await db
      .from(OUTFLOW_TABLE)
      .select("*")
      .order("created_at", { ascending: false })
      .limit(limit);

    if (error) {
      showAlert(`Failed to fetch account outflows: ${error.message}`);
      fetchedOutflows = [];
      applyFilters();
      return;
    }

    fetchedOutflows = (Array.isArray(data) ? data : []).map(normalizeOutflow);
    applyFilters();
  } catch (err) {
    console.error("[AccountOutflows] Error:", err);
    showAlert("Unexpected error loading purchase_transactions.");
  } finally {
    if (syncOutflowsBtn) syncOutflowsBtn.disabled = false;
  }
}

syncOutflowsBtn?.addEventListener("click", fetchOutflows);
rowLimitFilter?.addEventListener("change", fetchOutflows);
debitFilter?.addEventListener("change", applyFilters);
typeFilter?.addEventListener("change", applyFilters);
networkFilter?.addEventListener("change", applyFilters);
outflowSearch?.addEventListener("input", applyFilters);

clearOutflowSearch?.addEventListener("click", () => {
  if (!outflowSearch) return;
  outflowSearch.value = "";
  applyFilters();
  outflowSearch.focus();
});

outflowBody?.addEventListener("click", (e) => {
  const btn = e.target.closest(".inspect-outflow");
  if (!btn) return;
  const idx = Number(btn.getAttribute("data-idx"));
  if (Number.isInteger(idx) && filteredOutflows[idx]) {
    openOutflowDrawer(filteredOutflows[idx]);
  }
});

closeOutflowDrawer?.addEventListener("click", closeOutflowDrawer);
outflowDrawer?.addEventListener("click", (e) => {
  if (e.target === outflowDrawer) closeOutflowDrawer();
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") closeOutflowDrawer();
});

document.addEventListener("DOMContentLoaded", fetchOutflows);