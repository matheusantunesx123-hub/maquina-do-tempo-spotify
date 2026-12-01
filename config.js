(function (global) {
  "use strict";

  const STORAGE_KEY = "stm_friends_client_id_v1";
  const LASTFM_STORAGE_KEY = "stm_friends_lastfm_key_v1";

  const config = {
    // Client ID padrão do Spotify configurado pelo Matheus
    defaultClientId: "05b0702229c84cc8a49191deba074dde",
    // Opcional: cole aqui 1 API Key gratuita do Last.fm (vale para usuários ilimitados).
    defaultLastfmApiKey: "",
    // Worker de autenticação e logs de amigos
    authWorkerUrl: "https://spotify-amigos-auth.bot-gastos-telegram.workers.dev",
    scopes: [
      "user-read-private",
      "user-top-read",
      "user-read-recently-played"
    ],
    STORAGE_KEY,
    LASTFM_STORAGE_KEY,

    getRedirectUri() {
      const origin = window.location.origin;
      let path = window.location.pathname || "/";
      if (path.endsWith("/index.html")) {
        path = path.slice(0, -("index.html".length));
      }
      if (!path.endsWith("/")) {
        path += "/";
      }
      return origin + path;
    },

    resolveClientId() {
      try {
        const params = new URLSearchParams(window.location.search);
        const fromUrl = (params.get("client_id") || "").trim();
        if (fromUrl && /^[a-zA-Z0-9]{16,64}$/.test(fromUrl)) {
          localStorage.setItem(STORAGE_KEY, fromUrl);
          params.delete("client_id");
          const cleanSearch = params.toString();
          const cleanUrl =
            window.location.pathname +
            (cleanSearch ? "?" + cleanSearch : "") +
            (window.location.hash || "");
          window.history.replaceState({}, "", cleanUrl);
          return fromUrl;
        }
      } catch (_) {}

      try {
        const custom = (localStorage.getItem(STORAGE_KEY) || "").trim();
        if (custom) return custom;
      } catch (_) {}

      if (this.defaultClientId && this.defaultClientId.trim()) {
        return this.defaultClientId.trim();
      }

      return "";
    },

    saveCustomClientId(clientId) {
      const cleaned = String(clientId || "").trim();
      try {
        if (cleaned) localStorage.setItem(STORAGE_KEY, cleaned);
        else localStorage.removeItem(STORAGE_KEY);
      } catch (_) {}
      return cleaned;
    },

    resolveLastfmApiKey() {
      try {
        const params = new URLSearchParams(window.location.search);
        const fromUrl = (params.get("lastfm_key") || "").trim();
        if (fromUrl && /^[a-zA-Z0-9]{16,64}$/.test(fromUrl)) {
          localStorage.setItem(LASTFM_STORAGE_KEY, fromUrl);
          params.delete("lastfm_key");
          const cleanSearch = params.toString();
          const cleanUrl =
            window.location.pathname +
            (cleanSearch ? "?" + cleanSearch : "") +
            (window.location.hash || "");
          window.history.replaceState({}, "", cleanUrl);
          return fromUrl;
        }
      } catch (_) {}

      if (this.defaultLastfmApiKey && this.defaultLastfmApiKey.trim()) {
        return this.defaultLastfmApiKey.trim();
      }

      try {
        return (localStorage.getItem(LASTFM_STORAGE_KEY) || "").trim();
      } catch (_) {
        return "";
      }
    },

    saveCustomLastfmApiKey(apiKey) {
      const cleaned = String(apiKey || "").trim();
      try {
        if (cleaned) localStorage.setItem(LASTFM_STORAGE_KEY, cleaned);
        else localStorage.removeItem(LASTFM_STORAGE_KEY);
      } catch (_) {}
      return cleaned;
    }
  };

  global.SpotifyAppConfig = config;
})(window);
