// @ts-nocheck
const SUPABASE_URL = "https://beyykzogvaemjvecbzkf.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_JDxS16gwlyg9SxF0T2owYg_KKZqE9Gy";
const WHATSAPP_NUMBER = "2348139391740"; // Replace with your WhatsApp bot/support number (digits only)

const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
});

const orderBox = document.getElementById("orderBox");
const verifyForm = document.getElementById("verifyForm");
const passwordInput = document.getElementById("passwordInput");
const verifyBtn = document.getElementById("verifyBtn");
const statusMsg = document.getElementById("statusMsg");
const returnWaBtn = document.getElementById("returnWaBtn");

const token = new URLSearchParams(window.location.search).get("token") || "";
let orderRow = null;

function setStatus(text, isOk) {
  statusMsg.textContent = text;
  statusMsg.className = `msg ${isOk ? "ok" : "err"}`;
  statusMsg.classList.remove("hidden");
}

function showWhatsAppButton(prefillText) {
  returnWaBtn.href = `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(prefillText)}`;
  returnWaBtn.classList.remove("hidden");
}

async function init() {
  if (!token) {
    orderBox.textContent = "Missing verification token.";
    setStatus("Invalid verification link. Go back to WhatsApp and try again.", false);
    showWhatsAppButton("Hi");
    return;
  }

  const { data, error } = await db
    .from("whatsapp_pending_verifications")
    .select("*")
    .eq("token", token)
    .maybeSingle();

  if (error || !data) {
    orderBox.textContent = "Order not found.";
    setStatus("Verification link not found or expired.", false);
    showWhatsAppButton("Check my last order");
    return;
  }

  orderRow = data;
  orderBox.innerHTML = `
    <div class="row"><span>Order:</span><strong>${data.plan_label}</strong></div>
    <div class="row"><span>Recipient:</span><strong>${data.recipient_phone}</strong></div>
    <div class="row"><span>Amount:</span><strong>₦${Number(data.amount || 0).toLocaleString()}</strong></div>
  `;

  if (data.status !== "pending") {
    setStatus(data.result_message || `Order status: ${data.status}`, data.status === "verified" || data.status === "completed");
    showWhatsAppButton("Status");
    return;
  }

  if (new Date(data.expires_at).getTime() < Date.now()) {
    await db
      .from("whatsapp_pending_verifications")
      .update({ status: "expired", result_message: "Link expired." })
      .eq("id", data.id);
    setStatus("This link expired. Return to WhatsApp to generate a new one.", false);
    showWhatsAppButton("Buy Data");
    return;
  }

  verifyForm.classList.remove("hidden");
  passwordInput.focus();
}

verifyForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!orderRow) return;

  verifyBtn.disabled = true;
  const password = passwordInput.value;

  const { data: authData, error: authErr } = await db.auth.signInWithPassword({
    email: orderRow.email,
    password,
  });

  if (authErr || !authData?.user) {
    setStatus("Wrong password. Please try again.", false);
    verifyBtn.disabled = false;
    return;
  }

  const { data: customer } = await db
    .from("customers")
    .select("status, is_suspended")
    .eq("email", orderRow.email)
    .maybeSingle();

  if (customer?.status === "suspended" || customer?.is_suspended === true) {
    await db
      .from("whatsapp_pending_verifications")
      .update({ status: "failed", result_message: "Account suspended." })
      .eq("id", orderRow.id);
    verifyForm.classList.add("hidden");
    setStatus("Your account is suspended. Contact support.", false);
    showWhatsAppButton("Support");
    return;
  }

  const { error: updErr } = await db
    .from("whatsapp_pending_verifications")
    .update({
      status: "verified",
      verified_at: new Date().toISOString(),
      result_message: "Verified in browser. Return to WhatsApp to receive your result.",
    })
    .eq("id", orderRow.id)
    .eq("status", "pending");

  if (updErr) {
    setStatus("Could not save verification. Try again.", false);
    verifyBtn.disabled = false;
    return;
  }

  verifyForm.classList.add("hidden");
  setStatus("Verified! Tap 'Return to WhatsApp' below to see your order result.", true);
  showWhatsAppButton("Verified");
});

document.addEventListener("DOMContentLoaded", init);