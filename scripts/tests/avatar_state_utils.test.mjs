import test from "node:test";
import assert from "node:assert/strict";

import {
  chargerLotAvatars,
  conserverCacheSurErreur,
} from "../../src/avatarStateUtils.js";

test("une panne de lot ne transforme pas les avatars connus en null", async () => {
  const panne = new Error("serveur indisponible");
  const usernames = ["alice", "bob"];

  const resultat = await chargerLotAvatars(
    usernames,
    async () => { throw panne; },
    async () => { throw new Error("le repli individuel ne doit pas être appelé"); },
  );

  assert.equal(resultat.erreurs.get("alice"), panne);
  assert.equal(resultat.erreurs.get("bob"), panne);

  const avatarConnu = { genre: "genre_neutre", updated_at: "2026-12-03T10:00:00Z" };
  const affiche = await conserverCacheSurErreur(Promise.reject(panne), avatarConnu);
  assert.strictEqual(affiche, avatarConnu);
});

test("un 404 du lot utilise le repli individuel sans effacer les autres états", async () => {
  const indisponible = new Error("ancienne API");
  indisponible.status = 404;
  const avatarAlice = { genre: "genre_fille" };

  const resultat = await chargerLotAvatars(
    ["alice", "bob"],
    async () => { throw indisponible; },
    async (username) => {
      if (username === "alice") return { config: avatarAlice };
      throw new Error("timeout avatar bob");
    },
  );

  assert.strictEqual(resultat.avatars.alice, avatarAlice);
  assert.equal(resultat.erreurs.has("alice"), false);
  assert.equal(resultat.erreurs.get("bob")?.message, "timeout avatar bob");
});

test("une réponse serveur valide peut signaler qu'un avatar n'existe pas", async () => {
  const avatarAlice = { genre: "genre_garcon" };

  const resultat = await chargerLotAvatars(
    ["alice", "bob"],
    async () => ({ avatars: { alice: avatarAlice, bob: null } }),
    async () => { throw new Error("le repli n'est pas nécessaire"); },
  );

  assert.strictEqual(resultat.avatars.alice, avatarAlice);
  assert.equal(resultat.avatars.bob, null);
  assert.equal(resultat.erreurs.size, 0);
});

import { after, before } from "node:test";
import { createServer } from "vite";

let avatarState;
let unsubscribeAvatar = null;
let viteServer;

before(async () => {
  globalThis.window = {
    __GRIND_API_ONLINE: true,
    addEventListener() {},
    removeEventListener() {},
    setInterval() { return 1; },
    clearInterval() {},
  };
  globalThis.document = {
    visibilityState: "visible",
    addEventListener() {},
    removeEventListener() {},
  };
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: { onLine: true },
  });
  globalThis.localStorage = { setItem() {} };
  globalThis.BroadcastChannel = class {
    addEventListener() {}
    postMessage() {}
    close() {}
  };
  globalThis.fetch = async () => {
    throw new Error("network temporarily unavailable");
  };

  viteServer = await createServer({
    configFile: "vite.config.js",
    server: { middlewareMode: true },
    appType: "custom",
    logLevel: "silent",
  });
  avatarState = await viteServer.ssrLoadModule("/src/avatarState.js");
});

after(async () => {
  unsubscribeAvatar?.();
  await viteServer?.close();
});

test("le module partagé conserve l'avatar affiché quand le réseau tombe", async () => {
  const config = { genre: "genre_neutre", cheveux: "cheveux_base" };
  const notifications = [];

  avatarState.initialiserAvatarDepuisProps("avatar_cache_test", config);
  unsubscribeAvatar = avatarState.abonnerAvatar(
    "avatar_cache_test",
    (nouvelleConfig) => notifications.push(nouvelleConfig),
    config,
  );

  await new Promise((resolve) => setTimeout(resolve, 0));

  assert.strictEqual(avatarState.obtenirAvatarEnCache("avatar_cache_test"), config);
  assert.deepEqual(notifications, [config]);
});

test("une réponse 200 mal formée ne doit pas effacer les avatars en cache", async () => {
  const resultat = await chargerLotAvatars(
    ["alice", "bob"],
    async () => ({}),
    async () => { throw new Error("le repli individuel ne doit pas être appelé"); },
  );

  assert.equal(resultat.erreurs.has("alice"), true);
  assert.equal(resultat.erreurs.has("bob"), true);

  const avatarConnu = { genre: "genre_neutre", updated_at: "2026-12-03T10:00:00Z" };
  const affiche = await conserverCacheSurErreur(
    Promise.reject(resultat.erreurs.get("alice")),
    avatarConnu,
  );
  assert.strictEqual(affiche, avatarConnu);
});


test("une nouvelle configuration est propagée à toutes les vues abonnées", () => {
  const username = "avatar_sync_test";
  const ancienne = {
    genre: "genre_neutre",
    vetement: "vetement_base",
    updated_at: "2026-12-03T10:00:00Z",
  };
  const nouvelle = {
    ...ancienne,
    vetement: "vetement_hoodie_brun",
    updated_at: "2026-12-03T10:00:01Z",
  };
  const vues = [[], [], []];

  avatarState.initialiserAvatarDepuisProps(username, ancienne);
  const desabonner = vues.map((notifications) =>
    avatarState.abonnerAvatar(username, (config) => notifications.push(config), ancienne)
  );

  avatarState.publierNouvelAvatar(username, nouvelle);

  for (const notifications of vues) {
    assert.strictEqual(notifications.at(-1), nouvelle);
  }
  assert.strictEqual(avatarState.obtenirAvatarEnCache(username), nouvelle);
  desabonner.forEach((fn) => fn());
});
