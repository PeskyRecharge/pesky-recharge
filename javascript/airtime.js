const supabaseUrl = "https://beyykzogvaemjvecbzkf.supabase.co";
const supabaseKey = "sb_publishable_JDxS16gwlyg9SxF0T2owYg_KKZqE9Gy";
const supabaseClient = window.supabase.createClient(supabaseUrl, supabaseKey);

const form = document.getElementById("airtimeForm");
const phoneInput = document.getElementById("phone");
const phoneHint = document.getElementById("phoneHint");
const detectedNetwork = document.getElementById("detectedNetwork");
const balanceEl = document.getElementById("balance");
const messageEl = document.getElementById("message");
const buyButton = document.getElementById("buyAirtimeBtn");
const successPanel = document.getElementById("successPanel");
const successDetails = document.getElementById("successDetails");
const successOkButton = document.getElementById("successOkButton");

const airtimePrices = Object.freeze({
  100: 98,
  200: 196,
  500: 490,
  1000: 980,
  2000: 1960,
  5000: 4900,
});

const prefixNetworks = {
  MTN: ["0803", "0806", "0810", "0813", "0814", "0816", "0703", "0706", "0903", "0906", "0913", "0916"],
  GLO: ["0805", "0807", "0811", "0815", "0705", "0905", "0915"],
  AIRTEL: ["0802", "0808", "0812", "0701", "0708", "0901", "0902", "0904", "0907", "0912"],
  "9MOBILE": ["0809", "0817", "0818", "0908", "0909"],
};

let currentUser = null;
let currentBalance = 0;

function formatCurrency(value) {
  return `₦${Number(value).toLocaleString("en-NG", { minimumFractionDigits: 2 })}`;
}

function normalizePhone(value) {
  const digits = value.replace(/\D/g, "");
  return digits.startsWith("234") ? `0${digits.slice(3)}` : digits;
}

function detectNetwork(phone) {
  const prefix = phone.slice(0, 4);
  return Object.entries(prefixNetworks).find(([, prefixes]) => prefixes.includes(prefix))?.[0] || null;
}

function setLoading(isLoading) {
  buyButton.disabled = isLoading;
  buyButton.innerHTML = isLoading
    ? '<span class="spinner"></span> Processing airtime...'
    : "Buy airtime";
}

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
  const prefix = String(network || "airtime").toLowerCase();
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

function renderAirtimeReceipt({ phone, network, amount, charge, result }) {
  const faceAmountNum = Number(amount || 0);
  const chargedAmountNum = Number(result.chargedAmount ?? charge ?? faceAmountNum);
  const formattedFace = formatCurrency(faceAmountNum);
  const formattedCharged = formatCurrency(chargedAmountNum);
  const pkgName = `${network} ₦${faceAmountNum.toLocaleString("en-NG")} Airtime`;
  const timestamp = formatReceiptTimestamp();
  const providerRef = buildProviderRef(network, result);
  const transactionId = buildTransactionId(result);

  const titleEl = document.getElementById("successTitle");
  const timestampEl = document.getElementById("receiptTimestamp");
  const bannerTextEl = document.getElementById("receiptBannerText");
  const typeEl = document.getElementById("receiptType");
  const networkEl = document.getElementById("receiptNetwork");
  const phoneEl = document.getElementById("receiptPhone");
  const pkgEl = document.getElementById("receiptPackage");
  const validityEl = document.getElementById("receiptValidity");
  const faceEl = document.getElementById("receiptFaceAmount");
  const chargedEl = document.getElementById("receiptChargedAmount");
  const refEl = document.getElementById("receiptProviderRef");
  const txIdEl = document.getElementById("receiptTransactionId");

  if (titleEl) titleEl.textContent = formattedCharged;
  if (timestampEl) timestampEl.textContent = timestamp;
  if (bannerTextEl) {
    bannerTextEl.innerHTML = `Your transaction was successful! You purchased <strong>${pkgName}</strong> for <strong>${phone}</strong> at <strong>${formattedCharged}</strong>.`;
  }
  if (typeEl) typeEl.textContent = "Airtime Top-up";
  if (networkEl) networkEl.textContent = network;
  if (phoneEl) phoneEl.textContent = phone;
  if (pkgEl) pkgEl.textContent = pkgName;
  if (validityEl) validityEl.textContent = "Instant";
  if (faceEl) faceEl.textContent = formattedFace;
  if (chargedEl) chargedEl.textContent = formattedCharged;
  if (refEl) refEl.textContent = providerRef;
  if (txIdEl) txIdEl.textContent = transactionId;
}

