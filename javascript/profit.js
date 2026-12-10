const PROFIT_SB_URL = "https://beyykzogvaemjvecbzkf.supabase.co";
const PROFIT_SB_KEY = "sb_publishable_JDxS16gwlyg9SxF0T2owYg_KKZqE9Gy";
const HUNDRED_NAIRA_STEP = 100;
const HUNDRED_NAIRA_PROFIT = 1;

/** @type {any} */
const winRef = window;

const profitDb =
  winRef.peskyAdminClient ||
  winRef.peskyAdminProfitDb ||
  (winRef.peskyAdminProfitDb = winRef.supabase.createClient(PROFIT_SB_URL, PROFIT_SB_KEY));

/** @type {any} */
let adminUser = null;
/** @type {Array<any>} */
let cachedEntries = [];
/** @type {"overview" | "data" | "airtime" | "pin"} */
let activeView = "overview";
let activePeriod = "today";

const authGateCardEl = /** @type {HTMLElement | null} */ (
  document.getElementById("authGateCard")
);
const profitContentEl = /** @type {HTMLElement | null} */ (
  document.getElementById("profitContent")
);
const headerActionsEl = /** @type {HTMLElement | null} */ (
  document.getElementById("headerActions")
);
const profitLoginFormEl = /** @type {HTMLFormElement | null} */ (
  document.getElementById("profitLoginForm")
);
const profitEmailInputEl = /** @type {HTMLInputElement | null} */ (
  document.getElementById("profitEmailInput")
);
const profitPasswordInputEl = /** @type {HTMLInputElement | null} */ (
  document.getElementById("profitPasswordInput")
);
const authErrorMsgEl = /** @type {HTMLElement | null} */ (
  document.getElementById("authErrorMsg")
);
const profitLoginBtnEl = /** @type {HTMLButtonElement | null} */ (
  document.getElementById("profitLoginBtn")
);

const pageHeadingEl = document.getElementById("pageHeading");
const pageSubheadingEl = document.getElementById("pageSubheading");
const heroServiceLabelEl = document.getElementById("heroServiceLabel");
const periodLabelEl = document.getElementById("periodLabel");
const heroProfitEl = document.getElementById("heroProfitEl");
const heroVolumeEl = document.getElementById("heroVolumeEl");
const heroCountEl = document.getElementById("heroCountEl");
const rulePillTextEl = document.getElementById("rulePillText");
const overviewCardsEl = document.getElementById("overviewCards");
const dataCardProfitEl = document.getElementById("dataCardProfitEl");
const dataCardDetailEl = document.getElementById("dataCardDetailEl");
const airtimeCardProfitEl = document.getElementById("airtimeCardProfitEl");
const airtimeCardDetailEl = document.getElementById("airtimeCardDetailEl");
const pinCardProfitEl = document.getElementById("pinCardProfitEl");
const pinCardDetailEl = document.getElementById("pinCardDetailEl");
const logSectionTitleEl = document.getElementById("logSectionTitle");
const logCountEl = document.getElementById("logCountEl");
const profitLogListEl = document.getElementById("profitLogList");
const refreshBtn = document.getElementById("refreshBtn");
const signOutBtn = document.getElementById("signOutBtn");
const viewButtons = document.querySelectorAll("#viewNav .view-btn");
const periodButtons = document.querySelectorAll("#periodTabs .tab-btn");
const jumpCards = document.querySelectorAll("#overviewCards .stat-card");

/**
 * @param {number} providerPrice
 * @returns {number}
 */
function calcDataTierProfit(providerPrice) {
  if (!Number.isFinite(providerPrice) || providerPrice <= 0) return 0;
  if (providerPrice <= 100) return 20;
  if (providerPrice <= 200) return 56;
  if (providerPrice <= 500) return 60;
  if (providerPrice <= 1000) return 80;
  if (providerPrice <= 2000) return 120;
  return 150;
}

/**
 * @param {number} chargedAmount
 * @returns {number}
 */
