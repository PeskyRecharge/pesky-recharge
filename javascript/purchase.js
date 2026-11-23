// Supabase setup
const supabaseUrl = "https://beyykzogvaemjvecbzkf.supabase.co";
const supabaseKey = "sb_publishable_JDxS16gwlyg9SxF0T2owYg_KKZqE9Gy";
const supabaseClient = window.supabase.createClient(supabaseUrl, supabaseKey);

// DOM elements
const balanceEl = document.getElementById("balance");
const purchaseForm = document.getElementById("purchaseForm");
const purchaseBtn = document.getElementById("purchaseBtn");
const messageEl = document.getElementById("message");
const depositRedirect = document.getElementById("depositRedirect");
const successPanel = document.getElementById("successPanel");
const successOkButton = document.getElementById("successOkButton");

const discountedPrices = Object.freeze({
  100: 98.50,
  200: 197.00,
  500: 492.50,
  1000: 985.00
});

const formatCurrency = (amount) => `₦${Number(amount).toLocaleString("en-NG", { minimumFractionDigits: 2 })}`;

document.querySelectorAll("#denomination option").forEach((option) => {
  const denomination = Number(option.value);
  const unitPrice = discountedPrices[denomination];
  if (unitPrice) {
    option.textContent = `${formatCurrency(denomination)} PIN - pay ${formatCurrency(unitPrice)}`;
  }
});

function speakTransactionSuccess(phrase = "Transaction successful") {
  try {
    if (!("speechSynthesis" in window) || typeof SpeechSynthesisUtterance === "undefined") {
      return;
    }

    window.speechSynthesis.cancel();

    const utterance = new SpeechSynthesisUtterance(phrase);
    utterance.lang = "en-NG";
    utterance.rate = 0.98;
    utterance.pitch = 1.04;
    utterance.volume = 1;

    const voices = window.speechSynthesis.getVoices() || [];
    const preferredVoice =
      voices.find((v) => /en-NG|en-GB|en-US/i.test(v.lang) && /natural|neural|google|samantha|aria|zira|daniel/i.test(v.name)) ||
      voices.find((v) => /^en/i.test(v.lang)) ||
      null;

    if (preferredVoice) {
      utterance.voice = preferredVoice;
      utterance.lang = preferredVoice.lang;
    }

    window.speechSynthesis.speak(utterance);
  } catch (speechError) {
    console.warn("Voice announcement skipped:", speechError);
  }
}

if ("speechSynthesis" in window) {
  window.speechSynthesis.getVoices();
  window.speechSynthesis.onvoiceschanged = () => {
    window.speechSynthesis.getVoices();
  };
}

function formatReceiptTimestamp(date = new Date()) {
  const pad = (n) => String(n).padStart(2, "0");
  const month = pad(date.getMonth() + 1);
  const day = pad(date.getDate());
  const year = date.getFullYear();
  let hours = date.getHours();
  const minutes = pad(date.getMinutes());
  const seconds = pad(date.getSeconds());
  const ampm = hours >= 12 ? "PM" : "AM";
  hours = hours % 12 || 12;
  return `${month}/${day}/${year}, ${pad(hours)}:${minutes}:${seconds} ${ampm}`;
}

function buildProviderRef(network, result = {}) {
  if (result.providerRef || result.provider_ref || result.reference) {
    return String(result.providerRef || result.provider_ref || result.reference);
  }
  const prefix = String(network || "pin").toLowerCase();
  const suffix = Math.floor(100 + Math.random() * 900);
  return `pr_${prefix}_${Date.now()}_${suffix}`;
}

