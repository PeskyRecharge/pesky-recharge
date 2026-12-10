const db = window.peskyAdminClient || window.supabase.createClient(
  "https://beyykzogvaemjvecbzkf.supabase.co",
  "sb_publishable_JDxS16gwlyg9SxF0T2owYg_KKZqE9Gy"
);

const HISTORY_PAGE_SIZE = 100;
const PERIODS = {
  today: { label: "Today", countKey: "today_login_count" },
  week: { label: "This week", countKey: "week_login_count" },
  month: { label: "This month", countKey: "month_login_count" },
  last_30_days: { label: "Last 30 days", countKey: "last_30_days_login_count" },
  all_time: { label: "All time", countKey: "total_login_count" },
};

const adminRows = document.getElementById("adminRows");
const searchInput = document.getElementById("searchInput");
const refreshButton = document.getElementById("refreshButton");
const logoutButton = document.getElementById("logoutButton");
const connectionStatus = document.getElementById("connectionStatus");
const adminCount = document.getElementById("adminCount");
const latestLogin = document.getElementById("latestLogin");
const periodLoginCount = document.getElementById("periodLoginCount");
const periodSummaryLabel = document.getElementById("periodSummaryLabel");
const periodColumnHeading = document.getElementById("periodColumnHeading");
const recordCount = document.getElementById("recordCount");
const periodButtons = document.querySelectorAll(".period-button");
const historyDialog = document.getElementById("historyDialog");
const historyDescription = document.getElementById("historyDescription");
const historyRows = document.getElementById("historyRows");
const historyRecordCount = document.getElementById("historyRecordCount");
const closeHistoryButton = document.getElementById("closeHistoryButton");
const loadMoreHistoryButton = document.getElementById("loadMoreHistoryButton");

let admins = [];
let selectedPeriod = "last_30_days";
let historyAdminId = "";
let historyOffset = 0;
let isLoadingHistory = false;

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character]);
}

function formatDate(timestamp) {
  if (!timestamp) return "—";
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return "Invalid date";
  return date.toLocaleString("en-NG", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZoneName: "short",
  });
}

function getLocalPeriodStarts() {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const week = new Date(today);
  week.setDate(today.getDate() - ((today.getDay() + 6) % 7));
  const month = new Date(now.getFullYear(), now.getMonth(), 1);
  const last30Days = new Date(now);
  last30Days.setDate(last30Days.getDate() - 30);

  return {
    today: today.toISOString(),
    week: week.toISOString(),
    month: month.toISOString(),
    last_30_days: last30Days.toISOString(),
  };
}

function setConnectionStatus(message, state) {
  connectionStatus.querySelector("span:last-child").textContent = message;
  connectionStatus.classList.toggle("is-connected", state === "connected");
  connectionStatus.classList.toggle("is-error", state === "error");
}

function getPeriodCount(admin) {
  return Number(admin[PERIODS[selectedPeriod].countKey]) || 0;
}

function renderAdmins() {
  const query = searchInput.value.trim().toLocaleLowerCase();
  const filtered = admins.filter((admin) => (admin.email || "").toLocaleLowerCase().includes(query));
  const signInTotal = filtered.reduce((sum, admin) => sum + getPeriodCount(admin), 0);

  adminCount.textContent = admins.length.toLocaleString();
  periodLoginCount.textContent = signInTotal.toLocaleString();
  periodSummaryLabel.textContent = `Sign-ins · ${PERIODS[selectedPeriod].label}`;
  periodColumnHeading.textContent = `Logins · ${PERIODS[selectedPeriod].label}`;

  if (!filtered.length) {
    const message = admins.length
      ? "No admins match your search."
      : "No admin login records are available yet.";
    adminRows.innerHTML = `<tr><td class="table-state" colspan="5">${message}</td></tr>`;
  } else {
    adminRows.innerHTML = filtered.map((admin) => `
      <tr>
        <td>${escapeHTML(admin.email)}</td>
        <td><time datetime="${escapeHTML(admin.last_login)}">${escapeHTML(formatDate(admin.last_login))}</time></td>
        <td class="numeric">${getPeriodCount(admin).toLocaleString()}</td>
        <td class="numeric">${Number(admin.total_login_count).toLocaleString()}</td>
        <td><button class="history-button" type="button" data-admin-id="${escapeHTML(admin.admin_id)}" data-admin-email="${escapeHTML(admin.email)}">See logins</button></td>
      </tr>
    `).join("");
  }

  recordCount.textContent = `Showing ${filtered.length.toLocaleString()} of ${admins.length.toLocaleString()} admins`;
}

