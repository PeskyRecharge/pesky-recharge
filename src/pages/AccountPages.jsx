import React, { useEffect, useMemo, useState } from "react";
import { loadScript } from "../loadScript.js";
import { getSupabaseClient } from "../supabaseClient.js";

const getClient = getSupabaseClient;

function loadOptionalScript(src) {
  const isReady = src.includes("notifications.js")
    ? () => typeof window.notificationsEnabled === "function"
    : src.includes("passkeys.js")
      ? () => Boolean(window.PeskyPasskeys)
      : undefined;
  return loadScript(src, isReady).catch((error) => {
    console.warn(`Optional account feature unavailable (${src}):`, error);
    return null;
  });
}

function navigate(path, options) {
  if (typeof window.navigateTo === "function") window.navigateTo(path, options);
  else if (options?.replace) window.location.replace(path);
  else window.location.href = path;
}

function networkError(error) {
  return !navigator.onLine || /failed to fetch|network error|network request failed|load failed/i.test(error?.message || "");
}

function normalizePhone(value) {
  const digits = value.replace(/\D/g, "");
  return digits.startsWith("234") ? `0${digits.slice(3)}` : digits;
}

function FeedbackModal({ feedback, onClose }) {
  useEffect(() => {
    if (!feedback) return undefined;
    const closeOnEscape = (event) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, [feedback, onClose]);
  if (!feedback) return null;
  return (
    <div className="network-modal open" aria-hidden="false">
      <section className="network-box" role="alertdialog" aria-modal="true" aria-labelledby="accountModalTitle" aria-describedby="accountModalMessage">
        <div className="network-icon" aria-hidden="true">!</div>
        <h2 id="accountModalTitle">{feedback.title}</h2>
        <p id="accountModalMessage">{feedback.message}</p>
        <button type="button" className="network-okay-btn" onClick={onClose}>Okay</button>
      </section>
    </div>
  );
}

function useFeedback() {
  const [feedback, setFeedback] = useState(null);
  return [feedback, setFeedback, () => setFeedback(null)];
}

export function LoginPage() {
  const [feedback, setFeedback, closeFeedback] = useFeedback();
  const [loading, setLoading] = useState("");
  const [showPassword, setShowPassword] = useState({});
  const [showPasswordForm, setShowPasswordForm] = useState(true);
  const [resetVisible, setResetVisible] = useState(false);
  const [resetStep, setResetStep] = useState("email");
  const [resetEmail, setResetEmail] = useState("");
  const [success, setSuccess] = useState(false);
  const [resetMessage, setResetMessage] = useState("Enter your account email and we will send you a verification code.");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [resetCode, setResetCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const postLoginDestination = () => {
    const redirect = new URLSearchParams(location.search).get("redirect");
    if (!redirect) return "dashboard.html";
    try {
      const destination = new URL(redirect, location.origin);
      if (destination.origin === location.origin && destination.pathname === "/notification-center.html") {
        return `${destination.pathname}${destination.search}${destination.hash}`;
      }
    } catch (error) {
      console.warn("Ignoring invalid post-login destination:", error);
    }
    return "dashboard.html";
  };

  const finishLogin = async (client, user, replace = false) => {
    if (await checkSuspension(client)) return;
    try {
      await loadOptionalScript("/javascript/notifications.js");
      if (user?.id && window.notificationsEnabled?.(user.id, "login")) {
        window.showAccountNotification?.("Pesky Recharge login", { body: "Your account was accessed successfully." });
      }
    } catch (error) {
      console.warn("Login notification failed:", error);
    }
    setSuccess(true);
    if (replace && typeof window.navigateTo !== "function") window.location.replace(postLoginDestination());
    else navigate(postLoginDestination());
  };

  async function checkSuspension(client) {
    const { data: sessionData } = await client.auth.getSession();
    const user = sessionData?.session?.user;
    if (!user) return false;
    const { data: customer } = await client.from("customers").select("status, is_suspended")
      .or(`auth_id.eq.${user.id},email.eq.${user.email || ""}`).limit(1).maybeSingle();
    if (customer?.status !== "suspended" && customer?.is_suspended !== true) return false;
    try {
      await client.auth.signOut();
    } catch (error) {
      console.error("Unable to sign out suspended account:", error);
    }
    setFeedback({ title: "Account Suspended", message: "Your account has been suspended. Contact customer support for assistance." });
    return true;
  }

  useEffect(() => {
    let active = true;
    loadOptionalScript("/javascript/passkeys.js").then(async () => {
      if (!active || !window.PeskyPasskeys) return;
      try {
        const client = await getClient();
        if (!active || !navigator.onLine || !(await window.PeskyPasskeys.isPlatformAvailable())) return;
        if (!(await window.PeskyPasskeys.hasPasskey(client))) return;
        const controller = new AbortController();
        try {
          await window.PeskyPasskeys.signIn(client, controller.signal);
          if (active) await finishLogin(client, null);
        } catch (error) {
          if (!active || error.name === "AbortError" || error.name === "NotAllowedError") return;
          if (networkError(error)) setFeedback({ title: "Connection unavailable", message: "Please check your internet connection and try again." });
          else setFeedback({ title: "Fingerprint sign-in unsuccessful", message: error.message || "Use your password to sign in." });
        }
      } catch (error) {
        if (active) console.warn("Unable to check passkey availability:", error);
      }
    });
    if (new URLSearchParams(location.search).get("blocked") === "1") {
      setFeedback({ title: "Account Suspended", message: "Your account has been suspended. Contact customer support for assistance." });
    }
    return () => { active = false; };
  }, []);

  async function submitLogin(event) {
    event.preventDefault();
    if (!navigator.onLine) {
      setFeedback({ title: "Connection unavailable", message: "Please check your internet connection and try again." });
      return;
    }
    const normalizedPhone = normalizePhone(phone.trim());
    if (!/^0[789][01]\d{8}$/.test(normalizedPhone)) {
      setFeedback({ title: "Check your phone number", message: "Enter a valid Nigerian phone number." });
      return;
    }
    if (!password) {
      setFeedback({ title: "Password required", message: "Enter your password to sign in." });
      return;
    }
    setLoading("login");
    let authenticatedClient = null;
    try {
      const client = await getClient();
      const { data: lookup, error: lookupError } = await client.rpc("get_login_email_by_phone", { phone_value: normalizedPhone });
      if (lookupError) {
        if (networkError(lookupError)) throw lookupError;
        throw new Error("Phone number or password is incorrect.");
      }
      if (!lookup) throw new Error("Phone number or password is incorrect.");
      const { data, error } = await client.auth.signInWithPassword({ email: lookup, password });
      if (error) {
        if (networkError(error)) throw error;
        throw new Error("Phone number or password is incorrect.");
      }
      if (!data?.user) throw new Error("Phone number or password is incorrect.");
      authenticatedClient = client;
      if (await checkSuspension(client)) return;

      try {
        await loadOptionalScript("/javascript/notifications.js");
        if (window.notificationsEnabled?.(data.user.id, "login")) {
          window.showAccountNotification?.("Pesky Recharge login", { body: "Your account was accessed successfully." });
        }
      } catch (error) { console.warn("Login notification failed:", error); }
      setSuccess(true);
      setShowPasswordForm(false);
      navigate(postLoginDestination());
    } catch (error) {
      if (authenticatedClient) {
        const { error: signOutError } = await authenticatedClient.auth.signOut();
        if (signOutError) console.error("Unable to clear unverified password session:", signOutError);
      }
      setFeedback(networkError(error)
        ? { title: "Connection unavailable", message: "Please check your internet connection and try again." }
        : { title: "Sign-in unsuccessful", message: error.message || "Unable to sign in. Please try again." });
    } finally { setLoading(""); }
  }

  async function sendResetCode(event) {
    event.preventDefault();
    setLoading("reset-email");
    const email = resetEmail.trim().toLowerCase();
    try {
      const client = await getClient();
      const { error } = await client.auth.signInWithOtp({ email, options: { shouldCreateUser: false } });
      if (error) throw error;
      setResetEmail(email);
      setResetStep("code");
      setResetMessage("A verification code was sent to your email. Enter it below to continue.");
    } catch (error) {
      setFeedback(networkError(error)
        ? { title: "Connection unavailable", message: "Please check your internet connection and try again." }
        : { title: "Unable to send code", message: "We could not send a code to that email. Check the address and try again." });
    } finally { setLoading(""); }
  }

  async function verifyResetCode(event) {
    event.preventDefault();
    setLoading("reset-code");
    try {
      const client = await getClient();
      const { error } = await client.auth.verifyOtp({ email: resetEmail, token: resetCode.trim(), type: "email" });
      if (error) throw error;
      setResetStep("password");
      setResetMessage("Code verified. Create a new password for your account.");
    } catch (error) {
      setFeedback(networkError(error)
        ? { title: "Connection unavailable", message: "Please check your internet connection and try again." }
        : { title: "Code not accepted", message: "That code is invalid or expired. Please request a new code." });
    } finally { setLoading(""); }
  }

  async function updateResetPassword(event) {
    event.preventDefault();
    if (newPassword.length < 6) {
      setFeedback({ title: "Check your password", message: "Your new password must be at least 6 characters." });
      return;
    }
    if (newPassword !== confirmPassword) {
      setFeedback({ title: "Passwords do not match", message: "Enter the same password in both fields." });
      return;
    }
    setLoading("reset-password");
    try {
      const client = await getClient();
      const { error } = await client.auth.updateUser({ password: newPassword });
      if (error) throw error;
      const { error: signOutError } = await client.auth.signOut();
      if (signOutError) throw signOutError;
      setResetMessage("Password updated. Sign in again to continue.");
      window.setTimeout(() => navigate("login.html"), 900);
    } catch (error) {
      setFeedback(networkError(error)
        ? { title: "Connection unavailable", message: "Please check your internet connection and try again." }
        : { title: "Unable to update password", message: error.message || "Please try again." });
    } finally { setLoading(""); }
  }

  function togglePassword(id) {
    setShowPassword((current) => ({ ...current, [id]: !current[id] }));
  }

  return (
    <main className="auth-page" aria-label="PESKY RECHARGE sign in">
      <div className="background-decoration" aria-hidden="true" />
      <section className="login-container" aria-labelledby="loginTitle">
        <div className="login-header">
          <div className="padlock-circle" aria-hidden="true"><i className="fa-solid fa-lock" aria-hidden="true" /></div>
          <h1 className="title" id="loginTitle">Welcome Back</h1>
          <p className="subtitle">Sign in to your PESKY RECHARGE account</p>
        </div>
        {showPasswordForm && <form className="form" onSubmit={submitLogin}>
          <div className="form-group"><label htmlFor="phone">Phone Number</label><div className="input-wrapper">
            <input id="phone" type="tel" placeholder="Enter your phone number" required value={phone} onChange={(e) => setPhone(e.target.value)} />
            <span className="input-icon">📱</span>
          </div></div>
          <div className="form-group"><label htmlFor="password">Password</label><div className="input-wrapper">
            <input id="password" type={showPassword.password ? "text" : "password"} className="password-input" placeholder="Enter your password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
            <button type="button" className="password-visibility-toggle" aria-label={showPassword.password ? "Hide password" : "Show password"} aria-controls="password" aria-pressed={Boolean(showPassword.password)} onClick={() => togglePassword("password")}>{showPassword.password ? "Hide" : "Show"}</button>
          </div></div>
          <button type="submit" className={`btn btn-primary${loading === "login" ? " loading" : ""}`} disabled={Boolean(loading)}>{loading === "login" && <span className="spinner" aria-hidden="true" />} {loading === "login" ? "Signing in..." : "Sign In"}</button>
        </form>}
        {!resetVisible && <button type="button" className={`forgot-password-link${showPasswordForm ? "" : " hidden"}`} onClick={() => { setResetVisible(true); setResetStep("email"); setResetMessage("Enter your account email and we will send you a verification code."); }}>Forgot your password?</button>}
        {resetVisible && <section className="otp-section" aria-labelledby="resetTitle">
          <h2 id="resetTitle" className="reset-title">Reset your password</h2><p className="message">{resetMessage}</p>
          {resetStep === "email" && <form className="form reset-form" onSubmit={sendResetCode}>
            <div className="form-group"><label htmlFor="resetEmail">Email address</label><div className="input-wrapper"><input id="resetEmail" type="email" placeholder="you@example.com" autoComplete="email" required value={resetEmail} onChange={(e) => setResetEmail(e.target.value)} /><span className="input-icon">✉️</span></div></div>
            <button type="submit" className="btn btn-primary" disabled={Boolean(loading)}>{loading === "reset-email" ? "Sending..." : "Send verification code"}</button>
          </form>}
          {resetStep === "code" && <form className="form reset-form" onSubmit={verifyResetCode}>
            <div className="form-group"><label htmlFor="resetCode">Verification code</label><div className="input-wrapper"><input id="resetCode" type="text" inputMode="numeric" autoComplete="one-time-code" placeholder="Enter the 6-digit code" maxLength="6" required value={resetCode} onChange={(e) => setResetCode(e.target.value)} /><span className="input-icon">🔢</span></div></div>
            <button type="submit" className="btn btn-primary" disabled={Boolean(loading)}>{loading === "reset-code" ? "Verifying..." : "Verify code"}</button>
          </form>}
          {resetStep === "password" && <form className="form reset-form" onSubmit={updateResetPassword}>
            {[["newPassword", "New password", newPassword, setNewPassword], ["confirmPassword", "Confirm new password", confirmPassword, setConfirmPassword]].map(([id, label, value, setter]) => (
              <div className="form-group" key={id}><label htmlFor={id}>{label}</label><div className="input-wrapper"><input id={id} type={showPassword[id] ? "text" : "password"} className="password-input" autoComplete="new-password" minLength="6" required value={value} onChange={(e) => setter(e.target.value)} /><button type="button" className="password-visibility-toggle" aria-label={showPassword[id] ? "Hide password" : "Show password"} aria-controls={id} aria-pressed={Boolean(showPassword[id])} onClick={() => togglePassword(id)}>{showPassword[id] ? "Hide" : "Show"}</button></div></div>
            ))}
            <button type="submit" className="btn btn-primary" disabled={Boolean(loading)}>{loading === "reset-password" ? "Saving..." : "Save new password"}</button>
          </form>}
          <button type="button" className="reset-cancel" onClick={() => { setResetVisible(false); setShowPasswordForm(true); }}>Back to sign in</button>
        </section>}
        <div className="login-footer-actions"><p>Don't have an account? <a href="create-account.html">Sign up</a></p></div>
        {success && <p className="success">✓ Login successful! Redirecting...</p>}
      </section>
      <FeedbackModal feedback={feedback} onClose={closeFeedback} />
    </main>
  );
}

export function CreateAccountPage() {
  const [feedback, setFeedback, closeFeedback] = useFeedback();
  const referralParam = new URLSearchParams(location.search).get("ref")?.trim().toUpperCase() || "";
  const [fields, setFields] = useState({
    surname: "", othername: "", email: "", phone: "", password: "", confirmPassword: "", gender: "",
    referralCode: /^[A-Z0-9]{7}$/.test(referralParam) ? referralParam : "",
  });
  const [otpMode, setOtpMode] = useState(false);
  const [code, setCode] = useState("");
  const [loading, setLoading] = useState("");
  const [success, setSuccess] = useState(false);
  const update = (key) => (event) => setFields((current) => ({ ...current, [key]: event.target.value }));
  const referralCode = fields.referralCode.trim().toUpperCase();

  async function sendCode(event) {
    event.preventDefault();
    if (!navigator.onLine) {
      setFeedback({ title: "Connection unavailable", message: "Please check your internet connection and try again." });
      return;
    }
    if (fields.referralCode.trim() && !/^[A-Z0-9]{7}$/.test(referralCode)) {
      setFeedback({ title: "Check referral code", message: "Enter a valid 7-character referral code, or leave the field blank to continue without one." });
      return;
    }
    if (fields.password.length < 8) {
      setFeedback({ title: "Check your password", message: "Your password must be at least 8 characters." });
      return;
    }
    if (fields.password !== fields.confirmPassword) {
      setFeedback({ title: "Passwords do not match", message: "Enter the same password in both fields." });
      return;
    }
    setLoading("create");
    try {
      const client = await getClient();
      const { error } = await client.auth.signInWithOtp({
        email: fields.email.trim(),
        options: { shouldCreateUser: true, data: referralCode ? { referral_code: referralCode } : {} },
      });
      if (error) throw error;
      setOtpMode(true);
    } catch (error) {
      setFeedback(networkError(error)
        ? { title: "Connection unavailable", message: "Please check your internet connection and try again." }
        : { title: "Unable to send code", message: error.message || "Please check your email address and try again." });
    } finally { setLoading(""); }
  }

  async function verifyCode() {
    if (!navigator.onLine) {
      setFeedback({ title: "Connection unavailable", message: "Please check your internet connection and try again." });
      return;
    }
    setLoading("verify");
    try {
      const client = await getClient();
      const { data, error } = await client.auth.verifyOtp({ email: fields.email.trim(), token: code.trim(), type: "email" });
      if (error) throw error;
      if (!data?.user) {
        setFeedback({ title: "Code not accepted", message: "That verification code is invalid. Please try again." });
        return;
      }
      const user = data.user;
      const { error: passwordError } = await client.auth.updateUser({ password: fields.password });
      if (passwordError) throw Object.assign(passwordError, { stage: "password" });
      const userId = Math.random().toString(36).substring(2, 9).toUpperCase();
      const { error: updateError } = await client.from("customers").update({
        surname: fields.surname.trim(),
        other_name: fields.othername.trim(),
        phone_number: normalizePhone(fields.phone.trim()),
        gender: fields.gender.trim(),
        user_id: userId,
        referred_by: referralCode || user.user_metadata?.referral_code || null,
      }).eq("auth_id", user.id);
      if (updateError) throw Object.assign(updateError, { stage: "details" });
      setSuccess(true);
      navigate("dashboard.html");
    } catch (error) {
      const title = error.stage === "password" ? "Unable to save password" : error.stage === "details" ? "Unable to save details" : "Unable to verify account";
      setFeedback(networkError(error)
        ? { title: "Connection unavailable", message: "Please check your internet connection and try again." }
        : { title, message: error.message || (error.stage === "details" ? "Please review your details and try again." : "Please check the code and try again.") });
    } finally { setLoading(""); }
  }

  async function resendCode() {
    if (!fields.email.trim()) {
      setFeedback({ title: "Email required", message: "Enter your email address before requesting another code." });
      return;
    }
    if (!navigator.onLine) {
      setFeedback({ title: "Connection unavailable", message: "Please check your internet connection and try again." });
      return;
    }
    setLoading("resend");
    try {
      const client = await getClient();
      const { error } = await client.auth.resend({ type: "signup", email: fields.email.trim() });
      if (error) throw error;
      setFeedback({ title: "Code sent", message: `A new verification code was sent to ${fields.email.trim()}.` });
    } catch (error) {
      setFeedback(networkError(error)
        ? { title: "Connection unavailable", message: "Please check your internet connection and try again." }
        : { title: "Unable to resend code", message: error.message || "Please wait a moment and try again." });
    } finally { setLoading(""); }
  }

  return (
    <>
      <div className="background-decoration" />
      <div className="account-container">
        <div className="user-circle"><span className="user-icon">👤</span></div>
        <h1 className="title">Create Your Account</h1>
        <p className="subtitle">Join PESKY RECHARGE today and manage your pins securely</p>
        {!otpMode && <form className="form" onSubmit={sendCode}>
          {[
            ["surname", "Surname", "text", "Enter your surname"],
            ["othername", "Other Name", "text", "Enter your other name"],
            ["email", "Email Address", "email", "Enter your email"],
            ["phone", "Phone Number", "tel", "Enter your phone number"],
            ["password", "Password", "password", "Create a password"],
            ["confirmPassword", "Confirm Password", "password", "Repeat your password"],
          ].map(([key, label, type, placeholder]) => <div className="form-group" key={key}>
            <label htmlFor={key}>{label}</label><div className="input-wrapper"><input id={key} type={type} placeholder={placeholder} minLength={type === "password" ? 8 : undefined} required value={fields[key]} onChange={update(key)} />
              {key === "email" && <span className="input-icon">✉️</span>}
              {key === "phone" && <span className="input-icon">📱</span>}
              {(key === "password" || key === "confirmPassword") && <span className="input-icon">🔒</span>}
            </div>
          </div>)}
          <div className="form-group"><label htmlFor="gender">Gender</label><div className="input-wrapper"><select id="gender" required value={fields.gender} onChange={update("gender")}><option value="">Select your gender</option><option value="Male">Male</option><option value="Female">Female</option><option value="Other">Other</option></select><span className="input-icon">👥</span></div></div>
          <div className="form-group"><label htmlFor="referralCode">Referral Code (optional)</label><div className="input-wrapper"><input id="referralCode" type="text" placeholder="Enter a referral code" maxLength="7" autoComplete="off" autoCapitalize="characters" value={fields.referralCode} onChange={update("referralCode")} /></div></div>
          <button type="submit" className={`btn btn-primary${loading === "create" ? " loading" : ""}`} disabled={Boolean(loading)}>{loading === "create" && <span className="spinner" aria-hidden="true" />}{loading === "create" ? "Creating account..." : "Create Account"}</button>
        </form>}
        {otpMode && <div className="otp-section">
          <p className="message">🔐 Verification code sent to your email</p>
          <div className="form-group"><label htmlFor="code">Enter Verification Code</label><input id="code" type="text" placeholder="Enter 6-digit code" maxLength="6" value={code} onChange={(event) => setCode(event.target.value)} /></div>
          <button type="button" className="btn btn-primary" disabled={Boolean(loading)} onClick={verifyCode}>{loading === "verify" ? "Verifying..." : "Verify Code"}</button>
          <button type="button" className="btn btn-secondary" disabled={Boolean(loading)} onClick={resendCode}>{loading === "resend" ? "Sending..." : "Resend Code"}</button>
        </div>}
        {success && <p className="success">✓ Account created successfully!</p>}
        <div className="footer-link"><p>Already have an account? <a href="login.html">Sign in here</a></p></div>
      </div>
      <FeedbackModal feedback={feedback} onClose={closeFeedback} />
    </>
  );
}

export function ReferralPage() {
  const [userId, setUserId] = useState("");
  const [referrals, setReferrals] = useState(0);
  const [toast, setToast] = useState("");
  const referralUrl = useMemo(() => userId
    ? `https://peskyrecharge.shop/create-account.html?ref=${userId}`
    : "", [userId]);

  useEffect(() => {
    let active = true;
    getClient().then(async (client) => {
      const { data: { user }, error: authError } = await client.auth.getUser();
      if (!active) return;
      if (authError || !user) {
        setToast("Authentication required. Redirecting...");
        window.setTimeout(() => navigate("/login.html"), 1500);
        return;
      }
      const { data: customer, error } = await client.from("customers")
        .select("user_id, total_referrals").eq("auth_id", user.id).maybeSingle();
      if (!active) return;
      if (error || !customer?.user_id) {
        setToast("Error retrieving referral profile details.");
        return;
      }
      setUserId(customer.user_id);
      setReferrals(customer.total_referrals || 0);
    }).catch((error) => {
      if (active) setToast(error.message || "Unable to load your referral profile.");
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!toast) return undefined;
    const timer = window.setTimeout(() => setToast(""), 3000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  async function copy(value, label) {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setToast(`${label} copied to clipboard!`);
    } catch {
      setToast(`Unable to copy ${label.toLowerCase()}.`);
    }
  }

  const earned = referrals * 100;
  return (
    <div className="referral-container">
      <header className="dashboard-header">
        <h1>Refer &amp; Earn Program</h1>
        <p>Share your User ID with a friend and earn ₦100 after their first successful airtime or data purchase.</p>
      </header>
      <section className="metrics-grid">
        <div className="card metric-card"><span className="metric-label">Total Referrals</span><h2>{referrals}</h2></div>
        <div className="card metric-card"><span className="metric-label">Total Earnings</span><h2>₦{earned.toFixed(2)}</h2></div>
      </section>
      <section className="card credentials-card">
        <div className="code-container"><span className="credential-label">Your Unique Referral Code</span><div className="code-box">
          <span>{userId || "------"}</span><button type="button" className="btn btn-secondary" onClick={() => copy(userId, "Referral code")}>Copy Code</button>
        </div></div>
        <hr className="divider" />
        <div className="link-container"><span className="credential-label">Direct Referral Link</span><div className="input-group">
          <input type="text" readOnly value={referralUrl || "Generating your link..."} />
          <button type="button" className="btn btn-primary" onClick={() => copy(referralUrl, "Referral link")}>Copy Link</button>
        </div></div>
        <div className="share-actions"><button type="button" className="btn btn-whatsapp" onClick={() => {
          if (!referralUrl) return;
          const message = encodeURIComponent(`Register on Pesky Recharge using my referral code *${userId}* or click the link below to get started:\n${referralUrl}`);
          window.open(`https://wa.me/?text=${message}`, "_blank", "noopener,noreferrer");
        }}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M.057 24l1.687-6.163c-1.041-1.804-1.588-3.849-1.587-5.946.003-6.556 5.338-11.891 11.893-11.891 3.181.001 6.167 1.24 8.413 3.488 2.245 2.248 3.481 5.236 3.48 8.414-.003 6.557-5.338 11.892-11.893 11.892-1.99-.001-3.951-.5-5.688-1.448l-6.305 1.654zm6.597-3.807c1.676.995 3.276 1.591 5.392 1.592 5.448 0 9.886-4.434 9.889-9.885.002-5.462-4.415-9.89-9.881-9.892-5.452 0-9.887 4.434-9.889 9.884-.001 2.225.651 3.891 1.746 5.634l-.999 3.648 3.742-.981z" /></svg>
          Share via WhatsApp
        </button></div>
      </section>
      <section className="card instructions-card">
        <h3>How the Reward System Works</h3>
        <ul className="steps-list">
          <li>Share your <strong>User ID</strong> or <strong>Direct Link</strong> with a friend.</li>
          <li>During signup, they enter <strong>your User ID</strong> in the optional Referral Code field. The direct link fills it in automatically.</li>
          <li>After their first successful airtime or data purchase, <strong>₦100</strong> is automatically added to your wallet. Deposits do not qualify.</li>
        </ul>
      </section>
      <div className={`toast${toast ? " show" : ""}`} role="status" aria-live="polite">{toast}</div>
    </div>
  );
}

export function ProfilePage() {
  const [user, setUser] = useState(null);
  const [customer, setCustomer] = useState(null);
  const [status, setStatus] = useState("");
  const [statusError, setStatusError] = useState(false);
  const [editing, setEditing] = useState(false);
  const [details, setDetails] = useState({ surname: "", other_name: "", phone_number: "" });
  const [busy, setBusy] = useState("");
  const [emailStage, setEmailStage] = useState("current");
  const [currentEmail, setCurrentEmail] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [currentCode, setCurrentCode] = useState("");
  const [newCode, setNewCode] = useState("");
  const [currentEmailCodeSent, setCurrentEmailCodeSent] = useState(false);
  const [newEmailCodeSent, setNewEmailCodeSent] = useState(false);
  const [passwordCodeSent, setPasswordCodeSent] = useState(false);
  const [passwordCode, setPasswordCode] = useState("");
  const [passwordVerified, setPasswordVerified] = useState(false);
  const [profilePassword, setProfilePassword] = useState("");
  const [confirmProfilePassword, setConfirmProfilePassword] = useState("");
  const [avatar, setAvatar] = useState("");
  const [pushEnabled, setPushEnabled] = useState(false);
  const [activityEnabled, setActivityEnabled] = useState(false);
  const [loginEnabled, setLoginEnabled] = useState(false);
  const [passkeyStatus, setPasskeyStatus] = useState("Checking passkey availability...");
  const [passkeyDisabled, setPasskeyDisabled] = useState(false);
  const [mfaStatus, setMfaStatus] = useState("Checking Supabase security options...");
  const [mfaSetup, setMfaSetup] = useState(false);
  const [totpVisible, setTotpVisible] = useState(false);
  const [qrCode, setQrCode] = useState("");
  const [totpCode, setTotpCode] = useState("");
  const [mfaFactor, setMfaFactor] = useState(null);
  const [challengeFactor, setChallengeFactor] = useState(null);
  const [challengeCode, setChallengeCode] = useState("");
  const [challengeMessage, setChallengeMessage] = useState("");
  const [challengeError, setChallengeError] = useState(false);

  const setMessage = (message, isError = false) => {
    setStatus(message);
    setStatusError(isError);
  };

  const fullName = `${customer?.surname || ""} ${customer?.other_name || ""}`.trim() || (customer ? "Your profile" : "Loading your profile...");
  const initials = fullName.split(" ").filter(Boolean).slice(0, 2).map((part) => part[0]).join("").toUpperCase() || "?";
  const emailValue = customer?.email || user?.email || "";
  const savedAvatar = avatar || user?.user_metadata?.avatar_data || "";

  async function updatePasskeyStatus(client) {
    const api = window.PeskyPasskeys;
    if (!api) {
      setPasskeyStatus("Fingerprint sign-in needs a supported device and a secure HTTPS connection.");
      setPasskeyDisabled(true);
      return null;
    }

    try {
      const available = await api.isPlatformAvailable();
      const { count } = await api.getStatus(client);
      if (!Number.isInteger(count) || count < 0) {
        throw new Error("Fingerprint setup status could not be verified.");
      }

      setPasskeyDisabled(!available);
      setPasskeyStatus(count
        ? `${count} passkey${count === 1 ? " is" : "s are"} set up for this account.`
        : "No fingerprint passkey is set up for this account yet.");
      setPasskeyStatusError(false);
      return count;
    } catch (error) {
      setPasskeyStatus(error instanceof Error ? error.message : "Passkey status could not be checked.");
      setPasskeyStatusError(true);
      return null;
    }
  }

  async function checkMfa(client) {
    if (!client.auth.mfa) {
      setMfaStatus("Multi-factor authentication is not enabled for this project.");
      setChallengeFactor(null);
      return;
    }
    const { data, error } = await client.auth.mfa.listFactors();
    if (error) {
      setMfaStatus("MFA availability could not be checked.");
      setChallengeFactor(null);
      return;
    }
    const factor = data.all?.find((item) => item.status === "verified");
    setMfaStatus(factor
      ? "Your account has a verified second factor."
      : "Add an authenticator app for an extra layer of protection.");
    const { data: aalData, error: aalError } = factor
      ? await client.auth.mfa.getAuthenticatorAssuranceLevel()
      : { data: null, error: null };
    if (factor && !aalError && aalData?.currentLevel !== "aal2" && aalData?.nextLevel === "aal2") {
      setChallengeFactor(factor.id);
      setChallengeMessage("Enter the 6-digit code from your authenticator app to verify this session.");
    } else {
      setChallengeFactor(null);
    }
  }

  useEffect(() => {
    let active = true;
    async function loadProfile() {
      try {
        await Promise.all([
          loadOptionalScript("/javascript/passkeys.js"),
          loadOptionalScript("/javascript/notifications.js"),
        ]);
        const client = await getClient();
        const { data: userData, error: userError } = await client.auth.getUser();
        if (!active) return;
        if (userError || !userData?.user) {
          navigate("login.html");
          return;
        }
        const currentUser = userData.user;
        const { data, error } = await client.from("customers")
          .select("user_id, surname, other_name, email, phone_number, created_at")
          .eq("auth_id", currentUser.id).single();
        if (!active) return;
        if (error) {
          setMessage("We could not load your profile details.", true);
          return;
        }
        setUser(currentUser);
        setCustomer(data);
        setDetails({ surname: data.surname || "", other_name: data.other_name || "", phone_number: data.phone_number || "" });
        setAvatar(currentUser.user_metadata?.avatar_data || localStorage.getItem(`pesky-avatar-${currentUser.id}`) || "");
        setCurrentEmail(data.email || currentUser.email || "");
        setPushEnabled(Boolean(window.notificationPreferenceEnabled?.(currentUser.id, "push")));
        setActivityEnabled(Boolean(window.notificationPreferenceEnabled?.(currentUser.id, "activity")));
        setLoginEnabled(Boolean(window.notificationPreferenceEnabled?.(currentUser.id, "login")));
        setMessage("");
        const lastActive = new Date(currentUser.last_sign_in_at || Date.now()).toLocaleString();
        setSessionActivity(`Current session active since ${lastActive}.`);
        await Promise.all([checkMfa(client), updatePasskeyStatus(client)]);
      } catch (error) {
        if (active) setMessage(error.message || "We could not load your profile details.", true);
      }
    }
    loadProfile();
    return () => { active = false; };
  }, []);

  const [sessionActivity, setSessionActivity] = useState("Current session is being checked...");

  async function saveProfile(event) {
    event.preventDefault();
    if (!user || !customer) return;
    setBusy("profile");
    const updates = {
      surname: details.surname.trim(),
      other_name: details.other_name.trim(),
      phone_number: details.phone_number.trim(),
    };
    try {
      const client = await getClient();
      const { error } = await client.from("customers").update(updates).eq("auth_id", user.id);
      if (error) throw error;
      setCustomer((previous) => ({ ...previous, ...updates }));
      setEditing(false);
      setMessage("Profile updated successfully.");
    } catch {
      setMessage("Unable to save your details right now.", true);
    } finally { setBusy(""); }
  }

  async function sendCurrentEmailCode() {
    setBusy("current-email");
    try {
      const client = await getClient();
      const { error } = await client.auth.signInWithOtp({ email: currentEmail.trim(), options: { shouldCreateUser: false } });
      if (error) throw error;
      setCurrentEmailCodeSent(true);
      setMessage("A verification code was sent to your current email.");
    } catch (error) { setMessage(error.message, true); }
    finally { setBusy(""); }
  }

  async function verifyCurrentEmail() {
    if (!currentCode.trim()) { setMessage("Enter the code sent to your current email.", true); return; }
    setBusy("verify-current-email");
    try {
      const client = await getClient();
      const { error } = await client.auth.verifyOtp({ email: currentEmail, token: currentCode.trim(), type: "email" });
      if (error) throw error;
      setEmailStage("new");
      setMessage("Current email verified. Enter your new email address.");
    } catch (error) { setMessage(error.message, true); }
    finally { setBusy(""); }
  }

  async function sendNewEmail(event) {
    event.preventDefault();
    if (newEmail.trim().toLowerCase() === currentEmail.trim().toLowerCase()) {
      setMessage("Enter an email address different from your current email.", true);
      return;
    }
    setBusy("new-email");
    try {
      const client = await getClient();
      const { error } = await client.auth.updateUser({ email: newEmail.trim() });
      if (error) throw error;
      setNewEmailCodeSent(true);
      setMessage("A verification code was sent to your new email.");
    } catch (error) { setMessage(error.message, true); }
    finally { setBusy(""); }
  }

  async function verifyNewEmail() {
    if (!newCode.trim()) { setMessage("Enter the code sent to your new email.", true); return; }
    setBusy("verify-new-email");
    try {
      const client = await getClient();
      const { data, error } = await client.auth.verifyOtp({ email: newEmail.trim(), token: newCode.trim(), type: "email_change" });
      if (error) throw error;
      const verifiedUser = data.user || (await client.auth.getUser()).data.user;
      if (!verifiedUser || !user || !customer) throw new Error("Email verified, but session state could not be updated.");
      const { error: customerError } = await client.from("customers").update({ email: verifiedUser.email }).eq("auth_id", user.id);
      if (customerError) throw new Error("Email verified, but your profile record could not be refreshed.");
      setUser(verifiedUser);
      setCustomer((previous) => ({ ...previous, email: verifiedUser.email }));
      setCurrentEmail(verifiedUser.email || "");
      setNewEmail("");
      setNewCode("");
      setEmailStage("current");
      setCurrentEmailCodeSent(false);
      setNewEmailCodeSent(false);
      setMessage("Your email address has been changed successfully.");
    } catch (error) { setMessage(error.message, true); }
    finally { setBusy(""); }
  }

  async function sendPasswordCode() {
    if (!emailValue) { setMessage("Your account email is not available. Please refresh and try again.", true); return; }
    setBusy("password-code");
    try {
      const client = await getClient();
      const { error } = await client.auth.signInWithOtp({ email: emailValue, options: { shouldCreateUser: false } });
      if (error) throw error;
      setPasswordCodeSent(true);
      setMessage("A verification code was sent to your account email.");
    } catch (error) { setMessage(error.message, true); }
    finally { setBusy(""); }
  }

  async function verifyPasswordEmail() {
    if (!passwordCode.trim()) { setMessage("Enter the code sent to your account email.", true); return; }
    setBusy("verify-password-code");
    try {
      const client = await getClient();
      const { data, error } = await client.auth.verifyOtp({ email: emailValue, token: passwordCode.trim(), type: "email" });
      if (error) throw error;
      if (!data?.user || !user || data.user.id !== user.id) throw new Error("That code did not verify this account. Please try again.");
      setPasswordVerified(true);
      setMessage("Email verified. You can now choose a new password.");
    } catch (error) { setMessage(error.message, true); }
    finally { setBusy(""); }
  }

  async function updatePassword(event) {
    event.preventDefault();
    if (!passwordVerified) { setMessage("Verify your email before changing your password.", true); return; }
    if (profilePassword.length < 8) { setMessage("Your new password must be at least 8 characters.", true); return; }
    if (profilePassword !== confirmProfilePassword) { setMessage("The passwords do not match.", true); return; }
    setBusy("update-password");
    try {
      const client = await getClient();
      const { error } = await client.auth.updateUser({ password: profilePassword });
      if (error) throw error;
      setPasswordVerified(false);
      setPasswordCodeSent(false);
      setPasswordCode("");
      setProfilePassword("");
      setConfirmProfilePassword("");
      setMessage("Your password has been changed successfully.");
    } catch (error) { setMessage(error.message, true); }
    finally { setBusy(""); }
  }

  async function changeAvatar(event) {
    const file = event.target.files?.[0];
    if (!file || !file.type.startsWith("image/") || !user) return;
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const client = await getClient();
        const { data, error } = await client.auth.updateUser({ data: { avatar_data: reader.result } });
        if (error || !data.user) throw error || new Error("Unable to save your profile picture.");
        setUser(data.user);
        setAvatar(String(reader.result || ""));
        localStorage.setItem(`pesky-avatar-${data.user.id}`, String(reader.result || ""));
        setMessage("Profile picture updated successfully.");
      } catch { setMessage("Unable to save your profile picture. Please try again.", true); }
    };
    reader.readAsDataURL(file);
  }

  async function setupPasskey() {
    setBusy("passkey");
    try {
      if (!window.PeskyPasskeys) throw new Error("Passkey module is not loaded.");
      const client = await getClient();
      await window.PeskyPasskeys.register(client);
      const count = await updatePasskeyStatus(client);
      if (!Number.isInteger(count) || count < 1) {
        throw new Error("Fingerprint setup could not be confirmed. Please refresh and try again.");
      }
      setMessage("Passkey set up successfully.");
    } catch (error) {
      setPasskeyStatus(error?.name === "NotAllowedError"
        ? "Passkey setup was cancelled. You can try again when ready."
        : error?.message || "Unable to set up fingerprint sign-in.");
      setPasskeyStatusError(true);
    } finally { setBusy(""); }
  }

  const [passkeyStatusError, setPasskeyStatusError] = useState(false);

  async function verifyMfaChallenge() {
    if (!challengeFactor) { setChallengeMessage("No active 2FA factor found. Refresh and try again.", true); return; }
    if (!/^\d{6}$/.test(challengeCode.trim())) { setChallengeMessage("Enter a valid 6-digit authenticator code.", true); setChallengeError(true); return; }
    setBusy("mfa-challenge");
    setChallengeError(false);
    try {
      const client = await getClient();
      const { data, error } = await client.auth.mfa.challenge({ factorId: challengeFactor });
      if (error || !data) throw error || new Error("Unable to start 2FA challenge.");
      const { error: verifyError } = await client.auth.mfa.verify({ factorId: challengeFactor, challengeId: data.id, code: challengeCode.trim() });
      if (verifyError) throw verifyError;
      setChallengeFactor(null);
      setChallengeCode("");
      setMessage("Authenticator verification successful.");
      await checkMfa(client);
    } catch (error) {
      setChallengeMessage(error.message, true);
      setChallengeError(true);
    } finally { setBusy(""); }
  }

  async function enrollTotp() {
    setBusy("enroll-mfa");
    try {
      const client = await getClient();
      const { data, error } = await client.auth.mfa.enroll({ factorType: "totp", friendlyName: "Pesky Recharge authenticator" });
      if (error) throw error;
      if (!data?.totp?.qr_code) throw new Error("Supabase did not return a QR code. Check that TOTP MFA is enabled in your Supabase project.");
      setMfaFactor(data);
      const value = data.totp.qr_code;
      setQrCode(value.startsWith("data:") ? value : `data:image/svg+xml;charset=utf-8,${encodeURIComponent(value)}`);
      setTotpVisible(true);
      setMessage("Scan the QR code, then enter the code from your authenticator app.");
    } catch (error) { setMessage(error.message, true); }
    finally { setBusy(""); }
  }

  async function verifyTotp() {
    if (!mfaFactor || !totpCode.trim()) { setMessage("Enter the code from your authenticator app.", true); return; }
    setBusy("verify-totp");
    try {
      const client = await getClient();
      const challenge = await client.auth.mfa.challenge({ factorId: mfaFactor.id });
      if (challenge.error || !challenge.data) throw challenge.error || new Error("Unable to start 2FA verification.");
      const { error } = await client.auth.mfa.verify({ factorId: mfaFactor.id, challengeId: challenge.data.id, code: totpCode.trim() });
      if (error) throw error;
      setMfaSetup(false);
      setTotpVisible(false);
      setMfaFactor(null);
      setMessage("Two-factor authentication is now active.");
      await checkMfa(client);
    } catch (error) { setMessage(error.message, true); }
    finally { setBusy(""); }
  }

  async function setBrowserNotifications(enabled) {
    if (!user) return;
    const api = window.PeskyNotifications;
    if (!enabled) {
      try {
        await api?.unsubscribeDeviceFromPush?.(await getClient());
        window.setNotificationsEnabled?.(user.id, "push", false);
        setPushEnabled(false);
        setMessage("Browser notifications are off on this device.");
      } catch (error) {
        setPushEnabled(true);
        setMessage(error instanceof Error ? error.message : "Unable to turn off notifications on this device.", true);
      }
      return;
    }
    if (!("Notification" in window)) { setPushEnabled(false); setMessage("This browser does not support notifications.", true); return; }
    const permission = Notification.permission === "default" ? await Notification.requestPermission() : Notification.permission;
    if (permission !== "granted") { setPushEnabled(false); setMessage("Notification permission was not granted. Check this browser's site settings.", true); return; }
    try {
      const client = await getClient();
      await api?.subscribeDeviceToPush?.(client, user.id);
      window.setNotificationsEnabled?.(user.id, "push", true);
      setPushEnabled(true);
      setMessage("Browser notifications are enabled on this device.");
      api?.showAccountNotification?.("Notifications enabled", { body: "This device is ready to receive PESKY RECHARGE alerts.", tag: "notification-settings-confirmation" })?.catch((error) => console.warn("Notification confirmation could not be shown:", error));
    } catch (error) {
      setPushEnabled(false);
      setMessage(error instanceof Error ? error.message : "Unable to register this device for push notifications.", true);
    }
  }

  function setCategory(type, enabled) {
    if (!user) return;
    window.setNotificationsEnabled?.(user.id, type, enabled);
    if (type === "activity") setActivityEnabled(enabled);
    if (type === "login") setLoginEnabled(enabled);
    setMessage(enabled
      ? "Alert preference saved. Enable browser notifications on this device to receive it."
      : "Alert preference disabled.");
  }

  async function signOut() {
    setBusy("signout");
    try {
      const client = await getClient();
      const { error } = await client.auth.signOut({ scope: "global" });
      if (error) throw error;
      navigate("index.html");
    } catch (error) { setMessage(error.message, true); setBusy(""); }
  }

  async function copyUserId() {
    if (!customer?.user_id) return;
    try {
      await navigator.clipboard.writeText(customer.user_id);
      setMessage("Copied!");
      window.setTimeout(() => setStatus(""), 2000);
    } catch { setMessage("Failed to copy ID.", true); }
  }

  return (
    <>
      <header className="profile-header">
        <a className="back-link" href="dashboard.html" aria-label="Back to dashboard">←</a>
        <div><p className="eyebrow">PESKY RECHARGE</p><h1>My Profile</h1></div>
        <a className="header-action" href="dashboard.html">Dashboard</a>
      </header>
      <main className="profile-shell">
        <section className="profile-hero" aria-labelledby="profileHeading">
          <div className="avatar-wrap"><div className="avatar" aria-label="Profile picture">{savedAvatar ? <img src={savedAvatar} alt={`${fullName} profile picture`} /> : initials}</div>
            <label className="avatar-edit" htmlFor="avatarInput" title="Change profile picture">+</label>
            <input id="avatarInput" type="file" accept="image/*" hidden onChange={changeAvatar} />
          </div>
          <div><p className="eyebrow">Account overview</p><h2 id="profileHeading">{fullName}</h2><p className="muted profile-email">{customer?.email || user?.email || "Please wait a moment"}</p></div>
        </section>

        <section className="panel"><div className="section-heading"><div><p className="eyebrow">Account details</p><h2>Your Unique ID</h2></div></div>
          <dl className="details-list"><div className="detail-row"><dt>User ID</dt><dd><span>{customer?.user_id || (customer ? "Not assigned" : "Loading...")}</span><button className="copy-button" type="button" onClick={copyUserId}>Copy</button></dd></div></dl>
        </section>
        <p className={`status${statusError ? " error" : ""}`} role="status" aria-live="polite">{status}</p>

        <section className="panel"><div className="section-heading"><div><p className="eyebrow">Personal details</p><h2>Your information</h2></div><button className="outline-button" type="button" onClick={() => setEditing(true)}>Edit Profile</button></div>
          {editing ? <form className="details-grid" onSubmit={saveProfile}>
            <label>Surname<input type="text" required value={details.surname} onChange={(e) => setDetails({ ...details, surname: e.target.value })} /></label>
            <label>Other name<input type="text" required value={details.other_name} onChange={(e) => setDetails({ ...details, other_name: e.target.value })} /></label>
            <label>Phone number<input type="tel" required value={details.phone_number} onChange={(e) => setDetails({ ...details, phone_number: e.target.value })} /></label>
            <div className="form-actions"><button className="quiet-button" type="button" onClick={() => { setEditing(false); setDetails({ surname: customer?.surname || "", other_name: customer?.other_name || "", phone_number: customer?.phone_number || "" }); }}>Cancel</button><button className="primary-button" type="submit" disabled={busy === "profile"}>{busy === "profile" ? "Saving..." : "Save changes"}</button></div>
          </form> : <dl className="details-list"><div><dt>Surname</dt><dd>{customer?.surname || "Not provided"}</dd></div><div><dt>Other name</dt><dd>{customer?.other_name || "Not provided"}</dd></div><div><dt>Email</dt><dd>{emailValue || "Not provided"}</dd></div><div><dt>Phone number</dt><dd>{customer?.phone_number || "Not provided"}</dd></div><div><dt>Date joined</dt><dd>{customer ? new Date(customer.created_at || user?.created_at).toLocaleDateString() : "Loading..."}</dd></div></dl>}
        </section>

        <section className="panel"><div className="section-heading"><div><p className="eyebrow">Email address</p><h2>Change email</h2></div></div>
          <div className="inline-form">
            {emailStage === "current" && <div>
              <label htmlFor="currentEmailInput">Current email</label><div className="input-row"><input id="currentEmailInput" type="email" readOnly value={currentEmail} /><button className="primary-button" type="button" onClick={sendCurrentEmailCode} disabled={Boolean(busy)}>{busy === "current-email" ? "Sending..." : "Send verification code"}</button></div>
              {currentEmailCodeSent && <div className="verification-step"><label htmlFor="currentCodeInput">Code from your current email</label><div className="input-row"><input id="currentCodeInput" type="text" inputMode="numeric" autoComplete="one-time-code" maxLength="6" placeholder="Enter 6-digit code" value={currentCode} onChange={(e) => setCurrentCode(e.target.value)} /><button className="primary-button" type="button" onClick={verifyCurrentEmail} disabled={Boolean(busy)}>{busy === "verify-current-email" ? "Verifying..." : "Verify current email"}</button></div></div>}
            </div>}
            {emailStage === "new" && <form onSubmit={sendNewEmail} className="verification-step">
              <label htmlFor="emailInput">New email address</label><div className="input-row"><input id="emailInput" type="email" required placeholder="you@example.com" value={newEmail} onChange={(e) => setNewEmail(e.target.value)} /><button className="primary-button" type="submit" disabled={Boolean(busy)}>{busy === "new-email" ? "Sending..." : "Send verification code"}</button></div>
              {newEmailCodeSent && <div className="verification-step"><label htmlFor="newCodeInput">Code from your new email</label><div className="input-row"><input id="newCodeInput" type="text" inputMode="numeric" autoComplete="one-time-code" maxLength="6" placeholder="Enter 6-digit code" value={newCode} onChange={(e) => setNewCode(e.target.value)} /><button className="primary-button" type="button" onClick={verifyNewEmail} disabled={Boolean(busy)}>{busy === "verify-new-email" ? "Checking..." : "Verify new email"}</button></div></div>}
            </form>}
          </div>
        </section>

        <section className="panel password-panel"><div className="section-heading"><div><p className="eyebrow">Account security</p><h2>Change password</h2></div><span className="security-badge">Email verification required</span></div>
          <p className="helper-text password-intro">For your protection, confirm your email address before choosing a new password.</p>
          {!passwordVerified ? <div className="password-verification-step"><label htmlFor="passwordEmailInput">Account email</label><div className="input-row"><input id="passwordEmailInput" type="email" readOnly value={emailValue} /><button className="primary-button" type="button" onClick={sendPasswordCode} disabled={Boolean(busy)}>{busy === "password-code" ? "Sending..." : "Send verification code"}</button></div>
            {passwordCodeSent && <div className="verification-step"><label htmlFor="passwordCodeInput">Verification code</label><div className="input-row"><input id="passwordCodeInput" type="text" inputMode="numeric" autoComplete="one-time-code" maxLength="6" placeholder="Enter 6-digit code" value={passwordCode} onChange={(e) => setPasswordCode(e.target.value)} /><button className="primary-button" type="button" onClick={verifyPasswordEmail} disabled={Boolean(busy)}>{busy === "verify-password-code" ? "Verifying..." : "Verify email"}</button></div><p className="helper-text">We sent a six-digit code to your account email.</p></div>}
          </div> : <form className="password-form" onSubmit={updatePassword}><div className="password-fields">
            <label htmlFor="newPasswordInput">New password<input id="newPasswordInput" type="password" minLength="8" autoComplete="new-password" required placeholder="At least 8 characters" value={profilePassword} onChange={(e) => setProfilePassword(e.target.value)} /></label>
            <label htmlFor="confirmPasswordInput">Confirm new password<input id="confirmPasswordInput" type="password" minLength="8" autoComplete="new-password" required placeholder="Re-enter your new password" value={confirmProfilePassword} onChange={(e) => setConfirmProfilePassword(e.target.value)} /></label>
          </div><p className="password-guidance">Use at least 8 characters. A mix of letters, numbers, and symbols makes your password stronger.</p><button className="primary-button" type="submit" disabled={Boolean(busy)}>{busy === "update-password" ? "Updating..." : "Update password"}</button></form>}
        </section>

        <section className="panel passkey-panel"><div className="section-heading"><div><p className="eyebrow">Optional sign-in method</p><h2>Fingerprint sign-in</h2></div></div>
          <p className="helper-text">You can optionally add a passkey to sign in with your fingerprint, face, or device screen lock. You can continue using your password whether or not you set one up.</p>
          <div className="passkey-actions"><button className="primary-button" type="button" onClick={setupPasskey} disabled={passkeyDisabled || Boolean(busy)}>{busy === "passkey" ? "Setting up..." : "Set up passkey"}</button></div>
          <p className={`helper-text passkey-status${passkeyStatusError ? " error" : ""}`} role="status" aria-live="polite">{passkeyStatus}</p>
        </section>

        <section className="settings-list panel"><div className="section-heading"><div><p className="eyebrow">Preferences</p><h2>Notifications</h2></div></div>
          <label className="setting-row"><span><strong>Allow browser notifications</strong><small>Enable or disable notifications on this device.</small></span><input type="checkbox" checked={pushEnabled} onChange={(e) => setBrowserNotifications(e.target.checked)} /></label>
          <label className="setting-row"><span><strong>Purchase and deposit alerts</strong><small>Allow this device to show account activity notifications.</small></span><input type="checkbox" checked={activityEnabled} onChange={(e) => setCategory("activity", e.target.checked)} /></label>
          <label className="setting-row"><span><strong>Login alerts</strong><small>Keep a reminder when your account is accessed.</small></span><input type="checkbox" checked={loginEnabled} onChange={(e) => setCategory("login", e.target.checked)} /></label>
        </section>

        <section className="panel security-panel"><div className="section-heading"><div><p className="eyebrow">Security</p><h2>Protect your account</h2></div></div>
          <div className="security-row"><div><strong>Two-factor authentication</strong><p>{mfaStatus}</p></div><button className="outline-button" type="button" onClick={() => setMfaSetup(true)}>{mfaStatus.startsWith("Your account") ? "Manage 2FA" : "Set up 2FA"}</button></div>
          {challengeFactor && <div className="verification-step"><label htmlFor="mfaChallengeCodeInput">Authenticator code</label><div className="input-row"><input id="mfaChallengeCodeInput" type="text" inputMode="numeric" maxLength="6" placeholder="Enter 6-digit code" value={challengeCode} onChange={(e) => setChallengeCode(e.target.value)} /><button className="primary-button" type="button" onClick={verifyMfaChallenge} disabled={busy === "mfa-challenge"}>{busy === "mfa-challenge" ? "Verifying..." : "Verify 2FA"}</button><button className="quiet-button" type="button" onClick={() => { setChallengeFactor(null); setChallengeCode(""); setMessage("Two-factor code entry cancelled."); }}>Cancel</button></div><p className={`helper-text${challengeError ? " error" : ""}`}>{challengeMessage}</p></div>}
          {mfaSetup && <div className="mfa-setup"><div className="mfa-methods"><button className="outline-button" type="button" onClick={enrollTotp} disabled={busy === "enroll-mfa"}>{busy === "enroll-mfa" ? "Preparing..." : "Authenticator App 2FA"}</button></div>
            {totpVisible && <div><img className="mfa-qr" alt="Authenticator setup QR code" src={qrCode} /><label htmlFor="totpCodeInput">6-digit authenticator code</label><div className="input-row"><input id="totpCodeInput" type="text" inputMode="numeric" maxLength="6" placeholder="Enter code" value={totpCode} onChange={(e) => setTotpCode(e.target.value)} /><button className="primary-button" type="button" onClick={verifyTotp} disabled={busy === "verify-totp"}>{busy === "verify-totp" ? "Verifying..." : "Verify app"}</button></div></div>}
            <div className="mfa-help"><h3>How to use 2FA</h3><ol><li>Install <strong>Google Authenticator</strong> from the Google Play Store or Apple App Store on your phone.</li><li>Open Google Authenticator and tap the <strong>+</strong> button.</li><li>Choose <strong>Scan a QR code</strong>, then scan the QR code shown above.</li><li>Google Authenticator will show a 6-digit code that changes every 30 seconds.</li><li>Enter the current 6-digit code here and click <strong>Verify app</strong>.</li><li>Keep Google Authenticator on your phone. Use its new 6-digit code whenever PESKY RECHARGE asks for your 2FA code.</li></ol></div>
            <button className="quiet-button mfa-cancel" type="button" onClick={() => { setMfaSetup(false); setTotpVisible(false); }}>Cancel</button>
          </div>}
          <div className="activity"><h3>Login security activity</h3><p>{sessionActivity}</p><button className="danger-button" type="button" onClick={signOut} disabled={Boolean(busy)}>{busy === "signout" ? "Signing out..." : "Sign out everywhere"}</button></div>
        </section>
      </main>
      <section className="community-card-dark">
        <div className="community-header-dark"><span className="community-badge-dark pulse-badge">UPDATES</span><h3>Join Pesky Recharge Hub</h3></div>
        <div className="community-actions-dark">
          <a href="https://chat.whatsapp.com/C3d5q4oXNQPJPXrjsGLvTb" target="_blank" rel="noopener noreferrer" className="comm-btn-dark wa-group shake-sway"><span className="comm-icon">💬</span><span className="comm-text">WhatsApp Group</span></a>
          <a href="https://whatsapp.com/channel/0029VbDOdI6KgsO0SrYYSR3q" target="_blank" rel="noopener noreferrer" className="comm-btn-dark wa-channel shake-pulse"><span className="comm-icon">📢</span><span className="comm-text">Official Channel</span></a>
        </div>
        <div className="social-row-dark"><span className="social-label-dark">Follow Us:</span><div className="social-pills-dark">
          <a href="https://facebook.com/peskyrecharge" target="_blank" rel="noopener noreferrer" className="soc-pill-dark fb shake-tilt"><span className="soc-icon">f</span> @peskyrecharge</a>
          <a href="https://tiktok.com/@peskyrecharge" target="_blank" rel="noopener noreferrer" className="soc-pill-dark tt shake-float"><span className="soc-icon">🎵</span> @peskyrecharge</a>
        </div></div>
      </section>
    </>
  );
}

export default { LoginPage, CreateAccountPage, ProfilePage, ReferralPage };

