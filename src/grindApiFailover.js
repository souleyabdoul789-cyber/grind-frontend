/*
 * GRIND API failover — central, transparent transport routing.
 * The application keeps using its existing API helpers and URLs. This module
 * redirects only requests targeting the configured GRIND API origins.
 */
const ENV = import.meta.env || {};

function normaliserServeur(value, fallback) {
  try {
    const parsed = new URL(String(value || fallback).trim());
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return "";
    return parsed.origin.replace(/\/+$/, "");
  } catch {
    return "";
  }
}

const API_PRIMAIRE = normaliserServeur(
  ENV.VITE_GRIND_URL,
  "https://grind-4vsz.onrender.com"
);
const API_SECOURS = normaliserServeur(
  ENV.VITE_GRIND_URL_BACKUP,
  "https://grind-476k.onrender.com"
);
const SERVEURS = [...new Set([API_PRIMAIRE, API_SECOURS].filter(Boolean))];
const CLE_SERVEUR_ACTIF = "grind_api_active_server_v1";
const STATUTS_PASSERELLE = new Set([502, 503, 504, 520, 521, 522, 523, 524]);

const NativeFetch = window.fetch.bind(window);
const NativeWebSocket = window.WebSocket;
const NativeXMLHttpRequest = window.XMLHttpRequest;

function lireServeurMemorise() {
  try {
    const saved = localStorage.getItem(CLE_SERVEUR_ACTIF);
    return SERVEURS.includes(saved) ? saved : API_PRIMAIRE;
  } catch {
    return API_PRIMAIRE;
  }
}

let serveurActif = lireServeurMemorise() || API_PRIMAIRE;

function ordreServeurs() {
  return [serveurActif, ...SERVEURS.filter((base) => base !== serveurActif)];
}

function definirServeurActif(base, raison = "response") {
  if (!SERVEURS.includes(base) || base === serveurActif) return;
  const precedent = serveurActif;
  serveurActif = base;
  try { localStorage.setItem(CLE_SERVEUR_ACTIF, base); } catch { /* stockage facultatif */ }
  window.dispatchEvent(new CustomEvent("grind-api-server-changed", {
    detail: { previous: precedent, current: base, reason: raison },
  }));
  window.dispatchEvent(new CustomEvent("grind-api-status", {
    detail: { online: true, server: base, failover: true },
  }));
}

function serveurSuivant(base) {
  return SERVEURS.find((candidate) => candidate !== base) || "";
}

function analyserAdresse(input) {
  try {
    const raw = input instanceof Request
      ? input.url
      : input instanceof URL
        ? input.href
        : String(input);
    const parsed = new URL(raw, window.location?.href || "https://localhost/");
    const originPourApi = parsed.protocol === "wss:"
      ? `https://${parsed.host}`
      : parsed.protocol === "ws:"
        ? `http://${parsed.host}`
        : parsed.origin;
    const base = SERVEURS.find((candidate) => new URL(candidate).origin === originPourApi);
    return base ? { parsed, base } : null;
  } catch {
    return null;
  }
}

function reconstruireAdresse(parsed, base) {
  return `${base}${parsed.pathname}${parsed.search}${parsed.hash}`;
}

function creerEntreeFetch(input, init, base, parsed) {
  const rewritten = reconstruireAdresse(parsed, base);
  if (input instanceof Request) {
    return [new Request(rewritten, input.clone()), init];
  }
  if (input instanceof URL) return [rewritten, init];
  return [rewritten, init];
}

async function reponseDeSuspensionRender(response) {
  if (response.status !== 503) return false;
  const contentType = response.headers?.get?.("content-type") || "";
  if (contentType && !/text\/html|text\/plain/i.test(contentType)) return false;
  try {
    const body = await response.clone().text();
    return /render|service.{0,40}(suspend|spin|start|unavailable)|free.{0,20}tier.{0,20}(limit|usage)|spinning up/i.test(body);
  } catch {
    return false;
  }
}

