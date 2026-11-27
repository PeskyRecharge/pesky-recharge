// =========================================================
// 1. SUPABASE INITIALIZATION (NO AUTO-LOGIN ON LOAD)
// =========================================================
const supabaseUrl = "https://beyykzogvaemjvecbzkf.supabase.co";
const supabaseKey = "sb_publishable_JDxS16gwlyg9SxF0T2owYg_KKZqE9Gy";
const supabaseClient = supabase.createClient(supabaseUrl, supabaseKey, {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
    detectSessionInUrl: false,
  },
});

// DOM References
const loginSection = document.getElementById("loginSection");
const dashboardWrapper = document.getElementById("dashboardWrapper");
const loginForm = document.getElementById("loginForm");
const loginEmail = document.getElementById("loginEmail");
const loginPassword = document.getElementById("loginPassword");
const loginError = document.getElementById("loginError");
const loginBtn = document.getElementById("loginBtn");
const loginBtnText = document.getElementById("loginBtnText");
const loginSpinner = document.getElementById("loginSpinner");
const logoutBtn = document.getElementById("logoutBtn");
const userEmailDisplay = document.getElementById("userEmailDisplay");

let isManualLoginInProgress = false;

// =========================================================
// 2. INITIALIZE LOGIN VIEW (NO AUTOMATIC SESSION LOGIN)
// =========================================================
function initAuthView() {
  // Clear any leftover Supabase auth storage keys so browser never auto-enters
  try {
    Object.keys(localStorage).forEach((key) => {
      if (key.startsWith("sb-") && key.endsWith("-auth-token")) {
        localStorage.removeItem(key);
      }
    });
  } catch {
    // Ignore storage access errors
  }

  showLogin();
}

// Only react to explicit sign-in after form submit or explicit sign-out
supabaseClient.auth.onAuthStateChange((event, session) => {
  if (event === "SIGNED_IN" && session?.user && isManualLoginInProgress) {
    showDashboard(session.user);
  } else if (event === "SIGNED_OUT") {
    isManualLoginInProgress = false;
    showLogin();
  }
});

// =========================================================
// 3. LOGIN SUBMIT EVENT (MANUAL LOGIN ONLY)
// =========================================================
if (loginForm) {
  loginForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    loginError.innerText = "";

    const email = loginEmail ? loginEmail.value.trim() : "";
    const password = loginPassword ? loginPassword.value.trim() : "";

    if (!email || !password) {
      loginError.innerText = "Please enter both email and password.";
      return;
    }

    setLoading(true);
    isManualLoginInProgress = true;

    try {
      const { data, error } = await supabaseClient.auth.signInWithPassword({
        email,
        password,
      });

      if (error) throw error;

      if (!data?.user) {
        throw new Error("Unable to verify admin credentials.");
      }

      showDashboard(data.user);
    } catch (err) {
      isManualLoginInProgress = false;
      console.error("Auth failed:", err.message);
      loginError.innerText = err.message || "Invalid email or password.";
      showLogin();
    } finally {
      setLoading(false);
    }
  });
}

// =========================================================
// 4. LOGOUT EVENT
// =========================================================
if (logoutBtn) {
  logoutBtn.addEventListener("click", async () => {
    isManualLoginInProgress = false;
    try {
      await supabaseClient.auth.signOut();
    } catch {
      // Proceed to login view even if session was non-persistent
    }
    showLogin();
  });
}

// =========================================================
// 5. UI VIEW SWITCHERS
// =========================================================
function showDashboard(user) {
  if (loginSection) loginSection.classList.add("hidden");
  if (dashboardWrapper) dashboardWrapper.classList.remove("hidden");

  if (userEmailDisplay && user) {
    userEmailDisplay.innerText = user.email || "";
  }
}

function showLogin() {
  if (dashboardWrapper) dashboardWrapper.classList.add("hidden");
  if (loginSection) loginSection.classList.remove("hidden");
  if (loginError) loginError.innerText = "";
  if (loginPassword) loginPassword.value = "";
}

function setLoading(isLoading) {
  if (!loginBtn || !loginBtnText || !loginSpinner) return;

  if (isLoading) {
    loginBtn.disabled = true;
    loginBtnText.innerText = "Signing in...";
    loginSpinner.classList.remove("hidden");
  } else {
    loginBtn.disabled = false;
    loginBtnText.innerText = "Log In";
    loginSpinner.classList.add("hidden");
  }
}

// Always start on the login screen until credentials are submitted
document.addEventListener("DOMContentLoaded", initAuthView);