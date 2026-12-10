// =========================================================
// SUPABASE CLIENT INITIALIZATION
// =========================================================
const SUPABASE_URL = "https://beyykzogvaemjvecbzkf.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_JDxS16gwlyg9SxF0T2owYg_KKZqE9Gy";
const db = supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// DOM Elements
const depositTableBody = document.getElementById("depositTableBody");
const depositSearchInput = document.getElementById("depositSearchInput");
const clearSearchBtn = document.getElementById("clearSearchBtn");
const statusFilter = document.getElementById("statusFilter");
const methodFilter = document.getElementById("methodFilter");
const sortBy = document.getElementById("sortBy");
const refreshDataBtn = document.getElementById("refreshDataBtn");
const recordCountInfo = document.getElementById("recordCountInfo");

// Metrics DOM Elements
const metricTotalVolume = document.getElementById("metricTotalVolume");
const metricTotalCount = document.getElementById("metricTotalCount");
const metricCompletedCount = document.getElementById("metricCompletedCount");
const metricPendingCount = document.getElementById("metricPendingCount");

// State
let rawDepositsDataset = [];
let customerMap = {}; // Maps auth_id/user_id to customer details
let filteredDepositsDataset = [];
const fetchBatchSize = 1000;

async function fetchAllRows(tableName, columns = "*") {
  const records = [];
  let start = 0;

  while (true) {
    const { data, error } = await db
      .from(tableName)
      .select(columns)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .range(start, start + fetchBatchSize - 1);

    if (error) throw error;

    records.push(...(data || []));
    if (!data || data.length < fetchBatchSize) break;
    start += fetchBatchSize;
  }

  return records;
}

// =========================================================
// DATA FETCH ENGINE
// =========================================================
async function fetchDepositData() {
  renderLoadingState();

  try {
    // 1. Fetch all deposits ordered by creation time
    const deposits = await fetchAllRows("deposits");

    // 2. Fetch customer registry to resolve user_id into names/emails
    const customers = await fetchAllRows(
      "customers",
      "id, auth_id, user_id, surname, other_name, email, created_at",
    );
    customerMap = {};
    customers.forEach((c) => {
      const full = `${c.surname || ""} ${c.other_name || ""}`.trim();
      customerMap[c.auth_id || c.id || c.user_id] = {
        name: full || "Unnamed Customer",
        email: c.email || "",
      };
    });

    rawDepositsDataset = deposits;
    computeMetrics(rawDepositsDataset);
    applyFiltersAndSort();
  } catch (err) {
    console.error("[DepositModule] Data error:", err);
    renderErrorState(err.message);
  }
}