function guessDataProviderCost(chargedAmount) {
  if (!Number.isFinite(chargedAmount) || chargedAmount <= 0) return 0;

  const tiers = [
    { max: 100, markup: 20 },
    { max: 200, markup: 56 },
    { max: 500, markup: 60 },
    { max: 1000, markup: 80 },
    { max: 2000, markup: 120 },
  ];

  for (const tier of tiers) {
    const cost = chargedAmount - tier.markup;
    if (cost > 0 && cost <= tier.max) {
      return cost;
    }
  }

  return Math.max(0, chargedAmount - 150);
}

/**
 * @param {number} amountValue
 * @returns {number}
 */
function calcPerHundredProfit(amountValue) {
  const value = Number(amountValue || 0);
  if (!Number.isFinite(value) || value <= 0) return 0;
  return Number(((value / HUNDRED_NAIRA_STEP) * HUNDRED_NAIRA_PROFIT).toFixed(2));
}

/**
 * @param {any} row
 */
function formatDataEntry(row) {
  const charged = Number(row.charged_amount ?? row.amount ?? 0) || 0;
  const network = String(row.network || "").toUpperCase();
  const createdAt = row.created_at || null;
  const providerCost =
    Number(row.provider_price || 0) > 0
      ? Number(row.provider_price)
      : guessDataProviderCost(charged);
  const profit = calcDataTierProfit(providerCost);

  return {
    id: String(row.id || `data_${createdAt}_${charged}`),
    service: "data",
    title: row.data_bundle || row.bundle || `${network || "Data"} Bundle`,
    subtitle: `${network}${row.phone_number ? ` • ${row.phone_number}` : ""} • Provider ~${formatCurrency(providerCost)}`,
    volume: charged,
    profit,
    pinsSold: 0,
    createdAt,
  };
}

/**
 * @param {any} row
 */
function formatAirtimeEntry(row) {
  const charged = Number(row.charged_amount ?? row.amount ?? 0) || 0;
  const faceAmount = Number(row.amount ?? charged ?? 0) || 0;
  const network = String(row.network || "").toUpperCase();
  const createdAt = row.created_at || null;
  const profit = calcPerHundredProfit(faceAmount);

  return {
    id: String(row.id || `airtime_${createdAt}_${charged}`),
    service: "airtime",
    title: `${network || "Airtime"} Top-Up (${formatCurrency(faceAmount)})`,
    subtitle: `${network}${row.phone_number ? ` • ${row.phone_number}` : ""} • ₦1 per ₦100`,
    volume: charged,
    profit,
    pinsSold: 0,
    createdAt,
  };
}

/**
 * @param {any} row
 */
function formatPinEntry(row) {
  const qty = Math.max(1, Number(row.quantity || 1) || 1);
  const denom = Number(row.denomination || 0) || 0;
  const totalCost = Number(row.total_cost || 0) || 0;
  const network = String(row.network || "").toUpperCase();
  const createdAt = row.created_at || null;
  const profit = Number((calcPerHundredProfit(denom) * qty).toFixed(2));

  return {
    id: String(row.id || `pin_${createdAt}_${totalCost}`),
    service: "pin",
    title: `${network || "Recharge"} PIN (${qty} x ${formatCurrency(denom)})`,
    subtitle: `${network} • ${qty} PIN${qty === 1 ? "" : "s"} • ₦1 per ₦100 per PIN`,
    volume: totalCost,
    profit,
    pinsSold: qty,
    createdAt,
  };
}

/**
 * @param {string | null | undefined} dateIso
 * @param {string} period
 * @returns {boolean}
 */
function matchesTimeframe(dateIso, period) {
  if (period === "all") return true;
  if (!dateIso) return false;
  const ms = new Date(dateIso).getTime();
  if (Number.isNaN(ms)) return false;

  if (period === "today") {
    const now = new Date();
    const startOfToday = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate()
    ).getTime();
    return ms >= startOfToday;
  }

  const days = period === "7d" ? 7 : 30;
  return ms >= Date.now() - days * 24 * 60 * 60 * 1000;
}

/**
 * @param {number} amount
 * @returns {string}
 */