async function loadAccount() {
  const { data: userData, error: userError } = await supabaseClient.auth.getUser();
  if (userError || !userData?.user) {
    window.location.href = "login.html";
    return;
  }
  currentUser = userData.user;

  const { data, error } = await supabaseClient
    .from("customers")
    .select("balance")
    .eq("auth_id", currentUser.id)
    .single();

  if (!error && data) {
    currentBalance = Number(data.balance || 0);
    balanceEl.textContent = formatCurrency(currentBalance);
  }
}

phoneInput.addEventListener("input", () => {
  const phone = normalizePhone(phoneInput.value);
  const network = phone.length >= 4 ? detectNetwork(phone) : null;
  const selected = document.querySelector('input[name="network"]:checked')?.value;

  phoneHint.classList.remove("error");
  if (network) {
    detectedNetwork.textContent = `${network} detected`;
    if (selected && selected !== network) {
      phoneHint.textContent = `This number appears to be ${network}.`;
      phoneHint.classList.add("error");
    } else {
      phoneHint.textContent = "Network detected from the number prefix.";
    }
  } else {
    detectedNetwork.textContent = "Waiting for number";
    phoneHint.textContent = "Enter an 11-digit Nigerian number.";
  }
});

document.querySelectorAll('input[name="network"]').forEach((input) => {
  input.addEventListener("change", () => phoneInput.dispatchEvent(new Event("input")));
});

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  messageEl.textContent = "";
  messageEl.className = "message";

  const phone = normalizePhone(phoneInput.value);
  const selectedNetwork = document.querySelector('input[name="network"]:checked')?.value;
  const amount = Number(document.querySelector('input[name="amount"]:checked')?.value);
  const charge = airtimePrices[amount];
  const detected = detectNetwork(phone);

  if (!/^0[789][01]\d{8}$/.test(phone)) {
    phoneHint.textContent = "Enter a valid 11-digit Nigerian number.";
    phoneHint.classList.add("error");
    return;
  }
  if (!selectedNetwork || !amount || !charge) {
    messageEl.textContent = "Select a network and airtime amount.";
    messageEl.classList.add("error");
    return;
  }
  if (detected && detected !== selectedNetwork) {
    messageEl.textContent = `Wrong network. This number appears to be ${detected}, not ${selectedNetwork}.`;
    messageEl.classList.add("error");
    return;
  }
  if (charge > currentBalance) {
    messageEl.className = "message error balance-message";
    messageEl.innerHTML = '<span>Insufficient balance.</span><a class="deposit-message-link" href="deposit.html">Deposit funds</a>';
    return;
  }

  setLoading(true);
  try {
    const { data: sessionData } = await supabaseClient.auth.getSession();
    const accessToken = sessionData?.session?.access_token;
    if (!accessToken) throw new Error("Your session has expired. Please log in again.");

    const response = await fetch(`${supabaseUrl}/functions/v1/airtime`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({ phone, network: selectedNetwork, amount, charge }),
    });

    const rawText = await response.text();
    let result;
    try {
      result = JSON.parse(rawText);
    } catch {
      throw new Error(`Airtime service returned HTTP ${response.status}: ${rawText}`);
    }

    if (!response.ok || !result.success) {
      throw new Error(result.message || "Airtime purchase failed.");
    }

    currentBalance = typeof result.newBalance === "number" ? result.newBalance : currentBalance - charge;
    balanceEl.textContent = formatCurrency(currentBalance);
    if (successDetails) {
      successDetails.textContent = `₦${amount.toLocaleString("en-NG")} airtime was sent successfully to ${phone}. You paid ${formatCurrency(charge)}. Your updated balance is ${formatCurrency(currentBalance)}.`;
    }

    renderAirtimeReceipt({
      phone,
      network: selectedNetwork,
      amount,
      charge,
      result,
    });

    form.classList.add("hidden");
    successPanel.classList.remove("hidden");
    speakTransactionSuccess("Transaction successful");
    form.reset();
    detectedNetwork.textContent = "Waiting for number";
    phoneHint.textContent = "Enter an 11-digit Nigerian number.";
  } catch (error) {
    console.error("Airtime purchase error:", error);
    messageEl.textContent = error.message;
    messageEl.classList.add("error");
  } finally {
    setLoading(false);
  }
});

successOkButton.addEventListener("click", () => {
  window.print();
});

loadAccount();