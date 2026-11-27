// @ts-nocheck
const SUPABASE_URL = "https://beyykzogvaemjvecbzkf.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_JDxS16gwlyg9SxF0T2owYg_KKZqE9Gy";
const WHATSAPP_FUNCTION_NAME = "whatsapp-webhook"; // Change if your Edge Function slug differs

const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
    detectSessionInUrl: false,
  },
});

const orderBox = document.getElementById("orderBox");
const verifyForm = document.getElementById("verifyForm");
const passwordInput = document.getElementById("passwordInput");
const verifyBtn = document.getElementById("verifyBtn");
const statusMsg = document.getElementById("statusMsg");
const returnWaBtn = document.getElementById("returnWaBtn");

const token = new URLSearchParams(window.location.search).get("token") || "";
let orderRow = null;

function hideWhatsAppButton() {
  if (!returnWaBtn) return;
  returnWaBtn.removeAttribute("href");
  returnWaBtn.classList.add("hidden");
}

function escapeHtml(value) {
  const div = document.createElement("div");
  div.textContent = value === undefined || value === null ? "" : String(value);
  return div.innerHTML;
}

function setStatus(text, isOk) {
  if (!statusMsg) return;
  statusMsg.textContent = text;
  statusMsg.className = `msg ${isOk ? "ok" : "err"}`;
  statusMsg.classList.remove("hidden");
}

function formatNaira(amount) {
  return `₦${Number(amount || 0).toLocaleString("en-NG", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

async function triggerEdgeFulfillment(txToken) {
  const fnUrl = `${SUPABASE_URL}/functions/v1/${WHATSAPP_FUNCTION_NAME}?action=fulfill&token=${encodeURIComponent(txToken)}`;

  const res = await fetch(fnUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      apikey: SUPABASE_ANON_KEY,
      Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
    },
    body: JSON.stringify({
      action: "fulfill",
      token: txToken,
    }),
  });

  const payload = await res.json().catch(() => null);
  return { ok: res.ok && payload?.success !== false, payload };
}

async function init() {
  hideWhatsAppButton();

  if (!token) {
    if (orderBox) orderBox.textContent = "Missing verification token.";
    setStatus("Invalid verification link. Please return to WhatsApp and request a new one.", false);
    return;
  }

  const { data, error } = await db
    .from("whatsapp_pending_verifications")
    .select("*")
    .eq("token", token)
    .maybeSingle();

  if (error || !data) {
    if (orderBox) orderBox.textContent = "Order not found.";
    setStatus("Verification link not found or expired. Please return to WhatsApp to try again.", false);
    return;
  }

  orderRow = data;

  if (orderBox) {
    orderBox.innerHTML =
      `<div class="row"><span>Order:</span><strong>${escapeHtml(data.plan_label)}</strong></div>` +
      `<div class="row"><span>Recipient:</span><strong>${escapeHtml(data.recipient_phone)}</strong></div>` +
      `<div class="row"><span>Amount:</span><strong>${escapeHtml(formatNaira(data.amount))}</strong></div>`;
  }

  if (data.status !== "pending") {
    const isSuccessState =
      data.status === "verified" ||
      data.status === "processing" ||
      data.status === "completed";
    setStatus(
      isSuccessState
        ? "Thank you for using Pesky Recharge. Return to WhatsApp to see your order result."
        : data.result_message || "Order could not be completed. Return to WhatsApp for details.",
      isSuccessState
    );
    return;
  }

  if (data.expires_at && new Date(data.expires_at).getTime() < Date.now()) {
    await db
      .from("whatsapp_pending_verifications")
      .update({ status: "expired", result_message: "Link expired." })
      .eq("id", data.id);

    setStatus("This verification link has expired. Return to WhatsApp to generate a new link.", false);
    return;
  }

  if (verifyForm) verifyForm.classList.remove("hidden");
  if (passwordInput) passwordInput.focus();
}

if (verifyForm) {
  verifyForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!orderRow) return;

    const password = passwordInput ? passwordInput.value : "";
    if (!password) {
      setStatus("Please enter your account password to continue.", false);
      return;
    }

    if (verifyBtn) verifyBtn.disabled = true;

    try {
      const { data: authData, error: authErr } = await db.auth.signInWithPassword({
        email: orderRow.email,
        password,
      });

      if (authErr || !authData?.user) {
        setStatus("Incorrect password. Please try again.", false);
        if (verifyBtn) verifyBtn.disabled = false;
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
          .update({
            status: "failed",
            result_message: "Account suspended.",
          })
          .eq("id", orderRow.id);

        verifyForm.classList.add("hidden");
        setStatus("Your account is currently suspended. Return to WhatsApp to contact support.", false);
        return;
      }

      const { error: updErr } = await db
        .from("whatsapp_pending_verifications")
        .update({
          status: "verified",
          verified_at: new Date().toISOString(),
          result_message: "Thank you for using Pesky Recharge. Return to WhatsApp to see your order result.",
        })
        .eq("id", orderRow.id)
        .eq("status", "pending");

      if (updErr) {
        setStatus("Unable to save verification right now. Please try again.", false);
        if (verifyBtn) verifyBtn.disabled = false;
        return;
      }

      verifyForm.classList.add("hidden");
      hideWhatsAppButton();
      setStatus("Thank you for using Pesky Recharge. Return to WhatsApp to see your order result.", true);

      const fulfillResult = await triggerEdgeFulfillment(orderRow.token);
      if (!fulfillResult.ok) {
        console.warn("[VerifyTx] Edge fulfillment trigger returned non-ok:", fulfillResult.payload);
      }
    } catch (err) {
      console.error("[VerifyTx] Unexpected error:", err);
      setStatus("A verification error occurred. Please try again.", false);
      if (verifyBtn) verifyBtn.disabled = false;
    }
  });
}

document.addEventListener("DOMContentLoaded", init);
