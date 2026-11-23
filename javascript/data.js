const supabaseUrl = "https://beyykzogvaemjvecbzkf.supabase.co";
const supabaseKey = "sb_publishable_JDxS16gwlyg9SxF0T2owYg_KKZqE9Gy";
const supabaseClient = window.supabase.createClient(supabaseUrl, supabaseKey);

const form = document.getElementById("dataForm");
const phoneInput = document.getElementById("phone");
const phoneHint = document.getElementById("phoneHint");
const detectedNetwork = document.getElementById("detectedNetwork");
const balanceEl = document.getElementById("balance");
const bundleGrid = document.getElementById("bundleGrid");
const planCount = document.getElementById("planCount");
const planSearch = document.getElementById("planSearch");
const messageEl = document.getElementById("message");
const buyButton = document.getElementById("buyDataBtn");
const successPanel = document.getElementById("successPanel");
const successDetails = document.getElementById("successDetails");
const successOkButton = document.getElementById("successOkButton");
const categoryTabs = [...document.querySelectorAll(".category-tab")];

const prefixNetworks = {
  MTN: ["0803", "0806", "0810", "0813", "0814", "0816", "0703", "0706", "0903", "0906", "0913", "0916"],
  GLO: ["0805", "0807", "0811", "0815", "0705", "0905", "0915"],
  AIRTEL: ["0802", "0808", "0812", "0701", "0708", "0901", "0902", "0904", "0907", "0912"],
  "9MOBILE": ["0809", "0817", "0818", "0908", "0909"],
};

let currentBalance = 0;
let currentPlans = [];
let visiblePlans = [];
let currentNetwork = null;
let selectedCategory = "hot";

function formatCurrency(value) {
  return `₦${Number(value).toLocaleString("en-NG", { minimumFractionDigits: 2 })}`;
}

function normalizePhone(value) {
  const digits = value.replace(/\D/g, "");
  if (digits.startsWith("234")) {
    const nationalNumber = digits.slice(3);
    return nationalNumber.startsWith("0")
      ? nationalNumber
      : `0${nationalNumber}`;
  }
  return /^[789][01]\d{8}$/.test(digits) ? `0${digits}` : digits;
}

function detectNetwork(phone) {
  const prefix = phone.slice(0, 4);
  return Object.entries(prefixNetworks)
    .find(([, prefixes]) => prefixes.includes(prefix))?.[0] || null;
}

function setMessage(text, isError = false) {
  messageEl.textContent = text;
  messageEl.className = isError ? "message error" : "message";
}

