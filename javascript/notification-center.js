// ============================================
// SUPABASE CONFIGURATION
// ============================================
const notifUrl = "https://beyykzogvaemjvecbzkf.supabase.co";
const notifKey = "sb_publishable_JDxS16gwlyg9SxF0T2owYg_KKZqE9Gy";
const notifClient = window.supabase.createClient(notifUrl, notifKey);

const NOTIFICATION_DAYS = 30;
const NOTIFICATION_MS = NOTIFICATION_DAYS * 24 * 60 * 60 * 1000;

// Local state
let currentUser = null;
let notificationsList = [];
let readIds = [];
let currentFilter = "all";

// ============================================
// DOM ELEMENTS
// ============================================
const notificationsListEl = document.getElementById("notificationsList");
const markAllReadBtn = document.getElementById("markAllReadBtn");
const totalBadge = document.getElementById("totalBadge");
const unreadBadge = document.getElementById("unreadBadge");
const tabButtons = document.querySelectorAll(".tab-btn");

// ============================================
// INITIALIZATION
// ============================================
document.addEventListener("DOMContentLoaded", () => {
  requireAuthenticatedUser();
});

async function requireAuthenticatedUser() {
  try {
    const { data, error } = await notifClient.auth.getUser();
    if (error || !data || !data.user) {
      redirectToLogin();
      return;
    }

    currentUser = data.user;
    await fetchNotifications();
    setupRealtimeSubscription();
    setupEventListeners();
  } catch (err) {
    console.error("Unable to verify notification access:", err);
    redirectToLogin();
  }
}

function redirectToLogin() {
  const returnPath = `${window.location.pathname}${window.location.search}${window.location.hash}`;
  window.location.replace(`login.html?redirect=${encodeURIComponent(returnPath)}`);
}

// ============================================
// 30-DAY EXPIRATION
// ============================================
function isNotExpired(item) {
  if (!item || !item.created_at) return true;
  const created = new Date(item.created_at).getTime();
  if (Number.isNaN(created)) return true;
  return created >= Date.now() - NOTIFICATION_MS;
}

function getActiveNotifications(items) {
  return (items || []).filter(isNotExpired);
}

// ============================================
// FETCH FROM SUPABASE
// ============================================
async function fetchNotifications() {
  try {
    const cutoffIso = new Date(Date.now() - NOTIFICATION_MS).toISOString();

    const { data: notifsData, error: notifsError } = await notifClient
      .from("notifications")
      .select("id, title, message, created_at, created_by")
      .gte("created_at", cutoffIso)
      .order("created_at", { ascending: false });

    if (notifsError) {
      console.error("Error loading notifications:", notifsError);
      if (notificationsListEl) {
        notificationsListEl.innerHTML = `
          <div class="empty-state">
            <i class="fa-solid fa-triangle-exclamation"></i>
            <p>Failed to load notifications. Check database connection.</p>
          </div>
        `;
      }
      return;
    }

    const { data: readsData, error: readsError } = await notifClient
      .from("notification_reads")
      .select("notification_id")
      .eq("user_id", currentUser.id);

    if (readsError) {
      console.error("Error loading read notifications:", readsError);
    }

    notificationsList = getActiveNotifications(notifsData || []);
    readIds = (readsData || []).map((row) => String(row.notification_id));

    renderPage();
  } catch (err) {
    console.error("Unexpected error:", err);
  }
}

// ============================================
// REALTIME LISTENER
// ============================================
function setupRealtimeSubscription() {
  notifClient
    .channel("public:notifications")
    .on(
      "postgres_changes",
      { event: "INSERT", schema: "public", table: "notifications" },
      (payload) => {
        if (!payload || !payload.new || !isNotExpired(payload.new)) return;
        notificationsList.unshift(payload.new);
        notificationsList = getActiveNotifications(notificationsList);
        renderPage();
      }
    )
    .on(
      "postgres_changes",
      {
        event: "INSERT",
        schema: "public",
        table: "notification_reads",
        filter: `user_id=eq.${currentUser.id}`,
      },
      (payload) => {
        const id = payload && payload.new && payload.new.notification_id;
        if (id && !readIds.includes(String(id))) {
          readIds.push(String(id));
          renderPage();
        }
      }
    )
    .subscribe();
}

