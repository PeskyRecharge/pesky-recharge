const supabaseUrl = "https://beyykzogvaemjvecbzkf.supabase.co";
const supabaseKey = "sb_publishable_JDxS16gwlyg9SxF0T2owYg_KKZqE9Gy";
const supabaseClient = window.supabase.createClient(supabaseUrl, supabaseKey);

const statusMessage = document.getElementById("statusMessage");
const passkeyStatus = document.getElementById("passkeyStatus");
const setupPasskeyBtn = document.getElementById("setupPasskeyBtn");

const mfaChallengeBox = document.getElementById("mfaChallengeBox");
const mfaChallengeCodeInput = document.getElementById("mfaChallengeCodeInput");
const mfaChallengeStatus = document.getElementById("mfaChallengeStatus");
const verifyMfaChallengeBtn = document.getElementById("verifyMfaChallengeBtn");
const cancelMfaChallengeBtn = document.getElementById("cancelMfaChallengeBtn");

/** @type {any} */
let currentUser = null;
/** @type {any} */
let customer = null;
let passwordEmailVerified = false;
/** @type {any} */
let pendingMfaFactor = null;
/** @type {string | null} */
let activeChallengeFactorId = null;

const buttonLabels = new Map();

function setButtonLoading(button, loadingText) {
  if (!button || button.disabled) return;
  buttonLabels.set(button, button.innerHTML);
  button.disabled = true;
  button.classList.add("is-loading");
  button.innerHTML = `<span class="button-spinner" aria-hidden="true"></span>${loadingText}`;
}

function resetButton(button) {
  if (!button) return;
  button.disabled = false;
  button.classList.remove("is-loading");
  button.innerHTML = buttonLabels.get(button) || button.innerHTML;
}

function setStatus(message, isError = false) {
  if (!statusMessage) return;
  statusMessage.style.color = "";
  statusMessage.textContent = message;
  statusMessage.classList.toggle("error", isError);
}

function setMfaChallengeMessage(message, isError = false) {
  if (!mfaChallengeStatus) return;
  mfaChallengeStatus.textContent = message;
  mfaChallengeStatus.classList.toggle("error", isError);
}

function displayValue(value, fallback = "Not provided") {
  return value || fallback;
}

function escapeHtml(value) {
  return String(value).replace(/[&<>'"]/g, character => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    "'": "&#39;",
    '"': "&quot;",
  }[character]));
}

function getSavedAvatar() {
  if (!currentUser) return null;
  return currentUser.user_metadata?.avatar_data || localStorage.getItem(`pesky-avatar-${currentUser.id}`);
}

function renderProfile() {
  if (!currentUser || !customer) return;
  const fullName = `${displayValue(customer.surname, "")} ${displayValue(customer.other_name, "")}`.trim() || "Your profile";
  document.getElementById("profileHeading").textContent = fullName;
  document.getElementById("profileEmail").textContent = displayValue(customer.email, currentUser.email);
  document.getElementById("profileUserId").textContent = customer.user_id || "Not assigned";

  const initials = fullName.split(" ").filter(Boolean).slice(0, 2).map(name => name[0]).join("").toUpperCase() || "?";
  const savedAvatar = getSavedAvatar();
  document.getElementById("avatarPreview").innerHTML = savedAvatar
    ? `<img src="${escapeHtml(savedAvatar)}" alt="${escapeHtml(fullName)} profile picture">`
    : escapeHtml(initials);

  document.getElementById("detailsList").innerHTML = `
    <div><dt>Surname</dt><dd>${escapeHtml(displayValue(customer.surname))}</dd></div>
    <div><dt>Other name</dt><dd>${escapeHtml(displayValue(customer.other_name))}</dd></div>
    <div><dt>Email</dt><dd>${escapeHtml(displayValue(customer.email, currentUser.email))}</dd></div>
    <div><dt>Phone number</dt><dd>${escapeHtml(displayValue(customer.phone_number))}</dd></div>
    <div><dt>Date joined</dt><dd>${new Date(customer.created_at || currentUser.created_at).toLocaleDateString()}</dd></div>`;

  document.getElementById("surnameInput").value = customer.surname || "";
  document.getElementById("otherNameInput").value = customer.other_name || "";
  document.getElementById("phoneInput").value = customer.phone_number || "";
}

