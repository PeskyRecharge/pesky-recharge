import React, { useEffect, useMemo, useRef, useState } from "react";
import { getSupabaseClient } from "../supabaseClient.js";
import { loadScript } from "../loadScript.js";

const supabaseUrl = "https://beyykzogvaemjvecbzkf.supabase.co";
const paystackPublicKey = "pk_live_c9ee73e26b910173a36d5aac458801a53f667f26";

const getSupabase = getSupabaseClient;

function navigate(path) {
  if (typeof window.navigateTo === "function") window.navigateTo(path);
  else window.location.assign(new URL(path, window.location.href).href);
}

function money(value) {
  return `₦${Number(value || 0).toLocaleString("en-NG", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function getTransactionId(result = {}) {
  if (result.transactionId || result.transaction_id || result.id) return String(result.transactionId || result.transaction_id || result.id);
  if (window.crypto?.randomUUID) return window.crypto.randomUUID();
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = Math.random() * 16 | 0;
    return (c === "x" ? r : (r & 3) | 8).toString(16);
  });
}

function getProviderRef(network, result = {}, type = "service") {
  const ref = result.providerRef || result.provider_ref || result.reference;
  return ref ? String(ref) : `pr_${String(network || type).toLowerCase()}_${Date.now()}_${Math.floor(100 + Math.random() * 900)}`;
}

function timestamp(date = new Date()) {
  return date.toLocaleString("en-US", {
    month: "2-digit", day: "2-digit", year: "numeric",
    hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: true,
  });
}

function announceSuccess() {
  try {
    if (!("speechSynthesis" in window) || typeof SpeechSynthesisUtterance === "undefined") return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance("Transaction successful");
    utterance.lang = "en-NG";
    utterance.rate = 0.98;
    utterance.pitch = 1.04;
    utterance.volume = 1;
    const voices = window.speechSynthesis.getVoices() || [];
    const voice = voices.find((v) => /en-NG|en-GB|en-US/i.test(v.lang) && /natural|neural|google|samantha|aria|zira|daniel/i.test(v.name))
      || voices.find((v) => /^en/i.test(v.lang));
    if (voice) {
      utterance.voice = voice;
      utterance.lang = voice.lang;
    }
    window.speechSynthesis.speak(utterance);
  } catch (error) {
    console.warn("Voice announcement skipped:", error);
  }
}

function ReceiptRow({ label, children }) {
  return <div className="receipt-row"><span>{label}</span><strong>{children}</strong></div>;
}

function useCopyFeedback() {
  const [copied, setCopied] = useState(false);
  const copy = async (value) => {
    try {
      await navigator.clipboard.writeText(String(value));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch (error) {
      console.warn("Unable to copy value:", error);
    }
  };
  return [copied, copy];
}

export function DepositPage() {
  const [balance, setBalance] = useState(0);
  const [user, setUser] = useState(null);
  const [showAmount, setShowAmount] = useState(false);
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [success, setSuccess] = useState(null);
  const clientRef = useRef(null);

  useEffect(() => {
    let active = true;
    let authSubscription;
    (async () => {
      try {
        const client = await getSupabase();
        if (!active) return;
        clientRef.current = client;
        const { data, error } = await client.auth.getSession();
        if (error || !data?.session?.user) {
          navigate("login.html");
          return;
        }
        setUser(data.session.user);
        const refresh = async () => {
          const response = await client.from("customers").select("balance").eq("auth_id", data.session.user.id).single();
          if (!active) return;
          if (response.error) {
            console.error("Balance error:", response.error);
            setBalance(0);
          } else setBalance(Number(response.data?.balance || 0));
        };
        await refresh();
        const listener = client.auth.onAuthStateChange((event) => {
          if (event === "SIGNED_OUT") navigate("login.html");
        });
        authSubscription = listener.data?.subscription;
      } catch (error) {
        console.error("Deposit initialization error:", error);
        if (active) setErrorMessage("Unable to load your wallet. Please refresh and try again.");
      }
    })();
    return () => {
      active = false;
      authSubscription?.unsubscribe();
    };
  }, []);

  async function submitDeposit(event) {
    event.preventDefault();
    setErrorMessage("");
    if (!user) {
      setErrorMessage("Your login session is not ready. Please refresh the page.");
      return;
    }
    const value = Number(amount);
    if (!Number.isFinite(value) || value < 100) {
      setErrorMessage("Minimum deposit is ₦100");
      return;
    }
    setBusy(true);
    try {
      await loadScript("https://js.paystack.co/v2/inline.js");
      if (typeof window.PaystackPop === "undefined") throw new Error("Paystack library was not loaded.");
      const paystack = new window.PaystackPop();
      paystack.newTransaction({
        key: paystackPublicKey,
        email: user.email,
        amount: Math.round(value * 100),
        currency: "NGN",
        metadata: { userId: user.id },
        onSuccess: async (transaction) => {
          try {
            const reference = transaction?.reference;
            if (!reference) throw new Error("Paystack did not return a payment reference.");
            const response = await fetch(`${supabaseUrl}/functions/v1/verify-payment`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ reference, userId: user.id, amount: value }),
            });
            if (!response.ok) throw new Error(`Verification server returned ${response.status}`);
            const result = await response.json();
            if (!result?.success) throw new Error(result?.message || "Payment verification failed.");
            const { data } = await clientRef.current.from("customers").select("balance").eq("auth_id", user.id).single();
            setBalance(Number(data?.balance || 0));
            setSuccess({ amount: value, reference });
          } catch (error) {
            console.error("Deposit verification error:", error);
            setErrorMessage("Payment was completed, but we could not verify it. Please contact support.");
            setBusy(false);
          }
        },
        onCancel: () => setBusy(false),
        onError: (error) => {
          setErrorMessage(error?.message || "Unable to start payment.");
          setBusy(false);
        },
      });
    } catch (error) {
      console.error("Paystack error:", error);
      setErrorMessage(error?.message || "Unable to start payment.");
      setBusy(false);
    }
  }

  const closeSuccess = () => {
    setSuccess(null);
    navigate("dashboard.html");
  };

  return (
    <>
      <div className="container">
        <section className="balance-section">
          <h2>My Balance (NGN)</h2>
          <p id="balance">{money(balance)}</p>
          {!showAmount && <button id="depositBtn" className="btn" type="button" onClick={() => setShowAmount(true)}>Deposit</button>}
          {showAmount && <form id="amountSection" onSubmit={submitDeposit}>
            <p className="message">How much do you want to deposit?</p>
            <input type="number" id="depositAmount" placeholder="Enter amount" min="100" step="1" value={amount} onChange={(event) => setAmount(event.target.value)} />
            <button id="confirmDepositBtn" className="btn" type="submit" disabled={busy}>{busy ? "Starting payment..." : "Confirm Deposit"}</button>
            {errorMessage && <p className="message error" role="alert">{errorMessage}</p>}
          </form>}
        </section>
        <section className="deposit-guide" aria-labelledby="depositGuideTitle">
          <header className="guide-header">
            <span className="guide-eyebrow">PAYSTACK PAYMENT GUIDE</span>
            <h1 id="depositGuideTitle">How to Deposit</h1>
            <p>Follow these steps to add funds to your PESKY RECHARGE wallet.</p>
          </header>
          <ol className="deposit-steps">
            <li>Click <strong>Deposit</strong> to open the amount form.</li>
            <li>Enter the amount you want to add to your wallet.</li>
            <li>Click <strong>Confirm Deposit</strong> to continue to Paystack.</li>
            <li>Choose a payment option shown by Paystack, such as bank transfer, card, or USSD.</li>
            <li>For bank transfer, copy the account number displayed in the Paystack checkout.</li>
            <li>Verify the account number and transfer the exact amount you entered.</li>
            <li>Complete the payment. For card or USSD, follow the instructions shown by Paystack.</li>
            <li>Return to PESKY RECHARGE and click <strong>I have sent the money</strong> if that option appears.</li>
            <li>Paystack will verify the payment and credit your wallet. Allow a short time for your balance to update.</li>
          </ol>
          <p className="transfer-note">Only send money to the account details displayed in your active Paystack checkout. Card and USSD payments do not require a bank transfer.</p>
          <div className="deposit-support">
            <div><h2>Need help with your deposit?</h2><p>Thank you for using PESKY RECHARGE. If you have an issue during the process, contact customer care.</p></div>
            <div className="support-contacts">
              <a href="mailto:peskyrecharge001@gmail.com"><span>Email</span><strong>peskyrecharge001@gmail.com</strong></a>
              <a href="https://wa.me/2348117831285" target="_blank" rel="noopener noreferrer"><span>WhatsApp</span><strong>08117831285</strong></a>
            </div>
          </div>
          <p className="deposit-copyright">© 2026 PESKY RECHARGE</p>
        </section>
      </div>
      <CommunityLinks />
      {success && <div id="depositSuccessModal" className="deposit-modal" role="dialog" aria-modal="true" aria-labelledby="depositSuccessTitle">
        <div className="deposit-modal-overlay" onClick={closeSuccess}></div>
        <div className="deposit-success-card">
          <button id="closeDepositModal" className="modal-close" aria-label="Close" onClick={closeSuccess}>×</button>
          <div className="success-icon"><svg viewBox="0 0 52 52" aria-hidden="true"><circle cx="26" cy="26" r="25"></circle><path d="M14 27l8 8 16-18"></path></svg></div>
          <div className="success-content">
            <span className="success-label">PAYMENT SUCCESSFUL</span>
            <h2 id="depositSuccessTitle">Deposit Successful</h2>
            <p className="success-message">Your wallet has been credited successfully.</p>
            <div className="deposit-amount-box"><span>Amount Deposited</span><strong>{money(success.amount)}</strong></div>
            <div className="deposit-reference"><span>Transaction Reference</span><strong>{success.reference || "---"}</strong></div>
            <button id="successDoneBtn" className="success-done-btn" onClick={closeSuccess}>Done</button>
          </div>
        </div>
      </div>}
    </>
  );
}

function CommunityLinks() {
  return <section className="community-card-dark">
    <div className="community-header-dark"><span className="community-badge-dark pulse-badge">UPDATES</span><h3>Join Pesky Recharge Hub</h3></div>
    <div className="community-actions-dark">
      <a href="https://chat.whatsapp.com/C3d5q4oXNQPJPXrjsGLvTb" target="_blank" rel="noopener noreferrer" className="comm-btn-dark wa-group shake-sway"><span className="comm-icon">💬</span><span className="comm-text">WhatsApp Group</span></a>
      <a href="https://whatsapp.com/channel/0029VbDOdI6KgsO0SrYYSR3q" target="_blank" rel="noopener noreferrer" className="comm-btn-dark wa-channel shake-pulse"><span className="comm-icon">📢</span><span className="comm-text">Official Channel</span></a>
    </div>
    <div className="social-row-dark"><span className="social-label-dark">Follow Us:</span><div className="social-pills-dark">
      <a href="https://facebook.com/peskyrecharge" target="_blank" rel="noopener noreferrer" className="soc-pill-dark fb shake-tilt"><span className="soc-icon">f</span> @peskyrecharge</a>
      <a href="https://tiktok.com/@peskyrecharge" target="_blank" rel="noopener noreferrer" className="soc-pill-dark tt shake-float"><span className="soc-icon">🎵</span> @peskyrecharge</a>
    </div></div>
  </section>;
}

const pinPrices = Object.freeze({ 100: 98.5, 200: 197, 500: 492.5, 1000: 985 });

export function PurchasePage() {
  const params = new URLSearchParams(window.location.search);
  const initialNetwork = (params.get("network") || "").toUpperCase();
  const [network, setNetwork] = useState(["MTN", "GLO", "AIRTEL", "9MOBILE"].includes(initialNetwork) ? initialNetwork : "");
  const [denomination, setDenomination] = useState("");
  const [quantity, setQuantity] = useState("");
  const [balance, setBalance] = useState(0);
  const [message, setMessage] = useState({ text: "", type: "" });
  const [busy, setBusy] = useState(false);
  const [receipt, setReceipt] = useState(null);
  const clientRef = useRef(null);
  const userRef = useRef(null);
  const notificationsReady = useRef(null);

  useEffect(() => {
    let active = true;
    let timer;
    notificationsReady.current = loadScript("/javascript/notifications.js").catch((error) => {
      console.warn("Purchase notifications unavailable:", error);
    });
    const load = async () => {
      try {
        const client = clientRef.current || await getSupabase();
        clientRef.current = client;
        const { data, error } = await client.auth.getUser();
        if (error || !data?.user) {
          window.alert("You must be logged in.");
          navigate("login.html");
          return;
        }
        userRef.current = data.user;
        const response = await client.from("customers").select("balance").eq("auth_id", data.user.id).single();
        if (!active) return;
        if (response.error) console.error("Customer load error:", response.error.message, response.error.details);
        else setBalance(Number(response.data?.balance || 0));
      } catch (error) {
        console.error("Unexpected error loading purchase data:", error);
      }
    };
    load();
    timer = window.setInterval(load, 10000);
    return () => { active = false; window.clearInterval(timer); };
  }, []);

  async function purchase(event) {
    event.preventDefault();
    setMessage({ text: "", type: "" });
    const value = Number(denomination);
    const count = Number(quantity);
    if (!network || !value || !count) return setMessage({ text: "Please fill all fields.", type: "error" });
    if (!pinPrices[value]) return setMessage({ text: "Please select a valid PIN value.", type: "error" });
    if (!Number.isInteger(count) || count < 1) return setMessage({ text: "Enter a valid quantity.", type: "error" });
    const unitPrice = pinPrices[value];
    const originalTotal = value * count;
    const totalCost = Number((unitPrice * count).toFixed(2));
    const discount = Number((originalTotal - totalCost).toFixed(2));
    if (totalCost > balance) return setMessage({ text: "Insufficient balance.", type: "error", deposit: true });
    try {
      const client = clientRef.current || await getSupabase();
      clientRef.current = client;
      const [{ data: userData }, { data: sessionData }] = await Promise.all([client.auth.getUser(), client.auth.getSession()]);
      const accessToken = sessionData?.session?.access_token;
      if (!userData?.user || !accessToken) return setMessage({ text: "You are not authenticated. Please log in again.", type: "error" });
      setBusy(true);
      const response = await fetch(`${supabaseUrl}/functions/v1/pins`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${accessToken}` },
        body: JSON.stringify({ userId: userData.user.id, userEmail: userData.user.email, network, denomination: value, quantity: count }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) {
        setMessage({ text: `Purchase failed: ${result.message || "Server error."}`, type: "error" });
        return;
      }
      const newBalance = typeof result.newBalance !== "undefined" ? Number(result.newBalance) : balance - totalCost;
      setBalance(newBalance);
      const newReceipt = {
        network, denomination: value, quantity: count, unitPrice, originalTotal, discount, totalCost,
        timestamp: timestamp(), providerRef: getProviderRef(network, result, "pin"), transactionId: getTransactionId(result),
        pins: Array.isArray(result.pins) ? result.pins.map((pin) => typeof pin === "string" ? pin : pin?.pin || pin?.code || pin?.voucher || "").filter(Boolean) : [],
      };
      setReceipt(newReceipt);
      announceSuccess();
      notificationsReady.current.then(() => {
        try {
          if (typeof window.notificationsEnabled === "function" && window.notificationsEnabled(userData.user.id, "activity")) {
            window.showAccountNotification?.("Purchase successful", { body: `${count} PIN(s) purchased for ${money(totalCost)}.` })
              .catch((error) => console.warn("Purchase notification skipped:", error));
          }
        } catch (error) {
          console.warn("Purchase notification skipped:", error);
        }
      });
      const { data: customer, error: customerError } = await client.from("customers").select("transactions").eq("auth_id", userData.user.id).single();
      if (!customerError) {
        await client.from("customers").update({ transactions: [...(customer?.transactions || []), { type: "deduct", amount: totalCost, date: new Date().toISOString() }] }).eq("auth_id", userData.user.id);
      }
    } catch (error) {
      console.error("Error calling pins function:", error);
      setMessage({ text: "Purchase failed: Server error.", type: "error" });
    } finally {
      setBusy(false);
    }
  }

  return <div className="container">
    <a className="back-link" href="dashboard.html">← Back to dashboard</a>
    <p className="eyebrow">PESKY RECHARGE</p><h1>💳 Buy Airtime PINs</h1>
    <div className={`balance-box${receipt ? " hidden" : ""}`}><span>Current Balance</span><span id="balance">{money(balance)}</span></div>
    {!receipt && <form id="purchaseForm" onSubmit={purchase}>
      <label htmlFor="network">Select Network</label>
      <select id="network" value={network} onChange={(event) => setNetwork(event.target.value)} required>
        <option value="">--Choose Network--</option><option value="MTN">MTN</option><option value="GLO">GLO</option><option value="AIRTEL">Airtel</option><option value="9MOBILE">9Mobile</option>
      </select>
      <label htmlFor="denomination">Select PIN Value</label>
      <select id="denomination" value={denomination} onChange={(event) => setDenomination(event.target.value)} required>
        <option value="">--Choose Amount--</option>
        {[100, 200, 500, 1000].map((amount) => <option key={amount} value={amount}>{money(amount)} PIN - pay {money(pinPrices[amount])}</option>)}
      </select>
      <label htmlFor="quantity">Number of PINs</label>
      <input type="number" id="quantity" min="1" placeholder="Enter quantity" value={quantity} onChange={(event) => setQuantity(event.target.value)} required />
      <button type="submit" id="purchaseBtn" disabled={busy} className={busy ? "loading" : ""}>{busy && <span className="spinner" aria-hidden="true"></span>}{busy ? " Processing purchase..." : "Purchase PINs"}</button>
    </form>}
    <div id="message" className={message.type} role="status" aria-live="polite">{message.text}</div>
    {receipt && <section id="successPanel" className="success-panel" role="region" aria-label="Recharge PIN transaction receipt">
      <div className="success-icon" aria-hidden="true">✓</div><p className="success-label">TRANSACTION SUCCESSFUL</p>
      <h2 id="receiptAmount">{money(receipt.totalCost)}</h2><p id="receiptTimestamp" className="receipt-timestamp">{receipt.timestamp}</p>
      <div id="receiptBanner" className="receipt-banner" role="status"><span className="receipt-banner-badge" aria-hidden="true">i</span><span id="receiptBannerText">Transaction successful! Bought <strong>{receipt.quantity} PIN(s)</strong> of <strong>{receipt.network} {money(receipt.denomination)}</strong> at <strong>{money(receipt.unitPrice)}</strong> each (Discount: <strong>{money(receipt.discount)}</strong>).</span></div>
      <hr className="receipt-divider" />
      <div className="receipt-rows">
        <ReceiptRow label="Transaction Type">Recharge Card PINs</ReceiptRow><ReceiptRow label="Network Provider">{receipt.network}</ReceiptRow>
        <ReceiptRow label="PIN Denomination">{money(receipt.denomination)}</ReceiptRow><ReceiptRow label="Quantity">{receipt.quantity} PIN{receipt.quantity === 1 ? "" : "s"}</ReceiptRow>
        <ReceiptRow label="Package Purchased">{receipt.network} ₦{Number(receipt.denomination).toLocaleString("en-NG")} PIN × {receipt.quantity}</ReceiptRow>
        <ReceiptRow label="Face Amount">{money(receipt.originalTotal)}</ReceiptRow><ReceiptRow label="Amount Charged"><span className="charged-highlight">{money(receipt.totalCost)}</span></ReceiptRow>
        <div className="receipt-row"><span>Provider Ref:</span><button type="button" className="receipt-ref-pill" title="Copy Provider Ref" onClick={() => navigator.clipboard?.writeText(receipt.providerRef)}><span>{receipt.providerRef}</span><span aria-hidden="true">⎘</span></button></div>
      </div>
      {!!receipt.pins.length && <div id="receiptPinsWrap" className="receipt-pins-wrap"><span className="receipt-pins-title">Generated PINs</span><div className="receipt-pins-list">{receipt.pins.map((pin, index) => <code className="receipt-pin-code" key={`${pin}-${index}`}>{pin}</code>)}</div></div>}
      <div className="receipt-row"><span>Transaction ID:</span></div><p className="receipt-tx-id">{receipt.transactionId}</p>
      <div className="receipt-security-note"><span aria-hidden="true">🛡</span><span>OFFICIAL SECURE ELECTRONIC PAYMENT RECEIPT</span></div><p className="receipt-brand-footer">Pesky Recharge</p>
      <button className="btn-history" type="button" onClick={() => navigate("purchase-report.html")}>Go to Purchase History</button>
      <button id="successOkButton" className="success-ok" type="button" onClick={() => window.print()}><span aria-hidden="true">⇩</span><span>Save / Print Receipt</span></button>
    </section>}
    {message.deposit && <div id="depositRedirect"><p>Insufficient balance. Please deposit to continue.</p><a href="deposit.html" className="deposit-btn">Deposit Now</a></div>}
  </div>;
}

