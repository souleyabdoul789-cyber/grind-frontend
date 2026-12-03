import { obtenirAvatarDe, obtenirAvatarsDe } from "./api.js";

const INTERVALLE_ACTUALISATION = 30000;
const ENTREE_PERIMEE = 25000;
const entrees = new Map();
const demandesAvatar = new Map();
let minuterie = null;
let lotProgramme = false;

function programmerLotAvatar() {
  if (lotProgramme) return;
  lotProgramme = true;
  Promise.resolve().then(flusherLotAvatar);
}

async function flusherLotAvatar() {
  lotProgramme = false;
  const usernames = Array.from(demandesAvatar.keys()).slice(0, 100);
  if (!usernames.length) return;
  const lots = usernames.map((username) => [username, demandesAvatar.get(username)]);
  lots.forEach(([username]) => demandesAvatar.delete(username));

  let avatars = {};
  try {
    const resultat = await obtenirAvatarsDe(usernames);
    avatars = resultat?.avatars || {};
  } catch (erreur) {
    // Repli individuel uniquement quand l'API est réellement trop ancienne.
    // Une panne réseau/5xx ne doit jamais déclencher une rafale de 100 requêtes.
    if (erreur?.status === 404) {
      const resultatsIndividuels = await Promise.allSettled(usernames.map((username) => obtenirAvatarDe(username)));
      avatars = Object.fromEntries(resultatsIndividuels.map((resultat, index) => [
        usernames[index],
        resultat.status === "fulfilled" ? resultat.value?.config || null : null,
      ]));
    }
  }

  lots.forEach(([username, demande]) => {
    try { demande.resolve(avatars[username] || null); } catch {}
  });
  if (demandesAvatar.size) programmerLotAvatar();
}

function demanderAvatarEnLot(username) {
  if (demandesAvatar.has(username)) return demandesAvatar.get(username).promesse;
  let resolve;
  const promesse = new Promise((r) => { resolve = r; });
  demandesAvatar.set(username, { resolve, promesse });
  programmerLotAvatar();
  return promesse;
}

function entreePour(username) {
  if (!entrees.has(username)) {
    entrees.set(username, { config: null, verifieLe: 0, promesse: null, abonnes: new Set() });
  }
  return entrees.get(username);
}

function version(config) {
  const valeur = Date.parse(config?.updated_at || "");
  return Number.isFinite(valeur) ? valeur : 0;
}

function appliquer(username, config, diffuser = false) {
  if (!username) return;
  const entree = entreePour(username);
  if (config) {
    const actuelle = entree.config;
    if (actuelle && version(config) < version(actuelle)) return;
    if (actuelle && version(config) === version(actuelle) && version(config) !== 0) {
      entree.verifieLe = Date.now();
      return;
    }
  }
  entree.config = config || null;
  entree.verifieLe = Date.now();
  entree.abonnes.forEach((abonne) => abonne(entree.config));
  if (diffuser && typeof window !== "undefined") {
    const message = { username, config: entree.config };
    try { canal?.postMessage(message); } catch {}
    try { localStorage.setItem("grind_avatar_sync", JSON.stringify(message)); } catch {}
  }
}

async function actualiser(username, force = false) {
  const entree = entreePour(username);
  if (entree.promesse) return entree.promesse;
  if (!force && Date.now() - entree.verifieLe < ENTREE_PERIMEE) return entree.config;
  entree.verifieLe = Date.now();
  entree.promesse = demanderAvatarEnLot(username)
    .then((config) => {
      appliquer(username, config || null, false);
      return entree.config;
    })
    .catch(() => entree.config)
    .finally(() => { entree.promesse = null; });
  return entree.promesse;
}

function gererVisibilite() {
  if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
  entrees.forEach((entree, username) => {
    if (entree.abonnes.size) void actualiser(username, true);
  });
}

function demarrerSurveillance() {
  if (minuterie || typeof window === "undefined") return;
  minuterie = window.setInterval(() => {
    if (document.visibilityState === "hidden" || navigator.onLine === false) return;
    entrees.forEach((entree, username) => {
      if (entree.abonnes.size && Date.now() - entree.verifieLe >= ENTREE_PERIMEE) {
        void actualiser(username);
      }
    });
  }, INTERVALLE_ACTUALISATION);
  window.addEventListener("online", gererVisibilite);
  document.addEventListener("visibilitychange", gererVisibilite);
}

function arreterSurveillanceSiVide() {
  const actif = Array.from(entrees.values()).some((entree) => entree.abonnes.size);
  if (actif || !minuterie || typeof window === "undefined") return;
  window.clearInterval(minuterie);
  minuterie = null;
  window.removeEventListener("online", gererVisibilite);
  document.removeEventListener("visibilitychange", gererVisibilite);
}

const canal = typeof BroadcastChannel !== "undefined"
  ? new BroadcastChannel("grind-avatar-state-v1")
  : null;

canal?.addEventListener("message", (event) => {
  const message = event.data;
  if (message?.username && Object.prototype.hasOwnProperty.call(message, "config")) {
    appliquer(message.username, message.config, false);
  }
});

if (typeof window !== "undefined") {
  window.addEventListener("storage", (event) => {
    if (event.key !== "grind_avatar_sync" || !event.newValue) return;
    try {
      const message = JSON.parse(event.newValue);
      if (message?.username && Object.prototype.hasOwnProperty.call(message, "config")) {
        appliquer(message.username, message.config, false);
      }
    } catch {}
  });
  window.addEventListener("grind-avatar-updated", (event) => {
    const detail = event.detail;
    if (detail?.username && detail?.config) appliquer(detail.username, detail.config, true);
  });
}

export function obtenirAvatarEnCache(username) {
  return username ? entreePour(username).config : null;
}

export function initialiserAvatarDepuisProps(username, config) {
  if (username && config) appliquer(username, config, false);
}

export function publierNouvelAvatar(username, config) {
  if (!username || !config) return;
  appliquer(username, config, true);
}

export function abonnerAvatar(username, callback, initialConfig = null) {
  if (!username) return () => {};
  const entree = entreePour(username);
  if (initialConfig) appliquer(username, initialConfig, false);
  entree.abonnes.add(callback);
  callback(entree.config);
  demarrerSurveillance();
  void actualiser(username, Boolean(initialConfig && !version(initialConfig)));
  return () => {
    entree.abonnes.delete(callback);
    arreterSurveillanceSiVide();
  };
}
