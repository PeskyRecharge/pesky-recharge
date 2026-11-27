// @ts-nocheck
const SUPABASE_URL = "https://beyykzogvaemjvecbzkf.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_JDxS16gwlyg9SxF0T2owYg_KKZqE9Gy";
const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
    detectSessionInUrl: false,
  },
});

const authGateSection = document.getElementById("authGateSection");
const adminShell = document.getElementById("adminShell");
const adminLoginForm = document.getElementById("adminLoginForm");
const adminEmailInput = document.getElementById("adminEmailInput");
const adminPasswordInput = document.getElementById("adminPasswordInput");
const adminLoginBtn = document.getElementById("adminLoginBtn");
const authErrorMsg = document.getElementById("authErrorMsg");
const loggedInAdminEmail = document.getElementById("loggedInAdminEmail");
const logoutBtn = document.getElementById("logoutBtn");

const userTableBody = document.getElementById("userTableBody");
const userSearchInput = document.getElementById("userSearchInput");
const clearSearchBtn = document.getElementById("clearSearchBtn");
const balanceFilter = document.getElementById("balanceFilter");
const sortBy = document.getElementById("sortBy");
const refreshDataBtn = document.getElementById("refreshDataBtn");
const recordCountInfo = document.getElementById("recordCountInfo");

const metricTotalUsers = document.getElementById("metricTotalUsers");
const metricFundedUsers = document.getElementById("metricFundedUsers");
const metricPendingDebt = document.getElementById("metricPendingDebt");
const metricTotalBalance = document.getElementById("metricTotalBalance");

const prevPageBtn = document.getElementById("prevPageBtn");
const nextPageBtn = document.getElementById("nextPageBtn");
const currentPageDisplay = document.getElementById("currentPageDisplay");

const auditLogList = document.getElementById("auditLogList");
const clearLogBtn = document.getElementById("clearLogBtn");

// Single-user debit modal elements
const debitModal = document.getElementById("debitModal");
const debitUserSummary = document.getElementById("debitUserSummary");
const debitForm = document.getElementById("debitForm");
const debitAmountInput = document.getElementById("debitAmountInput");
const debitFullBalanceBtn = document.getElementById("debitFullBalanceBtn");
const previewNewBalance = document.getElementById("previewNewBalance");
const debitReasonInput = document.getElementById("debitReasonInput");
const debitErrorMsg = document.getElementById("debitErrorMsg");
const closeModalBtn = document.getElementById("closeModalBtn");
const cancelDebitBtn = document.getElementById("cancelDebitBtn");
const confirmDebitBtn = document.getElementById("confirmDebitBtn");

// Bulk / all-users debt modal elements
const openDebtBtn = document.getElementById("openDebtBtn");
const debtModal = document.getElementById("debtModal");
const debtForm = document.getElementById("debtForm");
const debtAmountInput = document.getElementById("debtAmountInput");
const debtReasonInput = document.getElementById("debtReasonInput");
const debtErrorMsg = document.getElementById("debtErrorMsg");
const closeDebtModalBtn = document.getElementById("closeDebtModalBtn");
const cancelDebtBtn = document.getElementById("cancelDebtBtn");
const confirmDebtBtn = document.getElementById("confirmDebtBtn");

const toastContainer = document.getElementById("toastContainer");

let rawUsersDataset = [];
let filteredUsersDataset = [];
let currentPage = 1;
const itemsPerPage = 10;
const busyUserIds = new Set();
let activeDebitUser = null;