function setLoading(isLoading) {
  buyButton.disabled = isLoading;
  buyButton.innerHTML = isLoading
    ? '<span class="spinner"></span> Processing data...'
    : "Buy data";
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
  const prefix = String(network || "data").toLowerCase();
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

function renderReceiptView({ phone, network, plan, result }) {
  const packageName = String(result.bundle || plan.name || "Data Bundle").trim();
  const validity = String(result.validity || plan.validity || plan.data_type || "Standard").trim();
  const faceAmountNum = Number(plan.price ?? result.chargedAmount ?? 0);
  const chargedAmountNum = Number(result.chargedAmount ?? plan.price ?? 0);

  const formattedFace = formatCurrency(faceAmountNum);
  const formattedCharged = formatCurrency(chargedAmountNum);
  const timestamp = formatReceiptTimestamp();
  const providerRef = buildProviderRef(network, result);
  const transactionId = buildTransactionId(result);

  const amountEl = document.getElementById("receiptAmount");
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

  if (amountEl) amountEl.textContent = formattedCharged;
  if (timestampEl) timestampEl.textContent = timestamp;
  if (bannerTextEl) {
    bannerTextEl.innerHTML = `Your transaction was successful! You purchased <strong>${network} ${packageName}</strong> for <strong>${phone}</strong> at <strong>${formattedCharged}</strong>.`;
  }
  if (typeEl) typeEl.textContent = "Data Purchase";
  if (networkEl) networkEl.textContent = network;
  if (phoneEl) phoneEl.textContent = phone;
  if (pkgEl) pkgEl.textContent = packageName;
  if (validityEl) validityEl.textContent = validity;
  if (faceEl) faceEl.textContent = formattedFace;
  if (chargedEl) chargedEl.textContent = formattedCharged;
  if (refEl) refEl.textContent = providerRef;
  if (txIdEl) txIdEl.textContent = transactionId;
}

function planSizeInMb(plan) {
  const name = String(plan.name || "").toLowerCase();
  const gbMatch = name.match(/(\d+(?:\.\d+)?)\s*(?:gb|gig)\b/);
  const mbMatch = name.match(/(\d+(?:\.\d+)?)\s*mb\b/);

  if (gbMatch) return Number(gbMatch[1]) * 1024;
  if (mbMatch) return Number(mbMatch[1]);
  return Number.POSITIVE_INFINITY;
}

function planGroup(plan) {
  const text = `${plan.name || ""} ${plan.data_type || ""}`.toLowerCase();
  return text.includes("awoof") ? 1 : 0;
}

function isHiddenPlan(plan, network) {
  if (network === "GLO") return false;
  if (network !== "AIRTEL") return false;

  const text = `${plan.name || ""} ${plan.data_type || ""} ${plan.validity || ""}`.toLowerCase();
  return Math.abs(planSizeInMb(plan) - 1.5 * 1024) <= 16 &&
    hasDuration(text, 1, "day") &&
    /\bsme\b/.test(text) &&
    Number(plan.price) === 495;
}

function hasDuration(text, count, unit) {
  const units = unit === "day" ? "days?" : "months?";
  return new RegExp(`\\b${count}\\s*${units}\\b`).test(text);
}

function isSocialOrSpecialPlan(text) {
  return /\b(social|whatsapp|whats\s*app|facebook|instagram|tiktok|youtube|telegram|twitter|threads|snapchat|messenger|glotv|my-?g|hours?)\b/.test(text);
}

function planCategory(plan) {
  const text = `${plan.name || ""} ${plan.data_type || ""} ${plan.validity || ""}`.toLowerCase();
  if (/\b(tv|dstv|gotv|startimes|showmax)\b/.test(text) && !/\b(whatsapp|facebook|tiktok|youtube|instagram|twitter|threads|snapchat|telegram)\b/.test(text)) return "tv";
  if (/\b(social|whatsapp|whats\s*app|facebook|instagram|tiktok|youtube|telegram|twitter|threads|snapchat|messenger|glotv|my-?g)\b/.test(text)) return "social";
  if (/\b(unlimited|uncapped)\b/.test(text)) return "unlimited";
  if (planSizeInMb(plan) >= 100 * 1024) return "mega";
  if (/\b(weekend|saturday|sunday)\b/.test(text)) return "weekend";
  if (hasDuration(text, 30, "day") || /\b\d+\s*months?\b/.test(text)) return "monthly";
  if (hasDuration(text, 7, "day") || /\b\d+\s*weeks?\b/.test(text)) return "weekly";
  if (hasDuration(text, 1, "day") || /\b24\s*hours?\b/.test(text)) return "daily";
  return null;
}

function featuredPlanRank(plan, network) {
  const text = String(plan.name || "").toLowerCase();
  const type = String(plan.data_type || "").toLowerCase();
  const validity = `${text} ${String(plan.validity || "").toLowerCase()} ${type}`;
  const size = planSizeInMb(plan);
  const isGifting = /gift/.test(validity);
  const isAwoof = /awoof/.test(validity);
  const isSme = /\bsme\b/.test(validity);
  const isSize = (mb) => Math.abs(size - mb) <= 20;
  const isGb = (gb) => isSize(gb * 1024);

  if (network === "GLO") {
    if (isSocialOrSpecialPlan(validity)) return Number.POSITIVE_INFINITY;

    // 1. Glo 2.5GB - 1 days
    if (isGb(2.5) && hasDuration(validity, 1, "day")) return 0;
    // 2. Glo 1GB - 1 days
    if (isGb(1) && hasDuration(validity, 1, "day")) return 1;
    // 3. Glo 2.5GB - 2 days
    if (isGb(2.5) && hasDuration(validity, 2, "day")) return 2;
    // 4. Glo 1.5GB - 1 days
    if (isGb(1.5) && hasDuration(validity, 1, "day")) return 3;
    // 5. Glo 350 MB
    if (isSize(350)) return 4;
    // 6. Glo 500mb - 1 days
    if (isSize(500) && hasDuration(validity, 1, "day")) return 5;
    // 7. Glo 875 MB - 2 days
    if (isSize(875) && hasDuration(validity, 2, "day")) return 6;
    // 8. Glo 3.55GB incl. 2GB Night - 2 days
    if ((isGb(3.55) || /3\.55\s*gb/.test(text)) && hasDuration(validity, 2, "day")) return 7;
    // 9. Glo 6GB - 1 days
    if (isGb(6) && hasDuration(validity, 1, "day")) return 8;
    // 10. Glo 10GB - 7 days
    if (isGb(10) && (hasDuration(validity, 7, "day") || /\bweekly\b/.test(validity))) return 9;
    return Number.POSITIVE_INFINITY;
  }

  if (network === "MTN") {
    if (isGb(2) && hasDuration(validity, 1, "day") && isGifting) return 0;
    if (isGb(2) && hasDuration(validity, 7, "day") && isSme) return 1;
    if (isGb(2) && hasDuration(validity, 2, "day") && isGifting) return 2;
    if (isGb(2) && hasDuration(validity, 30, "day") && isSme) return 3;
    if (isGb(2.5) && hasDuration(validity, 1, "day") && isAwoof) return 4;
    return Number.POSITIVE_INFINITY;
  }

  if (network === "AIRTEL") {
    if (isGb(1.5) && hasDuration(validity, 1, "day") && isSme) return 0;
    if (isGb(1) && hasDuration(validity, 7, "day")) return 1;
    if (isGb(3) && hasDuration(validity, 2, "day") && isSme) return 2;
    if (isGb(9) && hasDuration(validity, 7, "day") && isSme) return 3;
    return Number.POSITIVE_INFINITY;
  }

  if (isGb(3) && hasDuration(validity, 1, "day") && isGifting) return 0;
  if (isGb(2.5) && hasDuration(validity, 2, "day") && isAwoof) return 1;
  if (isGb(9) && hasDuration(validity, 7, "day") && isGifting) return 2;
  if (isGb(10) && hasDuration(validity, 7, "day") && isAwoof) return 3;
  if (isSize(875) && hasDuration(validity, 2, "day") && isGifting) return 4;
  if (isGb(1) && hasDuration(validity, 1, "day") && isGifting) return 5;
  return Number.POSITIVE_INFINITY;
}

function displayPlanRank(plan, network) {
  const featuredRank = featuredPlanRank(plan, network);
  if (Number.isFinite(featuredRank)) return featuredRank;
  return 100 + planGroup(plan);
}

function deduplicatePlans(plans) {
  const seen = new Set();
  return plans.filter((plan) => {
    const key = [
      String(plan.name || "").trim().toLowerCase().replace(/\s+/g, " "),
      Number(plan.price || 0).toFixed(2),
      String(plan.validity || "").trim().toLowerCase(),
      String(plan.data_type || "").trim().toLowerCase(),
    ].join("|");
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function renderPlans(plans = currentPlans, network = currentNetwork) {
  const filteredSorted = plans
    .filter((plan) => !isHiddenPlan(plan, network))
    .filter((plan) => String(plan.data_type || "").toLowerCase() !== "corporate")
    .sort((left, right) => {
      if (selectedCategory === "hot") {
        const displayDifference = displayPlanRank(left, network) - displayPlanRank(right, network);
        if (displayDifference !== 0) return displayDifference;
      }
      const sizeDifference = planSizeInMb(left) - planSizeInMb(right);
      if (sizeDifference !== 0) return sizeDifference;
      const priceDifference = Number(left.price || 0) - Number(right.price || 0);
      if (priceDifference !== 0) return priceDifference;
      return String(left.name || "").localeCompare(String(right.name || ""));
    });

  currentPlans = deduplicatePlans(filteredSorted);

  const query = planSearch.value.trim().toLowerCase();
  let categorizedPlans;

  if (selectedCategory === "hot") {
    const hotCandidates = currentPlans.filter((plan) => Number.isFinite(featuredPlanRank(plan, network)));
    if (network === "GLO") {
      // Keep only 1 plan per Hot slot so duplicate sizes/variants do not repeat
      const seenSlots = new Set();
      categorizedPlans = hotCandidates.filter((plan) => {
        const slot = featuredPlanRank(plan, network);
        if (seenSlots.has(slot)) return false;
        seenSlots.add(slot);
        return true;
      });
    } else {
      categorizedPlans = hotCandidates;
    }
  } else {
    categorizedPlans = currentPlans.filter((plan) => planCategory(plan) === selectedCategory);
  }

  visiblePlans = categorizedPlans.filter((plan) => {
    const text = `${plan.name} ${plan.validity || ""} ${plan.data_type || ""}`.toLowerCase();
    return !query || text.includes(query);
  });
  planCount.textContent = `${visiblePlans.length} plans`;

  if (!currentPlans.length) {
    bundleGrid.innerHTML = '<p class="field-hint">No data plans are available for this network.</p>';
    return;
  }

  if (!visiblePlans.length) {
    bundleGrid.innerHTML = `<p class="field-hint">${query ? "No plans match your search in this category." : "No plans are available in this category for this network."}</p>`;
    return;
  }

  bundleGrid.innerHTML = visiblePlans.map((plan, index) => `
    <label class="bundle-option">
      <input type="radio" name="bundle" value="${plan.data_plan}" ${index === 0 ? "checked" : ""}>
      <span>
        <strong class="bundle-value">${plan.name}</strong>
        <small class="bundle-price">${formatCurrency(plan.price)}${plan.validity ? ` · ${plan.validity}` : ""}</small>
        ${plan.data_type ? `<small class="bundle-type">${plan.data_type}</small>` : ""}
      </span>
    </label>`).join("");
}

async function loadPlans(network) {
  currentNetwork = network;
  if (!network) {
    currentPlans = [];
    visiblePlans = [];
    planCount.textContent = "";
    bundleGrid.innerHTML = `
      <div class="plans-empty" role="status">
        <span class="plans-empty-icon" aria-hidden="true">📱</span>
        <strong>Enter a phone number</strong>
        <small>Available data plans will appear here.</small>
      </div>`;
    return;
  }

  bundleGrid.innerHTML = `
    <div class="plans-loading" role="status" aria-live="polite">
      <span class="plans-loading-spinner" aria-hidden="true"></span>
      <span>
        <strong>Loading available plans</strong>
        <small>Checking the latest bundles for ${network}</small>
      </span>
    </div>`;

  try {
    const { data: sessionData } = await supabaseClient.auth.getSession();
    const accessToken = sessionData?.session?.access_token;
    if (!accessToken) throw new Error("Your session has expired. Please log in again.");

    const response = await fetch(`${supabaseUrl}/functions/v1/data`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({ action: "plans", network }),
    });

    const result = await response.json();
    if (!response.ok || !result.success) {
      if (result.providerResponse) {
        console.error("IA-Café plans response:", result.providerResponse);
      }
      const available = Array.isArray(result.availablePlans)
        ? ` Available plans: ${result.availablePlans.map((plan) => plan.name || plan).join(", ")}`
        : "";
      throw new Error(`${result.message || "Unable to load data plans."}${available}`);
    }

    renderPlans(result.plans || [], network);
  } catch (error) {
    currentPlans = [];
    bundleGrid.innerHTML = "";
    const errorText = document.createElement("p");
    errorText.className = "field-hint error";
    errorText.textContent = error.message || "Unable to load plans.";
    bundleGrid.appendChild(errorText);
    console.error("Data plans error:", error);
  }
}

function updateNetworkState() {
  const phone = normalizePhone(phoneInput.value);
  const network = phone.length >= 4 ? detectNetwork(phone) : null;
  const selected = document.querySelector('input[name="network"]:checked')?.value;

  phoneHint.classList.remove("error");

  if (!network) {
    detectedNetwork.textContent = "Waiting for number";
    phoneHint.textContent = "Enter 10 digits after +234, or an 11-digit local number.";
    loadPlans(null);
    return;
  }

  selectedCategory = "hot";
  updateCategoryTabs();
  detectedNetwork.textContent = `${network} detected`;

  if (selected && selected !== network) {
    phoneHint.textContent = `This number appears to be ${network}.`;
    phoneHint.classList.add("error");
    return;
  }

  const networkInput = document.querySelector(`input[name="network"][value="${network}"]`);
  if (networkInput) networkInput.checked = true;

  phoneHint.textContent = "Network detected from the number prefix.";
  loadPlans(network);
}

function updateCategoryTabs() {
  categoryTabs.forEach((tab) => {
    const isSelected = tab.dataset.category === selectedCategory;
    tab.setAttribute("aria-pressed", String(isSelected));
  });
}

async function loadAccount() {
  const { data: userData, error: userError } = await supabaseClient.auth.getUser();

  if (userError || !userData?.user) {
    window.location.href = "login.html";
    return;
  }

  const { data, error } = await supabaseClient
    .from("customers")
    .select("balance")
    .eq("auth_id", userData.user.id)
    .single();

  if (!error && data) {
    currentBalance = Number(data.balance || 0);
    balanceEl.textContent = formatCurrency(currentBalance);
  }
}

phoneInput.addEventListener("input", updateNetworkState);

document.querySelectorAll('input[name="network"]').forEach((input) => {
  input.addEventListener("change", () => {
    const network = input.value;
    selectedCategory = "hot";
    updateCategoryTabs();
    detectedNetwork.textContent = `${network} selected`;
    loadPlans(network);
  });
});

categoryTabs.forEach((tab) => {
  tab.addEventListener("click", () => {
    selectedCategory = tab.dataset.category;
    updateCategoryTabs();
    renderPlans();
  });
});

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  setMessage("");

  const phone = normalizePhone(phoneInput.value);
  const selectedNetwork = document.querySelector('input[name="network"]:checked')?.value;
  const selectedPlanId = Number(document.querySelector('input[name="bundle"]:checked')?.value);
  const selectedPlan = currentPlans.find((plan) => plan.data_plan === selectedPlanId);
  const detected = detectNetwork(phone);

  if (!/^0[789][01]\d{8}$/.test(phone)) {
    phoneHint.textContent = "Enter a valid Nigerian phone number.";
    phoneHint.classList.add("error");
    return;
  }

  if (!selectedNetwork || !selectedPlan) {
    setMessage("Select a network and data plan.", true);
    return;
  }

  if (detected && detected !== selectedNetwork) {
    setMessage(`Wrong network. This number appears to be ${detected}, not ${selectedNetwork}.`, true);
    return;
  }

  if (selectedPlan.price > currentBalance) {
    setInsufficientBalance();
    return;
  }

  setLoading(true);

  try {
    const { data: sessionData } = await supabaseClient.auth.getSession();
    const accessToken = sessionData?.session?.access_token;
    if (!accessToken) throw new Error("Your session has expired. Please log in again.");

    const response = await fetch(`${supabaseUrl}/functions/v1/data`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({
        phone,
        network: selectedNetwork,
        data_plan: selectedPlan.data_plan,
      }),
    });

    const result = await response.json();

    if (!response.ok || !result.success) {
      if (result.providerResponse) console.error("IA-Café response:", result.providerResponse);
      throw new Error(result.message || "Data purchase failed.");
    }

    currentBalance = Number(result.newBalance);
    balanceEl.textContent = formatCurrency(currentBalance);
    if (successDetails) {
      successDetails.textContent = `${result.bundle || selectedPlan.name} was sent successfully to ${phone}. You paid ${formatCurrency(result.chargedAmount)}. Your updated balance is ${formatCurrency(currentBalance)}.`;
    }

    renderReceiptView({
      phone,
      network: selectedNetwork,
      plan: selectedPlan,
      result,
    });

    form.classList.add("hidden");
    successPanel.classList.remove("hidden");
    speakTransactionSuccess("Transaction successful");
  } catch (error) {
    console.error("Data purchase error:", error);
    setMessage(error.message || "Data purchase failed.", true);
  } finally {
    setLoading(false);
  }
});

successOkButton.addEventListener("click", () => {
  window.print();
});

bundleGrid.innerHTML = `
  <div class="plans-empty" role="status">
    <span class="plans-empty-icon" aria-hidden="true">📱</span>
    <strong>Enter a phone number</strong>
    <small>Available data plans will appear here.</small>
  </div>`;
planSearch.addEventListener("input", () => renderPlans(currentPlans));
updateCategoryTabs();
loadAccount();

function setInsufficientBalance() {
  messageEl.className = "message error balance-message";
  messageEl.innerHTML = '<span>Insufficient balance.</span><a class="deposit-message-link" href="deposit.html">Deposit funds</a>';
}