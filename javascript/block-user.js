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
const statusFilter = document.getElementById("statusFilter");
const sortBy = document.getElementById("sortBy");
const refreshDataBtn = document.getElementById("refreshDataBtn");
const recordCountInfo = document.getElementById("recordCountInfo");

const metricTotalUsers = document.getElementById("metricTotalUsers");
const metricActiveUsers = document.getElementById("metricActiveUsers");
const metricTotalBalance = document.getElementById("metricTotalBalance");
const metricSuspendedUsers = document.getElementById("metricSuspendedUsers");

const prevPageBtn = document.getElementById("prevPageBtn");
const nextPageBtn = document.getElementById("nextPageBtn");
const currentPageDisplay = document.getElementById("currentPageDisplay");

const auditLogList = document.getElementById("auditLogList");
const clearLogBtn = document.getElementById("clearLogBtn");
const blockModal = document.getElementById("blockModal");
const blockModalDesc = document.getElementById("blockModalDesc");
const blockReasonInput = document.getElementById("blockReasonInput");
const closeModalBtn = document.getElementById("closeModalBtn");
const cancelBlockBtn = document.getElementById("cancelBlockBtn");
const confirmBlockBtn = document.getElementById("confirmBlockBtn");
const toastContainer = document.getElementById("toastContainer");

let rawUsersDataset = [];
let filteredUsersDataset = [];
let currentPage = 1;
const itemsPerPage = 10;
const busyUserIds = new Set();
let pendingBlockContext = null;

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

function isUserBlocked(user) {
  return user.status === "suspended" || user.is_suspended === true;
}

async function loadUserRecords() {
  renderLoadingState();

  try {
    const { data, error } = await db
      .from("customers")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) {
      throw error;
    }

    rawUsersDataset = Array.isArray(data) ? data : [];
    computeMetrics(rawUsersDataset);
    applyFiltersAndSort();
  } catch (err) {
    console.error("[BlockUserModule] Data retrieval error:", err);
    renderErrorState(err && err.message ? err.message : String(err));
  }
}

