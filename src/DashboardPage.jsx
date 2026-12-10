import React, { useEffect, useRef, useState } from "react";
import CommunityCard from "./CommunityCard.jsx";
import { loadScript } from "./loadScript.js";
import { getSupabaseClient } from "./supabaseClient.js";

export default function DashboardPage() {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [setupError, setSetupError] = useState("");
  const toggleRef = useRef(null);
  const drawerRef = useRef(null);

  useEffect(() => {
    let cancelled = false;
    let stopDashboard;

    async function initialize() {
      await getSupabaseClient();
      await loadScript("/javascript/notifications.js", () => typeof window.notificationsEnabled === "function");
      await loadScript("/javascript/dashboard.js?v=dashboard-name-v21", () => typeof window.initializeDashboard === "function");

      if (cancelled) return;
      if (typeof window.initializeDashboard !== "function") {
        throw new Error("Dashboard logic did not initialize.");
      }
      stopDashboard = window.initializeDashboard();
    }

    initialize().catch((error) => {
      console.error("Unable to initialize dashboard:", error);
      if (!cancelled) setSetupError("Dashboard services could not be loaded. Please refresh and try again.");
    });

    return () => {
      cancelled = true;
      if (typeof stopDashboard === "function") stopDashboard();
    };
  }, []);

  useEffect(() => {
    if (!drawerOpen) return undefined;

    function closeDrawer(event) {
      if (toggleRef.current?.contains(event.target) || drawerRef.current?.contains(event.target)) return;
      setDrawerOpen(false);
    }

    document.addEventListener("click", closeDrawer);
    return () => document.removeEventListener("click", closeDrawer);
  }, [drawerOpen]);

  function convertAirtime() {
    const message = encodeURIComponent("Hello PESKY RECHARGE, I want to convert airtime to cash.");
    window.open(`https://wa.me/2348117831285?text=${message}`, "_blank", "noopener,noreferrer");
  }

  return (
    <>
      <header className="header">
        <div className="header-left">
          <img src="img/pesky4.png" alt="Pesky Logo" className="logo-left" />
        </div>
        <div className="header-center">
          <h1>PESKY RECHARGE</h1>
        </div>
        <div className="header-right">
          <div
            ref={toggleRef}
            className="menu-toggle"
            role="button"
            tabIndex={0}
            aria-label="Open menu"
            aria-expanded={drawerOpen}
            onClick={() => setDrawerOpen((open) => !open)}
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                setDrawerOpen((open) => !open);
              }
            }}
          >
            <span></span><span></span><span></span>
          </div>
        </div>
      </header>

      <div id="notificationPopup" className="notification-popup">
        <div className="notification-box">
          <h3 id="notificationTitle"></h3>
          <p id="notificationMessage"></p>
        </div>
      </div>

      {setupError && <p className="dashboard-setup-error" role="alert">{setupError}</p>}

      <section className="dashboard-summary" aria-label="Wallet summary">
        <div className="wallet-card">
          <span className="wallet-icon"><i className="fa-solid fa-wallet" aria-hidden="true"></i></span>
          <span className="wallet-copy"><span>Wallet Balance</span><strong id="walletBalance">₦0.00</strong></span>
          <a href="deposit.html" className="top-up-btn"><i className="fa-solid fa-plus" aria-hidden="true"></i> Top Up</a>
        </div>
        <div className="welcome-card">
          <img className="welcome-art" src="img/hero1.jpg" alt="Welcome to Pesky Recharge" />
          <div className="welcome-copy">
            <span>Welcome back,</span>
            <strong id="dashboardUserName">Loading...</strong>
            <p>Thank you for choosing Pesky Recharge</p>
          </div>
        </div>
      </section>

      <section className="hero" aria-label="Featured airtime offer">
        <div className="hero-slider">
          <img src="img/hero2.jpg" alt="Airtime discounts elevated" className="slide active" />
        </div>
      </section>

      <main className="network-grid" aria-label="Recharge services">
        <a href="/purchase.html?network=MTN" className="card mtn">
          <span className="network-logo"><img src="img/mtn1.png" alt="MTN" /></span>
          <span className="card-network">MTN</span>
          <span className="card-action">Generate PIN <i className="fa-solid fa-chevron-right"></i></span>
        </a>
        <a href="/purchase.html?network=GLO" className="card glo">
          <span className="network-logo"><img src="img/glo2.png" alt="Glo" /></span>
          <span className="card-network">Glo</span>
          <span className="card-action">Generate PIN <i className="fa-solid fa-chevron-right"></i></span>
        </a>
        <a href="/purchase.html?network=AIRTEL" className="card airtel">
          <span className="network-logo"><img src="img/airtel3.png" alt="Airtel" /></span>
          <span className="card-network">Airtel</span>
          <span className="card-action">Generate PIN <i className="fa-solid fa-chevron-right"></i></span>
        </a>
        <a href="/purchase.html?network=9MOBILE" className="card nmobile">
          <span className="network-logo"><img src="img/9mobile4.png" alt="9mobile" /></span>
          <span className="card-network">9mobile</span>
          <span className="card-action">Generate PIN <i className="fa-solid fa-chevron-right"></i></span>
        </a>
        <a href="airtime.html" className="card airtime">
          <span className="card-icon" aria-hidden="true"><i className="fa-solid fa-mobile-screen-button"></i></span>
          <span className="card-network">Airtime</span>
          <span className="card-action">Buy Airtime <i className="fa-solid fa-chevron-right"></i></span>
        </a>
        <a href="data.html" className="card data" aria-label="Buy data">
          <span className="card-icon" aria-hidden="true"><i className="fa-solid fa-database"></i></span>
          <span className="card-network">Data</span>
          <span className="card-action">Buy Data <i className="fa-solid fa-chevron-right"></i></span>
        </a>
        <a href="electricity.html" className="card electricity">
          <span className="card-icon" aria-hidden="true"><i className="fa-solid fa-bolt"></i></span>
          <span className="card-network">Electricity</span>
          <span className="card-action">Pay Bill <i className="fa-solid fa-chevron-right"></i></span>
        </a>
        <div className="card cable coming-soon-card" role="button" aria-disabled="true" aria-label="Cable TV coming soon">
          <span className="card-icon" aria-hidden="true"><i className="fa-solid fa-tv"></i></span>
          <span className="card-network">Cable TV</span>
          <span className="card-action"><span className="coming-soon-label">Coming Soon</span></span>
        </div>
        <div className="card convert-airtime">
          <button type="button" className="convert-airtime-main" data-convert-airtime aria-label="Convert Airtime to Cash via WhatsApp" onClick={convertAirtime}>
            <span className="card-icon" aria-hidden="true"><i className="fa-solid fa-money-bill-transfer"></i></span>
            <span className="card-network">Convert Airtime</span>
            <span className="card-action">Cash <i className="fa-solid fa-chevron-right"></i></span>
          </button>
          <a href="https://wa.me/2348117831285?text=Hello%20PESKY%20RECHARGE%2C%20I%20want%20to%20convert%20airtime%20to%20cash." target="_blank" rel="noopener noreferrer" className="chat-with-us-mini" aria-label="Chat with us on WhatsApp">
            <i className="fa-brands fa-whatsapp" aria-hidden="true"></i> Chat Us
          </a>
        </div>
      </main>

      <a className="refer-card" href="referral.html">
        <span className="refer-icon"><i className="fa-solid fa-users" aria-hidden="true"></i></span>
        <span className="refer-copy"><strong>Refer &amp; Earn</strong><small>Invite friends and earn rewards</small></span>
        <span className="refer-cta">Invite Now <i className="fa-solid fa-arrow-right"></i></span>
      </a>

      <section className="promo"><img src="img/peskyb.jpg" alt="Pesky Promo" className="promo-img" /></section>

      <div className="bottom-bar">
        <a href="dashboard.html" className="nav-item nav-left">
          <span className="nav-icon"><i className="fa-solid fa-house" aria-hidden="true"></i></span>
          <span className="nav-text">Home</span>
        </a>
        <a href="purchase-report.html" className="nav-item nav-center">
          <span className="nav-icon"><i className="fa-solid fa-clock-rotate-left" aria-hidden="true"></i></span>
          <span className="nav-text">History</span>
        </a>
        <a href="notification-center.html" className="nav-item nav-notifications" aria-label="Notifications">
          <span className="nav-icon-wrap">
            <span className="nav-icon" aria-hidden="true"><i className="fa-solid fa-bell"></i></span>
            <span id="notificationCountBadge" className="nav-badge" aria-live="polite" hidden></span>
          </span>
          <span className="nav-text">Alerts</span>
        </a>
        <a href="deposit.html" className="nav-item nav-right">
          <span className="nav-icon"><i className="fa-solid fa-wallet" aria-hidden="true"></i></span>
          <span className="nav-text">Deposit</span>
        </a>
      </div>

      <div ref={drawerRef} className={`drawer${drawerOpen ? " open" : ""}`} id="drawer">
        <div className="drawer-content">
          <h3>Menu</h3>
          <ul>
            <li><a className="drawer-link" href="purchase-report.html"><span className="drawer-link-icon"><i className="fa-solid fa-receipt" aria-hidden="true"></i></span><span>Your Purchase History</span></a></li>
            <li><a className="drawer-link" href="user-transaction.html"><span className="drawer-link-icon"><i className="fa-solid fa-mobile-screen-button" aria-hidden="true"></i></span><span>Airtime &amp; Data History</span></a></li>
            <li><a className="drawer-link" href="help.html"><span className="drawer-link-icon"><i className="fa-regular fa-circle-question" aria-hidden="true"></i></span><span>Help &amp; Support</span></a></li>
            <li><a className="drawer-link" href="user-deposit.html"><span className="drawer-link-icon"><i className="fa-solid fa-building-columns" aria-hidden="true"></i></span><span>Deposit History</span></a></li>
            <li><a className="drawer-link" href="about.html"><span className="drawer-link-icon"><i className="fa-solid fa-circle-info" aria-hidden="true"></i></span><span>About Us</span></a></li>
            <li><a className="drawer-link" href="contact.html"><span className="drawer-link-icon"><i className="fa-regular fa-envelope" aria-hidden="true"></i></span><span>Contact Us</span></a></li>
            <li><a className="drawer-link" href="live-chat.html"><span className="drawer-link-icon"><i className="fa-regular fa-comments" aria-hidden="true"></i></span><span>Live Chat</span></a></li>
            <li><a className="drawer-link" href="profile.html"><span className="drawer-link-icon"><i className="fa-regular fa-user" aria-hidden="true"></i></span><span>My Profile</span></a></li>
            <li className="drawer-referral-item">
              <div className="drawer-referral-card">
                <div className="drawer-referral-heading">
                  <span className="drawer-referral-icon"><i className="fa-solid fa-gift" aria-hidden="true"></i></span>
                  <div><strong>Refer &amp; Earn</strong><span>Earn ₦100</span></div>
                </div>
                <p>Get ₦100 in your wallet after your friend’s first successful airtime or data purchase.</p>
                <a className="drawer-referral-cta" href="referral.html">Start referring <i className="fa-solid fa-arrow-right" aria-hidden="true"></i></a>
              </div>
            </li>
            <li className="drawer-logout-item">
              <button id="logoutBtn" className="logout-btn" type="button">
                <span className="drawer-link-icon"><i className="fa-solid fa-arrow-right-from-bracket" aria-hidden="true"></i></span><span>Logout</span>
              </button>
            </li>
          </ul>
        </div>
      </div>

      <div id="pwaBannerContainer" className="pwa-banner">
        <div className="pwa-banner-content">
          <div className="pwa-icon"><span className="pwa-emoji">📲</span></div>
          <div className="pwa-text">
            <h3>Install PESKY RECHARGE</h3>
            <p>Add PESKY RECHARGE to your home screen for faster access and seamless updates.</p>
          </div>
        </div>
        <div className="pwa-actions">
          <button id="pwaInstallBtn" className="pwa-install-btn shake-animation" type="button">INSTALL APP</button>
        </div>
      </div>

      <CommunityCard />

      <footer className="footer">
        <div className="footer-links">
          <ul>
            <li><a href="faq.html">FAQ</a></li>
            <li><a href="disclaimer.html">Disclaimer</a></li>
            <li><a href="privacy.html">Privacy Policy</a></li>
            <li><a href="refund.html">Refund Policy</a></li>
            <li><a href="terms.html">Terms &amp; Conditions</a></li>
            <li><a href="about.html">About Us</a></li>
          </ul>
        </div>
        <p>©2026 PESKY RECHARGE</p>
      </footer>
    </>
  );
}
