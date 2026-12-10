import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import CommunityCard from "./CommunityCard.jsx";
import DashboardPage from "./DashboardPage.jsx";
import {
  LiveChatPage,
  NotificationCenterPage,
  PurchaseReportPage,
  UserDepositPage,
  UserTransactionPage,
} from "./pages/ActivityPages.jsx";
import {
  AirtimePage,
  DataPage,
  DepositPage,
  ElectricityPage,
  PurchasePage,
} from "./pages/RechargePages.jsx";
import {
  CreateAccountPage,
  LoginPage,
  ProfilePage,
  ReferralPage,
} from "./pages/AccountPages.jsx";

const routes = {
  "/": {
    key: "home",
    title: "PESKY RECHARGE - Secure Card Pin Management",
    description:
      "Secure and reliable card PIN management platform. Trusted by thousands.",
    stylesheet: "css/index.css",
  },
  "/index.html": {
    key: "home",
    title: "PESKY RECHARGE - Secure Card Pin Management",
    description:
      "Secure and reliable card PIN management platform. Trusted by thousands.",
    stylesheet: "css/index.css",
  },
  "/dashboard.html": {
    key: "dashboard",
    title: "PESKY RECHARGE Dashboard",
    stylesheets: [
      "https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.0/css/all.min.css",
      "css/dashboard.css?v=phone-only-v22",
      "css/dashboard-phone-only.css?v=phone-only-v22",
    ],
  },
  "/login.html": {
    key: "login",
    title: "Login - PESKY RECHARGE",
    stylesheets: [
      "css/login.css?v=local-image-v5",
      "https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.0/css/all.min.css",
    ],
  },
  "/create-account.html": {
    key: "create-account",
    title: "Create Account - PESKY RECHARGE",
    stylesheet: "css/create-account.css",
  },
  "/deposit.html": { key: "deposit", title: "Deposit - PESKY RECHARGE", stylesheet: "css/deposit.css" },
  "/purchase.html": { key: "purchase", title: "Purchase - PESKY RECHARGE", stylesheet: "css/purchase.css" },
  "/airtime.html": { key: "airtime", title: "Buy Airtime - PESKY RECHARGE", stylesheet: "css/airtime.css?v=deposit-action-v1" },
  "/data.html": { key: "data", title: "Buy Data - PESKY RECHARGE", stylesheet: "css/data.css?v=deposit-action-v1" },
  "/electricity.html": {
    key: "electricity",
    title: "Electricity - PESKY RECHARGE",
    stylesheets: [
      "css/electricity.css?v=opay-flow-v1",
      "https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.0/css/all.min.css",
    ],
  },
  "/referral.html": { key: "referral", title: "Refer & Earn - PESKY RECHARGE", stylesheet: "css/referral.css" },
  "/purchase-report.html": { key: "purchase-report", title: "Purchase Report - PESKY RECHARGE", stylesheet: "css/purchase-report.css" },
  "/notification-center.html": {
    key: "notification-center",
    title: "Notifications - PESKY RECHARGE",
    stylesheets: [
      "https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.0/css/all.min.css",
      "css/notification-center.css?v=community-v8",
    ],
  },
  "/user-transaction.html": {
    key: "user-transaction",
    title: "Airtime & Data History - PESKY RECHARGE",
    stylesheets: [
      "https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&family=JetBrains+Mono:wght@500;600&display=swap",
      "https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.5.1/css/all.min.css",
      "css/user-transaction.css",
    ],
  },
  "/user-deposit.html": {
    key: "user-deposit",
    title: "Deposit History - PESKY RECHARGE",
    stylesheets: [
      "https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&family=JetBrains+Mono:wght@500;600&display=swap",
      "https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.5.1/css/all.min.css",
      "css/user-deposit.css",
    ],
  },
  "/live-chat.html": { key: "live-chat", title: "Live Chat - PESKY RECHARGE", stylesheet: "css/live-chat.css" },
  "/profile.html": { key: "profile", title: "My Profile - PESKY RECHARGE", stylesheet: "css/profile.css?v=community-v8" },
  "/about.html": {
    key: "about",
    title: "PESKY PURCHASE - About Us",
    stylesheet: "css/about.css?v=community-v8",
  },
  "/contact.html": {
    key: "contact",
    title: "PESKY PURCHASE - Contact Us",
    stylesheet: "css/contact.css?v=community-v8",
  },
  "/faq.html": {
    key: "faq",
    title: "PESKY PURCHASE - FAQ",
    stylesheet: "css/faq.css",
  },
  "/help.html": {
    key: "help",
    title: "PESKY PURCHASE - Help & Support",
    stylesheet: "css/help.css?v=community-v8",
  },
  "/disclaimer.html": {
    key: "disclaimer",
    title: "PESKY PURCHASE - Disclaimer",
    stylesheet: "css/disclaimer.css",
  },
  "/privacy.html": {
    key: "privacy",
    title: "PESKY PURCHASE - Privacy Policy",
    stylesheet: "css/privacy.css",
  },
  "/refund.html": {
    key: "refund",
    title: "PESKY PURCHASE - Refund Policy",
    stylesheet: "css/refund.css",
  },
  "/terms.html": {
    key: "terms",
    title: "PESKY PURCHASE - Terms & Conditions",
    stylesheet: "css/terms.css",
  },
};