function methodeRejouable(method, pathname) {
  const normalized = String(method || "GET").toUpperCase();
  if (["GET", "HEAD", "OPTIONS", "PUT", "DELETE"].includes(normalized)) return true;
  // Explicit POST endpoints whose contract is read/token issuance only.
  if (normalized !== "POST") return false;
  return [
    /\/api\/compte\/login$/,
    /\/api\/security\/pin\/status$/,
    /\/api\/classes\/apercu-invitation$/,
    /\/api\/livekit\/token$/,
    /\/api\/turn-credentials$/,
    /\/api\/moderation\/moi$/,
    /\/api\/admin\/apercu$/,
    /\/api\/admin\/equipe$/,
    /\/api\/admin\/signalements$/,
    /\/api\/admin\/suppression\/comptes$/,
    /\/api\/admin\/examens$/,
    /\/api\/admin\/proviseurs\/liste$/,
    /\/api\/annonces$/,
  ].some((pattern) => pattern.test(pathname));
}

async function fetchGrind(input, init) {
  const target = analyserAdresse(input);
  if (!target) return NativeFetch(input, init);
  if (navigator.onLine === false) return NativeFetch(input, init);
  testerPrimaireSiBackupActif();

  const method = String(init?.method || (input instanceof Request ? input.method : "GET")).toUpperCase();
  const peutRejouer = methodeRejouable(method, target.parsed.pathname);
  const bases = ordreServeurs();
  let derniereErreur = null;

  for (let index = 0; index < bases.length; index += 1) {
    const base = bases[index];
    const [requestInput, requestInit] = creerEntreeFetch(input, init, base, target.parsed);
    try {
      const response = await NativeFetch(requestInput, requestInit);
      if (STATUTS_PASSERELLE.has(response.status)) {
        const suivant = serveurSuivant(base);
        if (suivant) definirServeurActif(suivant, `http-${response.status}`);
        // A Render suspension/cold-start HTML page is generated at the edge,
        // before the FastAPI endpoint receives the request. It is safe to send
        // the same operation to the backup in that specific case.
        const pageInfrastructure = await reponseDeSuspensionRender(response);
        if ((peutRejouer || pageInfrastructure) && index < bases.length - 1) continue;
        return response;
      }
      // A real application response (including 4xx and ordinary 5xx) proves
      // this origin is reachable. Do not mask application errors by failing over.
      definirServeurActif(base, "http-response");
      return response;
    } catch (error) {
      if (init?.signal?.aborted || error?.name === "AbortError") throw error;
      derniereErreur = error;
      const suivant = serveurSuivant(base);
      if (suivant) definirServeurActif(suivant, "network-error");
      // A request with a write side effect is never replayed after an ambiguous
      // network failure: the first backend may have committed it before the reply
      // was lost. The next user action is routed to the healthy server instead.
      if (!peutRejouer || index === bases.length - 1) throw error;
    }
  }

  throw derniereErreur || new Error("Les serveurs GRIND sont indisponibles.");
}

window.fetch = fetchGrind;

// GRIND also returns protected media URLs that the browser loads through
// <img>, <video>, <audio>, <iframe> and download links (not through fetch).
// Rewrite these URLs to the active API and retry a failed media source once
// against the other API host.
const etatSourcesDOM = new WeakMap();
const ecouteursErreurDOM = new WeakSet();

function definirSourceElement(element, valeur, setterNatif) {
  const target = analyserAdresse(valeur);
  if (!target) {
    etatSourcesDOM.delete(element);
    setterNatif(valeur);
    return;
  }

  const etat = { valeurOriginale: String(valeur), tentativeSecours: false };
  etatSourcesDOM.set(element, etat);
  setterNatif(reconstruireAdresse(target.parsed, serveurActif));

  if (!ecouteursErreurDOM.has(element) && typeof element.addEventListener === "function") {
    ecouteursErreurDOM.add(element);
    element.addEventListener("error", () => {
      const courant = etatSourcesDOM.get(element);
      if (!courant || courant.tentativeSecours) return;
      const cible = analyserAdresse(courant.valeurOriginale);
      const suivant = serveurSuivant(serveurActif);
      if (!cible || !suivant) return;
      courant.tentativeSecours = true;
      definirServeurActif(suivant, "media-element-error");
      setterNatif(reconstruireAdresse(cible.parsed, suivant));
    });
  }
}