async function loadProfile() {
  const { data: userData, error: userError } = await supabaseClient.auth.getUser();
  if (userError || !userData?.user) {
    window.location.href = "login.html";
    return;
  }
  currentUser = userData.user;

  const { data, error } = await supabaseClient
    .from("customers")
    .select("user_id, surname, other_name, email, phone_number, created_at")
    .eq("auth_id", currentUser.id)
    .single();

  if (error) {
    setStatus("We could not load your profile details.", true);
    document.getElementById("profileUserId").textContent = "Not assigned";
    return;
  }

  customer = data;
  renderProfile();

  const pushEnabled = typeof window.notificationPreferenceEnabled === "function"
    ? window.notificationPreferenceEnabled(currentUser.id, "push")
    : false;
  const activityEnabled = typeof window.notificationPreferenceEnabled === "function"
    ? window.notificationPreferenceEnabled(currentUser.id, "activity")
    : false;
  const loginEnabled = typeof window.notificationPreferenceEnabled === "function"
    ? window.notificationPreferenceEnabled(currentUser.id, "login")
    : false;

  document.getElementById("browserNotificationToggle").checked = pushEnabled;
  document.getElementById("notificationToggle").checked = activityEnabled;
  document.getElementById("loginNotificationToggle").checked = loginEnabled;
  document.getElementById("currentEmailInput").value = customer.email || currentUser.email || "";
  document.getElementById("passwordEmailInput").value = customer.email || currentUser.email || "";
  document.getElementById("loginActivity").textContent = `Current session active since ${new Date(currentUser.last_sign_in_at || Date.now()).toLocaleString()}.`;

  await checkMfa();
  await updatePasskeyStatus();
}

async function updatePasskeyStatus() {
  const passkeysApi = /** @type {any} */ (window).PeskyPasskeys;
  if (!passkeysApi || !(await passkeysApi.isPlatformAvailable())) {
    if (passkeyStatus) {
      passkeyStatus.textContent = "Fingerprint sign-in needs a supported device and a secure HTTPS connection.";
    }
    if (setupPasskeyBtn) setupPasskeyBtn.disabled = true;
    return;
  }

  if (setupPasskeyBtn) setupPasskeyBtn.disabled = false;
  try {
    const { count } = await passkeysApi.getStatus(supabaseClient);
    if (setupPasskeyBtn) {
      setupPasskeyBtn.textContent = count ? "Add another passkey" : "Set up fingerprint";
    }
    if (passkeyStatus) {
      passkeyStatus.textContent = count
        ? `${count} passkey${count === 1 ? " is" : "s are"} set up for this account.`
        : "No fingerprint passkey is set up for this account yet.";
    }
  } catch (error) {
    if (passkeyStatus) {
      passkeyStatus.textContent = error instanceof Error ? error.message : "Passkey status could not be checked.";
      passkeyStatus.classList.add("error");
    }
  }
}

setupPasskeyBtn?.addEventListener("click", async () => {
  const passkeysApi = /** @type {any} */ (window).PeskyPasskeys;
  setButtonLoading(setupPasskeyBtn, "Setting up...");
  passkeyStatus?.classList.remove("error");
  try {
    if (!passkeysApi) throw new Error("Passkey module is not loaded.");
    await passkeysApi.register(supabaseClient);
    if (passkeyStatus) passkeyStatus.textContent = "Fingerprint sign-in is ready on this device.";
    await updatePasskeyStatus();
    setStatus("Passkey set up successfully.");
  } catch (error) {
    const err = /** @type {any} */ (error);
    if (passkeyStatus) {
      passkeyStatus.textContent = err?.name === "NotAllowedError"
        ? "Passkey setup was cancelled. You can try again when ready."
        : err?.message || "Unable to set up fingerprint sign-in.";
      passkeyStatus.classList.add("error");
    }
  } finally {
    resetButton(setupPasskeyBtn);
  }
});