async function loadAdmins() {
  refreshButton.disabled = true;
  refreshButton.querySelector("i").classList.add("fa-spin");
  adminRows.innerHTML = `<tr><td class="table-state" colspan="5"><i class="fa-solid fa-circle-notch fa-spin" aria-hidden="true"></i> Loading admin login activity...</td></tr>`;
  setConnectionStatus("Syncing login activity", "loading");

  try {
    const periodStarts = getLocalPeriodStarts();
    const { data, error } = await db.rpc("admin_get_login_summary", {
      p_today_start: periodStarts.today,
      p_week_start: periodStarts.week,
      p_month_start: periodStarts.month,
      p_30_day_start: periodStarts.last_30_days,
    });
    if (error) throw error;

    admins = data || [];
    latestLogin.textContent = admins.length ? formatDate(admins[0].last_login) : "No logins yet";
    renderAdmins();
    setConnectionStatus("Data up to date", "connected");
  } catch (error) {
    console.error("Unable to load admin login activity:", error);
    admins = [];
    adminCount.textContent = "—";
    latestLogin.textContent = "—";
    periodLoginCount.textContent = "—";
    adminRows.innerHTML = `<tr><td class="table-state error" colspan="5">Unable to load admin login activity. ${escapeHTML(error.message || "Please try again.")}</td></tr>`;
    recordCount.textContent = "Admin login activity could not be loaded";
    setConnectionStatus("Sync failed", "error");
  } finally {
    refreshButton.disabled = false;
    refreshButton.querySelector("i").classList.remove("fa-spin");
  }
}

function renderLoginEvents(events, append) {
  if (!append && events.length === 0) {
    historyRows.innerHTML = `<tr><td class="table-state">No logins recorded for this admin in this period.</td></tr>`;
    return;
  }

  const rows = events.map((event) => `
    <tr>
      <td><time datetime="${escapeHTML(event.logged_in_at)}">${escapeHTML(formatDate(event.logged_in_at))}</time></td>
    </tr>
  `).join("");

  if (append) historyRows.insertAdjacentHTML("beforeend", rows);
  else historyRows.innerHTML = rows;
}

async function loadLoginEvents(append) {
  if (isLoadingHistory) return;

  isLoadingHistory = true;
  const offset = append ? historyOffset : 0;
  loadMoreHistoryButton.disabled = true;
  if (!append) {
    historyRows.innerHTML = `<tr><td class="table-state"><i class="fa-solid fa-circle-notch fa-spin" aria-hidden="true"></i> Loading sign-ins...</td></tr>`;
    historyRecordCount.textContent = "Loading sign-ins...";
  }

  try {
    const periodStarts = getLocalPeriodStarts();
    const { data, error } = await db.rpc("admin_list_login_events", {
      p_admin_id: historyAdminId,
      p_since: selectedPeriod === "all_time" ? null : periodStarts[selectedPeriod],
      p_limit: HISTORY_PAGE_SIZE,
      p_offset: offset,
    });
    if (error) throw error;

    const events = data || [];
    renderLoginEvents(events, append);
    historyOffset = offset + events.length;
    historyRecordCount.textContent = `Showing ${historyOffset.toLocaleString()} sign-ins`;
    loadMoreHistoryButton.hidden = events.length < HISTORY_PAGE_SIZE;
  } catch (error) {
    console.error("Unable to load admin sign-in history:", error);
    historyRows.innerHTML = `<tr><td class="table-state error">Unable to load sign-ins. ${escapeHTML(error.message || "Please try again.")}</td></tr>`;
    historyRecordCount.textContent = "Sign-in history could not be loaded";
    loadMoreHistoryButton.hidden = true;
  } finally {
    isLoadingHistory = false;
    loadMoreHistoryButton.disabled = false;
  }
}

function openLoginHistory(adminId, email) {
  historyAdminId = adminId;
  historyOffset = 0;
  historyDescription.textContent = `${email} · ${PERIODS[selectedPeriod].label}`;
  loadMoreHistoryButton.hidden = true;
  historyDialog.showModal();
  loadLoginEvents(false);
}

adminRows.addEventListener("click", (event) => {
  const button = event.target.closest(".history-button");
  if (button) openLoginHistory(button.dataset.adminId, button.dataset.adminEmail);
});

periodButtons.forEach((button) => {
  button.addEventListener("click", () => {
    selectedPeriod = button.dataset.period;
    periodButtons.forEach((periodButton) => {
      const active = periodButton === button;
      periodButton.classList.toggle("active", active);
      periodButton.setAttribute("aria-pressed", String(active));
    });
    renderAdmins();
  });
});

searchInput.addEventListener("input", renderAdmins);
refreshButton.addEventListener("click", loadAdmins);
closeHistoryButton.addEventListener("click", () => historyDialog.close());
loadMoreHistoryButton.addEventListener("click", () => loadLoginEvents(true));
historyDialog.addEventListener("click", (event) => {
  if (event.target === historyDialog) historyDialog.close();
});

logoutButton.addEventListener("click", async () => {
  logoutButton.disabled = true;
  try {
    const { error } = await db.auth.signOut();
    if (error) throw error;
    window.location.replace("admin.html");
  } catch (error) {
    console.error("Admin login monitor sign-out failed:", error);
    setConnectionStatus("Sign-out failed", "error");
  } finally {
    logoutButton.disabled = false;
  }
});

loadAdmins();