function installerDescripteurURL(proto, propriete) {
  if (!proto) return;
  const descriptor = Object.getOwnPropertyDescriptor(proto, propriete);
  if (!descriptor?.configurable || typeof descriptor.set !== "function" || typeof descriptor.get !== "function") return;
  Object.defineProperty(proto, propriete, {
    configurable: descriptor.configurable,
    enumerable: descriptor.enumerable,
    get: descriptor.get,
    set(value) { definirSourceElement(this, value, (next) => descriptor.set.call(this, next)); },
  });
}

installerDescripteurURL(window.HTMLImageElement?.prototype, "src");
installerDescripteurURL(window.HTMLMediaElement?.prototype, "src");
installerDescripteurURL(window.HTMLSourceElement?.prototype, "src");
installerDescripteurURL(window.HTMLIFrameElement?.prototype, "src");
installerDescripteurURL(window.HTMLAnchorElement?.prototype, "href");

if (window.Element?.prototype?.setAttribute) {
  const setAttributeNative = window.Element.prototype.setAttribute;
  window.Element.prototype.setAttribute = function (name, value) {
    const attribute = String(name).toLowerCase();
    const tag = String(this.tagName || "").toUpperCase();
    const isUrlAttribute = attribute === "src" || (attribute === "href" && tag === "A");
    if (!isUrlAttribute) return setAttributeNative.call(this, name, value);
    definirSourceElement(this, value, (next) => setAttributeNative.call(this, name, next));
  };
}

// XMLHttpRequest is used by GRIND for uploads with progress callbacks. Rewriting
// the host makes new uploads use the selected API. On XHR failure, switch the
// active server for subsequent operations; do not blindly replay an upload.
if (NativeXMLHttpRequest) {
  function GrindXMLHttpRequest() {
    const xhr = new NativeXMLHttpRequest();
    let baseUtilisee = "";
    const openNative = xhr.open.bind(xhr);
    xhr.open = function (method, url, ...rest) {
      const target = analyserAdresse(url);
      baseUtilisee = target ? serveurActif : "";
      const destination = target ? reconstruireAdresse(target.parsed, baseUtilisee) : url;
      return openNative(method, destination, ...rest);
    };
    const basculerSiNecessaire = (raison) => {
      if (!baseUtilisee) return;
      const suivant = serveurSuivant(baseUtilisee);
      if (suivant) definirServeurActif(suivant, raison);
    };
    xhr.addEventListener("loadend", () => {
      if (baseUtilisee && STATUTS_PASSERELLE.has(xhr.status)) basculerSiNecessaire(`xhr-${xhr.status}`);
      else if (baseUtilisee && xhr.status > 0 && xhr.status < 500) definirServeurActif(baseUtilisee, "xhr-response");
    });
    xhr.addEventListener("error", () => basculerSiNecessaire("xhr-network-error"));
    xhr.addEventListener("timeout", () => basculerSiNecessaire("xhr-timeout"));
    return xhr;
  }
  GrindXMLHttpRequest.prototype = NativeXMLHttpRequest.prototype;
  Object.setPrototypeOf(GrindXMLHttpRequest, NativeXMLHttpRequest);
  window.XMLHttpRequest = GrindXMLHttpRequest;
}