function formatCurrency(amount) {
  return `₦${Number(amount || 0).toLocaleString("en-NG", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

/**
 * @param {unknown} raw
 * @returns {string}
 */
function escapeText(raw) {
  const amp = String.fromCharCode(38) + "amp;";
  const lt = String.fromCharCode(38) + "lt;";
  const gt = String.fromCharCode(38) + "gt;";
  const quot = String.fromCharCode(38) + "quot;";
  const apos = String.fromCharCode(38) + "#39;";

  return String(raw ?? "").replace(/[&<>"']/g, function (ch) {
    if (ch === "&") return amp;
    if (ch === "<") return lt;
    if (ch === ">") return gt;
    if (ch === '"') return quot;
    return apos;
  });
}

function setAuthError(message) {
  if (!authErrorMsgEl) return;
  if (!message) {
    authErrorMsgEl.textContent = "";
    authErrorMsgEl.hidden = true;
    return;
  }
  authErrorMsgEl.textContent = message;
  authErrorMsgEl.hidden = false;
}

function showAuthGate() {
  if (authGateCardEl) authGateCardEl.hidden = false;
  if (profitContentEl) profitContentEl.hidden = true;
  if (headerActionsEl) headerActionsEl.hidden = true;
}

function showProfitDashboard() {
  if (authGateCardEl) authGateCardEl.hidden = true;
  if (profitContentEl) profitContentEl.hidden = false;
  if (headerActionsEl) headerActionsEl.hidden = false;
}

async function loadAllCustomersProfitEntries() {
  const [txRes, pinRes] = await Promise.all([
    profitDb
      .from("purchase_transactions")
      .select("*")
      .order("created_at", { ascending: false }),
    profitDb
      .from("pin_purchases")
      .select("*")
      .order("created_at", { ascending: false }),
  ]);

  if (txRes.error) {
    console.error("purchase_transactions error:", txRes.error);
  }
  if (pinRes.error) {
    console.error("pin_purchases error:", pinRes.error);
  }

  /** @type {Array<any>} */
  const combined = [];

  for (const row of txRes.data || []) {
    const status = String(row.status || "completed").toLowerCase();
    if (status !== "completed" && status !== "success" && status !== "successful") {
      continue;
    }
    const kind = String(row.purchase_type || row.type || "").toLowerCase();
    if (kind.includes("data")) {
      combined.push(formatDataEntry(row));
    } else if (kind.includes("airtime")) {
      combined.push(formatAirtimeEntry(row));
    }
  }

  for (const row of pinRes.data || []) {
    combined.push(formatPinEntry(row));
  }

  return combined.sort((a, b) => {
    const tA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
    const tB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
    return tB - tA;
  });
}

/**
 * @param {string} period
 */
function getPeriodTitle(period) {
  /** @type {Record<string, string>} */
  const map = {
    today: "Today",
    "7d": "Last 7 Days",
    "30d": "Last 30 Days",
    all: "All Time",
  };
  return map[period] || "Today";
}

document.addEventListener("DOMContentLoaded", async () => {
  bindEvents();
  try {
    const { data: sessionData, error: sessionError } = await profitDb.auth.getSession();
    if (sessionError) throw sessionError;
    if (!sessionData.session) {
      showAuthGate();
      return;
    }

    const { data: isAdmin, error: adminError } = await profitDb.rpc("is_admin");
    if (adminError) throw adminError;
    if (isAdmin !== true) {
      await profitDb.auth.signOut();
      showAuthGate();
      setAuthError("You are not an admin.");
      return;
    }

    adminUser = sessionData.session.user;
    showProfitDashboard();
    await refreshProfitData();
  } catch (error) {
    console.error("Unable to verify profit page admin access:", error);
    showAuthGate();
    setAuthError("Unable to verify admin access. Apply the admin access migration and try again.");
  }
});

async function refreshProfitData() {
  if (!adminUser) return;
  if (profitLogListEl) {
    profitLogListEl.innerHTML = `<div class="empty-state">Calculating profit across all customers...</div>`;
  }
  cachedEntries = await loadAllCustomersProfitEntries();
  renderActiveSection();
}

function renderActiveSection() {
  if (periodLabelEl) {
    periodLabelEl.textContent = getPeriodTitle(activePeriod);
  }

  const periodRows = cachedEntries.filter((e) =>
    matchesTimeframe(e.createdAt, activePeriod)
  );

  let dataProfit = 0;
  let dataVolume = 0;
  let dataOrders = 0;

  let airtimeProfit = 0;
  let airtimeVolume = 0;
  let airtimeOrders = 0;

  let pinProfit = 0;
  let pinVolume = 0;
  let pinUnits = 0;

  for (const row of periodRows) {
    if (row.service === "data") {
      dataProfit += row.profit;
      dataVolume += row.volume;
      dataOrders += 1;
    } else if (row.service === "airtime") {
      airtimeProfit += row.profit;
      airtimeVolume += row.volume;
      airtimeOrders += 1;
    } else if (row.service === "pin") {
      pinProfit += row.profit;
      pinVolume += row.volume;
      pinUnits += row.pinsSold || 1;
    }
  }

  if (dataCardProfitEl) dataCardProfitEl.textContent = formatCurrency(dataProfit);
  if (dataCardDetailEl) {
    dataCardDetailEl.textContent = `${dataOrders} data order${dataOrders === 1 ? "" : "s"} →`;
  }

  if (airtimeCardProfitEl) airtimeCardProfitEl.textContent = formatCurrency(airtimeProfit);
  if (airtimeCardDetailEl) {
    airtimeCardDetailEl.textContent = `${airtimeOrders} order${airtimeOrders === 1 ? "" : "s"} (₦1 / ₦100) →`;
  }

  if (pinCardProfitEl) pinCardProfitEl.textContent = formatCurrency(pinProfit);
  if (pinCardDetailEl) {
    pinCardDetailEl.textContent = `${pinUnits} PIN${pinUnits === 1 ? "" : "s"} (₦1 / ₦100) →`;
  }

  const sectionConfig = {
    overview: {
      heading: "Admin Profit Overview",
      subheading: "All customers • Data markup + ₦1 per ₦100 airtime & PINs",
      heroLabel: "Total Admin Profit",
      profit: dataProfit + airtimeProfit + pinProfit,
      volume: dataVolume + airtimeVolume + pinVolume,
      count: String(periodRows.length),
      rule: "Data tiers + ₦1 / ₦100 airtime & PINs",
      logTitle: "All Customer Profit Entries",
      showCards: true,
      rows: periodRows,
    },
    data: {
      heading: "Data Profit",
      subheading: "Tiered markup profit from all data purchases",
      heroLabel: "Data Profit",
      profit: dataProfit,
      volume: dataVolume,
      count: String(dataOrders),
      rule: "Tiers: ₦20 / ₦56 / ₦60 / ₦80 / ₦120 / ₦150",
      logTitle: "Data Profit History",
      showCards: false,
      rows: periodRows.filter((r) => r.service === "data"),
    },
    airtime: {
      heading: "Airtime Profit",
      subheading: "₦1 profit for every ₦100 airtime value",
      heroLabel: "Airtime Profit",
      profit: airtimeProfit,
      volume: airtimeVolume,
      count: String(airtimeOrders),
      rule: "Rate: ₦1 per ₦100",
      logTitle: "Airtime Profit History",
      showCards: false,
      rows: periodRows.filter((r) => r.service === "airtime"),
    },
    pin: {
      heading: "Recharge PIN Profit",
      subheading: "₦1 profit per ₦100 denomination for each PIN",
      heroLabel: "Recharge PIN Profit",
      profit: pinProfit,
      volume: pinVolume,
      count: String(pinUnits),
      rule: "Rate: ₦1 per ₦100 / PIN",
      logTitle: "Recharge PIN Profit History",
      showCards: false,
      rows: periodRows.filter((r) => r.service === "pin"),
    },
  };

  const cfg = sectionConfig[activeView] || sectionConfig.overview;

  if (pageHeadingEl) pageHeadingEl.textContent = cfg.heading;
  if (pageSubheadingEl) pageSubheadingEl.textContent = cfg.subheading;
  if (heroServiceLabelEl) heroServiceLabelEl.textContent = cfg.heroLabel;
  if (heroProfitEl) heroProfitEl.textContent = formatCurrency(cfg.profit);
  if (heroVolumeEl) heroVolumeEl.textContent = formatCurrency(cfg.volume);
  if (heroCountEl) heroCountEl.textContent = cfg.count;
  if (rulePillTextEl) rulePillTextEl.textContent = cfg.rule;
  if (logSectionTitleEl) logSectionTitleEl.textContent = cfg.logTitle;
  if (overviewCardsEl) {
    overviewCardsEl.style.display = cfg.showCards ? "grid" : "none";
  }

  if (logCountEl) logCountEl.textContent = String(cfg.rows.length);
  if (!profitLogListEl) return;

  if (cfg.rows.length === 0) {
    profitLogListEl.innerHTML = `<div class="empty-state">No profit entries for this period.</div>`;
    return;
  }

  profitLogListEl.innerHTML = cfg.rows
    .map((entry) => {
      const dateStr = entry.createdAt
        ? new Date(entry.createdAt).toLocaleString("en-NG")
        : "";
      return `
        <div class="log-row">
          <div>
            <div class="log-main-title">${escapeText(entry.title)}</div>
            <div class="log-sub">${escapeText(entry.subtitle)}${dateStr ? ` • ${escapeText(dateStr)}` : ""}</div>
          </div>
          <div class="log-amounts">
            <div class="log-profit">+${formatCurrency(entry.profit)}</div>
            <div class="log-volume">Volume: ${formatCurrency(entry.volume)}</div>
          </div>
        </div>
      `;
    })
    .join("");
}

function setActiveView(nextView) {
  activeView = nextView;
  viewButtons.forEach((btn) => {
    const v = btn.getAttribute("data-view");
    btn.classList.toggle("active", v === activeView);
  });
  renderActiveSection();
}

function bindEvents() {
  if (profitLoginFormEl) {
    profitLoginFormEl.addEventListener("submit", async (e) => {
      e.preventDefault();
      setAuthError("");

      const email = profitEmailInputEl ? profitEmailInputEl.value.trim() : "";
      const password = profitPasswordInputEl ? profitPasswordInputEl.value : "";

      if (!email || !password) {
        setAuthError("Please enter both your email and password.");
        return;
      }

      if (profitLoginBtnEl) profitLoginBtnEl.disabled = true;

      try {
        const { data, error } = await profitDb.auth.signInWithPassword({
          email,
          password,
        });

        if (error || !data || !data.user) {
          setAuthError(error?.message || "Invalid email or password.");
          return;
        }

        const { data: isAdmin, error: adminError } = await profitDb.rpc("is_admin");
        if (adminError) throw adminError;
        if (isAdmin !== true) {
          await profitDb.auth.signOut();
          setAuthError("You are not an admin.");
          return;
        }

        adminUser = data.user;
        if (profitPasswordInputEl) profitPasswordInputEl.value = "";
        showProfitDashboard();
        await refreshProfitData();
      } catch (err) {
        console.error("Supabase admin sign-in error:", err);
        setAuthError("Could not sign in right now. Please try again.");
      } finally {
        if (profitLoginBtnEl) profitLoginBtnEl.disabled = false;
      }
    });
  }

  if (signOutBtn) {
    signOutBtn.addEventListener("click", async () => {
      await profitDb.auth.signOut();
      adminUser = null;
      cachedEntries = [];
      showAuthGate();
    });
  }

  viewButtons.forEach((btn) => {
    btn.addEventListener("click", (e) => {
      const target = /** @type {HTMLElement} */ (e.currentTarget);
      const next = /** @type {"overview" | "data" | "airtime" | "pin"} */ (
        target.getAttribute("data-view") || "overview"
      );
      setActiveView(next);
    });
  });

  jumpCards.forEach((card) => {
    card.addEventListener("click", (e) => {
      const target = /** @type {HTMLElement} */ (e.currentTarget);
      const next = /** @type {"overview" | "data" | "airtime" | "pin"} */ (
        target.getAttribute("data-jump") || "overview"
      );
      setActiveView(next);
    });
  });

  periodButtons.forEach((btn) => {
    btn.addEventListener("click", (e) => {
      periodButtons.forEach((b) => b.classList.remove("active"));
      const target = /** @type {HTMLElement} */ (e.currentTarget);
      target.classList.add("active");
      activePeriod = target.getAttribute("data-period") || "today";
      renderActiveSection();
    });
  });

  if (refreshBtn) {
    refreshBtn.addEventListener("click", async () => {
      if (!adminUser) {
        showAuthGate();
        return;
      }
      await refreshProfitData();
    });
  }
}