document.getElementById("editProfileBtn").addEventListener("click", () => {
  document.getElementById("profileForm").hidden = false;
  document.getElementById("detailsList").hidden = true;
});

document.getElementById("cancelEditBtn").addEventListener("click", () => {
  document.getElementById("profileForm").hidden = true;
  document.getElementById("detailsList").hidden = false;
});

document.getElementById("profileForm").addEventListener("submit", async event => {
  event.preventDefault();
  if (!currentUser || !customer) return;
  const saveButton = /** @type {HTMLElement | null} */ (event.submitter);
  setButtonLoading(saveButton, "Saving...");
  const updates = {
    surname: /** @type {HTMLInputElement} */ (document.getElementById("surnameInput")).value.trim(),
    other_name: /** @type {HTMLInputElement} */ (document.getElementById("otherNameInput")).value.trim(),
    phone_number: /** @type {HTMLInputElement} */ (document.getElementById("phoneInput")).value.trim(),
  };
  const { error } = await supabaseClient.from("customers").update(updates).eq("auth_id", currentUser.id);
  if (error) {
    setStatus("Unable to save your details right now.", true);
    resetButton(saveButton);
    return;
  }
  customer = { ...customer, ...updates };
  renderProfile();
  document.getElementById("profileForm").hidden = true;
  document.getElementById("detailsList").hidden = false;
  setStatus("Profile updated successfully.");
  resetButton(saveButton);
});

document.getElementById("sendCurrentCodeBtn").addEventListener("click", async event => {
  const button = /** @type {HTMLElement} */ (event.currentTarget);
  setButtonLoading(button, "Sending...");
  const currentEmail = /** @type {HTMLInputElement} */ (document.getElementById("currentEmailInput")).value.trim();
  const { error } = await supabaseClient.auth.signInWithOtp({
    email: currentEmail,
    options: { shouldCreateUser: false },
  });
  if (error) {
    setStatus(error.message, true);
    resetButton(button);
    return;
  }
  document.getElementById("currentCodeStep").hidden = false;
  button.hidden = true;
  setStatus("A verification code was sent to your current email.");
  button.removeAttribute("disabled");
  button.classList.remove("is-loading");
});

document.getElementById("verifyCurrentCodeBtn").addEventListener("click", async event => {
  const button = /** @type {HTMLElement} */ (event.currentTarget);
  const code = /** @type {HTMLInputElement} */ (document.getElementById("currentCodeInput")).value.trim();
  if (!code) {
    setStatus("Enter the code sent to your current email.", true);
    return;
  }
  setButtonLoading(button, "Verifying...");
  const { error } = await supabaseClient.auth.verifyOtp({
    email: /** @type {HTMLInputElement} */ (document.getElementById("currentEmailInput")).value,
    token: code,
    type: "email",
  });
  if (error) {
    setStatus(error.message, true);
    resetButton(button);
    return;
  }
  document.getElementById("newEmailStep").hidden = false;
  document.getElementById("currentEmailStep").hidden = true;
  setStatus("Current email verified. Enter your new email address.");
  resetButton(button);
});

document.getElementById("emailForm").addEventListener("submit", async event => {
  event.preventDefault();
  const button = document.getElementById("sendNewEmailBtn");
  const email = /** @type {HTMLInputElement} */ (document.getElementById("emailInput")).value.trim();
  if (email.toLowerCase() === /** @type {HTMLInputElement} */ (document.getElementById("currentEmailInput")).value.trim().toLowerCase()) {
    setStatus("Enter an email address different from your current email.", true);
    return;
  }
  setButtonLoading(button, "Sending...");
  const { error } = await supabaseClient.auth.updateUser({ email });
  if (error) {
    setStatus(error.message, true);
    resetButton(button);
    return;
  }
  document.getElementById("newCodeStep").hidden = false;
  if (button) button.hidden = true;
  setStatus("A verification code was sent to your new email.");
  if (button) {
    /** @type {HTMLButtonElement} */ (button).disabled = false;
    button.classList.remove("is-loading");
  }
});

