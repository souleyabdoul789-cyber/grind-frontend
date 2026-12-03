/**
 * Résolution des avatars groupés sans confondre une absence valide avec une panne.
 * Une erreur de transport ou un 5xx est remonté pour conserver le cache existant.
 */
export async function chargerLotAvatars(usernames, obtenirAvatarsDe, obtenirAvatarDe) {
  try {
    const resultat = await obtenirAvatarsDe(usernames);
    if (
      !resultat
      || typeof resultat !== "object"
      || !resultat.avatars
      || typeof resultat.avatars !== "object"
      || Array.isArray(resultat.avatars)
    ) {
      throw new Error("Réponse invalide du service d'avatars.");
    }
    return {
      avatars: resultat.avatars,
      erreurs: new Map(),
    };
  } catch (erreur) {
    // Compatibilité avec une ancienne API : seul un 404 autorise le repli individuel.
    if (erreur?.status !== 404) {
      return {
        avatars: {},
        erreurs: new Map(usernames.map((username) => [username, erreur])),
      };
    }

    const resultats = await Promise.allSettled(
      usernames.map((username) => obtenirAvatarDe(username))
    );
    const avatars = {};
    const erreurs = new Map();

    resultats.forEach((resultat, index) => {
      const username = usernames[index];
      if (resultat.status === "fulfilled") {
        avatars[username] = resultat.value?.config || null;
      } else {
        erreurs.set(username, resultat.reason);
      }
    });

    return { avatars, erreurs };
  }
}

/**
 * Une actualisation qui échoue ne remplace jamais le dernier état connu.
 * Une réponse valide contenant null reste, elle, une vraie absence d'avatar.
 */
export function conserverCacheSurErreur(promesse, obtenirConfigActuelle) {
  return Promise.resolve(promesse).catch(() => (
    typeof obtenirConfigActuelle === "function"
      ? obtenirConfigActuelle()
      : obtenirConfigActuelle
  ));
}
