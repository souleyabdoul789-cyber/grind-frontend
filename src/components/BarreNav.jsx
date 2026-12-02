import { useEffect, useRef, useState } from "react";
import Notifications from "./Notifications.jsx";
import MenuPrincipal from "./MenuPrincipal.jsx";
import RechercheFil from "./RechercheFil.jsx";
import { listerPosts, listerAnnonces, estGrindEnLigne } from "../api.js";

const CLE_RECONNEXION_A_VERIFIER = "grind_reconnexion_a_verifier";
const CLE_MAJ_EN_ATTENTE = "grind_contenus_en_attente";
const CLE_CACHE_ANNONCES = "grind_annonces_cache_v1";

function lireListeStockee(cle) {
  try {
    const valeur = JSON.parse(localStorage.getItem(cle) || "[]");
    return Array.isArray(valeur) ? valeur : [];
  } catch {
    return [];
  }
}

function lireAnnoncesStockees() {
  try {
    const valeur = JSON.parse(localStorage.getItem(CLE_CACHE_ANNONCES) || "null");
    return Array.isArray(valeur?.annonces) ? valeur.annonces : [];
  } catch {
    return [];
  }
}

// Les onglets de premier niveau : ceux qu'on utilise sans cesse.
const ONGLETS = [
  { cle: "fil", icone: "fa-solid fa-house", label: "Fil" },
  { cle: "classes", icone: "fa-solid fa-chalkboard", label: "Classes" },
  { cle: "library", icone: "fa-solid fa-book-open", label: "Library" },
];

const ENTREES_MENU = [
  { cle: "profil", icone: "fa-solid fa-user", label: "Profil", desc: "Ton profil et tes publications" },
  { cle: "shop", icone: "fa-solid fa-shirt", label: "Shop", desc: "Accessoires et personnalisation de ton avatar" },
  { cle: "reglages", icone: "fa-solid fa-gear", label: "Paramètres", desc: "Contact, conditions, déconnexion" },
  { cle: "comptes", icone: "fa-solid fa-users", label: "Ajouter un compte", desc: "Gérer les comptes de cet appareil" },
];