// =========================================================
// METRICS COMPUTATION
// =========================================================
function computeMetrics(deposits) {
  let totalVol = 0;
  let completedCnt = 0;
  let pendingCnt = 0;

  deposits.forEach((d) => {
    const amt = parseFloat(d.amount || 0);
    const status = (d.status || "").toLowerCase();

    if (status === "completed") {
      totalVol += amt;
      completedCnt++;
    } else {
      pendingCnt++;
    }
  });

  metricTotalVolume.innerText = `₦${totalVol.toLocaleString("en-NG", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
  metricTotalCount.innerText = deposits.length.toLocaleString();
  metricCompletedCount.innerText = completedCnt.toLocaleString();
  metricPendingCount.innerText = pendingCnt.toLocaleString();
}

// =========================================================
// FILTERS & SORT ENGINE
// =========================================================
function applyFiltersAndSort() {
  const query = depositSearchInput.value.toLowerCase().trim();
  const selectedStatus = statusFilter.value;
  const selectedMethod = methodFilter.value;
  const selectedSort = sortBy.value;

  filteredDepositsDataset = rawDepositsDataset.filter((item) => {
    const ref = (item.reference || "").toLowerCase();
    const userId = (item.user_id || "").toLowerCase();
    const status = (item.status || "").toLowerCase();
    const method = (item.payment_method || "").toLowerCase();

    // Customer lookup match
    const custInfo = customerMap[item.user_id] || { name: "", email: "" };
    const custName = custInfo.name.toLowerCase();
    const custEmail = custInfo.email.toLowerCase();

    const matchesQuery =
      ref.includes(query) ||
      userId.includes(query) ||
      custName.includes(query) ||
      custEmail.includes(query);

    let matchesStatus = true;
    if (selectedStatus !== "all") matchesStatus = status === selectedStatus;

    let matchesMethod = true;
    if (selectedMethod !== "all") matchesMethod = method === selectedMethod;

    return matchesQuery && matchesStatus && matchesMethod;
  });

  // Sorting
  filteredDepositsDataset.sort((a, b) => {
    const amtA = parseFloat(a.amount || 0);
    const amtB = parseFloat(b.amount || 0);
    const dateA = new Date(a.created_at || 0);
    const dateB = new Date(b.created_at || 0);

    if (selectedSort === "newest") return dateB - dateA;
    if (selectedSort === "oldest") return dateA - dateB;
    if (selectedSort === "amount_high") return amtB - amtA;
    if (selectedSort === "amount_low") return amtA - amtB;
    return 0;
  });

  renderDepositTable();
}

// =========================================================
// TABLE RENDER ENGINE
// =========================================================
function renderDepositTable() {
  const totalItems = filteredDepositsDataset.length;

  if (totalItems === 0) {
    depositTableBody.innerHTML = `
      <tr>
        <td colspan="8" class="state-container">
          <div style="color: var(--text-secondary);">
            <i class="fa-solid fa-receipt" style="font-size: 2rem; margin-bottom: 10px;"></i>
            <p>No deposit records matched your criteria.</p>
          </div>
        </td>
      </tr>`;
    recordCountInfo.innerHTML = `Showing <strong>0</strong> of <strong>${rawDepositsDataset.length.toLocaleString()}</strong> deposit records`;
    return;
  }

  depositTableBody.innerHTML = filteredDepositsDataset
    .map((item) => {
      const id = item.id || "--";
      const ref = item.reference || "N/A";
      const userId = item.user_id || "N/A";
      const custInfo = customerMap[userId];
      const displayName = custInfo ? custInfo.name : "System User";
      const amount = parseFloat(item.amount || 0).toLocaleString("en-NG", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      });

      const method = (item.payment_method || "bank_transfer").replace("_", " ");
      const status = (item.status || "pending").toLowerCase();

      const created = item.created_at ? formatDate(item.created_at) : "N/A";
      const completed = item.completed_at ? formatDate(item.completed_at) : "N/A";

      let statusBadgeClass = "badge-pending";
      if (status === "completed") statusBadgeClass = "badge-completed";
      if (status === "failed") statusBadgeClass = "badge-failed";

      let methodIcon = "fa-building-columns";
      if (method.includes("card")) methodIcon = "fa-credit-card";
      if (method.includes("wallet")) methodIcon = "fa-wallet";

      return `
      <tr>
        <td><span class="deposit-id-tag">#${id}</span></td>
        <td><span class="ref-code">${sanitizeHTML(ref)}</span></td>
        <td>
          <div class="customer-cell">
            <span class="customer-name">${sanitizeHTML(displayName)}</span>
            <span class="user-uuid-sub">${sanitizeHTML(userId)}</span>
          </div>
        </td>
        <td class="amount-cell">₦${amount}</td>
        <td>
          <span class="method-tag">
            <i class="fa-solid ${methodIcon}"></i>
            ${sanitizeHTML(method)}
          </span>
        </td>
        <td>
          <span class="status-badge ${statusBadgeClass}">
            <i class="fa-solid fa-circle" style="font-size: 6px;"></i>
            ${sanitizeHTML(status)}
          </span>
        </td>
        <td>${created}</td>
        <td>${completed}</td>
      </tr>`;
    })
    .join("");

  recordCountInfo.innerHTML = `Showing <strong>${totalItems.toLocaleString()}</strong> of <strong>${rawDepositsDataset.length.toLocaleString()}</strong> deposit records`;
}

function formatDate(isoStr) {
  const d = new Date(isoStr);
  return d.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function renderLoadingState() {
  depositTableBody.innerHTML = `
    <tr>
      <td colspan="8" class="state-container">
        <div class="loading-spinner">
          <i class="fa-solid fa-circle-notch fa-spin"></i>
          <span>Fetching deposit logs from 'public.deposits'...</span>
        </div>
      </td>
    </tr>`;
}

function renderErrorState(msg) {
  depositTableBody.innerHTML = `
    <tr>
      <td colspan="8" class="state-container" style="color: var(--accent-red);">
        <i class="fa-solid fa-triangle-exclamation" style="font-size: 2.2rem; margin-bottom: 12px;"></i>
        <p><strong>Failed to Load Deposit Data</strong></p>
        <span style="font-size: 0.8rem; opacity: 0.8;">${sanitizeHTML(msg)}</span>
      </td>
    </tr>`;
}

function sanitizeHTML(str) {
  return String(str).replace(
    /[&<>"']/g,
    (match) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      }[match])
  );
}

// Event Listeners
depositSearchInput.addEventListener("input", () => {
  clearSearchBtn.classList.toggle("hidden", depositSearchInput.value.length === 0);
  applyFiltersAndSort();
});

clearSearchBtn.addEventListener("click", () => {
  depositSearchInput.value = "";
  clearSearchBtn.classList.add("hidden");
  applyFiltersAndSort();
});

statusFilter.addEventListener("change", applyFiltersAndSort);
methodFilter.addEventListener("change", applyFiltersAndSort);
sortBy.addEventListener("change", applyFiltersAndSort);

refreshDataBtn.addEventListener("click", () => {
  refreshDataBtn.querySelector("i").classList.add("fa-spin");
  fetchDepositData().finally(() => {
    setTimeout(() => refreshDataBtn.querySelector("i").classList.remove("fa-spin"), 600);
  });
});

document.addEventListener("DOMContentLoaded", fetchDepositData);