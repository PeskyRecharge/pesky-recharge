window.initializeDashboard = function initializeDashboard() {
const cleanupCallbacks = [];
const channels = [];
let isActive = true;

function addListener(target, eventName, handler, options) {
  target.addEventListener(eventName, handler, options);
  cleanupCallbacks.push(() => target.removeEventListener(eventName, handler, options));
}

// Redirect when clicking mini balance (top bar)
const balanceMini = document.getElementById("balanceMini");
if (balanceMini) {
  addListener(balanceMini, "click", () => {
    window.navigateTo("deposit.html");
  });
}

// Supabase setup
const supabaseUrl = "https://beyykzogvaemjvecbzkf.supabase.co";
const supabaseKey = "sb_publishable_JDxS16gwlyg9SxF0T2owYg_KKZqE9Gy";
const supabaseClient =
  window.peskySupabaseClient ||
  window.supabase.createClient(supabaseUrl, supabaseKey);

const dashboardGreetingKey = "pesky-dashboard-greeting-done";
const SUSPENDED_BLOCK_MESSAGE = "Your account has been suspended. Contact customer support for assistance.";
let isKickingSuspendedUser = false;

function isCustomerRecordSuspended(customer) {
  return customer?.status === "suspended" || customer?.is_suspended === true;
}

async function kickOutIfSuspended(customerOrAuthUserId) {
  if (isKickingSuspendedUser) return true;

  let customer = null;
  if (customerOrAuthUserId && typeof customerOrAuthUserId === "object") {
    customer = customerOrAuthUserId;
  } else {
    const authId = customerOrAuthUserId || currentDashboardUser?.id;
    if (!authId) return false;

    const { data, error } = await supabaseClient
      .from("customers")
      .select("status, is_suspended")
      .eq("auth_id", authId)
      .maybeSingle();

    if (error || !data) return false;
    customer = data;
  }

  if (!isCustomerRecordSuspended(customer)) {
    return false;
  }

  isKickingSuspendedUser = true;
  try {
    sessionStorage.removeItem(dashboardGreetingKey);
  } catch (error) {
    console.warn("Unable to clear greeting state:", error);
  }

  try {
    await supabaseClient.auth.signOut({ scope: "global" });
  } catch (error) {
    console.warn("Sign out on suspension error:", error);
  }

  const encodedMsg = encodeURIComponent(SUSPENDED_BLOCK_MESSAGE);
  window.navigateTo(`login.html?blocked=1&msg=${encodedMsg}`, { replace: true });
  return true;
}

function hasDashboardGreetingAlreadyPlayed() {
  try {
    return sessionStorage.getItem(dashboardGreetingKey) === "true";
  } catch (error) {
    console.warn("Session storage unavailable:", error);
    return false;
  }
}

function markDashboardGreetingPlayed() {
  try {
    sessionStorage.setItem(dashboardGreetingKey, "true");
  } catch (error) {
    console.warn("Unable to store greeting state:", error);
  }
}

// Speak helper using Web Speech API
function speak(text) {
  if (!("speechSynthesis" in window) || typeof SpeechSynthesisUtterance === "undefined") {
    return;
  }
  window.speechSynthesis.cancel();
  const msg = new SpeechSynthesisUtterance(text);
  msg.lang = "en-US";
  msg.pitch = 1;
  msg.rate = 0.96;
  window.speechSynthesis.speak(msg);
}

let currentDashboardUser = null;
let dashboardBalance = 0;

async function getDashboardUser() {
  try {
    const { data, error } = await supabaseClient.auth.getSession();

    if (error) {
      console.error("Session error:", error);
      window.navigateTo("login.html", { replace: true });
      return;
    }

    if (!data || !data.session || !data.session.user) {
      console.log("No active login session.");
      window.navigateTo("login.html", { replace: true });
      return;
    }

    currentDashboardUser = data.session.user;
    if (await kickOutIfSuspended(currentDashboardUser.id)) return;
    await loadDashboardAccount();
  } catch (error) {
    console.error("Get user error:", error);
    window.navigateTo("login.html", { replace: true });
  }
}

async function loadDashboardProfileName() {
  if (!isActive || !currentDashboardUser) return;

  const { data, error } = await supabaseClient
    .from("customers")
    .select("surname, other_name, status, is_suspended")
    .eq("auth_id", currentDashboardUser.id)
    .single();

  if (error || !data) {
    console.error("Dashboard name error:", error);
    return;
  }

  if (await kickOutIfSuspended(data)) return;

  const dashboardUserNameEl = document.getElementById("dashboardUserName");
  const surname = String(data.surname || "").trim();
  const otherName = String(data.other_name || "").trim();
  const displayName = `${surname} ${otherName}`.trim();

  if (displayName) {
    if (dashboardUserNameEl) {
      dashboardUserNameEl.textContent = displayName.toUpperCase();
    }

    if (!hasDashboardGreetingAlreadyPlayed()) {
      speak(`Welcome back. ${displayName.toLowerCase()}`);
      markDashboardGreetingPlayed();
    }
  }
}

async function loadDashboardAccount() {
  const { data: userData, error: userError } = await supabaseClient.auth.getUser();
  if (userError || !userData?.user) {
    window.navigateTo("login.html", { replace: true });
    return;
  }

  currentDashboardUser = userData.user;

  const { data, error } = await supabaseClient
    .from("customers")
    .select("balance, status, is_suspended")
    .eq("auth_id", currentDashboardUser.id)
    .single();

  if (!error && data) {
    if (await kickOutIfSuspended(data)) return;
    dashboardBalance = Number(data.balance || 0);
    updateDashboardBalance();
    await loadDashboardProfileName();
  } else {
    dashboardBalance = 0;
    updateDashboardBalance();
    console.error("Dashboard balance error:", error);
  }
}

function listenForAccountSuspension() {
  const channel = supabaseClient
    .channel("public:customers-suspension")
    .on(
      "postgres_changes",
      { event: "UPDATE", schema: "public", table: "customers" },
      async (payload) => {
        const updatedRow = payload.new;
        if (!updatedRow) return;
        const isCurrentUserRow =
          (currentDashboardUser?.id && updatedRow.auth_id === currentDashboardUser.id) ||
          (currentDashboardUser?.email && updatedRow.email === currentDashboardUser.email);
        if (isCurrentUserRow) {
          await kickOutIfSuspended(updatedRow);
        }
      }
    )
    .subscribe();
  channels.push(channel);
}

function updateDashboardBalance() {
  if (!isActive) return;
  const formattedBalance = `₦${Number(dashboardBalance || 0).toFixed(2)}`;
  const walletBalanceEl = document.getElementById("walletBalance");
  const balanceEl = document.getElementById("dashboardBalance");
  if (walletBalanceEl) walletBalanceEl.textContent = formattedBalance;
  if (balanceEl) balanceEl.textContent = formattedBalance;
}

async function loadDashboardData() {
  await loadDashboardAccount();
}

loadDashboardData();
const dashboardRefreshTimer = setInterval(loadDashboardData, 10000);
cleanupCallbacks.push(() => clearInterval(dashboardRefreshTimer));

// Logout button logic
const logoutBtn = document.getElementById("logoutBtn");
if (logoutBtn) {
  addListener(logoutBtn, "click", async () => {
    try {
      sessionStorage.removeItem(dashboardGreetingKey);
    } catch (error) {
      console.warn("Unable to clear greeting state:", error);
    }

    await supabaseClient.auth.signOut({ scope: "global" });
    window.history.pushState({}, "", "index.html");
    window.dispatchEvent(new PopStateEvent("popstate"));
  });
}

// Hero slider logic
const slides = document.querySelectorAll(".hero-slider .slide");
let currentSlide = 0;

function showSlide(index) {
  slides.forEach((slide, i) => {
    slide.classList.remove("active");
    if (i === index) slide.classList.add("active");
  });
}

function nextSlide() {
  currentSlide = (currentSlide + 1) % slides.length;
  showSlide(currentSlide);
}

const heroSliderTimer = setInterval(nextSlide, 4000);
cleanupCallbacks.push(() => clearInterval(heroSliderTimer));

let dashboardNotificationUserId = null;

async function requestNotificationPermissionOnLogin() {
  if (!("Notification" in window)) return;

  try {
    const { data, error } = await supabaseClient.auth.getUser();
    if (error) throw error;
    if (!data?.user) return;
    dashboardNotificationUserId = data.user.id;

    const permissionWasNotSet = Notification.permission === "default";
    const permission = permissionWasNotSet
      ? await Notification.requestPermission()
      : Notification.permission;
    if (permission !== "granted") return;

    const pushPreferenceIsSet = window.notificationPreferenceIsSet(data.user.id, "push");
    if (!permissionWasNotSet && pushPreferenceIsSet && !window.notificationPreferenceEnabled(data.user.id, "push")) return;

    await window.PeskyNotifications.subscribeDeviceToPush(supabaseClient, data.user.id);
    if (!window.notificationPreferenceEnabled(data.user.id, "push")) {
      window.setNotificationsEnabled(data.user.id, "push", true);
      await window.PeskyNotifications.showAccountNotification("Notifications enabled", {
        body: "This device is ready to receive PESKY RECHARGE alerts.",
        tag: "notification-settings-confirmation",
      });
    }
  } catch (error) {
    console.error("Unable to register this device for push notifications:", error);
  }
}

// ====================================================
// 2. TRIGGER PHONE STATUS BAR ALERT
// ====================================================

function showStatusBarAlert(title, message) {
  if (!dashboardNotificationUserId || !notificationsEnabled(dashboardNotificationUserId, "activity")) return;
  window.PeskyNotifications.showAccountNotification(title || "New Alert", {
    body: message || "Tap to read full notification",
    tag: "supabase-notif",
  });
}

// ====================================================
// 3. LISTEN FOR NEW NOTIFICATIONS FROM SUPABASE
// ====================================================

const notificationReadStorageKey = "user_read_notifications_ids";
const notificationCountBadge = document.getElementById("notificationCountBadge");

async function updateNotificationCount() {
  if (!notificationCountBadge) return;

  try {
    const { data, error } = await supabaseClient
      .from("notifications")
      .select("title, created_at");

    if (error) throw error;

    const readIds = JSON.parse(localStorage.getItem(notificationReadStorageKey) || "[]");
    const unreadCount = (data || []).filter((item) =>
      !readIds.includes(`${item.title}_${item.created_at}`)
    ).length;

    notificationCountBadge.textContent = unreadCount > 99 ? "99+" : String(unreadCount);
    notificationCountBadge.hidden = unreadCount === 0;
  } catch (error) {
    console.error("Unable to update notification count:", error);
  }
}

function listenForNewNotifications() {
  const channel = supabaseClient
    .channel("public:notifications")
    .on(
      "postgres_changes",
      { event: "INSERT", schema: "public", table: "notifications" },
      (payload) => {
        const newNotif = payload.new;
        showStatusBarAlert(newNotif.title, newNotif.message);
        updateNotificationCount();
      }
    )
    .subscribe();
  channels.push(channel);
}

addListener(window, "storage", (event) => {
  if (event.key === notificationReadStorageKey) {
    updateNotificationCount();
  }
});

listenForAccountSuspension();
requestNotificationPermissionOnLogin();
listenForNewNotifications();
updateNotificationCount();

// ============================================
// PWA INSTALL BANNER CONTROLLER (WITH SKIP/DISMISS)
// ============================================

let deferredPrompt;
const pwaBanner = document.getElementById("pwaBannerContainer");
const installBtn = document.getElementById("pwaInstallBtn");
const closeBtn = document.getElementById("pwaCloseBtn");

const isInstalled = window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone;

if (pwaBanner && isInstalled) {
  pwaBanner.style.display = "none";
}

addListener(window, "beforeinstallprompt", (e) => {
  e.preventDefault();
  deferredPrompt = e;

  const userSkipped = localStorage.getItem("pwaBannerSkipped");

  if (pwaBanner && !isInstalled && !userSkipped) {
    pwaBanner.style.display = "flex";
  }
});

if (installBtn) {
  addListener(installBtn, "click", async () => {
    if (!deferredPrompt) {
      window.alert("To install PESKY RECHARGE, open your browser menu and choose Install app or Add to Home Screen.");
      return;
    }

    deferredPrompt.prompt();

    const { outcome } = await deferredPrompt.userChoice;
    console.log(`PWA Install Choice: ${outcome}`);

    deferredPrompt = null;

    if (pwaBanner) {
      pwaBanner.style.display = "none";
    }
  });
}

if (closeBtn) {
  addListener(closeBtn, "click", () => {
    if (pwaBanner) {
      pwaBanner.style.display = "none";
      localStorage.setItem("pwaBannerSkipped", "true");
    }
  });
}

addListener(window, "appinstalled", () => {
  console.log("App was successfully installed!");
  if (pwaBanner) {
    pwaBanner.style.display = "none";
  }
});

return () => {
  isActive = false;
  cleanupCallbacks.forEach((cleanup) => cleanup());
  channels.forEach((channel) => {
    supabaseClient.removeChannel(channel).catch((error) => {
      console.error("Unable to unsubscribe from dashboard updates:", error);
    });
  });
};
};