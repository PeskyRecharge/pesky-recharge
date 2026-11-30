(function () {
  /** @type {{ client: any, result: any, createdAt: number } | null} */
  let pendingLoginOptions = null;

  /**
   * @param {string} value
   * @returns {ArrayBuffer}
   */
  function decodeBase64Url(value) {
    const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, "=");
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes.buffer;
  }

  /**
   * @param {ArrayBuffer | ArrayBufferView} value
   * @returns {string}
   */
  function encodeBase64Url(value) {
    const bytes = value instanceof Uint8Array
      ? value
      : ArrayBuffer.isView(value)
        ? new Uint8Array(value.buffer, value.byteOffset, value.byteLength)
        : new Uint8Array(value);

    let binary = "";
    for (let i = 0; i < bytes.length; i += 1) {
      binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
  }

  /**
   * @param {any} options
   */
  function decodeCreationOptions(options) {
    return {
      ...options,
      challenge: decodeBase64Url(options.challenge),
      user: {
        ...options.user,
        id: decodeBase64Url(options.user.id),
      },
      excludeCredentials: (options.excludeCredentials || []).map(credential => ({
        ...credential,
        id: decodeBase64Url(credential.id),
      })),
    };
  }

  /**
   * @param {any} options
   */
  function decodeRequestOptions(options) {
    return {
      ...options,
      challenge: decodeBase64Url(options.challenge),
      allowCredentials: (options.allowCredentials || []).map(credential => ({
        ...credential,
        id: decodeBase64Url(credential.id),
      })),
    };
  }

  /**
   * @param {any} credential
   */
  function serializeCredential(credential) {
    const response = credential.response;
    /** @type {Record<string, any>} */
    const serializedResponse = {
      clientDataJSON: encodeBase64Url(response.clientDataJSON),
    };

    if (response.attestationObject) {
      serializedResponse.attestationObject = encodeBase64Url(response.attestationObject);
      serializedResponse.transports = typeof response.getTransports === "function"
        ? response.getTransports()
        : [];
    }

    if (response.authenticatorData) {
      serializedResponse.authenticatorData = encodeBase64Url(response.authenticatorData);
      serializedResponse.signature = encodeBase64Url(response.signature);
      serializedResponse.userHandle = response.userHandle
        ? encodeBase64Url(response.userHandle)
        : null;
    }

    return {
      id: credential.id,
      rawId: encodeBase64Url(credential.rawId),
      type: credential.type,
      authenticatorAttachment: credential.authenticatorAttachment,
      response: serializedResponse,
      clientExtensionResults: typeof credential.getClientExtensionResults === "function"
        ? credential.getClientExtensionResults()
        : {},
    };
  }

  /**
   * @param {any} error
   * @returns {Promise<string>}
   */
  async function extractFunctionErrorMessage(error) {
    const context = error?.context;
    if (context && typeof context.json === "function") {
      try {
        const payload = await context.clone().json();
        if (payload?.message) return String(payload.message);
      } catch {
        // Ignore JSON parse errors and fall back to text/message
      }
    }
    if (context && typeof context.text === "function") {
      try {
        const text = await context.clone().text();
        if (text) return text;
      } catch {
        // Ignore text parse errors
      }
    }
    return error?.message || "Passkey service is unavailable.";
  }

  /**
   * @param {any} supabaseClient
   * @param {Record<string, unknown>} body
   */
  async function invoke(supabaseClient, body) {
    const { data, error } = await supabaseClient.functions.invoke("passkeys", { body });
    if (error) {
      const message = await extractFunctionErrorMessage(error);
      throw new Error(message);
    }
    if (data && typeof data === "object" && data.error) {
      throw new Error(typeof data.error === "string" ? data.error : "Passkey request failed.");
    }
    return data;
  }

  async function isPlatformAvailable() {
    if (!window.isSecureContext || !navigator.credentials || !window.PublicKeyCredential) {
      return false;
    }
    if (typeof PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable !== "function") {
      return true;
    }
    try {
      return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
    } catch {
      return false;
    }
  }

  /**
   * @param {any} supabaseClient
   */
  async function register(supabaseClient) {
    const { options } = await invoke(supabaseClient, { action: "registration-options" });
    if (!options) {
      throw new Error("Could not start passkey registration.");
    }

    const credential = await navigator.credentials.create({
      publicKey: decodeCreationOptions(options),
    });
    if (!credential) {
      throw new Error("The device did not create a passkey.");
    }

    return invoke(supabaseClient, {
      action: "registration-verify",
      challenge: options.challenge,
      credential: serializeCredential(credential),
    });
  }

  /**
   * @param {any} supabaseClient
   */
  async function getStatus(supabaseClient) {
    return invoke(supabaseClient, { action: "status" });
  }

  /**
   * @param {any} supabaseClient
   * @returns {Promise<boolean>}
   */
  async function hasPasskey(supabaseClient) {
    const result = await invoke(supabaseClient, { action: "login-options" });
    pendingLoginOptions = {
      client: supabaseClient,
      result,
      createdAt: Date.now(),
    };
    return Boolean(result?.hasPasskey);
  }

  /**
   * @param {any} supabaseClient
   * @param {AbortSignal} [signal]
   */
  async function signIn(supabaseClient, signal) {
    const cachedOptions = pendingLoginOptions?.client === supabaseClient &&
      Date.now() - pendingLoginOptions.createdAt < 4 * 60 * 1000
      ? pendingLoginOptions.result
      : null;
    pendingLoginOptions = null;

    const { hasPasskey: accountHasPasskey, options, message } = cachedOptions ||
      await invoke(supabaseClient, { action: "login-options" });

    if (!accountHasPasskey || !options) {
      throw new Error(
        message || "No fingerprint sign-in is set up yet. Use your password or set up a passkey from Profile.",
      );
    }

    const credential = await navigator.credentials.get({
      publicKey: decodeRequestOptions(options),
      signal,
    });
    if (!credential) {
      throw new Error("Fingerprint sign-in was cancelled. Try again or use your password.");
    }

    const result = await invoke(supabaseClient, {
      action: "login-verify",
      challenge: options.challenge,
      credential: serializeCredential(credential),
    });

    const { error } = await supabaseClient.auth.verifyOtp({
      token_hash: result.tokenHash,
      type: result.type || "magiclink",
    });
    if (error) throw error;
  }

  /** @type {any} */ (window).PeskyPasskeys = {
    isPlatformAvailable,
    register,
    getStatus,
    hasPasskey,
    signIn,
  };
})();