// @ts-nocheck
const SUPABASE_URL = "https://beyykzogvaemjvecbzkf.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_JDxS16gwlyg9SxF0T2owYg_KKZqE9Gy";
const DEFAULT_WHATSAPP_NUMBER = "2348139391740"; // Fallback WhatsApp number (digits only, no +)
const AUTO_RETURN_DELAY_MS = 1500;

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
let autoReturnTimer = null;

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

function resolveWhatsAppTargetUrl(row, prefillText) {
  const rowBotDigits = String(
    row?.bot_number || row?.meta?.bot_number || ""
  ).replace(/\D/g, "");
  const fallbackDigits = String(DEFAULT_WHATSAPP_NUMBER || "").replace(/\D/g, "");
  const targetDigits = rowBotDigits || fallbackDigits;

  const shortRef = row?.token ? ` [Ref: ${String(row.token).slice(0, 8)}]` : "";
  const message = `${prefillText}${shortRef}`;

  if (targetDigits) {
    return `https://wa.me/${targetDigits}?text=${encodeURIComponent(message)}`;
  }

  return `whatsapp://send?text=${encodeURIComponent(message)}`;
}

function showWhatsAppButton(prefillText, row = orderRow, autoRedirect = false) {
  if (!returnWaBtn) return;

  if (autoReturnTimer) {
    clearTimeout(autoReturnTimer);
    autoReturnTimer = null;
  }

  const targetUrl = resolveWhatsAppTargetUrl(row, prefillText);
  returnWaBtn.href = targetUrl;
  returnWaBtn.classList.remove("hidden");

  if (autoRedirect) {
    autoReturnTimer = setTimeout(() => {
      window.location.href = targetUrl;
    }, AUTO_RETURN_DELAY_MS);
  }
}

function formatNaira(amount) {
  return `₦${Number(amount || 0).toLocaleString("en-NG", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

async function init() {
  if (!token) {
    if (orderBox) orderBox.textContent = "Missing verification token.";
    setStatus("Invalid verification link. Go back to WhatsApp and try again.", false);
    showWhatsAppButton("Hi", null, false);
    return;
  }

  const { data, error } = await db
    .from("whatsapp_pending_verifications")
    .select("*")
    .eq("token", token)
    .maybeSingle();

  if (error || !data) {
    if (orderBox) orderBox.textContent = "Order not found.";
    setStatus("Verification link not found or expired.", false);
    showWhatsAppButton("Check my last order", null, false);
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
    const isSuccessState = data.status === "verified" || data.status === "completed";
    setStatus(
      data.result_message || `Order status: ${data.status}`,
      isSuccessState
    );
    showWhatsAppButton("Status", orderRow, false);
    return;
  }

  if (data.expires_at && new Date(data.expires_at).getTime() < Date.now()) {
    await db
      .from("whatsapp_pending_verifications")
      .update({ status: "expired", result_message: "Link expired." })
      .eq("id", data.id);

    setStatus("This link expired. Return to WhatsApp to generate a new one.", false);
    showWhatsAppButton("Buy Data", orderRow, false);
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
      setStatus("Please enter your account password.", false);
      return;
    }

    if (verifyBtn) verifyBtn.disabled = true;

    try {
      const { data: authData, error: authErr } = await db.auth.signInWithPassword({
        email: orderRow.email,
        password,
      });

      if (authErr || !authData?.user) {
        setStatus("Wrong password. Please try again.", false);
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
        setStatus("Your account is suspended. Contact support.", false);
        showWhatsAppButton("Support", orderRow, false);
        return;
      }

      const { error: updErr } = await db
        .from("whatsapp_pending_verifications")
        .update({
          status: "verified",
          verified_at: new Date().toISOString(),
          result_message: "Verified in browser. Returning to WhatsApp...",
        })
        .eq("id", orderRow.id)
        .eq("status", "pending");

      if (updErr) {
        setStatus("Could not save verification. Try again.", false);
        if (verifyBtn) verifyBtn.disabled = false;
        return;
      }

      verifyForm.classList.add("hidden");
      setStatus("Verified! Returning to WhatsApp automatically...", true);
      showWhatsAppButton("Verified", orderRow, true);
    } catch (err) {
      console.error("[VerifyTx] Unexpected error:", err);
      setStatus("Verification error. Please try again.", false);
      if (verifyBtn) verifyBtn.disabled = false;
    }
  });
}

document.addEventListener("DOMContentLoaded", init);