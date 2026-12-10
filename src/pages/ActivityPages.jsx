import React, { useEffect, useMemo, useRef, useState } from "react";
import { getSupabaseClient } from "../supabaseClient.js";

function redirectToLogin() {
  const returnPath = `${window.location.pathname}${window.location.search}${window.location.hash}`;
  const target = `/login.html?redirect=${encodeURIComponent(returnPath)}`;
  if (typeof window.navigateTo === "function") window.navigateTo(target, { replace: true });
  else window.location.replace(target);
}

function navigateTo(path) {
  if (typeof window.navigateTo === "function") window.navigateTo(path);
  else window.location.assign(path);
}

function errorText(error, fallback) {
  return error && error.message ? error.message : fallback;
}

function formatCurrency(value) {
  const amount = Number.parseFloat(value || 0);
  return (Number.isFinite(amount) ? amount : 0).toLocaleString("en-NG", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function normalizeStatus(value) {
  const status = String(value || "completed").toLowerCase();
  return ["completed", "pending", "failed"].includes(status) ? status : "other";
}

function Pagination({ page, total, itemsPerPage, onPageChange }) {
  const totalPages = Math.ceil(total / itemsPerPage) || 1;
  const start = total ? (page - 1) * itemsPerPage + 1 : 0;
  const end = Math.min(page * itemsPerPage, total);
  return (
    <footer className="pagination-bar">
      <span className="record-count">
        Showing <strong>{start} - {end}</strong> of <strong>{total}</strong> records
      </span>
      <div className="pagination-buttons">
        <button className="btn-page" disabled={page <= 1} onClick={() => onPageChange(page - 1)} aria-label="Previous page">
          <i className="fa-solid fa-chevron-left" aria-hidden="true"></i>
        </button>
        <span className="page-indicator">Page {page} of {totalPages}</span>
        <button className="btn-page" disabled={page >= totalPages} onClick={() => onPageChange(page + 1)} aria-label="Next page">
          <i className="fa-solid fa-chevron-right" aria-hidden="true"></i>
        </button>
      </div>
    </footer>
  );
}

function ReceiptModal({ kind, item, onClose }) {
  const [copyError, setCopyError] = useState("");
  if (!item) return null;

  const isDeposit = kind === "deposit";
  const isAdminCredit = isDeposit && String(item.payment_method || "").toLowerCase() === "admin_credit";
  const status = normalizeStatus(item.status);
  const amount = formatCurrency(isDeposit ? item.amount : item.charged_amount);
  const faceAmount = formatCurrency(item.amount);
  const method = isAdminCredit
    ? "PESKY RECHARGE"
    : String(item.payment_method || "bank_transfer").replace("_", " ").toUpperCase();
  const type = String(item.purchase_type || "N/A").toLowerCase();
  const network = String(item.network || "Provider").toUpperCase();
  const timestamp = item.created_at ? new Date(item.created_at).toLocaleString() : "N/A";
  const completedTimestamp = item.completed_at ? new Date(item.completed_at).toLocaleString() : timestamp;
  const phone = item.phone_number || "N/A";
  const bundle = item.data_bundle || `${item.data_size || ""} ${item.data_unit || "MB"}`.trim();

  async function copyReference() {
    try {
      await navigator.clipboard.writeText(String(isDeposit ? item.reference || "N/A" : item.provider_reference || "N/A"));
      window.alert(isAdminCredit ? "Credit reference copied to clipboard!" : isDeposit ? "Deposit reference copied to clipboard!" : "Copied to clipboard!");
      setCopyError("");
    } catch (error) {
      setCopyError("Clipboard access is unavailable in this browser.");
    }
  }

  let summary;
  let statusLabel;
  if (isDeposit) {
    if (isAdminCredit) {
      statusLabel = status === "completed" ? "Credit Received" : status === "pending" ? "Credit Pending" : "Credit Failed";
      summary = status === "completed"
        ? <>Your account received a credit of <strong>₦{amount}</strong> from <strong>Pesky Recharge</strong>.</>
        : status === "pending"
          ? <>Your credit of <strong>₦{amount}</strong> from <strong>Pesky Recharge</strong> is processing.</>
          : <>Your credit of <strong>₦{amount}</strong> from <strong>Pesky Recharge</strong> failed.</>;
    } else {
      statusLabel = status === "completed" ? "Deposit Successful" : status === "pending" ? "Deposit Pending" : "Deposit Failed";
      summary = status === "completed"
        ? <>Your account was successfully credited with <strong>₦{amount}</strong> via <strong>{method}</strong>.</>
        : status === "pending"
          ? <>Your funding of <strong>₦{amount}</strong> via <strong>{method}</strong> is currently processing.</>
          : <>Your deposit attempt of <strong>₦{amount}</strong> via <strong>{method}</strong> failed or was cancelled.</>;
    }
  } else {
    statusLabel = status === "completed" ? "Transaction Successful" : status === "pending" ? "Transaction Pending" : "Transaction Failed";
    summary = type === "data"
      ? <>Your transaction was successful! You purchased <strong>{network} {bundle}</strong> for <strong>{phone}</strong> at <strong>₦{amount}</strong>.</>
      : <>Your transaction was successful! You topped up <strong>₦{faceAmount}</strong> Airtime on <strong>{network} ({phone})</strong> for <strong>₦{amount}</strong>.</>;
  }

  const badgeStyle = status === "pending"
    ? { backgroundColor: "var(--accent-yellow)" }
    : status === "failed" || status === "other"
      ? { backgroundColor: "var(--accent-red)" }
      : undefined;
  const statusStyle = status === "pending"
    ? { color: "var(--accent-yellow)" }
    : status === "failed" || status === "other"
      ? { color: "var(--accent-red)" }
      : undefined;

  return (
    <div className="modal-overlay" onClick={(event) => event.target === event.currentTarget && onClose()}>
      <div className="receipt-card-wrapper" role="dialog" aria-modal="true" aria-label={isAdminCredit ? "Pesky Recharge credit receipt" : isDeposit ? "Deposit receipt" : "Transaction receipt"}>
        <button className="close-modal-btn" onClick={onClose} aria-label="Close receipt">
          <i className="fa-solid fa-xmark" aria-hidden="true"></i>
        </button>
        <div id="printableReceiptArea" className="opay-receipt">
          <div className="opay-header">
            <div className="opay-icon-badge" style={badgeStyle}>
              <i className={`fa-solid ${status === "pending" ? "fa-clock" : status === "failed" || status === "other" ? "fa-xmark" : isDeposit ? "fa-check" : "fa-check"}`} aria-hidden="true"></i>
            </div>
            <span className="opay-status-label" style={statusStyle}>{statusLabel}</span>
            <h2 className="opay-amount">{isDeposit ? "+" : ""}₦{amount}</h2>
            <span className="opay-timestamp">{isDeposit ? completedTimestamp : timestamp}</span>
          </div>

          <div className="summary-box">
            <i className={`summary-icon fa-solid ${isDeposit ? "fa-circle-check" : "fa-circle-info"}`} aria-hidden="true"></i>
            <p>{summary}</p>
          </div>

          <div className="serrated-divider">
            <div className="cutout cutout-left"></div>
            <div className="cutout cutout-right"></div>
          </div>

          <div className="opay-details">
            {isDeposit ? (
              isAdminCredit ? (
                <>
                  <ReceiptRow label="Transaction Type" value="Credit from Pesky Recharge" bold green />
                  <ReceiptRow label="Credit Source" value="Pesky Recharge" />
                  <ReceiptRow label="Amount Credited" value={`₦${amount}`} bold green />
                  <ReceiptRow label="Credit Time" value={completedTimestamp} />
                </>
              ) : (
                <>
                  <ReceiptRow label="Transaction Type" value="Wallet Deposit" bold green />
                  <ReceiptRow label="Payment Method" value={method} />
                  <ReceiptRow label="Amount Credited" value={`₦${amount}`} bold green />
                  <ReceiptRow label="Initiated Time" value={timestamp} />
                  <ReceiptRow label="Completion Time" value={completedTimestamp} />
                </>
              )
            ) : (
              <>
                <ReceiptRow label="Transaction Type" value={type === "data" ? "Data Purchase" : "Airtime Top-up"} bold />
                <ReceiptRow label="Network Provider" value={network} />
                <ReceiptRow label="Recipient Phone" value={phone} />
                {type === "data" && (
                  <>
                    <ReceiptRow label="Package Purchased" value={bundle || "N/A"} />
                    <ReceiptRow label="Plan Validity" value={item.validity || "Standard"} />
                  </>
                )}
                <ReceiptRow label="Face Amount" value={`₦${faceAmount}`} />
                <ReceiptRow label="Amount Charged" value={`₦${amount}`} bold green />
              </>
            )}
          </div>

          <div className="solid-divider"></div>
          <div className="opay-meta">
            <div className="meta-row">
              <span className="row-label">{isAdminCredit ? "Credit Ref:" : isDeposit ? "Deposit Ref:" : "Provider Ref:"}</span>
              <button type="button" className="copy-pill" onClick={copyReference}>
                <span className="mono">{isDeposit ? item.reference || "N/A" : item.provider_reference || "N/A"}</span>
                <i className="fa-regular fa-copy" aria-hidden="true"></i>
              </button>
            </div>
            <div className="meta-row">
              <span className="row-label">{isAdminCredit ? "Credit Record ID:" : isDeposit ? "Record ID:" : "Transaction ID:"}</span>
              <span className="mono text-muted">{isDeposit ? (item.id ? `#DEP-${item.id}` : "N/A") : item.id || "N/A"}</span>
            </div>
          </div>
          {copyError && <p role="status">{copyError}</p>}
          <div className="opay-watermark">
            <i className="fa-solid fa-shield-halved" aria-hidden="true"></i>
            <span>{isAdminCredit ? "Official Pesky Recharge Credit Receipt" : isDeposit ? "Official Verified Electronic Deposit Receipt" : "Official Secure Electronic Payment Receipt"}</span>
          </div>
        </div>
        <div className="modal-footer">
          <button className="btn-opay-green" onClick={() => window.print()}>
            <i className="fa-solid fa-download" aria-hidden="true"></i> {isDeposit ? "Download / Print Receipt" : "Save / Print Receipt"}
          </button>
        </div>
      </div>
    </div>
  );
}

function ReceiptRow({ label, value, bold = false, green = false }) {
  return (
    <div className="opay-row">
      <span className="row-label">{label}</span>
      <span className={`row-val${bold ? " bold" : ""}${green ? " text-green" : ""}`}>{value}</span>
    </div>
  );
}

export function PurchaseReportPage() {
  const [report, setReport] = useState({ loading: true, email: "", pins: [], message: "" });
  const [reportDate] = useState(() => new Date().toLocaleString());

  useEffect(() => {
    let active = true;
    let channel;

    async function loadLatestPurchase(client, user) {
      const { data: customerData } = await client
        .from("customers")
        .select("other_name")
        .eq("auth_id", user.id)
        .single();
      const { data, error } = await client
        .from("pin_purchases")
        .select("network, denomination, quantity, total_cost, pins, created_at")
        .eq("auth_id", user.id)
        .order("created_at", { ascending: false })
        .limit(1);
      if (!active) return;
      if (error) {
        console.error("Error loading purchase:", error);
        setReport((current) => ({ ...current, loading: false, message: "Unable to load your purchase report." }));
        return;
      }
      if (!data || !data.length) {
        setReport({ loading: false, email: user.email || "Customer", pins: [], message: "No purchases found." });
        return;
      }

      let pins = data[0].pins;
      if (typeof pins === "string") {
        try {
          pins = JSON.parse(pins);
        } catch {
          pins = [];
        }
      }
      if (!Array.isArray(pins) || pins.length === 0) {
        setReport({ loading: false, email: user.email || "Customer", pins: [], message: "This purchase has no PIN details." });
        return;
      }

      if ("speechSynthesis" in window && typeof window.SpeechSynthesisUtterance === "function") {
        const name = customerData?.other_name || "Friend";
        [ `Hello ${name}, please print the first purchase before making another purchase. Otherwise the new purchase will replace the old one.`, `Thank you ${name}, for using Pesky Recharge.` ]
          .forEach((text) => {
            const utterance = new window.SpeechSynthesisUtterance(text);
            utterance.lang = "en-US";
            utterance.pitch = 1;
            utterance.rate = 1;
            window.speechSynthesis.speak(utterance);
          });
      }
      setReport({
        loading: false,
        email: user.email || "Customer",
        pins: pins.map((pin) => ({ ...(pin && typeof pin === "object" ? pin : {}), purchase: data[0] })),
        message: "",
      });
    }

    async function initialize() {
      try {
        const client = await getSupabaseClient();
        const { data, error } = await client.auth.getUser();
        if (!active) return;
        if (error || !data?.user) {
          redirectToLogin();
          return;
        }
        await loadLatestPurchase(client, data.user);
        if (!active) return;
        channel = client.channel(`purchase-report-${data.user.id}`)
          .on("postgres_changes", {
            event: "INSERT",
            schema: "public",
            table: "pin_purchases",
            filter: `auth_id=eq.${data.user.id}`,
          }, () => loadLatestPurchase(client, data.user))
          .subscribe();
      } catch (error) {
        console.error("Unable to load purchase report:", error);
        if (active) setReport({ loading: false, email: "", pins: [], message: "Unable to load your purchase report." });
      }
    }

    initialize();
    return () => {
      active = false;
      if (channel) getSupabaseClient().then((client) => client.removeChannel(channel)).catch((error) => console.error("Unable to close purchase updates:", error));
    };
  }, []);

  const logos = { MTN: "mtn1.png", GLO: "glo2.png", AIRTEL: "airtel3.png", "9MOBILE": "9mobile4.png" };
  return (
    <>
      <div className="report-container">
        <h1>PESKY RECHARGE - Purchase Report</h1>
        <p>User: <span>{report.email}</span></p>
        <p>Date: <span>{reportDate}</span></p>
        <div className="cards-container">
          {report.loading ? <p>Loading your purchase report...</p> : report.message ? <p>{report.message}</p> : report.pins.map((pin, index) => {
            const network = String(pin.purchase.network || "").toUpperCase();
            const createdAt = new Date(pin.purchase.created_at);
            const digits = String(pin.pin || "").replace(/\D/g, "");
            const formattedPin = digits ? digits.replace(/(.{4})/g, "$1-").replace(/-$/, "") : "N/A";
            return (
              <div className="recharge-card" key={`${pin.purchase.created_at}-${pin.serial || index}-${index}`}>
                <div className="card-header">
                  <span className="reference">Ref: Pesky-Recharge</span>
                  <div className="card-branding">
                    <span className="amount">₦{pin.purchase.denomination || "0"}</span>
                    <img src={`img/${logos[network] || ""}`} className="network-logo" alt={`${network} logo`} />
                  </div>
                </div>
                <p className="card-detail">S/N: {pin.serial || "N/A"}</p>
                <p className="card-detail pin">PIN: {formattedPin}</p>
                <p className="card-detail">Dial *311*PIN#&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;{createdAt.toLocaleTimeString()}.</p>
                <p className="card-detail">Date: {createdAt.toLocaleDateString()}</p>
              </div>
            );
          })}
        </div>
      </div>
      <div className="buttons">
        <button onClick={() => window.print()} className="print-btn print-primary">🖨️ Print Report</button>
        <button onClick={() => window.print()} className="print-btn print-secondary">🖨️ Print / Save PDF</button>
      </div>
    </>
  );
}

export function NotificationCenterPage() {
  const [user, setUser] = useState(null);
  const [notifications, setNotifications] = useState([]);
  const [readIds, setReadIds] = useState([]);
  const [filter, setFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
    let active = true;
    let channel;
    const lifetime = 30 * 24 * 60 * 60 * 1000;
    const notExpired = (item) => {
      if (!item?.created_at) return true;
      const date = new Date(item.created_at).getTime();
      return Number.isNaN(date) || date >= Date.now() - lifetime;
    };

    async function initialize() {
      try {
        const client = await getSupabaseClient();
        const { data: authData, error: authError } = await client.auth.getUser();
        if (!active) return;
        if (authError || !authData?.user) {
          redirectToLogin();
          return;
        }
        const currentUser = authData.user;
        if (active) setUser(currentUser);

        const cutoff = new Date(Date.now() - lifetime).toISOString();
        const { data: notifData, error: notifError } = await client.from("notifications")
          .select("id, title, message, created_at, created_by")
          .gte("created_at", cutoff)
          .order("created_at", { ascending: false });
        if (notifError) {
          console.error("Error loading notifications:", notifError);
          if (active) {
            setLoadError(true);
            setLoading(false);
          }
          return;
        }
        const { data: readsData, error: readsError } = await client.from("notification_reads")
          .select("notification_id")
          .eq("user_id", currentUser.id);
        if (readsError) console.error("Error loading read notifications:", readsError);
        if (!active) return;
        setNotifications((notifData || []).filter(notExpired));
        setReadIds((readsData || []).map((row) => String(row.notification_id)));
        setLoading(false);

        channel = client.channel(`notifications-${currentUser.id}`)
          .on("postgres_changes", { event: "INSERT", schema: "public", table: "notifications" }, (payload) => {
            if (!payload?.new || !notExpired(payload.new)) return;
            setNotifications((items) => [payload.new, ...items.filter((item) => String(item.id) !== String(payload.new.id))].filter(notExpired));
          })
          .on("postgres_changes", {
            event: "INSERT",
            schema: "public",
            table: "notification_reads",
            filter: `user_id=eq.${currentUser.id}`,
          }, (payload) => {
            const id = payload?.new?.notification_id;
            if (id) setReadIds((ids) => ids.includes(String(id)) ? ids : [...ids, String(id)]);
          })
          .subscribe();
      } catch (error) {
        console.error("Unable to verify notification access:", error);
        if (active) {
          setLoadError(true);
          setLoading(false);
        }
      }
    }

    initialize();
    return () => {
      active = false;
      if (channel) getSupabaseClient().then((client) => client.removeChannel(channel)).catch((error) => console.error("Unable to close notification updates:", error));
    };
  }, []);

  const activeNotifications = useMemo(() => notifications.filter((item) => {
    if (!item?.created_at) return true;
    const created = new Date(item.created_at).getTime();
    return Number.isNaN(created) || created >= Date.now() - 30 * 24 * 60 * 60 * 1000;
  }), [notifications]);
  const unread = activeNotifications.filter((item) => !readIds.includes(String(item.id)));
  const visible = filter === "unread" ? unread : activeNotifications;

  async function markAsRead(id) {
    if (!user || !id) return;
    const idString = String(id);
    setReadIds((ids) => ids.includes(idString) ? ids : [...ids, idString]);
    try {
      const client = await getSupabaseClient();
      const { error } = await client.from("notification_reads").upsert({
        notification_id: idString,
        user_id: user.id,
        read_at: new Date().toISOString(),
      }, { onConflict: "notification_id,user_id" });
      if (error) console.error("Failed to mark notification as read:", error);
    } catch (error) {
      console.error("Failed to mark notification as read:", error);
    }
  }

  async function markAllAsRead() {
    if (!user || unread.length === 0) return;
    const now = new Date().toISOString();
    const rows = unread.map((item) => ({
      notification_id: String(item.id),
      user_id: user.id,
      read_at: now,
    }));
    setReadIds((ids) => [...new Set([...ids, ...rows.map((row) => row.notification_id)])]);
    try {
      const client = await getSupabaseClient();
      const { error } = await client.from("notification_reads").upsert(rows, { onConflict: "notification_id,user_id" });
      if (error) console.error("Failed to mark all as read:", error);
    } catch (error) {
      console.error("Failed to mark all as read:", error);
    }
  }

  function timeAgo(value) {
    if (!value) return "Just now";
    const seconds = Math.floor((Date.now() - new Date(value).getTime()) / 1000);
    if (seconds < 60) return "Just now";
    const minutes = Math.floor(seconds / 60);
    if (minutes < 60) return `${minutes}m ago`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours}h ago`;
    return `${Math.floor(hours / 24)}d ago`;
  }

  return (
    <>
      <div className="notifications-container">
        <div className="page-header">
          <div className="header-left">
            <a href="dashboard.html" className="back-btn" title="Back to Dashboard" onClick={(event) => {
              if (typeof window.navigateTo === "function") {
                event.preventDefault();
                navigateTo("/dashboard.html");
              }
            }}>
              <i className="fa-solid fa-arrow-left" aria-hidden="true"></i>
            </a>
            <div>
              <h1>Notifications</h1>
              <p className="subtitle">Stay updated with latest announcements and alerts</p>
            </div>
          </div>
          <div className="header-actions">
            <button className="btn-secondary" onClick={markAllAsRead}>
              <i className="fa-solid fa-check-double" aria-hidden="true"></i> Mark all as read
            </button>
          </div>
        </div>

        <div className="filter-bar">
          <div className="filter-tabs">
            <button className={`tab-btn${filter === "all" ? " active" : ""}`} onClick={() => setFilter("all")}>
              All <span className="count-badge">{activeNotifications.length}</span>
            </button>
            <button className={`tab-btn${filter === "unread" ? " active" : ""}`} onClick={() => setFilter("unread")}>
              Unread <span className="count-badge unread-badge">{unread.length}</span>
            </button>
          </div>
          <div className="live-status"><span className="pulse-dot"></span> Live updates</div>
        </div>

        <div className="notifications-list">
          {loading ? (
            <div className="skeleton-card">
              <div className="skeleton-avatar"></div>
              <div className="skeleton-content">
                <div className="skeleton-line title"></div>
                <div className="skeleton-line message"></div>
                <div className="skeleton-line date"></div>
              </div>
            </div>
          ) : loadError ? (
            <div className="empty-state"><i className="fa-solid fa-triangle-exclamation"></i><p>Failed to load notifications. Check database connection.</p></div>
          ) : visible.length === 0 ? (
            <div className="empty-state">
              <i className="fa-regular fa-bell-slash"></i>
              <p>{filter === "unread" ? "No unread notifications!" : "No notifications available."}</p>
            </div>
          ) : visible.map((item) => {
            const isUnread = !readIds.includes(String(item.id));
            return (
              <div
                className={`notif-card${isUnread ? " unread" : ""}`}
                key={String(item.id)}
                onClick={() => markAsRead(item.id)}
                onKeyDown={(event) => event.key === "Enter" && markAsRead(item.id)}
                role="button"
                tabIndex={0}
              >
                <div className="notif-icon"><i className="fa-solid fa-bell" aria-hidden="true"></i></div>
                <div className="notif-body">
                  <div className="notif-title">{item.title || "Notification"}</div>
                  <div className="notif-message">{item.message || ""}</div>
                  <div className="notif-meta"><span><i className="fa-regular fa-clock" aria-hidden="true"></i> {timeAgo(item.created_at)}</span></div>
                </div>
                {isUnread && <span className="unread-dot"></span>}
              </div>
            );
          })}
        </div>
      </div>

      <section className="community-card-dark">
        <div className="community-header-dark">
          <span className="community-badge-dark pulse-badge">UPDATES</span>
          <h3>Join Pesky Recharge Hub</h3>
        </div>
        <div className="community-actions-dark">
          <a href="https://chat.whatsapp.com/C3d5q4oXNQPJPXrjsGLvTb" target="_blank" rel="noopener noreferrer" className="comm-btn-dark wa-group shake-sway"><span className="comm-icon">💬</span><span className="comm-text">WhatsApp Group</span></a>
          <a href="https://whatsapp.com/channel/0029VbDOdI6KgsO0SrYYSR3q" target="_blank" rel="noopener noreferrer" className="comm-btn-dark wa-channel shake-pulse"><span className="comm-icon">📢</span><span className="comm-text">Official Channel</span></a>
        </div>
        <div className="social-row-dark">
          <span className="social-label-dark">Follow Us:</span>
          <div className="social-pills-dark">
            <a href="https://facebook.com/peskyrecharge" target="_blank" rel="noopener noreferrer" className="soc-pill-dark fb shake-tilt"><span className="soc-icon">f</span> @peskyrecharge</a>
            <a href="https://tiktok.com/@peskyrecharge" target="_blank" rel="noopener noreferrer" className="soc-pill-dark tt shake-float"><span className="soc-icon">🎵</span> @peskyrecharge</a>
          </div>
        </div>
      </section>
    </>
  );
}

function useHistoryData(table, select) {
  const [state, setState] = useState({ userId: "", rows: [], loading: true, error: "" });
  const [refreshing, setRefreshing] = useState(false);
  const requestId = useRef(0);

  const fetchRows = async (client, userId) => {
    const request = ++requestId.current;
    setRefreshing(true);
    try {
      const { data, error } = await client.from(table).select(select).eq("user_id", userId).order("created_at", { ascending: false });
      if (request !== requestId.current) return;
      if (error) throw error;
      setState((current) => ({ ...current, rows: data || [], error: "", loading: false }));
    } catch (error) {
      if (request !== requestId.current) return;
      console.error(`Unable to load ${table}:`, error);
      setState((current) => ({ ...current, error: errorText(error, "Unable to fetch records."), loading: false }));
    } finally {
      if (request === requestId.current) setRefreshing(false);
    }
  };

  useEffect(() => {
    let active = true;
    async function initialize() {
      try {
        const client = await getSupabaseClient();
        const { data, error } = await client.auth.getUser();
        if (!active) return;
        if (error || !data?.user) {
          redirectToLogin();
          return;
        }
        const userId = data.user.id;
        setState((current) => ({ ...current, userId, loading: true }));
        await fetchRows(client, userId);
      } catch (error) {
        console.error("Unable to resolve user identity:", error);
        if (active) setState((current) => ({ ...current, loading: false, error: "Security error: Unable to resolve user identity." }));
      }
    }
    initialize();
    return () => {
      active = false;
      requestId.current += 1;
    };
  }, [table, select]);

  return { ...state, refreshing, reload: async () => {
    if (!state.userId) return;
    const client = await getSupabaseClient();
    await fetchRows(client, state.userId);
  } };
}

function HistoryFeed({ kind }) {
  const isDeposit = kind === "deposit";
  const table = isDeposit ? "deposits" : "purchase_transactions";
  const select = isDeposit ? "*" : "*";
  const history = useHistoryData(table, select);
  const [query, setQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState(null);
  const pageSize = 8;

  const filtered = useMemo(() => history.rows.filter((item) => {
    const search = query.trim().toLowerCase();
    if (isDeposit) {
      const ref = String(item.reference || "").toLowerCase();
      const method = String(item.payment_method || "").toLowerCase();
      const methodLabel = method === "admin_credit" ? "credit from pesky recharge" : method.replace("_", " ");
      const id = String(item.id || "").toLowerCase();
      return (ref.includes(search) || method.includes(search) || methodLabel.includes(search) || id.includes(search)) &&
        (typeFilter === "all" || method === typeFilter);
    }
    const phone = String(item.phone_number || "").toLowerCase();
    const reference = String(item.provider_reference || "").toLowerCase();
    const bundle = String(item.data_bundle || "").toLowerCase();
    return (phone.includes(search) || reference.includes(search) || bundle.includes(search)) &&
      (typeFilter === "all" || String(item.purchase_type || "").toLowerCase() === typeFilter);
  }), [history.rows, isDeposit, query, typeFilter]);
  const totalPages = Math.ceil(filtered.length / pageSize) || 1;
  const currentPage = Math.min(page, totalPages);
  const items = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  function changeQuery(value) {
    setQuery(value);
    setPage(1);
  }
  function changeFilter(value) {
    setTypeFilter(value);
    setPage(1);
  }
  function formatDate(value) {
    return value ? new Date(value).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }) : "N/A";
  }

  const kindName = isDeposit ? "deposit" : "transaction";
  return (
    <>
      <div className="app-viewport">
        <header className="app-header">
          <div className="brand-group">
            <div className="brand-avatar"><i className={`fa-solid ${isDeposit ? "fa-building-columns" : "fa-wallet"}`} aria-hidden="true"></i></div>
            <div>
              <h1>{isDeposit ? "Deposit History" : "My Transactions"}</h1>
              <p>{isDeposit ? "Fundings, wallet top-ups & digital receipts" : "Transaction activity and payment receipts"}</p>
            </div>
          </div>
          <div className="user-badge"><span className="user-dot"></span><span>{history.userId ? `${history.userId.slice(0, 8)}...` : "Authenticating..."}</span></div>
        </header>

        <main className="app-content">
          <section className="filter-bar">
            <div className="search-input-wrapper">
              <i className="fa-solid fa-magnifying-glass search-icon" aria-hidden="true"></i>
              <input
                type="text"
                value={query}
                onChange={(event) => changeQuery(event.target.value)}
                placeholder={isDeposit ? "Search reference, method, or ID..." : "Search reference, recipient, bundle..."}
                aria-label={isDeposit ? "Search deposits" : "Search transactions"}
              />
              <button className={`btn-icon${query ? "" : " hidden"}`} title="Clear search" onClick={() => changeQuery("")} aria-label="Clear search">
                <i className="fa-solid fa-xmark" aria-hidden="true"></i>
              </button>
            </div>
            <div className="filter-actions">
              <div className="custom-select">
                <select value={typeFilter} onChange={(event) => changeFilter(event.target.value)} aria-label={isDeposit ? "Filter by payment method" : "Filter by transaction type"}>
                  {isDeposit ? (
                    <>
                      <option value="all">All Methods</option>
                      <option value="bank_transfer">Bank Transfer</option>
                      <option value="card">Card Payment</option>
                      <option value="ussd">USSD Code</option>
                      <option value="admin_credit">Pesky Recharge Credit</option>
                    </>
                  ) : (
                    <>
                      <option value="all">All Types</option>
                      <option value="airtime">Airtime Top-up</option>
                      <option value="data">Data Bundle</option>
                    </>
                  )}
                </select>
                <i className="fa-solid fa-chevron-down select-arrow" aria-hidden="true"></i>
              </div>
              <button className="btn-action" title="Refresh" onClick={history.reload} aria-label={`Refresh ${kindName} history`}>
                <i className={`fa-solid fa-rotate-right${history.refreshing ? " fa-spin" : ""}`} aria-hidden="true"></i>
              </button>
            </div>
          </section>

          <section className={isDeposit ? "deposit-feed" : "receipt-feed"}>
            {history.loading ? (
              <div className="empty-feed"><i className="fa-solid fa-circle-notch fa-spin" aria-hidden="true"></i><p>{isDeposit ? "Loading deposit records..." : "Loading your transactions..."}</p></div>
            ) : history.error ? (
              <div className="empty-feed" style={{ color: "var(--accent-red)" }}>
                <i className="fa-solid fa-triangle-exclamation" aria-hidden="true"></i>
                <h3>Unable to Fetch {isDeposit ? "Deposits" : "Records"}</h3>
                <p>{history.error}</p>
              </div>
            ) : items.length === 0 ? (
              <div className="empty-feed">
                <i className={`fa-solid ${isDeposit ? "fa-building-columns" : "fa-receipt"}`} aria-hidden="true"></i>
                <h3>{isDeposit ? "No Deposit Records" : "No Transactions Found"}</h3>
                <p>{isDeposit ? "You have no funding records matching these filter criteria." : "You have no transaction receipts under this criteria."}</p>
              </div>
            ) : items.map((item) => {
              const status = normalizeStatus(item.status);
              if (isDeposit) {
                const method = String(item.payment_method || "bank_transfer").toLowerCase() === "admin_credit"
                  ? "Credit from Pesky Recharge"
                  : String(item.payment_method || "bank_transfer").replace("_", " ").toUpperCase();
                return (
                  <article className="feed-card" key={String(item.id)} onClick={() => setSelected(item)} tabIndex={0} role="button" onKeyDown={(event) => event.key === "Enter" && setSelected(item)}>
                    <div className="feed-card-left">
                      <div className="feed-icon-box"><i className="fa-solid fa-arrow-down-left" aria-hidden="true"></i></div>
                      <div className="feed-details"><h4>{method}</h4><p>Ref: {item.reference || "N/A"} • {formatDate(item.created_at)}</p></div>
                    </div>
                    <div className="feed-card-right"><div className="feed-amount">+₦{formatCurrency(item.amount)}</div><div className={`feed-status status-${status}`}>{status}</div></div>
                  </article>
                );
              }

              const purchaseType = String(item.purchase_type || "N/A").toLowerCase();
              const network = String(item.network || "N/A").toUpperCase();
              let title = `${network} Airtime Top-up`;
              if (purchaseType === "data") {
                if (item.data_bundle) title = `${network} ${item.data_bundle}`;
                else if (item.data_size) title = `${network} ${item.data_size} ${item.data_unit || "MB"} Data`;
              }
              return (
                <article className="feed-card" key={String(item.id)} onClick={() => setSelected(item)} tabIndex={0} role="button" onKeyDown={(event) => event.key === "Enter" && setSelected(item)}>
                  <div className="feed-card-left">
                    <div className="feed-icon-box"><i className={`fa-solid ${purchaseType === "data" ? "fa-wifi" : "fa-mobile-screen"}`} aria-hidden="true"></i></div>
                    <div className="feed-details"><h4>{title}</h4><p>{item.phone_number || "N/A"} • {formatDate(item.created_at)}</p></div>
                  </div>
                  <div className="feed-card-right"><div className="feed-amount">₦{formatCurrency(item.charged_amount)}</div><div className={`feed-status status-${status}`}>{status}</div></div>
                </article>
              );
            })}
          </section>
          <Pagination page={currentPage} total={filtered.length} itemsPerPage={pageSize} onPageChange={setPage} />
        </main>
      </div>
      <ReceiptModal kind={kind} item={selected} onClose={() => setSelected(null)} />
    </>
  );
}

export function UserTransactionPage() {
  return <HistoryFeed kind="transaction" />;
}

export function UserDepositPage() {
  return <HistoryFeed kind="deposit" />;
}

export function LiveChatPage() {
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const messagesRef = useRef(null);
  const pendingRef = useRef([]);

  useEffect(() => {
    let active = true;
    let channel;
    async function initialize() {
      try {
        const client = await getSupabaseClient();
        const { data, error } = await client.auth.getUser();
        if (error || !data?.user) {
          window.alert("You must be logged in to chat.");
          if (active) setLoading(false);
          return;
        }
        const currentUser = data.user;
        if (active) setUser(currentUser);
        const { data: rows, error: queryError } = await client.from("chats")
          .select("id, sender, message, created_at")
          .eq("user_id", currentUser.id)
          .order("created_at", { ascending: true });
        if (queryError) throw queryError;
        if (!active) return;
        setMessages(rows || []);
        setLoading(false);
        channel = client.channel(`chat-room-${currentUser.id}`)
          .on("postgres_changes", {
            event: "INSERT",
            schema: "public",
            table: "chats",
            filter: `user_id=eq.${currentUser.id}`,
          }, (payload) => {
            const incoming = payload?.new;
            if (!incoming) return;
            let matchedPendingId = null;
            if (incoming.sender === "user") {
              const pendingIndex = pendingRef.current.findIndex((message) => message.message === incoming.message);
              if (pendingIndex !== -1) {
                matchedPendingId = pendingRef.current[pendingIndex].pendingId;
                pendingRef.current.splice(pendingIndex, 1);
              }
            }
            setMessages((current) => {
              if (incoming.id && current.some((message) => message.id === incoming.id)) return current;
              if (matchedPendingId) {
                const optimisticIndex = current.findIndex((message) => message.pendingId === matchedPendingId);
                if (optimisticIndex !== -1) return current.map((message, index) => index === optimisticIndex ? incoming : message);
              }
              return [...current, incoming];
            });
          })
          .subscribe();
      } catch (error) {
        console.error("Unable to load chat:", error);
        if (active) {
          setErrorMessage("Unable to load chat messages.");
          setLoading(false);
        }
      }
    }
    initialize();
    return () => {
      active = false;
      if (channel) getSupabaseClient().then((client) => client.removeChannel(channel)).catch((error) => console.error("Unable to close chat updates:", error));
    };
  }, []);

  useEffect(() => {
    if (messagesRef.current) messagesRef.current.scrollTop = messagesRef.current.scrollHeight;
  }, [messages]);

  async function sendMessage(event) {
    event.preventDefault();
    const text = input.trim();
    if (!text || !user || sending) return;
    const pendingId = `${Date.now()}-${Math.random()}`;
    const optimistic = { pendingId, sender: "user", message: text, created_at: new Date().toISOString() };
    pendingRef.current.push(optimistic);
    setMessages((current) => [...current, optimistic]);
    setInput("");
    setSending(true);
    setErrorMessage("");
    try {
      const client = await getSupabaseClient();
      const { data, error } = await client.from("chats")
        .insert([{ user_id: user.id, sender: "user", message: text }])
        .select("id, sender, message, created_at")
        .single();
      if (error) throw error;
      pendingRef.current = pendingRef.current.filter((item) => item.pendingId !== pendingId);
      setMessages((current) => {
        const optimisticIndex = current.findIndex((item) => item.pendingId === pendingId);
        if (data?.id && current.some((item) => item.id === data.id)) {
          return current.filter((item) => item.pendingId !== pendingId);
        }
        return current.map((item, index) => index === optimisticIndex ? data : item);
      });
    } catch (error) {
      console.error("Unable to send chat message:", error);
      pendingRef.current = pendingRef.current.filter((item) => item.pendingId !== pendingId);
      setMessages((current) => current.filter((item) => item.pendingId !== pendingId));
      setErrorMessage("Message could not be sent. Please try again.");
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="chat-container">
      <header className="chat-header"><h2>Support Chat</h2></header>
      <main id="chatMessages" className="chat-messages" ref={messagesRef} aria-live="polite">
        {loading && <p>Loading messages...</p>}
        {!loading && messages.map((message, index) => (
          <div className={`message ${message.sender}`} key={message.id || message.pendingId || `${message.created_at}-${index}`}>
            <p>{message.message}</p>
            <small>{message.created_at ? new Date(message.created_at).toLocaleTimeString() : ""}</small>
          </div>
        ))}
        {errorMessage && <p role="alert">{errorMessage}</p>}
      </main>
      <form className="chat-footer" onSubmit={sendMessage}>
        <input id="chatInput" type="text" value={input} onChange={(event) => setInput(event.target.value)} placeholder="Type your message..." disabled={!user || sending} />
        <button id="sendBtn" type="submit" disabled={!user || sending || !input.trim()}>Send</button>
      </form>
    </div>
  );
}

export default PurchaseReportPage;
