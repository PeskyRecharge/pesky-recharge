const SUPABASE_URL = "https://beyykzogvaemjvecbzkf.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_JDxS16gwlyg9SxF0T2owYg_KKZqE9Gy";
const supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

const ADMIN_PAGES = [
  { key: "users.html", label: "All Users" },
  { key: "admin-referral.html", label: "Referral Management" },
  { key: "transaction.html", label: "All Data & Airtime Transactions" },
  { key: "admin-user-purchases.html", label: "All Purchases" },
  { key: "customers.html", label: "Customers" },
  { key: "purchase-history.html", label: "Retrieve Purchases" },
  { key: "profit.html", label: "Profit" },
  { key: "whatsapp-verifications.html", label: "WhatsApp Transactions" },
  { key: "admin-credit.html", label: "Admin Credit" },
  { key: "admin-credit-tracker.html", label: "Credit Balance Tracker" },
  { key: "all-deposit.html", label: "All Deposits" },
  { key: "admin-notification.html", label: "Notify Users" },
  { key: "admin-email.html", label: "Email Users" },
  { key: "admin-chat.html", label: "Admin Chat" },
  { key: "admin-users-monitor.html", label: "Users Monitor" },
  { key: "block-user.html", label: "Block User" },
  { key: "debit-user.html", label: "Debit Users" },
];

const loginSection = document.getElementById("loginSection");
const dashboardWrapper = document.getElementById("dashboardWrapper");
const dashboardSection = document.getElementById("dashboardSection");
const dashboardNotice = document.getElementById("dashboardNotice");
const adminAccessSection = document.getElementById("adminAccessSection");
const loginForm = document.getElementById("loginForm");
const loginEmail = document.getElementById("loginEmail");
const loginPassword = document.getElementById("loginPassword");
const loginError = document.getElementById("loginError");
const loginBtn = document.getElementById("loginBtn");
const loginBtnText = document.getElementById("loginBtnText");
const loginSpinner = document.getElementById("loginSpinner");
const logoutBtn = document.getElementById("logoutBtn");
const userEmailDisplay = document.getElementById("userEmailDisplay");
const manageAdminAccessNav = document.getElementById("manageAdminAccessNav");
const manageAdminAccessLink = document.getElementById("manageAdminAccessLink");
const settingsNavItem = document.getElementById("settingsNavItem");
const adminAccessForm = document.getElementById("adminAccessForm");
const accessAdminEmail = document.getElementById("accessAdminEmail");
const loadAdminAccessBtn = document.getElementById("loadAdminAccessBtn");
const adminPageOptions = document.getElementById("adminPageOptions");
const adminAccessStatus = document.getElementById("adminAccessStatus");
const saveAdminAccessBtn = document.getElementById("saveAdminAccessBtn");
const backToDashboardBtn = document.getElementById("backToDashboardBtn");

let loadedAccessEmail = "";

function showLogin(message = "") {
  dashboardWrapper.classList.add("hidden");
  loginSection.classList.remove("hidden");
  loginError.textContent = message;
  loginPassword.value = "";
}

function showDashboard(user, access) {
  loginSection.classList.add("hidden");
  dashboardWrapper.classList.remove("hidden");
  dashboardSection.classList.remove("hidden");
  adminAccessSection.classList.add("hidden");
  userEmailDisplay.textContent = user.email || "";

  const canManagePages = access.can_manage_pages === true;
  const allowedPages = new Set(access.pages || []);
  document.querySelectorAll(".admin-page-link").forEach((link) => {
    link.parentElement.hidden = !canManagePages && !allowedPages.has(link.dataset.pageKey);
  });

  manageAdminAccessNav.classList.toggle("hidden", !canManagePages);
  settingsNavItem.hidden = !canManagePages;
  document.querySelectorAll(".sidebar-scrollable > .nav-section-title").forEach((title) => {
    const sectionList = title.nextElementSibling;
    const hasVisibleLink = Array.from(sectionList.querySelectorAll("li")).some((item) => !item.hidden);
    title.hidden = !hasVisibleLink;
    sectionList.hidden = !hasVisibleLink;
  });

  const deniedPage = new URLSearchParams(window.location.search).get("denied");
  if (deniedPage) {
    dashboardNotice.textContent = "You do not have permission to open that page.";
    dashboardNotice.classList.remove("hidden");
  } else if (!canManagePages && allowedPages.size === 0) {
    dashboardNotice.textContent = "No admin pages have been assigned to your account yet.";
    dashboardNotice.classList.remove("hidden");
  } else {
    dashboardNotice.textContent = "";
    dashboardNotice.classList.add("hidden");
  }
}

function setLoading(loading) {
  loginBtn.disabled = loading;
  loginBtnText.textContent = loading ? "Checking account..." : "Log In";
  loginSpinner.classList.toggle("hidden", !loading);
}

async function getAdminAccess() {
  const { data, error } = await supabaseClient.rpc("get_my_admin_access");
  if (error) throw error;
  return data;
}

function redirectAfterLogin() {
  const target = new URLSearchParams(window.location.search).get("redirect");
  if (!target) return;

  const destination = new URL(target, window.location.href);
  if (destination.origin === window.location.origin && destination.pathname !== window.location.pathname) {
    window.location.replace(destination.href);
  }
}

function setAccessStatus(message, state = "") {
  adminAccessStatus.textContent = message;
  adminAccessStatus.classList.toggle("is-error", state === "error");
  adminAccessStatus.classList.toggle("is-success", state === "success");
}