document.getElementById("verifyNewEmailBtn").addEventListener("click", async event => {
  const button = /** @type {HTMLElement} */ (event.currentTarget);
  const newEmail = /** @type {HTMLInputElement} */ (document.getElementById("emailInput")).value.trim();
  const code = /** @type {HTMLInputElement} */ (document.getElementById("newCodeInput")).value.trim();
  if (!code) {
    setStatus("Enter the code sent to your new email.", true);
    return;
  }
  setButtonLoading(button, "Checking...");
  const { data, error } = await supabaseClient.auth.verifyOtp({
    email: newEmail,
    token: code,
    type: "email_change",
  });
  if (error) {
    setStatus(error.message, true);
    resetButton(button);
    return;
  }
  const verifiedUser = data.user || (await supabaseClient.auth.getUser()).data.user;
  if (!verifiedUser || !currentUser || !customer) {
    setStatus("Email verified, but session state could not be updated.", true);
    resetButton(button);
    return;
  }
  const { error: customerError } = await supabaseClient
    .from("customers")
    .update({ email: verifiedUser.email })
    .eq("auth_id", currentUser.id);
  if (customerError) {
    setStatus("Email verified, but your profile record could not be refreshed.", true);
    resetButton(button);
    return;
  }
  currentUser = verifiedUser;
  customer.email = verifiedUser.email;
  renderProfile();
  /** @type {HTMLInputElement} */ (document.getElementById("currentEmailInput")).value = verifiedUser.email || "";
  document.getElementById("newEmailStep").hidden = true;
  document.getElementById("currentEmailStep").hidden = false;
  setStatus("Your email address has been changed successfully.");
  resetButton(button);
});

document.getElementById("sendPasswordCodeBtn").addEventListener("click", async event => {
  const button = /** @type {HTMLElement} */ (event.currentTarget);
  const email = /** @type {HTMLInputElement} */ (document.getElementById("passwordEmailInput")).value.trim();
  if (!email) {
    setStatus("Your account email is not available. Please refresh and try again.", true);
    return;
  }
  setButtonLoading(button, "Sending...");
  const { error } = await supabaseClient.auth.signInWithOtp({
    email,
    options: { shouldCreateUser: false },
  });
  if (error) {
    setStatus(error.message, true);
    resetButton(button);
    return;
  }
  document.getElementById("passwordCodeStep").hidden = false;
  button.hidden = true;
  setStatus("A verification code was sent to your account email.");
  button.removeAttribute("disabled");
  button.classList.remove("is-loading");
});

document.getElementById("verifyPasswordCodeBtn").addEventListener("click", async event => {
  const button = /** @type {HTMLElement} */ (event.currentTarget);
  const email = /** @type {HTMLInputElement} */ (document.getElementById("passwordEmailInput")).value.trim();
  const code = /** @type {HTMLInputElement} */ (document.getElementById("passwordCodeInput")).value.trim();
  if (!code) {
    setStatus("Enter the code sent to your account email.", true);
    return;
  }
  setButtonLoading(button, "Verifying...");
  const { data, error } = await supabaseClient.auth.verifyOtp({
    email,
    token: code,
    type: "email",
  });
  if (error) {
    setStatus(error.message, true);
    resetButton(button);
    return;
  }
  if (!data?.user || !currentUser || data.user.id !== currentUser.id) {
    setStatus("That code did not verify this account. Please try again.", true);
    resetButton(button);
    return;
  }
  passwordEmailVerified = true;
  document.getElementById("passwordCodeStep").hidden = true;
  document.getElementById("passwordVerificationStep").hidden = true;
  document.getElementById("passwordForm").hidden = false;
  setStatus("Email verified. You can now choose a new password.");
  resetButton(button);
});