const prefixNetworks = {
  MTN: ["0803", "0806", "0810", "0813", "0814", "0816", "0703", "0706", "0903", "0906", "0913", "0916"],
  GLO: ["0805", "0807", "0811", "0815", "0705", "0905", "0915"],
  AIRTEL: ["0802", "0808", "0812", "0701", "0708", "0901", "0902", "0904", "0907", "0912"],
  "9MOBILE": ["0809", "0817", "0818", "0908", "0909"],
};
const airtimePrices = { 100: 98, 200: 196, 500: 490, 1000: 980, 2000: 1960, 5000: 4900 };
function normalizeAirtimePhone(value) {
  const digits = value.replace(/\D/g, "");
  return digits.startsWith("234") ? `0${digits.slice(3)}` : digits;
}
function detectedNetwork(phone) {
  const prefix = phone.slice(0, 4);
  return Object.entries(prefixNetworks).find(([, prefixes]) => prefixes.includes(prefix))?.[0] || null;
}

export function AirtimePage() {
  const [phoneInput, setPhoneInput] = useState("");
  const [network, setNetwork] = useState("");
  const [amount, setAmount] = useState("");
  const [balance, setBalance] = useState(0);
  const [message, setMessage] = useState("");
  const [phoneError, setPhoneError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [receipt, setReceipt] = useState(null);
  const [copied, copy] = useCopyFeedback();
  const clientRef = useRef(null);
  const phone = normalizeAirtimePhone(phoneInput);
  const detected = phone.length >= 4 ? detectedNetwork(phone) : null;
  const hint = phoneError ? "Enter a valid 11-digit Nigerian number." : detected
    ? network && network !== detected ? `This number appears to be ${detected}.` : "Network detected from the number prefix."
    : "Enter an 11-digit Nigerian number.";

  useEffect(() => {
    let active = true;
    (async () => {
      const client = await getSupabase();
      if (!active) return;
      clientRef.current = client;
      const { data, error } = await client.auth.getUser();
      if (error || !data?.user) { navigate("login.html"); return; }
      const response = await client.from("customers").select("balance").eq("auth_id", data.user.id).single();
      if (active && !response.error && response.data) setBalance(Number(response.data.balance || 0));
    })().catch((error) => console.error("Unable to load airtime account:", error));
    return () => { active = false; };
  }, []);

  async function buy(event) {
    event.preventDefault();
    setMessage("");
    setPhoneError(false);
    const charge = airtimePrices[Number(amount)];
    if (!/^0[789][01]\d{8}$/.test(phone)) { setPhoneError(true); return; }
    if (!network || !amount || !charge) { setMessage("Select a network and airtime amount."); return; }
    if (detected && detected !== network) { setMessage(`Wrong network. This number appears to be ${detected}, not ${network}.`); return; }
    if (charge > balance) { setMessage("Insufficient balance. Deposit funds"); return; }
    setBusy(true);
    try {
      const { data: sessionData } = await clientRef.current.auth.getSession();
      const token = sessionData?.session?.access_token;
      if (!token) throw new Error("Your session has expired. Please log in again.");
      const response = await fetch(`${supabaseUrl}/functions/v1/airtime`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ phone, network, amount: Number(amount), charge }),
      });
      const raw = await response.text();
      let result;
      try { result = JSON.parse(raw); } catch { throw new Error(`Airtime service returned HTTP ${response.status}: ${raw}`); }
      if (!response.ok || !result.success) throw new Error(result.message || "Airtime purchase failed.");
      const updatedBalance = typeof result.newBalance === "number" ? result.newBalance : balance - charge;
      setBalance(updatedBalance);
      setReceipt({ phone, network, amount: Number(amount), charge: Number(result.chargedAmount ?? charge), timestamp: timestamp(), providerRef: getProviderRef(network, result, "airtime"), transactionId: getTransactionId(result) });
      announceSuccess();
      setPhoneInput("");
      setNetwork("");
      setAmount("");
    } catch (error) {
      console.error("Airtime purchase error:", error);
      setMessage(error.message || "Airtime purchase failed.");
    } finally { setBusy(false); }
  }

  return <main className="airtime-shell"><section className="airtime-card" aria-labelledby="pageTitle">
    <a className="back-link" href="dashboard.html">Back to dashboard</a>
    <div className="page-heading"><div><p className="eyebrow">PESKY RECHARGE</p><h1 id="pageTitle">Buy airtime</h1><p className="subheading">Top up any Nigerian mobile number instantly.</p></div><div className="balance-pill">Balance <strong id="balance">{money(balance)}</strong></div></div>
    {!receipt && <form id="airtimeForm" noValidate onSubmit={buy}>
      <label className="field-label" htmlFor="phone">Phone number</label>
      <div className="phone-field"><span className="country-code">+234</span><input id="phone" name="phone" type="tel" inputMode="numeric" autoComplete="tel" placeholder="811 783 1285" maxLength="13" required value={phoneInput} onChange={(event) => { setPhoneInput(event.target.value); setPhoneError(false); }} /></div>
      <p id="phoneHint" className={`field-hint${phoneError || (detected && network && network !== detected) ? " error" : ""}`}>{hint}</p>
      <div className="network-heading"><span className="field-label">Network</span><span id="detectedNetwork" className="detected-network">{detected ? `${detected} detected` : "Waiting for number"}</span></div>
      <div className="network-grid" role="radiogroup" aria-label="Select network">
        {[["MTN", "mtn", "MTN"], ["GLO", "glo", "Glo"], ["AIRTEL", "airtel", "Airtel"], ["9MOBILE", "mobile", "9mobile"]].map(([value, style, label]) => <label className={`network-option ${style}`} key={value}><input type="radio" name="network" value={value} checked={network === value} onChange={() => setNetwork(value)} /><span>{label}</span></label>)}
      </div>
      <span className="field-label">Amount</span>
      <div className="amount-grid" role="radiogroup" aria-label="Select airtime amount">
        {Object.entries(airtimePrices).map(([value, charge]) => <label className="amount-option" key={value}><input type="radio" name="amount" value={value} checked={amount === value} onChange={() => setAmount(value)} /><span>₦{Number(value).toLocaleString("en-NG")}<small>Pay {money(charge)}</small></span></label>)}
      </div>
      <div id="message" className={`message${message ? " error" : ""}${message.startsWith("Insufficient") ? " balance-message" : ""}`} role="status" aria-live="polite">{message}{message.startsWith("Insufficient") && <> <a className="deposit-message-link" href="deposit.html">Deposit funds</a></>}</div>
      <button id="buyAirtimeBtn" className="buy-button" type="submit" disabled={busy}>{busy && <span className="spinner" aria-hidden="true"></span>}{busy ? " Processing airtime..." : "Buy airtime"}</button>
    </form>}
    {receipt && <section id="successPanel" className="success-panel" role="status" aria-live="polite" aria-labelledby="successTitle">
      <div className="success-icon" aria-hidden="true">✓</div><p className="success-label">TRANSACTION SUCCESSFUL</p><h2 id="successTitle">{money(receipt.charge)}</h2><p id="receiptTimestamp" className="receipt-timestamp">{receipt.timestamp}</p>
      <div className="receipt-banner" role="status"><span className="receipt-banner-badge" aria-hidden="true">i</span><span>Your transaction was successful! You purchased <strong>{receipt.network} {money(receipt.amount)} Airtime</strong> for <strong>{receipt.phone}</strong> at <strong>{money(receipt.charge)}</strong>.</span></div>
      <hr className="receipt-divider" /><div className="receipt-rows">
        <ReceiptRow label="Transaction Type">Airtime Top-up</ReceiptRow><ReceiptRow label="Network Provider">{receipt.network}</ReceiptRow><ReceiptRow label="Recipient Phone">{receipt.phone}</ReceiptRow>
        <ReceiptRow label="Package Purchased">{receipt.network} ₦{receipt.amount.toLocaleString("en-NG")} Airtime</ReceiptRow><ReceiptRow label="Plan Validity">Instant</ReceiptRow>
        <ReceiptRow label="Face Amount">{money(receipt.amount)}</ReceiptRow><ReceiptRow label="Amount Charged"><span className="charged-highlight">{money(receipt.charge)}</span></ReceiptRow>
        <div className="receipt-row"><span>Provider Ref:</span><button type="button" id="receiptCopyRefBtn" className="receipt-ref-pill" title="Copy Provider Ref" onClick={() => copy(receipt.providerRef)}><span>{copied ? "Copied" : receipt.providerRef}</span><span aria-hidden="true">⎘</span></button></div>
      </div>
      <div className="receipt-row"><span>Transaction ID:</span></div><p className="receipt-tx-id">{receipt.transactionId}</p>
      <div className="receipt-security-note"><span aria-hidden="true">🛡</span><span>OFFICIAL SECURE ELECTRONIC PAYMENT RECEIPT</span></div><p className="receipt-brand-footer">Pesky Recharge</p>
      <div className="success-actions"><button id="successOkButton" className="success-ok" type="button" onClick={() => window.print()}><span aria-hidden="true">⇩</span><span>Save / Print Receipt</span></button></div>
    </section>}
  </section></main>;
}