function renderPageOptions() {
  adminPageOptions.innerHTML = ADMIN_PAGES.map((page) => `
    <label class="access-page-option">
      <input type="checkbox" value="${page.key}">
      <span>${page.label}</span>
    </label>
  `).join("");
}

function showDashboardSection() {
  adminAccessSection.classList.add("hidden");
  dashboardSection.classList.remove("hidden");
}

async function restoreAdminSession() {
  const { data, error } = await supabaseClient.auth.getSession();
  if (error) {
    console.error("Unable to restore admin session:", error);
    showLogin("Unable to verify your sign-in. Please try again.");
    return;
  }

  if (!data.session) {
    showLogin();
    return;
  }

  try {
    const access = await getAdminAccess();
    if (!access || access.is_admin !== true) {
      await supabaseClient.auth.signOut();
      showLogin("You are not an admin.");
      return;
    }

    showDashboard(data.session.user, access);
    redirectAfterLogin();
  } catch (error) {
    console.error("Admin access check failed:", error);
    await supabaseClient.auth.signOut();
    showLogin("Unable to verify admin access. Apply the admin access migrations and try again.");
  }
}

loginForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  loginError.textContent = "";
  setLoading(true);

  try {
    const { data, error } = await supabaseClient.auth.signInWithPassword({
      email: loginEmail.value.trim(),
      password: loginPassword.value,
    });

    if (error) throw error;
    if (!data.user) throw new Error("Supabase did not return a user.");

    const access = await getAdminAccess();
    if (!access || access.is_admin !== true) {
      await supabaseClient.auth.signOut();
      throw new Error("You are not an admin.");
    }

    let loginTrackingWarning = "";
    try {
      const { error: trackingError } = await supabaseClient.rpc("record_my_admin_login");
      if (trackingError) throw trackingError;
    } catch (trackingError) {
      console.error("Unable to record admin login:", trackingError);
      loginTrackingWarning = "Your sign-in succeeded, but this login could not be recorded.";
    }

    showDashboard(data.user, access);
    if (loginTrackingWarning) {
      dashboardNotice.textContent = loginTrackingWarning;
      dashboardNotice.classList.remove("hidden");
    }
    redirectAfterLogin();
  } catch (error) {
    console.error("Admin sign-in failed:", error);
    showLogin(error.message || "Unable to sign in.");
  } finally {
    setLoading(false);
  }
});

manageAdminAccessLink.addEventListener("click", (event) => {
  event.preventDefault();
  dashboardSection.classList.add("hidden");
  adminAccessSection.classList.remove("hidden");
  setAccessStatus("");
});

backToDashboardBtn.addEventListener("click", showDashboardSection);

accessAdminEmail.addEventListener("input", () => {
  loadedAccessEmail = "";
  adminPageOptions.disabled = true;
  saveAdminAccessBtn.disabled = true;
  setAccessStatus("");
});

loadAdminAccessBtn.addEventListener("click", async () => {
  const email = accessAdminEmail.value.trim();
  if (!email) {
    setAccessStatus("Enter the admin email first.", "error");
    return;
  }

  loadAdminAccessBtn.disabled = true;
  setAccessStatus("Loading current permissions...");
  try {
    const { data, error } = await supabaseClient.rpc("admin_get_page_access", {
      p_email: email,
    });
    if (error) throw error;

    const selectedPages = new Set(data || []);
    adminPageOptions.querySelectorAll('input[type="checkbox"]').forEach((checkbox) => {
      checkbox.checked = selectedPages.has(checkbox.value);
    });
    loadedAccessEmail = email.toLowerCase();
    adminPageOptions.disabled = false;
    saveAdminAccessBtn.disabled = false;
    setAccessStatus("Permissions loaded. Choose the pages this admin should access.");
  } catch (error) {
    console.error("Unable to load admin page permissions:", error);
    setAccessStatus(error.message || "Unable to load permissions.", "error");
  } finally {
    loadAdminAccessBtn.disabled = false;
  }
});

adminAccessForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const email = accessAdminEmail.value.trim();
  if (email.toLowerCase() !== loadedAccessEmail) {
    setAccessStatus("Load this email's current access before saving.", "error");
    return;
  }

  const pageKeys = Array.from(
    adminPageOptions.querySelectorAll('input[type="checkbox"]:checked'),
    (checkbox) => checkbox.value
  );
  saveAdminAccessBtn.disabled = true;
  setAccessStatus("Saving permissions...");

  try {
    const { error } = await supabaseClient.rpc("admin_set_page_access", {
      p_email: email,
      p_page_keys: pageKeys,
    });
    if (error) throw error;
    setAccessStatus("Permissions saved successfully.", "success");
  } catch (error) {
    console.error("Unable to save admin page permissions:", error);
    setAccessStatus(error.message || "Unable to save permissions.", "error");
  } finally {
    saveAdminAccessBtn.disabled = false;
  }
});

supabaseClient.auth.onAuthStateChange((event) => {
  if (event === "SIGNED_OUT") showLogin();
});

logoutBtn.addEventListener("click", async () => {
  logoutBtn.disabled = true;
  try {
    const { error } = await supabaseClient.auth.signOut();
    if (error) throw error;
    showLogin();
  } catch (error) {
    console.error("Admin sign-out failed:", error);
    loginError.textContent = "Unable to sign out. Please try again.";
  } finally {
    logoutBtn.disabled = false;
  }
});

renderPageOptions();
document.addEventListener("DOMContentLoaded", restoreAdminSession);