function computeMetrics(users) {
  const total = users.length;
  let activeCount = 0;
  let suspendedCount = 0;
  let aggregateBalance = 0;

  users.forEach((u) => {
    if (isUserBlocked(u)) {
      suspendedCount += 1;
    } else {
      activeCount += 1;
    }

    const val = parseFloat(u.balance || 0);
    aggregateBalance += Number.isNaN(val) ? 0 : val;
  });

  if (metricTotalUsers) {
    metricTotalUsers.innerText = total.toLocaleString();
  }
  if (metricActiveUsers) {
    metricActiveUsers.innerText = activeCount.toLocaleString();
  }
  if (metricSuspendedUsers) {
    metricSuspendedUsers.innerText = suspendedCount.toLocaleString();
  }
  if (metricTotalBalance) {
    metricTotalBalance.innerText = `₦${aggregateBalance.toLocaleString("en-NG", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  }
}

function applyFiltersAndSort() {
  const query = userSearchInput ? userSearchInput.value.toLowerCase().trim() : "";
  const selectedStatus = statusFilter ? statusFilter.value : "all";
  const selectedSort = sortBy ? sortBy.value : "newest";

  filteredUsersDataset = rawUsersDataset.filter((user) => {
    const fullName = `${user.surname || ""} ${user.other_name || ""}`.trim().toLowerCase();
    const email = String(user.email || "").toLowerCase();
    const phone = String(user.phone_number || user.phone || "").toLowerCase();
    const userId = String(user.user_id || "").toLowerCase();

    const matchesQuery =
      fullName.includes(query) ||
      email.includes(query) ||
      phone.includes(query) ||
      userId.includes(query);

    const blocked = isUserBlocked(user);

    if (selectedStatus === "active") {
      return matchesQuery && !blocked;
    }
    if (selectedStatus === "suspended") {
      return matchesQuery && blocked;
    }
    return matchesQuery;
  });

  filteredUsersDataset.sort((a, b) => {
    const balA = parseFloat(a.balance || 0) || 0;
    const balB = parseFloat(b.balance || 0) || 0;
    const dateA = new Date(a.created_at || 0).getTime();
    const dateB = new Date(b.created_at || 0).getTime();

    if (selectedSort === "newest") {
      return dateB - dateA;
    }
    if (selectedSort === "oldest") {
      return dateA - dateB;
    }
    if (selectedSort === "balance_high") {
      return balB - balA;
    }
    if (selectedSort === "balance_low") {
      return balA - balB;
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
      const balance = safeBalance.toLocaleString("en-NG", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      });

      const blocked = isUserBlocked(user);
      const isUnblockedChecked = !blocked;
      const isBusy = busyUserIds.has(String(user.id));
      const initial = surname ? surname.charAt(0).toUpperCase() : "C";
      const joinedDate = user.created_at
        ? new Date(user.created_at).toLocaleDateString("en-US", {
            year: "numeric",
            month: "short",
            day: "numeric",
          })
        : "N/A";
      const switchTitle = blocked ? "Switch RIGHT to Unblock" : "Switch LEFT to Block";
      const badgeClass = blocked ? "badge-suspended" : "badge-active";
      const badgeLabel = blocked ? "Blocked (Left)" : "Unblocked (Right)";
      const lockIconClass = blocked ? "fa-lock" : "fa-unlock";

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
        `<td class="wallet-balance-cell">₦${balance}</td>` +
        "<td>" +
        `<span class="status-badge ${badgeClass}">` +
        '<i class="fa-solid fa-circle" style="font-size: 6px;"></i>' +
        ` ${badgeLabel}` +
        "</span>" +
        "</td>" +
        `<td>${sanitizeHTML(joinedDate)}</td>` +
        '<td class="text-right">' +
        '<div class="liquid-switch-wrap">' +
        '<span class="liquid-side-tag liquid-side-tag--left">Block</span>' +
        `<label class="liquid-switch" title="${sanitizeHTML(switchTitle)}">` +
        '<input ' +
        'type="checkbox" ' +
        `data-user-id="${sanitizeHTML(user.id)}" ` +
        `${isUnblockedChecked ? "checked " : ""}` +
        `${isBusy ? "disabled " : ""}` +
        "/>" +
        '<span class="liquid-track">' +
        '<span class="liquid-thumb">' +
        `<i class="fa-solid ${lockIconClass}"></i>` +
        "</span>" +
        "</span>" +
        "</label>" +
        '<span class="liquid-side-tag liquid-side-tag--right">Unblock</span>' +
        "</div>" +
        "</td>" +
        "</tr>"
      );
    })
    .join("");

  bindSwitchListeners();
  updatePaginationUI(startIndex + 1, endIndex, totalItems, totalPages);
}

function bindSwitchListeners() {
  if (!userTableBody) {
    return;
  }

  const inputs = userTableBody.querySelectorAll('.liquid-switch input[type="checkbox"]');
  inputs.forEach((checkbox) => {
    checkbox.addEventListener("change", (event) => {
      const target = event.currentTarget;
      const userId = target.getAttribute("data-user-id");
      const wantUnblocked = target.checked;

      if (!wantUnblocked) {
        target.checked = true;
        openBlockModal(userId);
      } else {
        applyAccessState(userId, false, null);
      }
    });
  });
}

function openBlockModal(userId) {
  const user = rawUsersDataset.find((u) => String(u.id) === String(userId));
  const fullName = user
    ? `${user.surname || ""} ${user.other_name || ""}`.trim() || user.email || userId
    : userId;

  pendingBlockContext = { userId };
  if (blockReasonInput) {
    blockReasonInput.value = "";
  }
  if (blockModalDesc) {
    blockModalDesc.innerHTML =
      `Switch <strong>${sanitizeHTML(fullName)}</strong> to the <strong>LEFT (Blocked)</strong>? ` +
      "They will be immediately signed out and prevented from logging in or using the app.";
  }
  if (blockModal) {
    blockModal.classList.remove("hidden");
  }
  if (blockReasonInput) {
    blockReasonInput.focus();
  }
}

function closeBlockModal() {
  pendingBlockContext = null;
  if (blockModal) {
    blockModal.classList.add("hidden");
  }
}

async function applyAccessState(userId, shouldBlock, reason) {
  const targetIndex = rawUsersDataset.findIndex((u) => String(u.id) === String(userId));
  if (targetIndex === -1) {
    return;
  }

  const prevUser = { ...rawUsersDataset[targetIndex] };
  busyUserIds.add(String(userId));
  renderPaginatedTable();

  const updatePayload = {
    status: shouldBlock ? "suspended" : "active",
    is_suspended: shouldBlock,
    block_reason: shouldBlock && reason ? reason : null,
  };

  try {
    let { data, error } = await db
      .from("customers")
      .update(updatePayload)
      .eq("id", userId)
      .select()
      .single();

    if (error && String(error.message || "").toLowerCase().includes("block_reason")) {
      delete updatePayload.block_reason;
      const retry = await db
        .from("customers")
        .update(updatePayload)
        .eq("id", userId)
        .select()
        .single();
      data = retry.data;
      error = retry.error;
    }

    if (error) {
      throw error;
    }

    rawUsersDataset[targetIndex] = {
      ...prevUser,
      ...(data || updatePayload),
    };

    const displayName =
      `${rawUsersDataset[targetIndex].surname || ""} ${rawUsersDataset[targetIndex].other_name || ""}`.trim() ||
      rawUsersDataset[targetIndex].email ||
      userId;

    appendAuditLog(
      shouldBlock
        ? `BLOCKED (Left) ${displayName}${reason ? ` — "${reason}"` : ""}`
        : `UNBLOCKED (Right) ${displayName}`
    );

    showToast(
      shouldBlock
        ? `${displayName} is now BLOCKED (switch LEFT). App access disabled.`
        : `${displayName} is now UNBLOCKED (switch RIGHT). App access restored.`,
      shouldBlock ? "error" : "success"
    );

    computeMetrics(rawUsersDataset);
  } catch (err) {
    console.error("[BlockUserModule] Failed to update user access:", err);
    rawUsersDataset[targetIndex] = prevUser;
    showToast(`Could not update status: ${err && err.message ? err.message : String(err)}`, "error");
    computeMetrics(rawUsersDataset);
  } finally {
    busyUserIds.delete(String(userId));
    applyFiltersAndSort();
  }
}

function appendAuditLog(text) {
  if (!auditLogList) {
    return;
  }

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
  if (!toastContainer) {
    return;
  }

  const toast = document.createElement("div");
  toast.className = `toast ${type === "error" ? "toast--error" : ""}`;
  toast.innerText = message;
  toastContainer.appendChild(toast);

  setTimeout(() => {
    toast.remove();
  }, 3600);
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
  if (!userTableBody) {
    return;
  }

  userTableBody.innerHTML =
    "<tr>" +
    '<td colspan="6" class="state-container">' +
    '<div class="loading-spinner">' +
    '<i class="fa-solid fa-circle-notch fa-spin"></i>' +
    "<span>Fetching records from 'customers'...</span>" +
    "</div>" +
    "</td>" +
    "</tr>";
}

function renderErrorState(msg) {
  if (!userTableBody) {
    return;
  }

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

if (statusFilter) {
  statusFilter.addEventListener("change", applyFiltersAndSort);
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

if (closeModalBtn) {
  closeModalBtn.addEventListener("click", closeBlockModal);
}

if (cancelBlockBtn) {
  cancelBlockBtn.addEventListener("click", closeBlockModal);
}

if (confirmBlockBtn) {
  confirmBlockBtn.addEventListener("click", () => {
    if (!pendingBlockContext) {
      return;
    }
    const { userId } = pendingBlockContext;
    const reason = blockReasonInput ? blockReasonInput.value.trim() : "";
    closeBlockModal();
    applyAccessState(userId, true, reason);
  });
}

if (blockModal) {
  blockModal.addEventListener("click", (e) => {
    if (e.target === blockModal) {
      closeBlockModal();
    }
  });
}

if (clearLogBtn) {
  clearLogBtn.addEventListener("click", () => {
    if (auditLogList) {
      auditLogList.innerHTML =
        '<li class="audit-empty">No block or unblock actions performed yet in this session.</li>';
    }
  });
}

document.addEventListener("DOMContentLoaded", initAuthGate);