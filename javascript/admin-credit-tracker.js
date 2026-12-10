const SUPABASE_URL = "https://beyykzogvaemjvecbzkf.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_JDxS16gwlyg9SxF0T2owYg_KKZqE9Gy";
const db = window.peskyAdminClient || window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

const FETCH_BATCH_SIZE = 1000;
const transactionRows = document.getElementById("customerRows");
const searchInput = document.getElementById("searchInput");
const refreshButton = document.getElementById("refreshButton");
const logoutButton = document.getElementById("logoutButton");
const connectionStatus = document.getElementById("connectionStatus");
const totalTransactions = document.getElementById("totalTransactions");
const totalCredited = document.getElementById("totalCredited");
const uniqueCustomers = document.getElementById("uniqueCustomers");
const recordCount = document.getElementById("recordCount");

let transactions = [];
let filteredTransactions = [];

function formatCurrency(value) {
  return `₦${(Number(value) || 0).toLocaleString("en-NG", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character]);
}

function setConnectionStatus(message, state) {
  connectionStatus.querySelector("span:last-child").textContent = message;
  connectionStatus.classList.toggle("is-connected", state === "connected");
  connectionStatus.classList.toggle("is-error", state === "error");
}

async function fetchAllTransactions() {
  const rows = [];
  let start = 0;

  while (true) {
    const { data, error } = await db
      .from("admin_credit_transactions")
      .select("id, user_id, customer_name, customer_email, phone_number, amount, balance_after, credited_by, created_at")
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .range(start, start + FETCH_BATCH_SIZE - 1);

    if (error) throw error;

    rows.push(...(data || []));
    if (!data || data.length < FETCH_BATCH_SIZE) break;
    start += FETCH_BATCH_SIZE;
  }

  return rows;
}

function updateSummary() {
  const amountTotal = transactions.reduce((sum, transaction) => sum + (Number(transaction.amount) || 0), 0);
  const users = new Set(transactions.map((transaction) => transaction.user_id).filter(Boolean));

  totalTransactions.textContent = transactions.length.toLocaleString();
  totalCredited.textContent = formatCurrency(amountTotal);
  uniqueCustomers.textContent = users.size.toLocaleString();
}

function applySearch() {
  const query = searchInput.value.trim().toLocaleLowerCase();

  filteredTransactions = transactions.filter((transaction) => [
    transaction.user_id,
    transaction.customer_name,
    transaction.customer_email,
    transaction.phone_number,
    transaction.credited_by,
    transaction.amount,
  ].join(" ").toLocaleLowerCase().includes(query));

  renderTransactions();
}

function renderTransactions() {
  const total = filteredTransactions.length;

  if (!total) {
    transactionRows.innerHTML = `<tr><td class="table-state" colspan="8">No credit transactions match your search.</td></tr>`;
  } else {
    transactionRows.innerHTML = filteredTransactions.map((transaction) => {
      const date = transaction.created_at
        ? new Date(transaction.created_at).toLocaleString("en-NG", {
            day: "2-digit",
            month: "short",
            year: "numeric",
            hour: "2-digit",
            minute: "2-digit",
          })
        : "—";

      return `<tr>
        <td>${escapeHTML(date)}</td>
        <td class="user-id">${escapeHTML(transaction.user_id || "—")}</td>
        <td class="customer-name">${escapeHTML(transaction.customer_name || "Unnamed customer")}</td>
        <td class="customer-email">${escapeHTML(transaction.customer_email || "—")}</td>
        <td>${escapeHTML(transaction.phone_number || "—")}</td>
        <td class="numeric balance">${formatCurrency(transaction.amount)}</td>
        <td class="numeric">${formatCurrency(transaction.balance_after)}</td>
        <td>${escapeHTML(transaction.credited_by || "—")}</td>
      </tr>`;
    }).join("");
  }

  recordCount.textContent = `Showing ${total.toLocaleString()} of ${transactions.length.toLocaleString()} transactions`;
}

async function loadTransactions() {
  refreshButton.disabled = true;
  refreshButton.querySelector("i").classList.add("fa-spin");
  transactionRows.innerHTML = `<tr><td class="table-state" colspan="8"><i class="fa-solid fa-circle-notch fa-spin" aria-hidden="true"></i> Loading credit transactions...</td></tr>`;
  setConnectionStatus("Syncing credit history", "loading");

  try {
    transactions = await fetchAllTransactions();
    updateSummary();
    applySearch();
    setConnectionStatus("Data up to date", "connected");
  } catch (error) {
    console.error("Unable to load admin credit history:", error);
    transactionRows.innerHTML = `<tr><td class="table-state error" colspan="8">Unable to load credit history. ${escapeHTML(error.message || "Please try again.")}</td></tr>`;
    recordCount.textContent = "Credit history could not be loaded";
    setConnectionStatus("Sync failed", "error");
  } finally {
    refreshButton.disabled = false;
    refreshButton.querySelector("i").classList.remove("fa-spin");
  }
}

async function initialize() {
  try {
    const { data, error } = await db.auth.getSession();
    if (error) throw error;

    if (!data.session) {
      window.location.replace("admin.html?redirect=admin-credit-tracker.html");
      return;
    }

    const { data: isAdmin, error: adminError } = await db.rpc("is_admin");
    if (adminError) throw adminError;
    if (isAdmin !== true) {
      await db.auth.signOut();
      window.location.replace("admin.html");
      return;
    }

    await loadTransactions();
  } catch (error) {
    console.error("Unable to check administrator sign-in:", error);
    setConnectionStatus("Admin access check failed", "error");
    transactionRows.innerHTML = `<tr><td class="table-state error" colspan="8">Unable to verify admin access. Apply the admin access migration, then try again.</td></tr>`;
  }
}

searchInput.addEventListener("input", applySearch);
refreshButton.addEventListener("click", loadTransactions);
logoutButton.addEventListener("click", async () => {
  logoutButton.disabled = true;
  try {
    const { error } = await db.auth.signOut();
    if (error) throw error;
    window.location.replace("admin.html");
  } catch (error) {
    console.error("Credit history sign-out failed:", error);
    setConnectionStatus("Sign-out failed", "error");
  } finally {
    logoutButton.disabled = false;
  }
});

initialize();