document.getElementById("passwordForm").addEventListener("submit", async event => {
  event.preventDefault();
  if (!passwordEmailVerified) {
    setStatus("Verify your email before changing your password.", true);
    return;
  }
  const password = /** @type {HTMLInputElement} */ (document.getElementById("newPasswordInput")).value;
  const confirmation = /** @type {HTMLInputElement} */ (document.getElementById("confirmPasswordInput")).value;
  const button = /** @type {HTMLElement | null} */ (event.submitter);
  if (password.length < 8) {
    setStatus("Your new password must be at least 8 characters.", true);
    return;
  }
  if (password !== confirmation) {
    setStatus("The passwords do not match.", true);
    return;
  }
  setButtonLoading(button, "Updating...");
  const { error } = await supabaseClient.auth.updateUser({ password });
  if (error) {
    setStatus(error.message, true);
    resetButton(button);
    return;
  }
  passwordEmailVerified = false;
  /** @type {HTMLFormElement} */ (document.getElementById("passwordForm")).reset();
  document.getElementById("passwordForm").hidden = true;
  document.getElementById("passwordVerificationStep").hidden = false;
  document.getElementById("passwordCodeStep").hidden = true;
  document.getElementById("sendPasswordCodeBtn").hidden = false;
  setStatus("Your password has been changed successfully.");
  resetButton(button);
});

document.getElementById("avatarInput").addEventListener("change", async event => {
  const input = /** @type {HTMLInputElement} */ (event.target);
  const file = input.files?.[0];
  if (!file || !file.type.startsWith("image/") || !currentUser) return;
  const reader = new FileReader();
  reader.onload = async () => {
    const { data, error } = await supabaseClient.auth.updateUser({
      data: { avatar_data: reader.result },
    });
    if (error || !data.user) {
      setStatus("Unable to save your profile picture. Please try again.", true);
      return;
    }
    currentUser = data.user;
    localStorage.setItem(`pesky-avatar-${currentUser.id}`, String(reader.result || ""));
    renderProfile();
    setStatus("Profile picture updated successfully.");
  };
  reader.readAsDataURL(file);
});

function showMfaChallengePrompt(factorId) {
  activeChallengeFactorId = factorId;
  if (!mfaChallengeBox) return;
  mfaChallengeBox.hidden = false;
  if (mfaChallengeCodeInput) {
    /** @type {HTMLInputElement} */ (mfaChallengeCodeInput).value = "";
    mfaChallengeCodeInput.focus();
  }
  setMfaChallengeMessage("Enter the 6-digit code from your authenticator app to verify this session.");
}

function hideMfaChallengePrompt() {
  activeChallengeFactorId = null;
  if (mfaChallengeCodeInput) /** @type {HTMLInputElement} */ (mfaChallengeCodeInput).value = "";
  if (mfaChallengeBox) mfaChallengeBox.hidden = true;
}

async function checkMfa() {
  if (!supabaseClient.auth.mfa) {
    document.getElementById("mfaStatus").textContent = "Multi-factor authentication is not enabled for this project.";
    hideMfaChallengePrompt();
    return;
  }

  const { data, error } = await supabaseClient.auth.mfa.listFactors();
  if (error) {
    document.getElementById("mfaStatus").textContent = "MFA availability could not be checked.";
    hideMfaChallengePrompt();
    return;
  }

  const verifiedFactor = data.all?.find(factor => factor.status === "verified");
  const enabled = Boolean(verifiedFactor);
  document.getElementById("mfaStatus").textContent = enabled
    ? "Your account has a verified second factor."
    : "Add an authenticator app for an extra layer of protection.";
  document.getElementById("mfaBtn").textContent = enabled ? "Manage 2FA" : "Set up 2FA";

  if (!enabled || !verifiedFactor) {
    hideMfaChallengePrompt();
    return;
  }

  const { data: aalData, error: aalError } = await supabaseClient.auth.mfa.getAuthenticatorAssuranceLevel();
  if (!aalError && aalData?.currentLevel !== "aal2" && aalData?.nextLevel === "aal2") {
    showMfaChallengePrompt(verifiedFactor.id);
  } else {
    hideMfaChallengePrompt();
  }
}