function buildTransactionId(result = {}) {
  if (result.transactionId || result.transaction_id || result.id) {
    return String(result.transactionId || result.transaction_id || result.id);
  }
  if (window.crypto && typeof window.crypto.randomUUID === "function") {
    return window.crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function renderPinReceipt({ network, denomination, quantity, unitPrice, originalTotal, discountAmount, totalCost, result }) {
  const formattedDenom = formatCurrency(denomination);
  const formattedFace = formatCurrency(originalTotal);
  const formattedCharged = formatCurrency(totalCost);
  const pkgName = `${network} ₦${Number(denomination).toLocaleString("en-NG")} PIN × ${quantity}`;
  const timestamp = formatReceiptTimestamp();
  const providerRef = buildProviderRef(network, result);
  const transactionId = buildTransactionId(result);

  const amountEl = document.getElementById("receiptAmount");
  const timestampEl = document.getElementById("receiptTimestamp");
  const bannerTextEl = document.getElementById("receiptBannerText");
  const typeEl = document.getElementById("receiptType");
  const networkEl = document.getElementById("receiptNetwork");
  const denomEl = document.getElementById("receiptDenomination");
  const qtyEl = document.getElementById("receiptQuantity");
  const pkgEl = document.getElementById("receiptPackage");
  const faceEl = document.getElementById("receiptFaceAmount");
  const chargedEl = document.getElementById("receiptChargedAmount");
  const refEl = document.getElementById("receiptProviderRef");
  const txIdEl = document.getElementById("receiptTransactionId");

  if (amountEl) amountEl.textContent = formattedCharged;
  if (timestampEl) timestampEl.textContent = timestamp;
  if (bannerTextEl) {
    bannerTextEl.innerHTML = `Transaction successful! Click the button below to see your PINs. Bought <strong>${quantity} PIN(s)</strong> of <strong>${network} ${formattedDenom}</strong> at <strong>${formatCurrency(unitPrice)}</strong> each (Discount: <strong>${formatCurrency(discountAmount)}</strong>).`;
  }
  if (typeEl) typeEl.textContent = "Recharge Card PINs";
  if (networkEl) networkEl.textContent = network;
  if (denomEl) denomEl.textContent = formattedDenom;
  if (qtyEl) qtyEl.textContent = `${quantity} PIN${quantity === 1 ? "" : "s"}`;
  if (pkgEl) pkgEl.textContent = pkgName;
  if (faceEl) faceEl.textContent = formattedFace;
  if (chargedEl) chargedEl.textContent = formattedCharged;
  if (refEl) refEl.textContent = providerRef;
  if (txIdEl) txIdEl.textContent = transactionId;

  const pinsWrap = document.getElementById("receiptPinsWrap");
  const pinsList = document.getElementById("receiptPinsList");
  const rawPins = Array.isArray(result.pins) ? result.pins : [];
  if (pinsWrap && pinsList && rawPins.length) {
    pinsList.innerHTML = rawPins
      .map((p) => {
        const pinCode = typeof p === "string" ? p : (p?.pin || p?.code || p?.voucher || "");
        return pinCode ? `<code class="receipt-pin-code">${pinCode}</code>` : "";
      })
      .join("");
    if (pinsList.innerHTML.trim()) {
      pinsWrap.classList.remove("hidden");
    }
  }

  if (successPanel && !document.getElementById("receiptHistoryActions")) {
    const actionsDiv = document.createElement("div");
    actionsDiv.id = "receiptHistoryActions";
    actionsDiv.style.marginTop = "12px";
    actionsDiv.style.textAlign = "center";
    actionsDiv.innerHTML = `<button id="historyButton" type="button" class="btn-history">Go to Purchase History</button>`;

    if (successOkButton && successOkButton.parentNode) {
      successOkButton.parentNode.insertBefore(actionsDiv, successOkButton);
    } else {
      successPanel.appendChild(actionsDiv);
    }

    document.getElementById("historyButton")?.addEventListener("click", () => {
      window.location.href = "purchase-report.html";
    });
  }
}

// Load balance
async function loadPurchaseData() {
  try {
    const { data: userData, error: userError } = await supabaseClient.auth.getUser();
    if (userError || !userData?.user) {
      alert("You must be logged in.");
      window.location.href = "login.html";
      return;
    }

    const { data, error } = await supabaseClient
      .from("customers")
      .select("balance")
      .eq("auth_id", userData.user.id)
      .single();

    if (error) {
      console.error("Customer load error:", error.message, error.details);
      return;
    }

    if (data) {
      balanceEl.textContent = `₦${Number(data.balance || 0).toFixed(2)}`;
    }
  } catch (err) {
    console.error("Unexpected error loading purchase data:", err);
  }
}

// Handle purchase
purchaseForm.addEventListener("submit", async (e) => {
  e.preventDefault();

  messageEl.innerHTML = "";
  messageEl.className = "";
  depositRedirect.classList.add("hidden");

  const network = document.getElementById("network").value;
  const denomination = parseInt(document.getElementById("denomination").value, 10);
  const quantity = parseInt(document.getElementById("quantity").value, 10);

  if (!network || !denomination || !quantity) {
    messageEl.textContent = "Please fill all fields.";
    messageEl.className = "error";
    return;
  }

  const unitPrice = discountedPrices[denomination];
  if (typeof unitPrice === "undefined") {
    messageEl.textContent = "Please select a valid PIN value.";
    messageEl.className = "error";
    return;
  }

  const originalTotal = denomination * quantity;
  const totalCost = Number((unitPrice * quantity).toFixed(2));
  const discountAmount = Number((originalTotal - totalCost).toFixed(2));
  const currentBalance = parseFloat(balanceEl.textContent.replace(/[₦,]/g, "")) || 0;

  if (totalCost > currentBalance) {
    messageEl.textContent = "Insufficient balance.";
    messageEl.className = "error";
    depositRedirect.classList.remove("hidden");
    return;
  }

  // Get user + session for token
  const { data: userData } = await supabaseClient.auth.getUser();
  const { data: sessionData } = await supabaseClient.auth.getSession();
  const accessToken = sessionData?.session?.access_token;

  if (!accessToken) {
    messageEl.textContent = "You are not authenticated. Please log in again.";
    messageEl.className = "error";
    return;
  }

  purchaseBtn.disabled = true;
  purchaseBtn.classList.add("loading");
  purchaseBtn.innerHTML = '<span class="spinner" aria-hidden="true"></span> Processing purchase...';

  try {
    // Call Edge Function
    const res = await fetch(`${supabaseUrl}/functions/v1/pins`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${accessToken}`
      },
      body: JSON.stringify({
        userId: userData.user.id,
        userEmail: userData.user.email,
        network,
        denomination,
        quantity
      }),
    });

    const result = await res.json();

    if (result.success) {
      if (typeof notificationsEnabled === "function" && notificationsEnabled(userData.user.id, "activity")) {
        showAccountNotification("Purchase successful", { body: `${quantity} PIN(s) purchased for ${formatCurrency(totalCost)}.` });
      }
      purchaseForm.classList.add("hidden");
      document.querySelector(".balance-box")?.classList.add("hidden");

      renderPinReceipt({
        network,
        denomination,
        quantity,
        unitPrice,
        originalTotal,
        discountAmount,
        totalCost,
        result,
      });

      if (successPanel) {
        successPanel.classList.remove("hidden");
      } else {
        messageEl.className = "success";
        messageEl.innerHTML = `
          <p>Transaction successful! Click the button below to see your PINs.</p>
          <p>You bought ${quantity} PIN(s) at ${formatCurrency(unitPrice)} each.</p>
          <p>Original amount: ${formatCurrency(originalTotal)} | Discount: ${formatCurrency(discountAmount)} | Amount charged: <strong>${formatCurrency(totalCost)}</strong></p>
          <button id="historyButton" class="btn-history">Go to Purchase History</button>
        `;
        document.getElementById("historyButton")?.addEventListener("click", () => {
          window.location.href = "purchase-report.html";
        });
      }

      speakTransactionSuccess("Transaction successful");

      // Update balance
      if (typeof result.newBalance !== "undefined") {
        balanceEl.textContent = `₦${Number(result.newBalance).toFixed(2)}`;
      } else {
        await loadPurchaseData();
      }

      // Record transaction
      const newTx = {
        type: "deduct",
        amount: totalCost,
        date: new Date().toISOString()
      };

      const { data: custData, error: custError } = await supabaseClient
        .from("customers")
        .select("transactions")
        .eq("auth_id", userData.user.id)
        .single();

      if (!custError) {
        const existingTxs = custData?.transactions || [];
        const updatedTxs = [...existingTxs, newTx];

        await supabaseClient
          .from("customers")
          .update({ transactions: updatedTxs })
          .eq("auth_id", userData.user.id);
      }
    } else {
      messageEl.textContent = `Purchase failed: ${result.message}`;
      messageEl.className = "error";
    }
  } catch (err) {
    console.error("Error calling pins function:", err);
    messageEl.textContent = "Purchase failed: Server error.";
    messageEl.className = "error";
  } finally {
    purchaseBtn.disabled = false;
    purchaseBtn.classList.remove("loading");
    purchaseBtn.textContent = "Purchase PINs";
  }
});

// Initialize
loadPurchaseData();

// Auto-refresh balance
setInterval(loadPurchaseData, 10000);