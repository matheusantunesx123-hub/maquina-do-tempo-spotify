(function (global) {
  "use strict";

  const SESSION_KEY = "stm_friends_session_v1";
  const PKCE_VERIFIER_KEY = "stm_pkce_verifier_v1";
  const PKCE_STATE_KEY = "stm_pkce_state_v1";
  const PKCE_CLIENT_KEY = "stm_pkce_client_v1";
  const PKCE_REDIRECT_KEY = "stm_pkce_redirect_v1";

  function base64UrlEncode(bytes) {
    let bin = "";
    const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    for (let i = 0; i < arr.length; i++) {
      bin += String.fromCharCode(arr[i]);
    }
    return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }

  function generateRandomString(byteLength) {
    const bytes = new Uint8Array(byteLength);
    crypto.getRandomValues(bytes);
    return base64UrlEncode(bytes);
  }

  async function sha256Base64Url(plain) {
    if (!global.crypto || !global.crypto.subtle) {
      throw new Error(
        "Seu navegador bloqueou WebCrypto (exige HTTPS ou 127.0.0.1). Abra o site pelo link oficial https://matheusantunesx123-hub.github.io/maquina-do-tempo-spotify/."
      );
    }
    const data = new TextEncoder().encode(plain);
    const digest = await crypto.subtle.digest("SHA-256", data);
    return base64UrlEncode(new Uint8Array(digest));
  }

  async function buildAuthorizeUrl(clientId, options = {}) {
    const cleanId = String(clientId || "").trim();
    if (!cleanId) {
      throw new Error("Client ID do Spotify não informado.");
    }
    if (!/^[a-zA-Z0-9]{16,64}$/.test(cleanId)) {
      throw new Error("Client ID inválido. Verifique se copiou apenas os 32 caracteres sem espaços.");
    }
    if (window.location.protocol === "file:") {
      throw new Error("O login do Spotify não funciona abrindo o arquivo direto do disco (file://). Abra pelo link HTTPS do GitHub Pages.");
    }
    if (window.location.hostname === "localhost") {
      throw new Error("O Spotify bloqueia 'localhost' como Redirect URI. Use http://127.0.0.1 ou o link HTTPS do GitHub Pages.");
    }
    const cfg = global.SpotifyAppConfig;
    const redirectUri = options.redirectUri || cfg.getRedirectUri();
    const scopes = (options.scopes || cfg.scopes).join(" ");

    const codeVerifier = generateRandomString(48);
    const codeChallenge = await sha256Base64Url(codeVerifier);
    const state = generateRandomString(24);

    try {
      sessionStorage.setItem(PKCE_VERIFIER_KEY, codeVerifier);
      sessionStorage.setItem(PKCE_STATE_KEY, state);
      sessionStorage.setItem(PKCE_CLIENT_KEY, cleanId);
      sessionStorage.setItem(PKCE_REDIRECT_KEY, redirectUri);
    } catch (_) {}
    try {
      localStorage.setItem(PKCE_VERIFIER_KEY, codeVerifier);
      localStorage.setItem(PKCE_STATE_KEY, state);
      localStorage.setItem(PKCE_CLIENT_KEY, cleanId);
      localStorage.setItem(PKCE_REDIRECT_KEY, redirectUri);
    } catch (_) {}

    const params = new URLSearchParams({
      response_type: "code",
      client_id: cleanId,
      scope: scopes,
      code_challenge_method: "S256",
      code_challenge: codeChallenge,
      redirect_uri: redirectUri,
      state,
      show_dialog: options.forceDialog === false ? "false" : "true"
    });

    return {
      url: "https://accounts.spotify.com/authorize?" + params.toString(),
      codeVerifier,
      codeChallenge,
      state,
      redirectUri
    };
  }

  async function startLogin(clientId, options = {}) {
    const { url } = await buildAuthorizeUrl(clientId, options);
    window.location.assign(url);
  }

  function getSession() {
    try {
      const raw = localStorage.getItem(SESSION_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return parsed && parsed.accessToken ? parsed : null;
    } catch (_) {
      return null;
    }
  }

  function saveSession(session) {
    try {
      localStorage.setItem(SESSION_KEY, JSON.stringify(session));
    } catch (_) {}
    return session;
  }

  function clearPkceTemp() {
    [sessionStorage, localStorage].forEach((store) => {
      try {
        store.removeItem(PKCE_VERIFIER_KEY);
        store.removeItem(PKCE_STATE_KEY);
        store.removeItem(PKCE_CLIENT_KEY);
        store.removeItem(PKCE_REDIRECT_KEY);
      } catch (_) {}
    });
  }

  function cleanUrlParams() {
    const url = new URL(window.location.href);
    ["code", "state", "error", "error_description"].forEach((k) => url.searchParams.delete(k));
    window.history.replaceState({}, "", url.pathname + (url.search ? url.search : "") + url.hash);
  }

  async function handleCallbackIfPresent() {
    const params = new URLSearchParams(window.location.search);
    const err = params.get("error");
    const code = params.get("code");
    const state = params.get("state");

    if (err) {
      const errDesc = params.get("error_description") || "";
      cleanUrlParams();
      clearPkceTemp();
      return {
        status: "error",
        message: err === "access_denied"
          ? "Autorização cancelada no Spotify."
          : `Spotify retornou erro na autorização: ${err}${errDesc ? ` (${errDesc})` : ""}`
      };
    }

    if (!code) {
      return { status: "idle" };
    }

    const expectedState = sessionStorage.getItem(PKCE_STATE_KEY) || localStorage.getItem(PKCE_STATE_KEY);
    const verifier = sessionStorage.getItem(PKCE_VERIFIER_KEY) || localStorage.getItem(PKCE_VERIFIER_KEY);
    const clientId = sessionStorage.getItem(PKCE_CLIENT_KEY) || localStorage.getItem(PKCE_CLIENT_KEY) || global.SpotifyAppConfig.resolveClientId();
    const redirectUri = sessionStorage.getItem(PKCE_REDIRECT_KEY) || localStorage.getItem(PKCE_REDIRECT_KEY) || global.SpotifyAppConfig.getRedirectUri();

    cleanUrlParams();

    if (!verifier || !clientId || (expectedState && state !== expectedState)) {
      clearPkceTemp();
      return {
        status: "error",
        message: "Sessão OAuth PKCE expirada ou inválida. Clique em Entrar com Spotify novamente."
      };
    }

    const body = new URLSearchParams({
      client_id: clientId,
      grant_type: "authorization_code",
      code,
      redirect_uri: redirectUri,
      code_verifier: verifier
    });

    const response = await fetch("https://accounts.spotify.com/api/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: body.toString()
    });

    clearPkceTemp();

    if (!response.ok) {
      let detail = "";
      try {
        const errJson = await response.json();
        detail = errJson.error_description || errJson.error || JSON.stringify(errJson);
      } catch (_) {
        detail = (await response.text().catch(() => "")).slice(0, 220);
      }
      return {
        status: "error",
        message: `Falha ao trocar código por token (${response.status}): ${detail || "verifique o Client ID e Redirect URI no Spotify Dashboard."}`
      };
    }

    const tokenData = await response.json();
    const session = saveSession({
      clientId,
      accessToken: tokenData.access_token,
      refreshToken: tokenData.refresh_token || null,
      expiresAt: Date.now() + (Number(tokenData.expires_in || 3600) * 1000)
    });

    return { status: "authenticated", session };
  }

  async function refreshSession(session) {
    if (!session || !session.refreshToken || !session.clientId) return null;
    const body = new URLSearchParams({
      grant_type: "refresh_token",
      refresh_token: session.refreshToken,
      client_id: session.clientId
    });
    const res = await fetch("https://accounts.spotify.com/api/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: body.toString()
    });
    if (!res.ok) return null;
    const data = await res.json();
    return saveSession({
      clientId: session.clientId,
      accessToken: data.access_token,
      refreshToken: data.refresh_token || session.refreshToken,
      expiresAt: Date.now() + (Number(data.expires_in || 3600) * 1000)
    });
  }

  async function getValidAccessToken() {
    const session = getSession();
    if (!session) return null;
    if (Date.now() < (session.expiresAt || 0) - 90000) {
      return session.accessToken;
    }
    const refreshed = await refreshSession(session);
    if (refreshed && refreshed.accessToken) {
      return refreshed.accessToken;
    }
    return null;
  }

  async function spotifyFetchJson(endpoint, token, retryCount = 0) {
    const res = await fetch(`https://api.spotify.com/v1/${endpoint}`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    if (res.status === 429 && retryCount < 1) {
      const retryAfter = Math.min(3, Math.max(1, Number(res.headers.get("Retry-After")) || 1));
      await new Promise((r) => setTimeout(r, retryAfter * 1000));
      return spotifyFetchJson(endpoint, token, retryCount + 1);
    }
    if (res.status === 403) {
      let rawDetail = "";
      try {
        const bodyTxt = await res.text();
        try {
          const parsed = JSON.parse(bodyTxt);
          rawDetail = (parsed.error && parsed.error.message) || parsed.error_description || bodyTxt;
        } catch (_) {
          rawDetail = bodyTxt;
        }
      } catch (_) {}
      const err = new Error(
        rawDetail
          ? `Spotify negou acesso (403): ${rawDetail.slice(0, 180)}`
          : "Usuário sem permissão no app em Development Mode (adicione o e-mail em User Management no Spotify Dashboard e verifique se a conta dona do app tem Premium)."
      );
      err.code = "ALLOWLIST_403";
      throw err;
    }
    if (res.status === 401) {
      const err = new Error("Sessão do Spotify expirada.");
      err.code = "UNAUTHORIZED_401";
      throw err;
    }
    if (!res.ok) {
      const bodyTxt = await res.text().catch(() => "");
      throw new Error(`Spotify API retornou HTTP ${res.status} em /${endpoint}${bodyTxt ? `: ${bodyTxt.slice(0, 120)}` : ""}`);
    }
    return res.json();
  }

  function logout() {
    try {
      localStorage.removeItem(SESSION_KEY);
    } catch (_) {}
    clearPkceTemp();
  }

  global.SpotifyAuth = {
    buildAuthorizeUrl,
    startLogin,
    handleCallbackIfPresent,
    getSession,
    getValidAccessToken,
    spotifyFetchJson,
    logout
  };
})(window);