function normalizeDataPhone(value) {
  const digits = value.replace(/\D/g, "");
  if (digits.startsWith("234")) return digits.slice(3).startsWith("0") ? digits.slice(3) : `0${digits.slice(3)}`;
  return /^[789][01]\d{8}$/.test(digits) ? `0${digits}` : digits;
}
function dataSize(plan) {
  const text = String(plan.name || "").toLowerCase();
  const gb = text.match(/(\d+(?:\.\d+)?)\s*(?:gb|gig)\b/);
  const mb = text.match(/(\d+(?:\.\d+)?)\s*mb\b/);
  return gb ? Number(gb[1]) * 1024 : mb ? Number(mb[1]) : Number.POSITIVE_INFINITY;
}
function hasDuration(text, count, unit) {
  return new RegExp(`\\b${count}\\s*${unit === "day" ? "days?" : "months?"}\\b`).test(text);
}
function dataCategory(plan) {
  const text = `${plan.name || ""} ${plan.data_type || ""} ${plan.validity || ""}`.toLowerCase();
  if (/\b(tv|dstv|gotv|startimes|showmax)\b/.test(text) && !/\b(whatsapp|facebook|tiktok|youtube|instagram|twitter|threads|snapchat|telegram)\b/.test(text)) return "tv";
  if (/\b(social|whatsapp|whats\s*app|facebook|instagram|tiktok|youtube|telegram|twitter|threads|snapchat|messenger|glotv|my-?g)\b/.test(text)) return "social";
  if (/\b(unlimited|uncapped)\b/.test(text)) return "unlimited";
  if (dataSize(plan) >= 100 * 1024) return "mega";
  if (/\b(weekend|saturday|sunday)\b/.test(text)) return "weekend";
  if (hasDuration(text, 30, "day") || /\b\d+\s*months?\b/.test(text)) return "monthly";
  if (hasDuration(text, 7, "day") || /\b\d+\s*weeks?\b/.test(text)) return "weekly";
  if (hasDuration(text, 1, "day") || /\b24\s*hours?\b/.test(text)) return "daily";
  return null;
}
function dataFeaturedRank(plan, network) {
  const name = String(plan.name || "").toLowerCase();
  const type = String(plan.data_type || "").toLowerCase();
  const validity = `${name} ${String(plan.validity || "").toLowerCase()} ${type}`;
  const size = dataSize(plan);
  const gifting = /gift/.test(validity), awoof = /awoof/.test(validity), sme = /\bsme\b/.test(validity);
  const isSize = (mb) => Math.abs(size - mb) <= 20, isGb = (gb) => isSize(gb * 1024);
  const social = /\b(social|whatsapp|whats\s*app|facebook|instagram|tiktok|youtube|telegram|twitter|threads|snapchat|messenger|glotv|my-?g|hours?)\b/.test(validity);
  if (network === "GLO") {
    if (social) return Infinity;
    if (isGb(2.5) && hasDuration(validity, 1, "day")) return 0;
    if (isGb(1) && hasDuration(validity, 1, "day")) return 1;
    if (isGb(2.5) && hasDuration(validity, 2, "day")) return 2;
    if (isGb(1.5) && hasDuration(validity, 1, "day")) return 3;
    if (isSize(350)) return 4;
    if (isSize(500) && hasDuration(validity, 1, "day")) return 5;
    if (isSize(875) && hasDuration(validity, 2, "day")) return 6;
    if ((isGb(3.55) || /3\.55\s*gb/.test(name)) && hasDuration(validity, 2, "day")) return 7;
    if (isGb(6) && hasDuration(validity, 1, "day")) return 8;
    if (isGb(10) && (hasDuration(validity, 7, "day") || /\bweekly\b/.test(validity))) return 9;
    return Infinity;
  }
  if (network === "MTN") {
    if (isGb(2) && hasDuration(validity, 1, "day") && gifting) return 0;
    if (isGb(2) && hasDuration(validity, 7, "day") && sme) return 1;
    if (isGb(2) && hasDuration(validity, 2, "day") && gifting) return 2;
    if (isGb(2) && hasDuration(validity, 30, "day") && sme) return 3;
    if (isGb(2.5) && hasDuration(validity, 1, "day") && awoof) return 4;
    return Infinity;
  }
  if (network === "AIRTEL") {
    if (isGb(1.5) && hasDuration(validity, 1, "day") && sme) return 0;
    if (isGb(1) && hasDuration(validity, 7, "day")) return 1;
    if (isGb(3) && hasDuration(validity, 2, "day") && sme) return 2;
    if (isGb(9) && hasDuration(validity, 7, "day") && sme) return 3;
    return Infinity;
  }
  if (isGb(3) && hasDuration(validity, 1, "day") && gifting) return 0;
  if (isGb(2.5) && hasDuration(validity, 2, "day") && awoof) return 1;
  if (isGb(9) && hasDuration(validity, 7, "day") && gifting) return 2;
  if (isGb(10) && hasDuration(validity, 7, "day") && awoof) return 3;
  if (isSize(875) && hasDuration(validity, 2, "day") && gifting) return 4;
  if (isGb(1) && hasDuration(validity, 1, "day") && gifting) return 5;
  return Infinity;
}
function dataPlanGroup(plan) {
  return /awoof/i.test(`${plan.name || ""} ${plan.data_type || ""}`) ? 1 : 0;
}
function preparePlans(plans, network, category, query) {
  const hiddenAirtelPlan = (plan) => {
    if (network !== "AIRTEL") return false;
    const text = `${plan.name || ""} ${plan.data_type || ""} ${plan.validity || ""}`.toLowerCase();
    return Math.abs(dataSize(plan) - 1.5 * 1024) <= 16 && hasDuration(text, 1, "day") && /\bsme\b/.test(text) && Number(plan.price) === 495;
  };
  const seen = new Set();
  const all = plans.filter((plan) => !hiddenAirtelPlan(plan) && String(plan.data_type || "").toLowerCase() !== "corporate")
    .sort((a, b) => {
      if (category === "hot") {
        const rank = (plan) => {
          const featured = dataFeaturedRank(plan, network);
          return Number.isFinite(featured) ? featured : 100 + dataPlanGroup(plan);
        };
        const delta = rank(a) - rank(b);
        if (delta) return delta;
      }
      return dataSize(a) - dataSize(b) || Number(a.price || 0) - Number(b.price || 0) || String(a.name || "").localeCompare(String(b.name || ""));
    }).filter((plan) => {
      const key = [String(plan.name || "").trim().toLowerCase().replace(/\s+/g, " "), Number(plan.price || 0).toFixed(2), String(plan.validity || "").trim().toLowerCase(), String(plan.data_type || "").trim().toLowerCase()].join("|");
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  let candidates = category === "hot" ? all.filter((plan) => Number.isFinite(dataFeaturedRank(plan, network))) : all.filter((plan) => dataCategory(plan) === category);
  if (category === "hot" && network === "GLO") {
    const slots = new Set();
    candidates = candidates.filter((plan) => {
      const rank = dataFeaturedRank(plan, network);
      if (slots.has(rank)) return false;
      slots.add(rank);
      return true;
    });
  }
  const lowered = query.trim().toLowerCase();
  return { all, visible: candidates.filter((plan) => `${plan.name} ${plan.validity || ""} ${plan.data_type || ""}`.toLowerCase().includes(lowered)) };
}

const dataCategories = ["hot", "social", "daily", "weekly", "weekend", "monthly", "mega", "tv", "unlimited"];

export function DataPage() {
  const [phoneInput, setPhoneInput] = useState("");
  const [network, setNetwork] = useState("");
  const [balance, setBalance] = useState(0);
  const [plans, setPlans] = useState([]);
  const [selectedPlan, setSelectedPlan] = useState(null);
  const [category, setCategory] = useState("hot");
  const [query, setQuery] = useState("");
  const [plansLoading, setPlansLoading] = useState(false);
  const [planError, setPlanError] = useState("");
  const [message, setMessage] = useState("");
  const [phoneError, setPhoneError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [receipt, setReceipt] = useState(null);
  const clientRef = useRef(null);
  const requestId = useRef(0);
  const phone = normalizeDataPhone(phoneInput);
  const detected = phone.length >= 4 ? detectedNetwork(phone) : null;
  const visiblePlans = useMemo(() => preparePlans(plans, network, category, query).visible, [plans, network, category, query]);
  const phoneHint = phoneError ? "Enter a valid Nigerian phone number." : detected && network && network !== detected
    ? `This number appears to be ${detected}.`
    : detected ? "Network detected from the number prefix." : "Enter 10 digits after +234, or an 11-digit local number.";

  useEffect(() => {
    let active = true;
    (async () => {
      const client = await getSupabase();
      if (!active) return;
      clientRef.current = client;
      const { data, error } = await client.auth.getUser();
      if (error || !data?.user) { navigate("login.html"); return; }
      const response = await client.from("customers").select("balance").eq("auth_id", data.user.id).single();
      if (active && !response.error && response.data) setBalance(Number(response.data.balance || 0));
    })().catch((error) => console.error("Unable to load data account:", error));
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    const id = ++requestId.current;
    setPlans([]);
    setSelectedPlan(null);
    setPlanError("");
    if (!network) { setPlansLoading(false); return undefined; }
    setPlansLoading(true);
    (async () => {
      try {
        const client = clientRef.current || await getSupabase();
        clientRef.current = client;
        const { data: sessionData } = await client.auth.getSession();
        const token = sessionData?.session?.access_token;
        if (!token) throw new Error("Your session has expired. Please log in again.");
        const response = await fetch(`${supabaseUrl}/functions/v1/data`, {
          method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          body: JSON.stringify({ action: "plans", network }),
        });
        const result = await response.json();
        if (!response.ok || !result.success) {
          if (result.providerResponse) console.error("IA-Café plans response:", result.providerResponse);
          const available = Array.isArray(result.availablePlans) ? ` Available plans: ${result.availablePlans.map((plan) => plan.name || plan).join(", ")}` : "";
          throw new Error(`${result.message || "Unable to load data plans."}${available}`);
        }
        if (active && id === requestId.current) setPlans(result.plans || []);
      } catch (error) {
        if (active && id === requestId.current) setPlanError(error.message || "Unable to load plans.");
        console.error("Data plans error:", error);
      } finally {
        if (active && id === requestId.current) setPlansLoading(false);
      }
    })();
    return () => { active = false; };
  }, [network]);

  useEffect(() => {
    if (visiblePlans.length && !visiblePlans.some((plan) => plan.data_plan === selectedPlan)) setSelectedPlan(visiblePlans[0].data_plan);
  }, [visiblePlans, selectedPlan]);

  function updatePhone(value) {
    setPhoneInput(value);
    setPhoneError(false);
    const normalized = normalizeDataPhone(value);
    const found = normalized.length >= 4 ? detectedNetwork(normalized) : null;
    if (found) {
      setCategory("hot");
      if (!network || network === found) setNetwork(found);
    } else {
      setNetwork("");
    }
  }

  async function buy(event) {
    event.preventDefault();
    setMessage("");
    setPhoneError(false);
    const chosen = visiblePlans.find((plan) => plan.data_plan === selectedPlan);
    const detectedNow = detectedNetwork(phone);
    if (!/^0[789][01]\d{8}$/.test(phone)) { setPhoneError(true); return; }
    if (!network || !chosen) { setMessage("Select a network and data plan."); return; }
    if (detectedNow && detectedNow !== network) { setMessage(`Wrong network. This number appears to be ${detectedNow}, not ${network}.`); return; }
    if (Number(chosen.price) > balance) { setMessage("Insufficient balance."); return; }
    setBusy(true);
    try {
      const { data: sessionData } = await clientRef.current.auth.getSession();
      const token = sessionData?.session?.access_token;
      if (!token) throw new Error("Your session has expired. Please log in again.");
      const response = await fetch(`${supabaseUrl}/functions/v1/data`, {
        method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ phone, network, data_plan: chosen.data_plan }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) {
        if (result.providerResponse) console.error("IA-Café response:", result.providerResponse);
        throw new Error(result.message || "Data purchase failed.");
      }
      const newBalance = Number(result.newBalance);
      setBalance(newBalance);
      setReceipt({
        phone, network, plan: chosen, result, amount: Number(result.chargedAmount ?? chosen.price),
        timestamp: timestamp(), providerRef: getProviderRef(network, result, "data"), transactionId: getTransactionId(result),
      });
      announceSuccess();
    } catch (error) {
      console.error("Data purchase error:", error);
      setMessage(error.message || "Data purchase failed.");
    } finally { setBusy(false); }
  }

  return <main className="data-shell"><section className="data-card">
    <a className="back-link" href="dashboard.html">← Back to dashboard</a>
    <header className="page-heading"><div><p className="eyebrow">PESKY RECHARGE</p><h1>Buy Data</h1><p className="subheading">Choose a bundle and send it instantly to any Nigerian number.</p></div><div className="balance-pill">Balance <strong id="balance">{money(balance)}</strong></div></header>
    {!receipt && <form id="dataForm" noValidate onSubmit={buy}>
      <label className="field-label" htmlFor="phone">Phone number</label><div className="phone-field"><span className="country-code">+234</span><input id="phone" name="phone" type="tel" placeholder="813 939 1740" maxLength="18" autoComplete="tel-national" required value={phoneInput} onChange={(event) => updatePhone(event.target.value)} /></div>
      <p id="phoneHint" className={`field-hint${phoneError || (detected && network && network !== detected) ? " error" : ""}`}>{phoneHint}</p>
      <div className="network-heading"><span className="field-label">Network</span><span id="detectedNetwork" className="detected-network">{network ? `${detected === network ? `${network} detected` : `${network} selected`}` : "Waiting for number"}</span></div>
      <div className="network-grid" role="radiogroup" aria-label="Select network">
        {[["MTN", "MTN"], ["GLO", "Glo"], ["AIRTEL", "Airtel"], ["9MOBILE", "9mobile"]].map(([value, label]) => <label className="network-option" key={value}><input type="radio" name="network" value={value} checked={network === value} onChange={() => { setNetwork(value); setCategory("hot"); }} /><span>{label}</span></label>)}
      </div>
      <section id="bundleSection" className="bundle-section" aria-labelledby="bundleLabel">
        <div className="bundle-heading"><span id="bundleLabel" className="field-label">Choose a data bundle</span><span id="planCount" className="plan-count">{visiblePlans.length} plans</span></div>
        <label className="plan-search-label" htmlFor="planSearch">Search plans</label><input id="planSearch" className="plan-search" type="search" placeholder="Search by size, type or validity" autoComplete="off" value={query} onChange={(event) => setQuery(event.target.value)} />
        <nav id="planCategories" className="plan-categories" aria-label="Data plan categories">{dataCategories.map((name) => <button key={name} className="category-tab" type="button" aria-pressed={category === name} data-category={name} onClick={() => setCategory(name)}>{name[0].toUpperCase() + name.slice(1)}</button>)}</nav>
        <div id="bundleGrid" className="bundle-grid">
          {!network ? <div className="plans-empty" role="status"><span className="plans-empty-icon" aria-hidden="true">📱</span><strong>Enter a phone number</strong><small>Available data plans will appear here.</small></div>
            : plansLoading ? <div className="plans-loading" role="status" aria-live="polite"><span className="plans-loading-spinner" aria-hidden="true"></span><span><strong>Loading available plans</strong><small>Checking the latest bundles for {network}</small></span></div>
              : planError ? <p className="field-hint error">{planError}</p>
                : !plans.length ? <p className="field-hint">No data plans are available for this network.</p>
                  : !visiblePlans.length ? <p className="field-hint">{query ? "No plans match your search in this category." : "No plans are available in this category for this network."}</p>
                    : visiblePlans.map((plan) => <label className="bundle-option" key={`${plan.data_plan}-${plan.name}`}><input type="radio" name="bundle" value={plan.data_plan} checked={selectedPlan === plan.data_plan} onChange={() => setSelectedPlan(plan.data_plan)} /><span><strong className="bundle-value">{plan.name}</strong><small className="bundle-price">{money(plan.price)}{plan.validity ? ` · ${plan.validity}` : ""}</small>{plan.data_type && <small className="bundle-type">{plan.data_type}</small>}</span></label>)}
        </div>
      </section>
      <p id="message" className={`message${message ? " error" : ""}${message === "Insufficient balance." ? " balance-message" : ""}`} role="status" aria-live="polite">{message}{message === "Insufficient balance." && <> <a className="deposit-message-link" href="deposit.html">Deposit funds</a></>}</p>
      <button id="buyDataBtn" type="submit" className="buy-button" disabled={busy}>{busy && <span className="spinner" aria-hidden="true"></span>}{busy ? " Processing data..." : "Buy data"}</button>
    </form>}
    {receipt && <div id="successPanel" className="success-panel" role="region" aria-label="Transaction receipt">
      <div className="success-icon" aria-hidden="true">✓</div><p className="success-label">TRANSACTION SUCCESSFUL</p><h2 id="receiptAmount">{money(receipt.amount)}</h2><p id="receiptTimestamp" className="receipt-timestamp">{receipt.timestamp}</p>
      <div className="receipt-banner" role="status"><span className="receipt-banner-badge" aria-hidden="true">i</span><span>Your transaction was successful! You purchased <strong>{receipt.network} {receipt.result.bundle || receipt.plan.name}</strong> for <strong>{receipt.phone}</strong> at <strong>{money(receipt.amount)}</strong>.</span></div>
      <hr className="receipt-divider" /><div className="receipt-rows">
        <ReceiptRow label="Transaction Type">Data Purchase</ReceiptRow><ReceiptRow label="Network Provider">{receipt.network}</ReceiptRow><ReceiptRow label="Recipient Phone">{receipt.phone}</ReceiptRow>
        <ReceiptRow label="Package Purchased">{receipt.result.bundle || receipt.plan.name}</ReceiptRow><ReceiptRow label="Plan Validity">{receipt.result.validity || receipt.plan.validity || receipt.plan.data_type || "Standard"}</ReceiptRow>
        <ReceiptRow label="Face Amount">{money(receipt.plan.price ?? receipt.amount)}</ReceiptRow><ReceiptRow label="Amount Charged"><span className="charged-highlight">{money(receipt.amount)}</span></ReceiptRow>
        <div className="receipt-row"><span>Provider Ref:</span><button type="button" className="receipt-ref-pill" title="Copy Provider Ref" onClick={() => navigator.clipboard?.writeText(receipt.providerRef)}><span>{receipt.providerRef}</span><span aria-hidden="true">⎘</span></button></div>
      </div>
      <div className="receipt-row"><span>Transaction ID:</span></div><p className="receipt-tx-id">{receipt.transactionId}</p>
      <div className="receipt-security-note"><span aria-hidden="true">🛡</span><span>OFFICIAL SECURE ELECTRONIC PAYMENT RECEIPT</span></div><p className="receipt-brand-footer">Pesky Recharge</p>
      <button id="successOkButton" className="success-ok" type="button" onClick={() => window.print()}><span aria-hidden="true">⇩</span><span>Save / Print Receipt</span></button>
    </div>}
  </section></main>;
}

const discos = [
  ["ikeja-electric", "Ikeja Electric (IKEDC)"], ["eko-electric", "Eko Electric (EKEDC)"], ["abuja-electric", "Abuja Electric (AEDC)"],
  ["kano-electric", "Kano Electric (KEDCO)"], ["portharcourt-electric", "Port Harcourt Electric (PHED)"], ["ibadan-electric", "Ibadan Electric (IBEDC)"],
  ["kaduna-electric", "Kaduna Electric (KAEDCO)"], ["jos-electric", "Jos Electric (JED)"], ["enugu-electric", "Enugu Electric (EEDC)"],
  ["benin-electric", "Benin Electric (BEDC)"], ["aba-electric", "Aba Electric (ABA)"], ["yola-electric", "Yola Electric (YEDC)"],
];
const electricityAmounts = [1000, 2000, 3000, 5000, 6000, 7000, 10000, 20000, 50000];

function readableError(value, fallback = "Request failed") {
  if (!value) return fallback;
  if (typeof value === "string") return value;
  if (value instanceof Error && value.message) return value.message;
  if (typeof value === "object") {
    for (const key of ["message", "error", "detail", "description", "response_description", "content", "data"]) {
      if (value[key]) {
        const nested = readableError(value[key], "");
        if (nested) return nested;
      }
    }
    try { const serialized = JSON.stringify(value); if (serialized && serialized !== "{}") return serialized; } catch {}
  }
  return fallback;
}

export function ElectricityPage() {
  const [disco, setDisco] = useState("");
  const [meterType, setMeterType] = useState("prepaid");
  const [meter, setMeter] = useState("");
  const [verified, setVerified] = useState(null);
  const [selectedAmount, setSelectedAmount] = useState(0);
  const [customAmount, setCustomAmount] = useState("");
  const [step, setStep] = useState(1);
  const [toast, setToast] = useState("");
  const [verifying, setVerifying] = useState(false);
  const [purchasing, setPurchasing] = useState(false);
  const [receipt, setReceipt] = useState(null);
  const [copied, copy] = useCopyFeedback();
  const [client, setClient] = useState(null);
  const userIdRef = useRef(null);
  const toastTimer = useRef(null);
  const amountRef = useRef(null);
  const receiptRef = useRef(null);

  const showToast = (text) => {
    setToast(text);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(""), 4000);
  };

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const supabase = await getSupabase();
        const { data: { user }, error } = await supabase.auth.getUser();
        if (error || !user) {
          showToast("Authentication required. Redirecting...");
          window.setTimeout(() => navigate("/login.html"), 1500);
          return;
        }
        const { data: customer } = await supabase.from("customers").select("user_id, balance").eq("email", user.email).maybeSingle();
        if (!active) return;
        if (customer) userIdRef.current = customer.user_id;
        setClient(supabase);
      } catch (error) {
        console.error("Electricity initialization error:", error);
        showToast("Unable to initialize account. Please refresh and try again.");
      }
    })();
    return () => { active = false; window.clearTimeout(toastTimer.current); };
  }, []);

  useEffect(() => {
    if (step === 2) amountRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    if (step === 3) receiptRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [step]);

  async function verifyMeter(event) {
    event.preventDefault();
    const customerId = meter.trim();
    if (!disco || !customerId) { showToast("Please select a DisCo and enter a valid meter number."); return; }
    setVerifying(true);
    setVerified(null);
    setStep(1);
    const payload = { customer_id: String(customerId), service_id: String(disco), variation_id: String(meterType) };
    try {
      let data, error;
      for (let attempt = 1; attempt <= 2; attempt += 1) {
        ({ data, error } = await client.functions.invoke("electricity", { body: { action: "verify", payload } }));
        if (!error && !String(data?.message || "").includes("HTTP 503") && !String(data?.error || "").includes("HTTP 503")) break;
        if (attempt === 1) await new Promise((resolve) => window.setTimeout(resolve, 1500));
      }
      if (error) {
        const invocationError = readableError(error);
        showToast(invocationError.includes("503") ? "Electricity provider is temporarily unavailable (HTTP 503). Please try again shortly." : `Edge Function Invocation Error: ${invocationError}`);
        return;
      }
      if (data && (data.code === "success" || data.status === "success")) {
        const info = data.data || {};
        setVerified({ customer_id: customerId, service_id: disco, variation_id: meterType, customer_name: info.customer_name || "Verified Customer", customer_address: info.customer_address || "N/A" });
        setStep(2);
        showToast("Meter verified successfully!");
      } else {
        const text = readableError(data?.message || data?.error || data?.data, "Meter verification failed.");
        showToast(/503|service unavailable|temporarily unavailable/i.test(text) ? "Electricity provider is temporarily unavailable (HTTP 503). Please try again shortly." : `Provider Error: ${text}`);
      }
    } catch (error) {
      console.error("[VERIFY EXCEPTION]:", error);
      showToast("Network failure during verification.");
    } finally { setVerifying(false); }
  }

  async function purchaseToken() {
    if (!verified) { showToast("Please verify meter first."); return; }
    const amount = Number(selectedAmount);
    if (!Number.isFinite(amount) || amount < 1000 || amount > 50000) { showToast("Minimum token purchase amount is ₦1,000."); return; }
    const { data: customer, error: fetchError } = await client.from("customers").select("balance").eq("user_id", userIdRef.current).maybeSingle();
    if (fetchError || !customer) { showToast("Failed to retrieve user account balance."); return; }
    if (Number(customer.balance) < amount) { showToast(`Insufficient balance. Wallet: ₦${parseFloat(customer.balance).toFixed(2)}, Required: ₦${amount.toFixed(2)}`); return; }
    setPurchasing(true);
    const requestId = `elec_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const payload = { request_id: requestId, customer_id: String(verified.customer_id), service_id: String(verified.service_id), variation_id: String(verified.variation_id), amount };
    try {
      const { data, error } = await client.functions.invoke("electricity", { body: { action: "purchase", payload } });
      if (error) { showToast(`Edge Function Invocation Error: ${readableError(error)}`); return; }
      const resultStatus = data?.data?.status || data?.status || "";
      const isSuccess = data && (data.code === "success" || resultStatus === "completed-api" || resultStatus === "processing-api");
      if (!isSuccess) {
        const providerError = readableError(data?.message || data?.data?.message || data?.error || data, "Purchase failed.");
        console.error("[PURCHASE DECLINED REASON]:", providerError);
        showToast(`IACafe Declined: ${providerError}`);
        return;
      }
      const result = data.data || {};
      const token = result.token || (resultStatus === "processing-api" ? "PROCESSING (Check SMS/Portal)" : "N/A");
      const units = result.units || (resultStatus === "processing-api" ? "Processing" : "N/A");
      const band = result.band || (resultStatus === "processing-api" ? "Processing" : "N/A");
      const newBalance = Number(customer.balance) - amount;
      await client.from("customers").update({ balance: newBalance }).eq("user_id", userIdRef.current);
      await client.from("electricity_transactions").insert([{
        request_id: requestId, user_id: userIdRef.current, service_id: verified.service_id, variation_id: verified.variation_id,
        customer_id: verified.customer_id, customer_name: result.customer_name || verified.customer_name,
        customer_address: result.customer_address || verified.customer_address, amount_paid: amount,
        cost_price: Number(result.amount_charged || amount), admin_margin: Number(result.discount || 0),
        token, units, band, status: resultStatus || "completed", api_response: data,
      }]);
      setReceipt({ token, units, band, amount, customer: result.customer_name || verified.customer_name, orderId: result.order_id || "N/A" });
      setStep(3);
      showToast("Order submitted! DisCo is processing your token via SMS.");
    } catch (error) {
      console.error("[PURCHASE EXCEPTION]:", error);
      showToast("Processing error during token purchase.");
    } finally { setPurchasing(false); }
  }

  return <div className="electricity-wrapper">
    <header className="page-header"><a className="back-link" href="dashboard.html" aria-label="Back to dashboard"><i className="fa-solid fa-arrow-left"></i></a><div><h1>Pay Electricity Bill</h1><p>Fast, secure and reliable electricity payment</p></div><span className="secure-badge"><i className="fa-solid fa-shield-halved"></i></span></header>
    <div className="flow-progress" id="flowProgress" aria-label="Payment progress">{["Meter", "Amount", "Receipt"].map((label, index) => <React.Fragment key={label}>{index > 0 && <div className="flow-line"></div>}<div className={`flow-step${step === index + 1 ? " active" : ""}${step > index + 1 ? " complete" : ""}`} data-step={index + 1}><span>{index + 1}</span><small>{label}</small></div></React.Fragment>)}</div>
    {step < 3 && <section className="card form-card" id="meterSection" hidden={step !== 1}>
      <form id="verifyForm" onSubmit={verifyMeter}>
        <div className="form-group"><label htmlFor="discoSelect">Select DisCo Provider</label><select id="discoSelect" value={disco} onChange={(event) => setDisco(event.target.value)} required><option value="" disabled>-- Choose Distribution Company --</option>{discos.map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select></div>
        <div className="form-group"><label>Meter Type</label><div className="radio-group"><label><input type="radio" name="meterType" value="prepaid" checked={meterType === "prepaid"} onChange={() => setMeterType("prepaid")} /> Prepaid</label><label><input type="radio" name="meterType" value="postpaid" checked={meterType === "postpaid"} onChange={() => setMeterType("postpaid")} /> Postpaid</label></div></div>
        <div className="form-group"><label htmlFor="meterNumberInput">Meter Number / Customer ID</label><div className="input-with-button"><input type="text" id="meterNumberInput" placeholder="Enter meter number" required value={meter} onChange={(event) => setMeter(event.target.value)} /><button type="submit" id="verifyBtn" className="btn btn-secondary" disabled={verifying}>{verifying ? "Verifying Meter..." : "Verify Meter"}</button></div></div>
      </form>
      {verified && <div id="verifiedBox" className="verified-box"><div className="verified-header"><span className="status-dot"></span> Meter Verified</div><p><strong>Customer Name:</strong> <span>{verified.customer_name}</span></p><p><strong>Address:</strong> <span>{verified.customer_address}</span></p></div>}
    </section>}
    {step === 2 && <section id="amountSection" ref={amountRef} className="card amount-card">
      <h3>Select Amount</h3><div className="preset-grid">{electricityAmounts.map((amount) => <button type="button" key={amount} className={`preset-btn${selectedAmount === amount ? " selected" : ""}`} data-amount={amount} onClick={() => { setSelectedAmount(amount); setCustomAmount(""); }}>{money(amount).replace(".00", "")}</button>)}</div>
      <div className="form-group custom-amount-group"><label htmlFor="customAmountInput">Or Enter Custom Amount (₦1,000 - ₦50,000)</label><input type="number" id="customAmountInput" min="1000" max="50000" placeholder="e.g. 2500" value={customAmount} onChange={(event) => { setCustomAmount(event.target.value); setSelectedAmount(Number(event.target.value) || 0); }} /></div>
      <button type="button" id="purchaseBtn" className="btn btn-primary btn-block" disabled={purchasing || !client} onClick={purchaseToken}>{purchasing ? "Processing Purchase..." : "Purchase Token Now"}</button>
    </section>}
    {step === 3 && receipt && <section id="receiptModal" ref={receiptRef} className="receipt-card">
      <div className="success-mark"><i className="fa-solid fa-check"></i></div><div className="receipt-header"><span className="receipt-status">PAYMENT SUCCESSFUL</span><h2>Electricity Token</h2></div>
      <div className="token-display-box"><span className="token-label">Meter token</span><h1 id="receiptToken">{receipt.token}</h1><button type="button" id="copyTokenBtn" className="copy-token-btn" onClick={() => {
        if (receipt.token.includes("PROCESSING") || receipt.token === "N/A") { showToast("Token is currently being generated by the DisCo."); return; }
        copy(receipt.token).then(() => showToast("Token copied to clipboard!"));
      }}><i className="fa-solid fa-copy"></i> {copied ? "Copied" : "Copy token"}</button></div>
      <div className="receipt-details"><div><span>Units</span><strong>{receipt.units}</strong></div><div><span>Tariff band</span><strong>{receipt.band}</strong></div><div><span>Amount paid</span><strong>₦{receipt.amount.toFixed(2)}</strong></div><div><span>Customer</span><strong>{receipt.customer}</strong></div><div><span>Order ID</span><strong>{receipt.orderId}</strong></div></div>
      <button type="button" id="closeReceiptBtn" className="btn btn-primary btn-block" onClick={() => navigate("dashboard.html")}><i className="fa-solid fa-house"></i> Done</button>
    </section>}
    <div id="toast" className={`toast${toast ? " show" : ""}`} role="status" aria-live="polite">{toast}</div>
  </div>;
}