// WebSockets are used by discussions, classroom sessions and live notifications.
// This wrapper preserves the WebSocket surface used by the existing components,
// retries the other API on connection failure and reconnects when HTTP traffic
// changes the selected API host.
if (NativeWebSocket) {
  class GrindFailoverWebSocket extends EventTarget {
    constructor(url, protocols) {
      super();
      this.url = String(url);
      this.protocols = protocols;
      this.readyState = NativeWebSocket.CONNECTING;
      this.onopen = null;
      this.onmessage = null;
      this.onerror = null;
      this.onclose = null;
      this._binaryType = "blob";
      this._native = null;
      this._connectedBase = "";
      this._closedByUser = false;
      this._retryTimer = null;
      this._forceSwitch = false;
      this._generation = 0;
      this._target = analyserAdresse(this.url);

      // Only GRIND API sockets are eligible for host failover. External
      // WebSocket services (especially LiveKit signaling) must use the
      // browser's native WebSocket unchanged; closing them here prevents
      // Room.connect() from ever reaching the LiveKit server.
      if (!this._target) {
        return protocols === undefined
          ? new NativeWebSocket(this.url)
          : new NativeWebSocket(this.url, protocols);
      }

      this._bases = ordreServeurs();
      this._baseChangeListener = (event) => {
        const next = event.detail?.current;
        if (this.readyState === NativeWebSocket.OPEN && next && next !== this._connectedBase) {
          this._forceSwitch = true;
          try { this._native?.close(4001, "GRIND API failover"); } catch { this._connect(0, ordreServeurs()); }
        }
      };
      window.addEventListener("grind-api-server-changed", this._baseChangeListener);
      this._connect(0, this._bases);
    }

    get binaryType() { return this._binaryType; }
    set binaryType(value) {
      this._binaryType = value;
      if (this._native) this._native.binaryType = value;
    }
    get bufferedAmount() { return this._native?.bufferedAmount || 0; }
    get extensions() { return this._native?.extensions || ""; }
    get protocol() { return this._native?.protocol || ""; }

    _emit(type, nativeEvent) {
      let event;
      if (type === "message") {
        event = new MessageEvent("message", {
          data: nativeEvent.data,
          origin: nativeEvent.origin,
          lastEventId: nativeEvent.lastEventId,
        });
      } else if (type === "close" && typeof CloseEvent !== "undefined") {
        event = new CloseEvent("close", {
          code: nativeEvent.code || 1006,
          reason: nativeEvent.reason || "",
          wasClean: Boolean(nativeEvent.wasClean),
        });
      } else {
        event = new Event(type);
      }
      this.dispatchEvent(event);
      const handler = this[`on${type}`];
      if (typeof handler === "function") handler.call(this, event);
    }

    _connect(startIndex, candidateBases = ordreServeurs()) {
      if (this._closedByUser || !this._target) return;
      testerPrimaireSiBackupActif();
      window.clearTimeout(this._retryTimer);
      const generation = ++this._generation;
      const bases = candidateBases;
      const base = bases[startIndex];
      if (!base) {
        this.readyState = NativeWebSocket.CONNECTING;
        this._emit("close", { code: 1006, reason: "Both GRIND APIs are unavailable", wasClean: false });
        this._retryTimer = window.setTimeout(() => this._connect(0, ordreServeurs()), 4500);
        return;
      }

      let native;
      try {
        native = new NativeWebSocket(reconstruireAdresse(this._target.parsed, base).replace(/^http:/, "ws:").replace(/^https:/, "wss:"), this.protocols);
      } catch (error) {
        const next = bases[startIndex + 1];
        if (next) {
          definirServeurActif(next, "websocket-constructor-error");
          this._connect(startIndex + 1, bases);
        } else {
          this.readyState = NativeWebSocket.CONNECTING;
          this._emit("error", error);
          this._retryTimer = window.setTimeout(() => this._connect(0, ordreServeurs()), 4500);
        }
        return;
      }

      this._native = native;
      this._connectedBase = base;
      this.readyState = NativeWebSocket.CONNECTING;
      native.binaryType = this._binaryType;

      native.onopen = (event) => {
        if (generation !== this._generation || this._closedByUser) { native.close(); return; }
        this.readyState = NativeWebSocket.OPEN;
        definirServeurActif(base, "websocket-open");
        this._emit("open", event);
      };
      native.onmessage = (event) => {
        if (generation === this._generation && !this._closedByUser) this._emit("message", event);
      };
      native.onerror = (event) => {
        if (generation === this._generation && !this._closedByUser) this._emit("error", event);
      };
      native.onclose = (event) => {
        if (generation !== this._generation) return;
        if (this._closedByUser) {
          this._finishClose(event.code, event.reason, event.wasClean);
          return;
        }
        if (event.code === 1008) {
          this._finishClose(event.code, event.reason, event.wasClean);
          return;
        }
        if (this._forceSwitch) {
          this._forceSwitch = false;
          this._connect(0, ordreServeurs());
          return;
        }
        const next = bases[startIndex + 1];
        if (next) {
          definirServeurActif(next, "websocket-closed");
          this._connect(startIndex + 1, bases);
          return;
        }
        this.readyState = NativeWebSocket.CONNECTING;
        this._emit("close", event);
        this._retryTimer = window.setTimeout(() => this._connect(0, ordreServeurs()), 4500);
      };
    }

    _finishClose(code = 1000, reason = "", wasClean = true) {
      window.clearTimeout(this._retryTimer);
      this.readyState = NativeWebSocket.CLOSED;
      this._emit("close", { code, reason, wasClean });
      window.removeEventListener("grind-api-server-changed", this._baseChangeListener);
    }

    send(data) {
      if (this.readyState !== NativeWebSocket.OPEN || !this._native) {
        throw new DOMException("WebSocket is not open", "InvalidStateError");
      }
      this._native.send(data);
    }

    close(code = 1000, reason = "") {
      if (this._closedByUser || this.readyState === NativeWebSocket.CLOSED) return;
      this._closedByUser = true;
      this.readyState = NativeWebSocket.CLOSING;
      window.clearTimeout(this._retryTimer);
      try { this._native?.close(code, reason); }
      catch { this._finishClose(code, reason, true); }
      if (!this._native) this._finishClose(code, reason, true);
    }
  }

  Object.defineProperties(GrindFailoverWebSocket, {
    CONNECTING: { value: NativeWebSocket.CONNECTING },
    OPEN: { value: NativeWebSocket.OPEN },
    CLOSING: { value: NativeWebSocket.CLOSING },
    CLOSED: { value: NativeWebSocket.CLOSED },
  });
  window.WebSocket = GrindFailoverWebSocket;
}