function routeFor(pathname) {
  return routes[pathname.toLowerCase()] || routes["/"];
}

function navigateTo(path, options = {}) {
  const destination = new URL(path, window.location.href);
  if (destination.origin !== window.location.origin || !routes[destination.pathname.toLowerCase()]) {
    if (options.replace) window.location.replace(destination.href);
    else window.location.assign(destination.href);
    return;
  }

  const historyMethod = options.replace ? "replaceState" : "pushState";
  window.history[historyMethod]({}, "", `${destination.pathname}${destination.search}${destination.hash}`);
  window.dispatchEvent(new PopStateEvent("popstate"));
  if (destination.hash) {
    window.requestAnimationFrame(() => {
      document.getElementById(destination.hash.slice(1))?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  } else {
    window.scrollTo(0, 0);
  }
}

window.navigateTo = navigateTo;

function PageFooter() {
  return (
    <footer className="footer">
      <p>©2026 PESKY RECHARGE</p>
    </footer>
  );
}

const pageSections = {
  about: {
    heading: "About Us",
    section: "about",
    item: "about-item",
    community: true,
    entries: [
      ["1. Who We Are", <>PESKY RECHARGE is a trusted digital platform providing instant airtime, data, and PIN purchases across all major networks in Nigeria.</>],
      ["2. Our Mission", <>We aim to make digital transactions fast, secure, and reliable, ensuring customers enjoy seamless access to recharge services.</>],
      ["3. Our Vision", <>To become the leading provider of digital recharge solutions, empowering users with convenience and trust.</>],
      ["4. Why Choose Us", <>We deliver PINs instantly, maintain wallet security with SSL encryption, and provide responsive customer support.</>],
      ["5. Customer Support", <>Our team is available to assist you via email: <a href="mailto:peskyrecharge001@gmail.com">peskyrecharge001@gmail.com</a> or WhatsApp: <a href="https://wa.me/2348117831285">08117831285</a>.</>],
    ],
  },
  contact: {
    heading: "Contact Us",
    section: "contact",
    item: "contact-item",
    community: true,
    entries: [
      ["1. Email Support", <>Reach us anytime via email: <a href="mailto:peskyrecharge001@gmail.com">peskyrecharge001@gmail.com</a>. We respond within 24 hours.</>],
      ["2. WhatsApp Support", <>Chat with us instantly on WhatsApp: <a href="https://wa.me/2348117831285">08117831285</a>.</>],
      ["3. Phone Support", <>Call our support line: <a href="tel:+2348110784273">+234 811 078 4273</a>. Available during business hours.</>],
      ["4. Office Address", <>Visit us at: Lagos State, Benue State,  Nigeria.</>],
      ["5. Social Media", <>Follow us on Facebook, Instagram, and Twitter for updates and promotions.</>],
    ],
  },
  help: {
    heading: "PESKY PURCHASE - Help & Support",
    section: "help",
    item: "help-item",
    community: true,
    entries: [
      ["1. How to Deposit", <>Use Paystack or approved payment methods to fund your wallet. Always confirm details before submitting.</>],
      ["2. How to Buy PINs", <>Select your preferred PIN type, confirm purchase, and the PIN will be delivered instantly to your account.</>],
      ["3. Failed Transactions", <>If a transaction fails, funds will be reversed to your wallet balance automatically.</>],
      ["4. Account Security", <>Keep your login details private. Do not share your password with anyone to avoid unauthorized access.</>],
      ["5. Contact Support", <>For assistance, email us at <a href="mailto:peskyrecharge001@gmail.com">peskyrecharge001@gmail.com</a> or WhatsApp: <a href="https://wa.me/2348117831285">08117831285</a>.</>],
    ],
  },
  disclaimer: {
    heading: "PESKY PURCHASE - Disclaimer",
    section: "disclaimer",
    item: "disclaimer-item",
    entries: [
      ["1. Service Limitation", <>PESKY RECHARGE provides digital services such as airtime, data, and PIN purchases. We cannot guarantee uninterrupted service at all times.</>],
      ["2. Transaction Risks", <>Transactions may be delayed or fail due to third-party providers, network issues, or payment gateways. PESKY RECHARGE is not liable for such failures.</>],
      ["3. User Responsibility", <>Users must ensure correct details are entered when making deposits or purchases. Errors caused by incorrect input are the user’s responsibility.</>],
      ["4. No Refunds", <>Once a PIN has been issued, it cannot be refunded or exchanged. All purchases are final.</>],
      ["5. Liability", <>PESKY RECHARGE is not liable for losses caused by service interruptions, incorrect usage, or external system failures.</>],
      ["6. Acceptance", <>By using our platform, you acknowledge and accept this disclaimer in full.</>],
    ],
  },
  privacy: {
    heading: "PESKY PURCHASE - Privacy Policy",
    section: "privacy",
    item: "privacy-item",
    entries: [
      ["1. Data Collection", <>We collect only the information necessary to process deposits, purchases, and maintain your account security.</>],
      ["2. Payment Information", <>All payments are handled securely via Paystack. We do not store your card details on our servers.</>],
      ["3. Account Security", <>Your login credentials must be kept private. PESKY RECHARGE is not responsible for unauthorized access caused by sharing your details.</>],
      ["4. Use of Data", <>Your data is used strictly for processing transactions and improving our services. We do not sell or share your information with third parties.</>],
      ["5. Cookies", <>Our website may use cookies to enhance user experience. You can disable cookies in your browser settings if preferred.</>],
      ["6. Service Providers", <>We rely on third-party providers like Paystack for payment processing. Their policies also apply to your transactions.</>],
      ["7. Updates", <>We may update this Privacy Policy from time to time. Changes will be posted on this page.</>],
      ["8. Contact", <>For privacy concerns, contact us via email: <a href="mailto:peskyrecharge001@gmail.com">peskyrecharge001@gmail.com</a> or WhatsApp: <a href="https://wa.me/2348117831285">08117831285</a>.</>],
    ],
  },
  refund: {
    heading: "PESKY PURCHASE - Refund Policy",
    section: "refund",
    item: "refund-item",
    entries: [
      ["1. No Refunds on PINs", <>Once a PIN has been issued, it cannot be refunded or exchanged. All purchases are final.</>],
      ["2. Failed Transactions", <>If a transaction fails due to system error, funds will be automatically reversed to your wallet balance.</>],
      ["3. Duplicate Payments", <>In case of duplicate payments, the extra amount will be credited back to your wallet after verification.</>],
      ["4. User Errors", <>Refunds will not be issued for mistakes caused by incorrect details entered during deposit or purchase.</>],
      ["5. Third-Party Delays", <>Refunds are not guaranteed for delays caused by network providers or payment gateways.</>],
      ["6. Contact Support", <>For refund-related concerns, contact us via email: <a href="mailto:peskyrecharge001@gmail.com">peskyrecharge001@gmail.com</a> or WhatsApp: <a href="https://wa.me/2348117831285">08117831285</a>.</>],
    ],
  },
  terms: {
    heading: "PESKY PURCHASE - Terms & Conditions",
    section: "terms",
    item: "terms-item",
    entries: [
      ["1. Wallet Usage", <>Your wallet balance can only be used to purchase PINs. Withdrawals or transfers to other users are not allowed.</>],
      ["2. Deposits", <>All deposits must be made through Paystack or approved payment methods. Ensure correct details are entered before confirming.</>],
      ["3. PIN Purchases", <>Purchased PINs are delivered instantly and remain valid until used. No refunds once a PIN has been issued.</>],
      ["4. Balance Requirements", <>If your wallet balance is insufficient, transactions will fail. You must deposit funds before making purchases.</>],
      ["5. Security", <>All payments are processed securely via SSL encryption. Do not share your login details with anyone.</>],
      ["6. Service Availability", <>We strive for instant delivery, but delays may occur due to third-party providers or network issues.</>],
      ["7. User Responsibility", <>You are responsible for entering correct deposit amounts, purchase details, and ensuring your account security.</>],
      ["8. Support", <>For help, contact us via email: <a href="mailto:peskyrecharge001@gmail.com">peskyrecharge001@gmail.com</a> or WhatsApp: <a href="https://wa.me/2348117831285">08117831285</a>.</>],
      ["9. Copyright", <>©2026 PESKY RECHARGE. All rights reserved. Unauthorized use of our platform or content is prohibited.</>],
    ],
  },
};

const faqEntries = [
  ["1. How do I deposit money into my wallet?", "Click the Me icon, then Deposit, enter the amount, click Confirm Deposit, wait for the Paystack popup, and pay via ATM card, transfer, or USSD. Once successful, your wallet balance updates instantly."],
  ["2. How do I purchase a PIN?", "Select your network (MTN, Glo, Airtel, 9mobile), choose denomination and quantity, confirm purchase. PINs are delivered instantly."],
  ["3. Where can I see my purchased PINs?", "Go to Purchase Report in the drawer menu. All PINs are listed line by line."],
  ["4. What happens if I don’t have enough balance?", "The purchase will fail. You must deposit funds first."],
  ["5. Is my payment secure?", "Yes, deposits are processed via Paystack with SSL encryption."],
  ["6. Can I withdraw money from my wallet?", "No, the wallet is only for purchasing PINs. You cannot withdraw funds."],
  ["7. Can I transfer balance to another user?", "No, wallet balance cannot be transferred. It is strictly for PIN purchases."],
  ["8. Do PINs expire?", "No, once purchased they remain valid until used."],
  ["9. How do I contact support?", <>Email: <a href="mailto:peskyrecharge001@gmail.com">peskyrecharge001@gmail.com</a> or WhatsApp: <a href="https://wa.me/2348110784273">08110784273</a>.</>],
];

function InformationPage({ page }) {
  return (
    <>
      <header><h1>{page.heading}</h1></header>
      <section className={page.section}>
        {page.entries.map(([heading, content]) => (
          <div className={page.item} key={heading}>
            <h3>{heading}</h3>
            <p><strong>{content}</strong></p>
          </div>
        ))}
      </section>
      {page.community && <CommunityCard />}
      <PageFooter />
    </>
  );
}

function FAQPage() {
  const [openQuestion, setOpenQuestion] = useState(null);
  return (
    <>
      <header><h1>PESKY PURCHASE - Frequently Asked Questions</h1></header>
      <section className="faq">
        {faqEntries.map(([question, answer], index) => (
          <div className="faq-item" key={question}>
            <button
              className="faq-question"
              aria-expanded={openQuestion === index}
              onClick={() => setOpenQuestion(openQuestion === index ? null : index)}
            >
              {question}
            </button>
            <div className="faq-answer" style={{ display: openQuestion === index ? "block" : "none" }}>
              <p>{answer}</p>
            </div>
          </div>
        ))}
      </section>
      <PageFooter />
    </>
  );
}

function HomePage() {
  const [showOptions, setShowOptions] = useState(false);
  const [ctaHidden, setCtaHidden] = useState(false);
  const [ctaExiting, setCtaExiting] = useState(false);
  const [optionsVisible, setOptionsVisible] = useState(false);

  function showSignupOptions() {
    setCtaExiting(true);
    window.setTimeout(() => {
      setCtaHidden(true);
      setShowOptions(true);
      window.setTimeout(() => setOptionsVisible(true), 10);
    }, 300);
  }

  return (
    <>
      <nav className="navbar">
        <div className="nav-container">
          <img src="img/pesky4.png" alt="Pesky Logo" className="nav-logo" />
          <div className="nav-links">
            <a href="#features" className="nav-link">Features</a>
            <a href="about.html" className="nav-link">About</a>
            <a href="contact.html" className="nav-link">Contact</a>
          </div>
        </div>
      </nav>
      <div className="container">
        <section className="hero">
          <div className="hero-content">
            <img src="img/pesky4.png" alt="Pesky Logo" className="logo-large" />
            <h1 className="headline">Secure Card PIN Management</h1>
            <p className="subheadline">Your trusted platform for safe and easy card PIN management</p>
            <div
              className={`cta-buttons${ctaHidden ? " hidden" : ""}`}
              style={ctaExiting ? { opacity: 0, transform: "translateY(-10px)", pointerEvents: "none" } : undefined}
            >
              <button id="signupBtn" className="btn btn-primary" onClick={showSignupOptions}>Get Started</button>
              <button onClick={() => navigateTo("login.html")} className="btn btn-secondary">Login</button>
            </div>
            <div
              id="options"
              className={showOptions ? "" : "hidden"}
              style={showOptions ? {
                opacity: optionsVisible ? 1 : 0,
                transform: optionsVisible ? "translateY(0)" : "translateY(10px)",
                transition: optionsVisible ? "all 0.4s ease-out" : undefined,
              } : undefined}
            >
              <button onClick={() => navigateTo("create-account.html")} className="btn btn-primary">Create Account</button>
              <button onClick={() => navigateTo("login.html")} className="btn btn-secondary">Login to Existing Account</button>
            </div>
          </div>
          <div className="hero-decoration"></div>
        </section>
        <section className="features" id="features">
          <h2>Why Choose PESKY?</h2>
          <div className="features-grid">
            <div className="feature-card"><div className="feature-icon">🛡️</div><h3>Maximum Security</h3><p>Your data is encrypted and protected with industry-leading security standards</p></div>
            <div className="feature-card"><div className="feature-icon">⚡</div><h3>Fast & Reliable</h3><p>Process transactions instantly with our optimized platform</p></div>
            <div className="feature-card"><div className="feature-icon">💳</div><h3>Easy to Use</h3><p>Simple interface designed for everyone, no technical knowledge needed</p></div>
            <div className="feature-card"><div className="feature-icon">🎯</div><h3>24/7 Support</h3><p>Our dedicated support team is always ready to help you</p></div>
          </div>
          <div className="trust-indicators-bottom">
            <div className="trust-item-bottom"><span className="trust-icon-bottom">🔒</span><span className="trust-text-bottom">Bank-Level Security</span></div>
            <div className="trust-item-bottom"><span className="trust-icon-bottom">✓</span><span className="trust-text-bottom">Trusted by Paystack</span></div>
            <div className="trust-item-bottom"><span className="trust-icon-bottom">⚡</span><span className="trust-text-bottom">Instant Processing</span></div>
          </div>
        </section>
      </div>
      <CommunityCard />
      <footer className="footer">
        <div className="footer-content">
          <p>© 2024 PESKY RECHARGE. All rights reserved.</p>
          <div className="footer-links">
            <a href="privacy.html">Privacy Policy</a>
            <a href="terms.html">Terms of Service</a>
            <a href="contact.html">Contact Us</a>
          </div>
        </div>
      </footer>
    </>
  );
}

function App() {
  const [locationValue, setLocationValue] = useState(
    `${window.location.pathname}${window.location.search}${window.location.hash}`,
  );
  const routeLocation = new URL(locationValue, window.location.origin);
  const page = routeFor(routeLocation.pathname.toLowerCase());
  const pageInstanceKey = `${page.key}:${routeLocation.pathname.toLowerCase()}${routeLocation.search}`;

  useEffect(() => {
    document.title = page.title;
    const description = document.querySelector('meta[name="description"]');
    if (page.description) {
      if (description) description.setAttribute("content", page.description);
      else {
        const meta = document.createElement("meta");
        meta.name = "description";
        meta.content = page.description;
        document.head.appendChild(meta);
      }
    } else if (description) {
      description.remove();
    }

    document.querySelectorAll("[data-spa-page-stylesheet]").forEach((stylesheet) => stylesheet.remove());
    const stylesheets = page.stylesheets || [page.stylesheet];
    stylesheets.forEach((href, index) => {
      const stylesheet = document.createElement("link");
      stylesheet.dataset.spaPageStylesheet = String(index);
      stylesheet.rel = "stylesheet";
      stylesheet.href = href.startsWith("http") ? href : `/${href}`;
      document.head.appendChild(stylesheet);
    });
  }, [page]);

  useEffect(() => {
    if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return undefined;

    const registerServiceWorker = () => {
      navigator.serviceWorker.register("/sw.js").catch((error) => {
        console.error("Service Worker Error:", error);
      });
    };

    if (document.readyState === "complete") registerServiceWorker();
    else window.addEventListener("load", registerServiceWorker, { once: true });

    return () => window.removeEventListener("load", registerServiceWorker);
  }, []);

  useEffect(() => {
    const onPopState = () => {
      setLocationValue(`${window.location.pathname}${window.location.search}${window.location.hash}`);
    };
    const onClick = (event) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const anchor = event.target.closest("a");
      if (!anchor || anchor.target || anchor.hasAttribute("download")) return;
      const destination = new URL(anchor.href, window.location.href);
      if (destination.origin !== window.location.origin || !routes[destination.pathname.toLowerCase()]) return;

      event.preventDefault();
      navigateTo(destination.href);
    };

    window.addEventListener("popstate", onPopState);
    document.addEventListener("click", onClick);
    return () => {
      window.removeEventListener("popstate", onPopState);
      document.removeEventListener("click", onClick);
    };
  }, []);

  if (page.key === "home") return <HomePage key={pageInstanceKey} />;
  if (page.key === "faq") return <FAQPage key={pageInstanceKey} />;
  if (page.key === "dashboard") return <DashboardPage key={pageInstanceKey} />;
  if (page.key === "login") return <LoginPage key={pageInstanceKey} />;
  if (page.key === "create-account") return <CreateAccountPage key={pageInstanceKey} />;
  if (page.key === "deposit") return <DepositPage key={pageInstanceKey} />;
  if (page.key === "purchase") return <PurchasePage key={pageInstanceKey} />;
  if (page.key === "airtime") return <AirtimePage key={pageInstanceKey} />;
  if (page.key === "data") return <DataPage key={pageInstanceKey} />;
  if (page.key === "electricity") return <ElectricityPage key={pageInstanceKey} />;
  if (page.key === "referral") return <ReferralPage key={pageInstanceKey} />;
  if (page.key === "profile") return <ProfilePage key={pageInstanceKey} />;
  if (page.key === "purchase-report") return <PurchaseReportPage key={pageInstanceKey} />;
  if (page.key === "notification-center") return <NotificationCenterPage key={pageInstanceKey} />;
  if (page.key === "user-transaction") return <UserTransactionPage key={pageInstanceKey} />;
  if (page.key === "user-deposit") return <UserDepositPage key={pageInstanceKey} />;
  if (page.key === "live-chat") return <LiveChatPage key={pageInstanceKey} />;
  return <InformationPage key={pageInstanceKey} page={pageSections[page.key]} />;
}

createRoot(document.getElementById("root")).render(<App />);