// ============================================
// RENDER NOTIFICATIONS
// ============================================
function renderPage() {
  notificationsList = getActiveNotifications(notificationsList);

  const unreadItems = notificationsList.filter(
    (item) => !readIds.includes(String(item.id))
  );

  if (totalBadge) totalBadge.textContent = notificationsList.length;
  if (unreadBadge) unreadBadge.textContent = unreadItems.length;

  if (!notificationsListEl) return;

  let filteredList = notificationsList;
  if (currentFilter === "unread") {
    filteredList = unreadItems;
  }

  if (filteredList.length === 0) {
    notificationsListEl.innerHTML = `
      <div class="empty-state">
        <i class="fa-regular fa-bell-slash"></i>
        <p>${currentFilter === "unread" ? "No unread notifications!" : "No notifications available."}</p>
      </div>
    `;
    return;
  }

  notificationsListEl.innerHTML = filteredList
    .map((item) => {
      const idStr = String(item.id);
      const isUnread = !readIds.includes(idStr);

      return `
        <div class="notif-card ${isUnread ? "unread" : ""}" onclick="markAsRead('${escapeHtml(idStr)}')">
          <div class="notif-icon">
            <i class="fa-solid fa-bell"></i>
          </div>
          <div class="notif-body">
            <div class="notif-title">${escapeHtml(item.title || "Notification")}</div>
            <div class="notif-message">${escapeHtml(item.message || "")}</div>
            <div class="notif-meta">
              <span><i class="fa-regular fa-clock"></i> ${timeAgo(item.created_at)}</span>
            </div>
          </div>
          ${isUnread ? '<span class="unread-dot"></span>' : ""}
        </div>
      `;
    })
    .join("");
}

// ============================================
// READ TRACKER
// ============================================
async function markAsRead(notificationId) {
  if (!notificationId || !currentUser) return;
  const idStr = String(notificationId);

  if (!readIds.includes(idStr)) {
    readIds.push(idStr);
    renderPage();
  }

  const { error } = await notifClient
    .from("notification_reads")
    .upsert(
      {
        notification_id: idStr,
        user_id: currentUser.id,
        read_at: new Date().toISOString(),
      },
      { onConflict: "notification_id,user_id" }
    );

  if (error) {
    console.error("Failed to mark notification as read:", error);
  }
}

async function markAllAsRead() {
  if (!currentUser || notificationsList.length === 0) return;

  const unreadItems = notificationsList.filter(
    (item) => !readIds.includes(String(item.id))
  );
  if (unreadItems.length === 0) return;

  const nowIso = new Date().toISOString();
  const rows = unreadItems.map((item) => ({
    notification_id: String(item.id),
    user_id: currentUser.id,
    read_at: nowIso,
  }));

  unreadItems.forEach((item) => {
    const idStr = String(item.id);
    if (!readIds.includes(idStr)) readIds.push(idStr);
  });
  renderPage();

  const { error } = await notifClient
    .from("notification_reads")
    .upsert(rows, { onConflict: "notification_id,user_id" });

  if (error) {
    console.error("Failed to mark all as read:", error);
  }
}

// ============================================
// EVENT LISTENERS
// ============================================
function setupEventListeners() {
  if (markAllReadBtn) {
    markAllReadBtn.addEventListener("click", markAllAsRead);
  }

  tabButtons.forEach((btn) => {
    btn.addEventListener("click", (e) => {
      tabButtons.forEach((b) => b.classList.remove("active"));
      const target = e.currentTarget;
      target.classList.add("active");
      currentFilter = target.getAttribute("data-filter") || "all";
      renderPage();
    });
  });
}

// ============================================
// UTILITIES
// ============================================
function timeAgo(dateString) {
  if (!dateString) return "Just now";
  const date = new Date(dateString);
  const now = new Date();
  const seconds = Math.floor((now - date) / 1000);

  if (seconds < 60) return "Just now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

function escapeHtml(str) {
  const amp = String.fromCharCode(38) + "amp;";
  const lt = String.fromCharCode(38) + "lt;";
  const gt = String.fromCharCode(38) + "gt;";
  const quot = String.fromCharCode(38) + "quot;";
  const apos = String.fromCharCode(38) + "#39;";

  return String(str ?? "").replace(/[&<>"']/g, function (m) {
    if (m === "&") return amp;
    if (m === "<") return lt;
    if (m === ">") return gt;
    if (m === '"') return quot;
    return apos;
  });
}