// Restore primary preference after a failover. We probe only on user activity,
// with a cooldown, rather than keeping free Render instances awake continuously.
let dernierTestPrimaire = 0;
function testerPrimaireSiBackupActif() {
  if (!API_PRIMAIRE || serveurActif === API_PRIMAIRE) return;
  if (Date.now() - dernierTestPrimaire < 3 * 60 * 1000) return;
  dernierTestPrimaire = Date.now();
  void verifierServeurPrincipal();
}

// A low-frequency preference check restores the primary API when the
// page/app becomes active or Internet connectivity returns.
async function verifierServeurPrincipal() {
  if (!API_PRIMAIRE || serveurActif === API_PRIMAIRE || navigator.onLine === false) return;
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 8000);
  try {
    const response = await NativeFetch(`${API_PRIMAIRE}/api/health`, {
      method: "GET",
      cache: "no-store",
      headers: { Accept: "application/json" },
      signal: controller.signal,
    });
    if (!response.ok) return;
    const data = await response.json().catch(() => ({}));
    if (data?.status === "ok") definirServeurActif(API_PRIMAIRE, "primary-restored");
  } catch {
    // The selected backup remains active when the preferred API is unreachable.
  } finally {
    window.clearTimeout(timeout);
  }
}

window.setTimeout(verifierServeurPrincipal, 1200);
window.addEventListener("online", verifierServeurPrincipal);
document.addEventListener("click", (event) => {
  const link = event.target?.closest?.("a[href]");
  if (!link) return;
  const target = analyserAdresse(link.href);
  if (target) link.href = reconstruireAdresse(target.parsed, serveurActif);
}, true);
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") verifierServeurPrincipal();
});