function formatNaira(amount) {
  const num = Number(amount || 0);
  const safe = Number.isNaN(num) ? 0 : num;
  return `₦${safe.toLocaleString("en-NG", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function setAuthError(msg) {
  if (!authErrorMsg) return;
  if (!msg) {
    authErrorMsg.textContent = "";
    authErrorMsg.classList.add("hidden");
  } else {
    authErrorMsg.textContent = msg;
    authErrorMsg.classList.remove("hidden");
  }
}

function setDebitError(msg) {
  if (!debitErrorMsg) return;
  if (!msg) {
    debitErrorMsg.textContent = "";
    debitErrorMsg.classList.add("hidden");
  } else {
    debitErrorMsg.textContent = msg;
    debitErrorMsg.classList.remove("hidden");
  }
}

function setDebtModalError(msg) {
  if (!debtErrorMsg) return;
  if (!msg) {
    debtErrorMsg.textContent = "";
    debtErrorMsg.classList.add("hidden");
  } else {
    debtErrorMsg.textContent = msg;
    debtErrorMsg.classList.remove("hidden");
  }
}

function showAuthenticatedView(email) {
  setAuthError("");
  if (loggedInAdminEmail) {
    loggedInAdminEmail.textContent = email || "Authenticated Admin";
  }
  if (authGateSection) {
    authGateSection.classList.add("hidden");
  }
  if (adminShell) {
    adminShell.classList.remove("hidden");
  }
  loadUserRecords();
}

function showLoginGate() {
  rawUsersDataset = [];
  filteredUsersDataset = [];
  if (adminShell) {
    adminShell.classList.add("hidden");
  }
  if (authGateSection) {
    authGateSection.classList.remove("hidden");
  }
  if (adminPasswordInput) {
    adminPasswordInput.value = "";
  }
  if (adminEmailInput) {
    adminEmailInput.focus();
  }
}

async function initAuthGate() {
  showLoginGate();
  try {
    const { data, error } = await db.auth.getSession();
    if (!error && data && data.session && data.session.user) {
      showAuthenticatedView(data.session.user.email);
    }
  } catch (_err) {
    showLoginGate();
  }
}

async function loadUserRecords() {
  renderLoadingState();

  try {
    const { data, error } = await db
      .from("customers")
      .select("*")
      .order("balance", { ascending: false });

    if (error) {
      throw error;
    }

    rawUsersDataset = Array.isArray(data) ? data : [];
    computeMetrics(rawUsersDataset);
    applyFiltersAndSort();
  } catch (err) {
    console.error("[DebitUserModule] Data retrieval error:", err);
    renderErrorState(err && err.message ? err.message : String(err));
  }
}

function computeMetrics(users) {
  const total = users.length;
  let fundedCount = 0;
  let aggregateBalance = 0;
  let aggregatePendingDebt = 0;

  users.forEach((u) => {
    const bal = parseFloat(u.balance || 0);
    const safeBal = Number.isNaN(bal) ? 0 : bal;
    if (safeBal > 0) {
      fundedCount += 1;
    }
    aggregateBalance += safeBal;

    const debt = parseFloat(u.debt_amount || 0);
    aggregatePendingDebt += Number.isNaN(debt) ? 0 : debt;
  });

  if (metricTotalUsers) {
    metricTotalUsers.innerText = total.toLocaleString();
  }
  if (metricFundedUsers) {
    metricFundedUsers.innerText = fundedCount.toLocaleString();
  }
  if (metricPendingDebt) {
    metricPendingDebt.innerText = formatNaira(aggregatePendingDebt);
  }
  if (metricTotalBalance) {
    metricTotalBalance.innerText = formatNaira(aggregateBalance);
  }
}

function applyFiltersAndSort() {
  const query = userSearchInput ? userSearchInput.value.toLowerCase().trim() : "";
  const selectedBalanceFilter = balanceFilter ? balanceFilter.value : "all";
  const selectedSort = sortBy ? sortBy.value : "balance_high";

  filteredUsersDataset = rawUsersDataset.filter((user) => {
    const fullName = `${user.surname || ""} ${user.other_name || ""}`.trim().toLowerCase();
    const email = String(user.email || "").toLowerCase();
    const phone = String(user.phone_number || user.phone || "").toLowerCase();
    const userId = String(user.user_id || "").toLowerCase();
    const lastDebitReason = String(user.last_debit_reason || "").toLowerCase();
    const bulkDebitReason = String(user.bulk_debit_reason || "").toLowerCase();
    const debtReason = String(user.debt_reason || "").toLowerCase();

    const matchesQuery =
      fullName.includes(query) ||
      email.includes(query) ||
      phone.includes(query) ||
      userId.includes(query) ||
      lastDebitReason.includes(query) ||
      bulkDebitReason.includes(query) ||
      debtReason.includes(query);

    const bal = parseFloat(user.balance || 0) || 0;
    const debt = parseFloat(user.debt_amount || 0) || 0;

    if (selectedBalanceFilter === "funded") {
      return matchesQuery && bal > 0;
    }
    if (selectedBalanceFilter === "with_debt") {
      return matchesQuery && debt > 0;
    }
    if (selectedBalanceFilter === "zero") {
      return matchesQuery && bal <= 0;
    }
    return matchesQuery;
  });

  filteredUsersDataset.sort((a, b) => {
    const balA = parseFloat(a.balance || 0) || 0;
    const balB = parseFloat(b.balance || 0) || 0;
    const debtA = parseFloat(a.debt_amount || 0) || 0;
    const debtB = parseFloat(b.debt_amount || 0) || 0;
    const dateA = new Date(a.created_at || 0).getTime();
    const dateB = new Date(b.created_at || 0).getTime();

    if (selectedSort === "balance_high") {
      return balB - balA;
    }
    if (selectedSort === "balance_low") {
      return balA - balB;
    }
    if (selectedSort === "debt_high") {
      return debtB - debtA;
    }
    if (selectedSort === "newest") {
      return dateB - dateA;
    }
    return 0;
  });

  currentPage = 1;
  renderPaginatedTable();
}

function renderPaginatedTable() {
  if (!userTableBody) {
    return;
  }

  const totalItems = filteredUsersDataset.length;
  const totalPages = Math.ceil(totalItems / itemsPerPage) || 1;

  if (totalItems === 0) {
    userTableBody.innerHTML =
      "<tr>" +
      '<td colspan="6" class="state-container">' +
      '<div style="color: var(--text-secondary);">' +
      '<i class="fa-solid fa-folder-open" style="font-size: 2rem; margin-bottom: 10px;"></i>' +
      "<p>No customer records found.</p>" +
      "</div>" +
      "</td>" +
      "</tr>";
    updatePaginationUI(0, 0, 1, 1);
    return;
  }

  const startIndex = (currentPage - 1) * itemsPerPage;
  const endIndex = Math.min(startIndex + itemsPerPage, totalItems);
  const currentSlice = filteredUsersDataset.slice(startIndex, endIndex);

  userTableBody.innerHTML = currentSlice
    .map((user) => {
      const surname = String(user.surname || "");
      const otherName = String(user.other_name || "");
      const fullName = `${surname} ${otherName}`.trim() || "Unnamed Customer";
      const email = String(user.email || "No Email");
      const phone = String(user.phone_number || user.phone || "N/A");
      const customId = String(user.user_id || user.id || "");
      const rawBalance = parseFloat(user.balance || 0);
      const safeBalance = Number.isNaN(rawBalance) ? 0 : rawBalance;
      const pendingDebt = parseFloat(user.debt_amount || 0) || 0;

      const lastDebitAmt = parseFloat(user.last_debit_amount || 0) || 0;
      const lastDebitReason = String(user.last_debit_reason || "").trim();

      const bulkDebitAmt = parseFloat(user.bulk_debit_amount || 0) || 0;
      const bulkDebitReason = String(user.bulk_debit_reason || "").trim();

      const isBusy = busyUserIds.has(String(user.id));
      const canDebit = safeBalance > 0 && !isBusy;
      const initial = surname ? surname.charAt(0).toUpperCase() : "C";
      const balanceClass = safeBalance <= 0 ? "wallet-balance-cell wallet-balance-cell--zero" : "wallet-balance-cell";

      const debtPillHtml =
        pendingDebt > 0
          ? `<span class="debt-pill">Owes ${formatNaira(pendingDebt)} on deposit</span>`
          : "";

      const lastDebitHtml =
        lastDebitAmt > 0 || lastDebitReason
          ? `<span class="debit-amt">${formatNaira(lastDebitAmt)}</span>` +
            `<span class="sub-reason" title="${sanitizeHTML(lastDebitReason || "No reason")}">${sanitizeHTML(lastDebitReason || "No reason")}</span>`
          : `<span class="sub-reason">\u2014</span>`;

      const bulkDebitHtml =
        bulkDebitAmt > 0 || bulkDebitReason
          ? `<span class="debt-amt">${formatNaira(bulkDebitAmt)}/user</span>` +
            `<span class="sub-reason" title="${sanitizeHTML(bulkDebitReason || "No reason")}">${sanitizeHTML(bulkDebitReason || "No reason")}</span>`
          : `<span class="sub-reason">\u2014</span>`;

      return (
        `<tr data-row-id="${sanitizeHTML(user.id)}">` +
        "<td>" +
        '<div class="user-identity-cell">' +
        `<div class="user-avatar">${sanitizeHTML(initial)}</div>` +
        '<div class="user-meta-info">' +
        `<span class="user-full-name">${sanitizeHTML(fullName)}</span>` +
        `<span class="user-email-address">${sanitizeHTML(email)}</span>` +
        "</div>" +
        "</div>" +
        "</td>" +
        "<td>" +
        `<span>${sanitizeHTML(phone)}</span>` +
        `<span class="sub-id">ID: ${sanitizeHTML(customId)}</span>` +
        "</td>" +
        "<td>" +
        `<div class="${balanceClass}">${formatNaira(safeBalance)}</div>` +
        debtPillHtml +
        "</td>" +
        `<td>${lastDebitHtml}</td>` +
        `<td>${bulkDebitHtml}</td>` +
        '<td class="text-right">' +
        `<button type="button" class="btn btn-danger btn-sm debit-trigger-btn" data-user-id="${sanitizeHTML(user.id)}" ${canDebit ? "" : "disabled"}>` +
        '<i class="fa-solid fa-minus-circle"></i>' +
        `<span>${safeBalance <= 0 ? "Empty Wallet" : "Debit User"}</span>` +
        "</button>" +
        "</td>" +
        "</tr>"
      );
    })
    .join("");

  bindDebitButtons();
  updatePaginationUI(startIndex + 1, endIndex, totalItems, totalPages);
}

function bindDebitButtons() {
  if (!userTableBody) return;

  const buttons = userTableBody.querySelectorAll(".debit-trigger-btn");
  buttons.forEach((btn) => {
    btn.addEventListener("click", (event) => {
      const userId = event.currentTarget.getAttribute("data-user-id");
      openDebitModal(userId);
    });
  });
}

function openDebitModal(userId) {
  const user = rawUsersDataset.find((u) => String(u.id) === String(userId));
  if (!user) return;

  const currentBal = parseFloat(user.balance || 0) || 0;
  if (currentBal <= 0) {
    showToast("This customer has ₦0.00 balance and cannot be debited.", "error");
    return;
  }

  activeDebitUser = user;
  setDebitError("");

  const fullName = `${user.surname || ""} ${user.other_name || ""}`.trim() || user.email || userId;
  const phone = user.phone_number || user.phone || "N/A";

  if (debitUserSummary) {
    debitUserSummary.innerHTML =
      `<div>Customer: <strong>${sanitizeHTML(fullName)}</strong> (${sanitizeHTML(phone)})</div>` +
      `<div>Available Balance: <strong>${formatNaira(currentBal)}</strong></div>`;
  }

  if (debitAmountInput) {
    debitAmountInput.value = "";
    debitAmountInput.max = String(currentBal);
  }
  if (debitReasonInput) {
    debitReasonInput.value = "";
  }
  updateDebitPreview();

  if (debitModal) {
    debitModal.classList.remove("hidden");
  }
  if (debitAmountInput) {
    debitAmountInput.focus();
  }
}

function closeDebitModal() {
  activeDebitUser = null;
  setDebitError("");
  if (debitModal) {
    debitModal.classList.add("hidden");
  }
}

function updateDebitPreview() {
  if (!activeDebitUser || !previewNewBalance) return;
  const currentBal = parseFloat(activeDebitUser.balance || 0) || 0;
  const entered = parseFloat(debitAmountInput ? debitAmountInput.value : "0");
  const validDeduction = Number.isNaN(entered) || entered < 0 ? 0 : entered;
  const remaining = Math.max(0, currentBal - validDeduction);
  previewNewBalance.textContent = formatNaira(remaining);
}

async function processCustomerDebit(userId, amountToDeduct, reason) {
  const targetIndex = rawUsersDataset.findIndex((u) => String(u.id) === String(userId));
  if (targetIndex === -1) return;

  busyUserIds.add(String(userId));
  renderPaginatedTable();

  try {
    const { data: freshCustomer, error: fetchError } = await db
      .from("customers")
      .select("id, surname, other_name, email, balance")
      .eq("id", userId)
      .single();

    if (fetchError || !freshCustomer) {
      throw fetchError || new Error("Customer record could not be verified.");
    }

    const latestBalance = Number((parseFloat(freshCustomer.balance || 0) || 0).toFixed(2));
    const debitAmount = Number(amountToDeduct.toFixed(2));

    if (debitAmount <= 0) {
      throw new Error("Debit amount must be greater than ₦0.00.");
    }

    if (debitAmount > latestBalance) {
      throw new Error(`Insufficient balance. Latest balance is ${formatNaira(latestBalance)}.`);
    }

    const updatedBalance = Number((latestBalance - debitAmount).toFixed(2));
    const nowIso = new Date().toISOString();

    const singleDebitPayload = {
      balance: updatedBalance,
      last_debit_amount: debitAmount,
      last_debit_reason: reason,
      last_debited_at: nowIso,
    };

    const { data: updatedRow, error: updateError } = await db
      .from("customers")
      .update(singleDebitPayload)
      .eq("id", userId)
      .select()
      .single();

    if (updateError) {
      throw updateError;
    }

    rawUsersDataset[targetIndex] = {
      ...rawUsersDataset[targetIndex],
      ...(updatedRow || singleDebitPayload),
    };

    const displayName =
      `${rawUsersDataset[targetIndex].surname || ""} ${rawUsersDataset[targetIndex].other_name || ""}`.trim() ||
      rawUsersDataset[targetIndex].email ||
      userId;

    appendAuditLog(
      `SINGLE DEBIT ${formatNaira(debitAmount)} from ${displayName} (${formatNaira(latestBalance)} -> ${formatNaira(updatedBalance)}) \u2014 "${reason}"`
    );

    showToast(
      `Debited ${formatNaira(debitAmount)} from ${displayName}. New balance: ${formatNaira(updatedBalance)}.`,
      "success"
    );

    computeMetrics(rawUsersDataset);
  } catch (err) {
    console.error("[DebitUserModule] Debit failed:", err);
    showToast(err && err.message ? err.message : "Could not complete wallet debit.", "error");
  } finally {
    busyUserIds.delete(String(userId));
    applyFiltersAndSort();
  }
}

function openAllUsersDebtModal() {
  setDebtModalError("");
  if (debtAmountInput) debtAmountInput.value = "";
  if (debtReasonInput) debtReasonInput.value = "";
  if (debtModal) debtModal.classList.remove("hidden");
  if (debtAmountInput) debtAmountInput.focus();
}

function closeAllUsersDebtModal() {
  setDebtModalError("");
  if (debtModal) debtModal.classList.add("hidden");
}

async function applyDebtToAllUsers(debtPerUser, reason) {
  const users = Array.isArray(rawUsersDataset) ? rawUsersDataset : [];
  if (users.length === 0) {
    showToast("No customer records found to apply debt.", "error");
    return;
  }

  if (confirmDebtBtn) confirmDebtBtn.disabled = true;
  const nowIso = new Date().toISOString();
  let updatedCount = 0;

  try {
    for (const user of users) {
      const currentBal = Number((parseFloat(user.balance || 0) || 0).toFixed(2));
      const existingDebt = Number((parseFloat(user.debt_amount || 0) || 0).toFixed(2));
      const totalDebtToAssign = Number((existingDebt + debtPerUser).toFixed(2));

      const immediateDeduct = Number(Math.min(currentBal, totalDebtToAssign).toFixed(2));
      const nextBalance = Number((currentBal - immediateDeduct).toFixed(2));
      const remainingDebt = Number((totalDebtToAssign - immediateDeduct).toFixed(2));

      const bulkDebitPayload = {
        balance: nextBalance,
        debt_amount: remainingDebt,
        debt_reason: remainingDebt > 0 ? reason : null,
        bulk_debit_amount: debtPerUser,
        bulk_debit_reason: reason,
        bulk_debited_at: nowIso,
      };

      const { data: updatedRow, error } = await db
        .from("customers")
        .update(bulkDebitPayload)
        .eq("id", user.id)
        .select()
        .single();

      if (error) {
        throw error;
      }

      const idx = rawUsersDataset.findIndex((u) => String(u.id) === String(user.id));
      if (idx !== -1) {
        rawUsersDataset[idx] = {
          ...rawUsersDataset[idx],
          ...(updatedRow || bulkDebitPayload),
        };
      }

      updatedCount += 1;
    }

    appendAuditLog(
      `BULK DEBT ${formatNaira(debtPerUser)}/user applied to ${updatedCount} users \u2014 auto-deducts on deposit ("${reason}")`
    );
    showToast(`Applied ${formatNaira(debtPerUser)} debt to ${updatedCount} users.`, "success");
    computeMetrics(rawUsersDataset);
    applyFiltersAndSort();
  } catch (err) {
    console.error("[DebitUserModule] Bulk debt error:", err);
    showToast(err && err.message ? err.message : "Failed to apply debt to all users.", "error");
    await loadUserRecords();
  } finally {
    if (confirmDebtBtn) confirmDebtBtn.disabled = false;
  }
}

function appendAuditLog(text) {
  if (!auditLogList) return;

  const emptyEl = auditLogList.querySelector(".audit-empty");
  if (emptyEl) {
    emptyEl.remove();
  }

  const li = document.createElement("li");
  li.className = "audit-item";
  const timeStr = new Date().toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  li.innerHTML = `<span>${sanitizeHTML(text)}</span><span>${sanitizeHTML(timeStr)}</span>`;
  auditLogList.prepend(li);
}

function showToast(message, type = "success") {
  if (!toastContainer) return;

  const toast = document.createElement("div");
  toast.className = `toast ${type === "error" ? "toast--error" : ""}`;
  toast.innerText = message;
  toastContainer.appendChild(toast);

  setTimeout(() => {
    toast.remove();
  }, 4000);
}

function updatePaginationUI(start, end, total, totalPages) {
  if (recordCountInfo) {
    recordCountInfo.innerHTML = `Showing <strong>${start} - ${end}</strong> of <strong>${total}</strong> customers`;
  }
  if (currentPageDisplay) {
    currentPageDisplay.innerText = `Page ${currentPage} of ${totalPages}`;
  }
  if (prevPageBtn) {
    prevPageBtn.disabled = currentPage <= 1;
  }
  if (nextPageBtn) {
    nextPageBtn.disabled = currentPage >= totalPages;
  }
}

function renderLoadingState() {
  if (!userTableBody) return;

  userTableBody.innerHTML =
    "<tr>" +
    '<td colspan="6" class="state-container">' +
    '<div class="loading-spinner">' +
    '<i class="fa-solid fa-circle-notch fa-spin"></i>' +
    "<span>Fetching customer balances...</span>" +
    "</div>" +
    "</td>" +
    "</tr>";
}

function renderErrorState(msg) {
  if (!userTableBody) return;

  userTableBody.innerHTML =
    "<tr>" +
    '<td colspan="6" class="state-container" style="color: var(--accent-red);">' +
    '<i class="fa-solid fa-triangle-exclamation" style="font-size: 2.2rem; margin-bottom: 12px;"></i>' +
    "<p><strong>Failed to Load Data</strong></p>" +
    `<span style="font-size: 0.8rem; opacity: 0.8;">${sanitizeHTML(msg)}</span>` +
    "</td>" +
    "</tr>";
}

function sanitizeHTML(str) {
  const div = document.createElement("div");
  div.textContent = str === undefined || str === null ? "" : String(str);
  return div.innerHTML.split('"').join("\u0026quot;").split("'").join("\u0026#39;");
}

if (adminLoginForm) {
  adminLoginForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    setAuthError("");

    const email = adminEmailInput ? adminEmailInput.value.trim() : "";
    const password = adminPasswordInput ? adminPasswordInput.value : "";

    if (!email || !password) {
      setAuthError("Please enter both email and password.");
      return;
    }

    if (adminLoginBtn) {
      adminLoginBtn.disabled = true;
    }

    try {
      const { data, error } = await db.auth.signInWithPassword({ email, password });
      if (error) {
        setAuthError(error.message || "Invalid email or password.");
        return;
      }
      showAuthenticatedView(data && data.user ? data.user.email : email);
    } catch (err) {
      setAuthError(err && err.message ? err.message : "Authentication failed.");
    } finally {
      if (adminLoginBtn) {
        adminLoginBtn.disabled = false;
      }
    }
  });
}

if (logoutBtn) {
  logoutBtn.addEventListener("click", async () => {
    try {
      await db.auth.signOut();
    } catch (_err) {
      // Ignore signOut network errors
    }
    showLoginGate();
  });
}

if (userSearchInput) {
  userSearchInput.addEventListener("input", () => {
    if (clearSearchBtn) {
      clearSearchBtn.classList.toggle("hidden", userSearchInput.value.length === 0);
    }
    applyFiltersAndSort();
  });
}

if (clearSearchBtn) {
  clearSearchBtn.addEventListener("click", () => {
    if (userSearchInput) {
      userSearchInput.value = "";
    }
    clearSearchBtn.classList.add("hidden");
    applyFiltersAndSort();
  });
}

if (balanceFilter) {
  balanceFilter.addEventListener("change", applyFiltersAndSort);
}

if (sortBy) {
  sortBy.addEventListener("change", applyFiltersAndSort);
}

if (refreshDataBtn) {
  refreshDataBtn.addEventListener("click", () => {
    const icon = refreshDataBtn.querySelector("i");
    if (icon) {
      icon.classList.add("fa-spin");
    }
    loadUserRecords().finally(() => {
      setTimeout(() => {
        if (icon) {
          icon.classList.remove("fa-spin");
        }
      }, 600);
    });
  });
}

if (prevPageBtn) {
  prevPageBtn.addEventListener("click", () => {
    if (currentPage > 1) {
      currentPage -= 1;
      renderPaginatedTable();
    }
  });
}

if (nextPageBtn) {
  nextPageBtn.addEventListener("click", () => {
    const totalPages = Math.ceil(filteredUsersDataset.length / itemsPerPage);
    if (currentPage < totalPages) {
      currentPage += 1;
      renderPaginatedTable();
    }
  });
}

if (debitAmountInput) {
  debitAmountInput.addEventListener("input", () => {
    setDebitError("");
    updateDebitPreview();
  });
}

document.querySelectorAll(".chip-btn[data-preset]").forEach((chip) => {
  chip.addEventListener("click", () => {
    if (!activeDebitUser || !debitAmountInput) return;
    const preset = parseFloat(chip.getAttribute("data-preset") || "0");
    const maxBal = parseFloat(activeDebitUser.balance || 0) || 0;
    debitAmountInput.value = String(Math.min(preset, maxBal));
    setDebitError("");
    updateDebitPreview();
  });
});

if (debitFullBalanceBtn) {
  debitFullBalanceBtn.addEventListener("click", () => {
    if (!activeDebitUser || !debitAmountInput) return;
    const maxBal = parseFloat(activeDebitUser.balance || 0) || 0;
    debitAmountInput.value = String(maxBal);
    setDebitError("");
    updateDebitPreview();
  });
}

if (debitForm) {
  debitForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!activeDebitUser) return;

    const currentBal = parseFloat(activeDebitUser.balance || 0) || 0;
    const amount = parseFloat(debitAmountInput ? debitAmountInput.value : "0");
    const reason = debitReasonInput ? debitReasonInput.value.trim() : "";

    if (Number.isNaN(amount) || amount <= 0) {
      setDebitError("Enter a valid debit amount greater than ₦0.00.");
      return;
    }

    if (amount > currentBal) {
      setDebitError(`Cannot debit ${formatNaira(amount)}. Maximum available is ${formatNaira(currentBal)}.`);
      return;
    }

    if (!reason) {
      setDebitError("Please enter a reason for this wallet debit.");
      return;
    }

    const userId = activeDebitUser.id;
    closeDebitModal();
    await processCustomerDebit(userId, amount, reason);
  });
}

if (closeModalBtn) {
  closeModalBtn.addEventListener("click", closeDebitModal);
}

if (cancelDebitBtn) {
  cancelDebitBtn.addEventListener("click", closeDebitModal);
}

if (debitModal) {
  debitModal.addEventListener("click", (e) => {
    if (e.target === debitModal) {
      closeDebitModal();
    }
  });
}

if (openDebtBtn) {
  openDebtBtn.addEventListener("click", openAllUsersDebtModal);
}

if (closeDebtModalBtn) {
  closeDebtModalBtn.addEventListener("click", closeAllUsersDebtModal);
}

if (cancelDebtBtn) {
  cancelDebtBtn.addEventListener("click", closeAllUsersDebtModal);
}

if (debtModal) {
  debtModal.addEventListener("click", (e) => {
    if (e.target === debtModal) {
      closeAllUsersDebtModal();
    }
  });
}

if (debtForm) {
  debtForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const amount = parseFloat(debtAmountInput ? debtAmountInput.value : "0");
    const reason = debtReasonInput ? debtReasonInput.value.trim() : "";

    if (Number.isNaN(amount) || amount <= 0) {
      setDebtModalError("Enter a valid debt amount greater than ₦0.00.");
      return;
    }

    if (!reason) {
      setDebtModalError("Please enter a reason for the debt.");
      return;
    }

    const cleanAmount = Number(amount.toFixed(2));
    closeAllUsersDebtModal();
    await applyDebtToAllUsers(cleanAmount, reason);
  });
}

if (clearLogBtn) {
  clearLogBtn.addEventListener("click", () => {
    if (auditLogList) {
      auditLogList.innerHTML =
        '<li class="audit-empty">No debit or debt actions performed yet in this session.</li>';
    }
  });
}

document.addEventListener("DOMContentLoaded", initAuthGate);