// Supabase setup
const supabaseUrl = "https://beyykzogvaemjvecbzkf.supabase.co";
const supabaseKey = "sb_publishable_JDxS16gwlyg9SxF0T2owYg_KKZqE9Gy";
const supabaseClient = window.peskyAdminClient || supabase.createClient(supabaseUrl, supabaseKey);

const loginForm = document.getElementById("loginForm");
const loginStatus = document.getElementById("loginStatus");
const loginSection = document.getElementById("loginSection");
const creditPanel = document.getElementById("creditPanel");

const lookupForm = document.getElementById("lookupForm");
const userDetails = document.getElementById("userDetails");
const detailName = document.getElementById("detailName");
const detailEmail = document.getElementById("detailEmail");
const detailBalance = document.getElementById("detailBalance");
const creditSection = document.getElementById("creditSection");
const creditForm = document.getElementById("creditForm");
const statusMessage = document.getElementById("statusMessage");

let currentUserId = null;

// Handle login
loginForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const email = document.getElementById("emailInput").value.trim();
  const password = document.getElementById("passwordInput").value;

  loginStatus.textContent = "Signing in...";
  loginStatus.style.color = "#555";

  try {
    const { data, error } = await supabaseClient.auth.signInWithPassword({
      email,
      password
    });

    if (error) throw error;

    const { data: isAdmin, error: adminError } = await supabaseClient.rpc("is_admin");
    if (adminError) throw adminError;
    if (isAdmin !== true) {
      await supabaseClient.auth.signOut();
      throw new Error("You are not an admin.");
    }

    loginStatus.textContent = "Login successful!";
    loginStatus.style.color = "#0d6b57";

    const redirect = new URLSearchParams(window.location.search).get("redirect");
    if (redirect === "admin-credit-tracker.html") {
      window.location.replace(redirect);
      return;
    }

    loginSection.hidden = true;
    creditPanel.hidden = false;
  } catch (error) {
    console.error("Admin credit sign-in failed:", error);
    loginStatus.textContent = `Login failed: ${error.message || "Unable to verify admin access."}`;
    loginStatus.style.color = "red";
  }
});

// Lookup user by 7-character user_id
lookupForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  
  // Clear previous state
  statusMessage.textContent = "";
  userDetails.hidden = true;
  creditSection.hidden = true;
  currentUserId = null;

  const userId = document.getElementById("userIdInput").value.trim().toUpperCase();

  if (!userId) {
    statusMessage.textContent = "Please enter a valid User ID.";
    statusMessage.style.color = "red";
    return;
  }

  // Use .maybeSingle() to prevent 406 errors when user isn't found
  const { data, error } = await supabaseClient
    .from("customers")
    .select("surname, other_name, email, balance")
    .eq("user_id", userId)
    .maybeSingle();

  if (error) {
    statusMessage.textContent = "Lookup error: " + error.message;
    statusMessage.style.color = "red";
    console.error("Lookup Error:", error);
    return;
  }

  if (!data) {
    statusMessage.textContent = `No customer found with User ID: ${userId}`;
    statusMessage.style.color = "red";
    return;
  }

  // Store matched User ID and render user info
  currentUserId = userId;
  detailName.textContent = `${data.surname || ''} ${data.other_name || ''}`;
  detailEmail.textContent = data.email || "N/A";
  detailBalance.textContent = parseFloat(data.balance || 0).toFixed(2);

  userDetails.hidden = false;
  creditSection.hidden = false;
});

// Send credit and update balance in customers table
creditForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const amountInput = document.getElementById("amountInput");
  const amount = parseFloat(amountInput.value);

  if (!currentUserId) {
    statusMessage.textContent = "Please look up a valid user first.";
    statusMessage.style.color = "red";
    return;
  }

  if (!Number.isFinite(amount) || amount <= 0) {
    statusMessage.textContent = "Please enter a valid amount greater than 0.";
    statusMessage.style.color = "red";
    return;
  }

  const submitButton = creditForm.querySelector('button[type="submit"]');
  submitButton.disabled = true;
  statusMessage.textContent = "Processing transaction...";
  statusMessage.style.color = "#555";

  try {
    const { data, error } = await supabaseClient.rpc("admin_credit_customer", {
      p_user_id: currentUserId,
      p_amount: amount,
    });

    async function restoreAdminCreditSession() {
      try {
        const { data, error } = await supabaseClient.auth.getSession();
        if (error) throw error;

        if (data.session) {
          const { data: isAdmin, error: adminError } = await supabaseClient.rpc("is_admin");
          if (adminError) throw adminError;
          if (isAdmin !== true) {
            await supabaseClient.auth.signOut();
            loginStatus.textContent = "You are not an admin.";
            loginStatus.style.color = "red";
            return;
          }

          loginSection.hidden = true;
          creditPanel.hidden = false;
        }
      } catch (error) {
        console.error("Unable to restore admin credit session:", error);
        loginStatus.textContent = `Unable to verify admin access: ${error.message || "Please try again."}`;
        loginStatus.style.color = "red";
      }
    }

    restoreAdminCreditSession();

    if (error) throw error;
    if (!data || typeof data.balance_after === "undefined") {
      throw new Error("Credit was not confirmed by the server.");
    }

    const newBalance = Number(data.balance_after);
    detailBalance.textContent = newBalance.toFixed(2);
    statusMessage.textContent = `Successfully credited ₦${amount.toFixed(2)}. New balance: ₦${newBalance.toFixed(2)}`;
    statusMessage.style.color = "#0d6b57";
    amountInput.value = "";
  } catch (error) {
    console.error("Credit transaction failed:", error);
    statusMessage.textContent = `Credit failed: ${error.message || "Unable to complete transaction."}`;
    statusMessage.style.color = "red";
  } finally {
    submitButton.disabled = false;
  }
});