export default function BarreNav({ sessionToken, monUsername, ongletActif, onChangerOnglet, onGererComptes, estEquipe = false, etatConnexion = null }) {
  const cleMajEnAttente = `${CLE_MAJ_EN_ATTENTE}_${monUsername || "compte"}`;
  const [navigateurEnLigne, setNavigateurEnLigne] = useState(() => typeof navigator === "undefined" || navigator.onLine !== false);
  const [miseAJourDisponible, setMiseAJourDisponible] = useState(false);
  const [actualisationEnCours, setActualisationEnCours] = useState(false);
  const verificationRef = useRef(false);

  useEffect(() => {
    let actif = true;

    const marquerHorsLigne = () => {
      try { localStorage.setItem(CLE_RECONNEXION_A_VERIFIER, "1"); } catch {}
    };

    async function verifierNouveautes({ appliquer = false } = {}) {
      if (!sessionToken || verificationRef.current || !estGrindEnLigne()) return;
      verificationRef.current = true;
      if (appliquer && actif) setActualisationEnCours(true);

      try {
        const [resPosts, resAnnonces] = await Promise.all([
          listerPosts(null, sessionToken),
          listerAnnonces(sessionToken),
        ]);
        if (!Array.isArray(resPosts?.posts) || !Array.isArray(resAnnonces?.annonces)) {
          throw new Error("Le serveur GRIND a renvoyé une réponse de fil incomplète.");
        }
        const posts = resPosts.posts;
        const annonces = resAnnonces.annonces;
        const clePosts = `grind_posts_${monUsername || "compte"}_tout`;
        const postsCaches = lireListeStockee(clePosts);
        const annoncesCachees = lireAnnoncesStockees();
        const idsPostsCaches = new Set(postsCaches.map((item) => String(item?.id ?? "")));
        const idsAnnoncesCachees = new Set(annoncesCachees.map((item) => String(item?.id ?? "")));
        const nouveautePosts = postsCaches.length > 0
          && posts.some((item) => !idsPostsCaches.has(String(item?.id ?? "")));
        const nouveautesAnnonces = annoncesCachees.length > 0
          && annonces.some((item) => !idsAnnoncesCachees.has(String(item?.id ?? "")));
        const nouveaute = nouveautePosts || nouveautesAnnonces;
        const dejaEnAttente = localStorage.getItem(cleMajEnAttente) === "1";

        if (!appliquer && (nouveaute || dejaEnAttente)) {
          localStorage.setItem(cleMajEnAttente, "1");
          localStorage.removeItem(CLE_RECONNEXION_A_VERIFIER);
          if (actif) setMiseAJourDisponible(true);
          return;
        }

        // Un clic utilisateur ou une reconnexion sans nouveauté valide le nouveau cache.
        localStorage.setItem(clePosts, JSON.stringify(posts.slice(0, 250)));
        localStorage.setItem(CLE_CACHE_ANNONCES, JSON.stringify({ annonces, savedAt: Date.now() }));
        localStorage.removeItem(CLE_RECONNEXION_A_VERIFIER);
        localStorage.removeItem(cleMajEnAttente);
        if (actif) setMiseAJourDisponible(false);
        window.dispatchEvent(new CustomEvent("grind-updates-applied", {
          detail: { username: monUsername, posts, annonces },
        }));
        window.dispatchEvent(new CustomEvent("grind-refresh-request", {
          detail: { source: "actualisation-contenu", skipFeed: true },
        }));
      } catch (erreur) {
        // En cas d'échec réseau, conserver le marqueur et le bouton pour réessayer.
        if (appliquer && actif) console.warn("Actualisation GRIND non terminée", erreur);
      } finally {
        verificationRef.current = false;
        if (appliquer && actif) setActualisationEnCours(false);
      }
    }

    const verifierApresReconnexion = () => {
      let aVerifier = false;
      try { aVerifier = localStorage.getItem(CLE_RECONNEXION_A_VERIFIER) === "1"; } catch {}
      if (aVerifier) void verifierNouveautes();
    };
    const statutApi = (event) => {
      if (event.detail?.online === false) marquerHorsLigne();
      else if (event.detail?.online === true) verifierApresReconnexion();
    };
    const appliquer = () => { void verifierNouveautes({ appliquer: true }); };
    const masquerMiseAJour = () => setMiseAJourDisponible(false);
    const enLigne = () => {
      setNavigateurEnLigne(true);
      verifierApresReconnexion();
    };
    const horsLigne = () => {
      setNavigateurEnLigne(false);
      marquerHorsLigne();
    };

    window.addEventListener("online", enLigne);
    window.addEventListener("offline", horsLigne);
    window.addEventListener("grind-api-status", statutApi);
    window.addEventListener("grind-apply-updates", appliquer);
    window.addEventListener("grind-updates-applied", masquerMiseAJour);

    try {
      if (localStorage.getItem(cleMajEnAttente) === "1") setMiseAJourDisponible(true);
    } catch {}
    const initial = window.setTimeout(verifierApresReconnexion, 0);

    return () => {
      actif = false;
      window.clearTimeout(initial);
      window.removeEventListener("online", enLigne);
      window.removeEventListener("offline", horsLigne);
      window.removeEventListener("grind-api-status", statutApi);
      window.removeEventListener("grind-apply-updates", appliquer);
      window.removeEventListener("grind-updates-applied", masquerMiseAJour);
    };
  }, [sessionToken, monUsername]);

  const connexionEnCours = !navigateurEnLigne || !!etatConnexion?.verification || (etatConnexion?.verifiee && !etatConnexion?.disponible);
  const onglets = estEquipe
    ? [...ONGLETS, { cle: "admin", icone: "fa-solid fa-building-shield", label: "Bureau" }]
    : ONGLETS;

  return (
    <>
      <div className="barre-nav">
        <div className="logo-grind logo-petit">
          <i className="fa-solid fa-brain"></i>
          <span>GRIND</span>
        </div>

        {connexionEnCours ? (
          <button type="button" className="grind-connection-status is-connecting" disabled aria-label="GRIND recherche la connexion">
            <span className="grind-connection-status-dot" aria-hidden="true" />
            <span>Connexion…</span>
          </button>
        ) : miseAJourDisponible && (
          <button
            type="button"
            className="grind-connection-status is-online"
            onClick={() => window.dispatchEvent(new Event("grind-apply-updates"))}
            disabled={actualisationEnCours}
            aria-label="Actualiser les nouveautés GRIND"
            title="De nouveaux contenus sont disponibles. Appuie pour actualiser."
          >
            <span className="grind-connection-status-dot" aria-hidden="true" />
            <span>{actualisationEnCours ? "Actualisation…" : "Mise à jour"}</span>
          </button>
        )}

        <div className="barre-nav-droite">
          <RechercheFil sessionToken={sessionToken} />
          <Notifications sessionToken={sessionToken} />
          <MenuPrincipal
            sessionToken={sessionToken}
            monUsername={monUsername}
            entrees={ENTREES_MENU}
            ongletActif={ongletActif}
            onChoisir={(cle) => cle === "comptes" ? onGererComptes?.() : onChangerOnglet(cle)}
          />
        </div>
      </div>

      <div className="barre-onglets">
        {onglets.map((o) => (
          <button
            key={o.cle}
            className={`onglet ${ongletActif === o.cle ? "onglet-actif" : ""}`}
            onClick={() => onChangerOnglet(o.cle)}
            type="button"
          >
            <i className={o.icone}></i>
            <span>{o.label}</span>
          </button>
        ))}
      </div>
    </>
  );
}