verifyMfaChallengeBtn?.addEventListener("click", async event => {
  const button = /** @type {HTMLElement} */ (event.currentTarget);
  const code = /** @type {HTMLInputElement | null} */ (mfaChallengeCodeInput)?.value.trim() || "";

  if (!activeChallengeFactorId) {
    setMfaChallengeMessage("No active 2FA factor found. Refresh and try again.", true);
    return;
  }
  if (!/^\d{6}$/.test(code)) {
    setMfaChallengeMessage("Enter a valid 6-digit authenticator code.", true);
    return;
  }

  setButtonLoading(button, "Verifying...");
  setMfaChallengeMessage("Checking your authenticator code...");

  const { data: challengeData, error: challengeError } = await supabaseClient.auth.mfa.challenge({
    factorId: activeChallengeFactorId,
  });

  if (challengeError || !challengeData) {
    setMfaChallengeMessage(challengeError?.message || "Unable to start 2FA challenge.", true);
    resetButton(button);
    return;
  }

  const { error: verifyError } = await supabaseClient.auth.mfa.verify({
    factorId: activeChallengeFactorId,
    challengeId: challengeData.id,
    code,
  });

  if (verifyError) {
    setMfaChallengeMessage(verifyError.message, true);
    resetButton(button);
    return;
  }

  hideMfaChallengePrompt();
  setStatus("Authenticator verification successful.");
  await checkMfa();
  resetButton(button);
});

cancelMfaChallengeBtn?.addEventListener("click", () => {
  hideMfaChallengePrompt();
  setStatus("Two-factor code entry cancelled.");
});

document.getElementById("mfaBtn").addEventListener("click", () => {
  if (!supabaseClient.auth.mfa) {
    setStatus("MFA is not available in this Supabase project.", true);
    return;
  }
  document.getElementById("mfaSetup").hidden = false;
  document.getElementById("mfaBtn").hidden = true;
});

document.getElementById("cancelMfaBtn").addEventListener("click", () => {
  document.getElementById("mfaSetup").hidden = true;
  document.getElementById("mfaBtn").hidden = false;
});

document.getElementById("totpMethodBtn").addEventListener("click", async event => {
  const button = /** @type {HTMLElement} */ (event.currentTarget);
  setButtonLoading(button, "Preparing...");
  const { data, error } = await supabaseClient.auth.mfa.enroll({
    factorType: "totp",
    friendlyName: "Pesky Recharge authenticator",
  });
  if (error) {
    setStatus(error.message, true);
    resetButton(button);
    return;
  }
  if (!data?.totp?.qr_code) {
    setStatus("Supabase did not return a QR code. Check that TOTP MFA is enabled in your Supabase project.", true);
    resetButton(button);
    return;
  }
  pendingMfaFactor = data;
  const qrCode = data.totp.qr_code;
  const qrImg = /** @type {HTMLImageElement} */ (document.getElementById("mfaQr"));
  qrImg.src = qrCode.startsWith("data:")
    ? qrCode
    : `data:image/svg+xml;charset=utf-8,${encodeURIComponent(qrCode)}`;
  qrImg.onerror = () => setStatus("The QR code could not be displayed. Try setting up 2FA again.", true);
  document.getElementById("totpSetup").hidden = false;
  setStatus("Scan the QR code, then enter the code from your authenticator app.");
  resetButton(button);
});

document.getElementById("verifyTotpBtn").addEventListener("click", async event => {
  const button = /** @type {HTMLElement} */ (event.currentTarget);
  const code = /** @type {HTMLInputElement} */ (document.getElementById("totpCodeInput")).value.trim();
  if (!pendingMfaFactor || !code) {
    setStatus("Enter the code from your authenticator app.", true);
    return;
  }
  setButtonLoading(button, "Verifying...");
  const challenge = await supabaseClient.auth.mfa.challenge({ factorId: pendingMfaFactor.id });
  const verification = challenge.error || !challenge.data
    ? challenge
    : await supabaseClient.auth.mfa.verify({
        factorId: pendingMfaFactor.id,
        challengeId: challenge.data.id,
        code,
      });
  if (verification.error) {
    setStatus(verification.error.message, true);
    resetButton(button);
    return;
  }
  setStatus("Two-factor authentication is now active.");
  document.getElementById("mfaSetup").hidden = true;
  document.getElementById("mfaBtn").hidden = false;
  pendingMfaFactor = null;
  await checkMfa();
  resetButton(button);
});

async function setDeviceNotificationsEnabled(toggle) {
  const notifApi = /** @type {any} */ (window).PeskyNotifications;
  const setEnabledFn = /** @type {any} */ (window).setNotificationsEnabled;
  if (!currentUser) return;

  if (!toggle.checked) {
    try {
      if (notifApi?.unsubscribeDeviceFromPush) {
        await notifApi.unsubscribeDeviceFromPush(supabaseClient);
      }
      if (typeof setEnabledFn === "function") {
        setEnabledFn(currentUser.id, "push", false);
      }
      setStatus("Browser notifications are off on this device.");
    } catch (error) {
      toggle.checked = true;
      setStatus(error instanceof Error ? error.message : "Unable to turn off notifications on this device.", true);
    }
    return;
  }

  if (!("Notification" in window)) {
    toggle.checked = false;
    setStatus("This browser does not support notifications.", true);
    return;
  }

  const permission = Notification.permission === "default"
    ? await Notification.requestPermission()
    : Notification.permission;
  if (permission !== "granted") {
    toggle.checked = false;
    setStatus("Notification permission was not granted. Check this browser's site settings.", true);
    return;
  }

  try {
    if (notifApi?.subscribeDeviceToPush) {
      await notifApi.subscribeDeviceToPush(supabaseClient, currentUser.id);
    }
    if (typeof setEnabledFn === "function") {
      setEnabledFn(currentUser.id, "push", true);
    }
    setStatus("Browser notifications are enabled on this device.");
    notifApi?.showAccountNotification?.("Notifications enabled", {
      body: "This device is ready to receive PESKY RECHARGE alerts.",
      tag: "notification-settings-confirmation",
    })?.catch(error => console.warn("Notification confirmation could not be shown:", error));
  } catch (error) {
    toggle.checked = false;
    setStatus(error instanceof Error ? error.message : "Unable to register this device for push notifications.", true);
  }
}

function setNotificationCategory(toggle, type) {
  const setEnabledFn = /** @type {any} */ (window).setNotificationsEnabled;
  if (!currentUser) return;
  if (typeof setEnabledFn === "function") {
    setEnabledFn(currentUser.id, type, toggle.checked);
  }
  setStatus(toggle.checked
    ? "Alert preference saved. Enable browser notifications on this device to receive it."
    : "Alert preference disabled.");
}

document.getElementById("browserNotificationToggle").addEventListener("change", event => {
  setDeviceNotificationsEnabled(/** @type {HTMLInputElement} */ (event.target));
});
document.getElementById("notificationToggle").addEventListener("change", event => {
  setNotificationCategory(/** @type {HTMLInputElement} */ (event.target), "activity");
});
document.getElementById("loginNotificationToggle").addEventListener("change", event => {
  setNotificationCategory(/** @type {HTMLInputElement} */ (event.target), "login");
});

document.getElementById("signOutBtn").addEventListener("click", async event => {
  const button = /** @type {HTMLElement} */ (event.currentTarget);
  setButtonLoading(button, "Signing out...");
  const { error } = await supabaseClient.auth.signOut({ scope: "global" });
  if (error) {
    setStatus(error.message, true);
    resetButton(button);
    return;
  }
  window.location.href = "index.html";
});

document.getElementById("copyUserIdBtn").addEventListener("click", () => {
  const userId = document.getElementById("profileUserId").textContent;
  if (userId && userId !== "Loading..." && userId !== "Not assigned") {
    navigator.clipboard.writeText(userId).then(() => {
      if (!statusMessage) return;
      statusMessage.classList.remove("error");
      statusMessage.textContent = "Copied!";
      statusMessage.style.color = "#0d6b57";

      setTimeout(() => {
        statusMessage.textContent = "";
        statusMessage.style.color = "";
      }, 2000);
    }).catch(err => {
      console.error("Failed to copy ID:", err);
    });
  }
});

loadProfile();