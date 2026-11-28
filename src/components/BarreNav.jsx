import { useEffect, useState } from "react";
import Notifications from "./Notifications.jsx";
import MenuPrincipal from "./MenuPrincipal.jsx";

// Les onglets de premier niveau : ceux qu'on utilise sans cesse.
const ONGLETS = [
  { cle: "fil", icone: "fa-solid fa-house", label: "Fil" },
  { cle: "classes", icone: "fa-solid fa-chalkboard", label: "Classes" },
  { cle: "library", icone: "fa-solid fa-book-open", label: "Library" },
];

// Le reste vit dans le menu à côté de la cloche. Pour ajouter la Bibliothèque ou le Shop,
// ajouter une ligne ici (avec `bientot: true` tant que la page n'existe pas).
const ENTREES_MENU = [
  { cle: "profil", icone: "fa-solid fa-user", label: "Profil", desc: "Ton profil et tes publications" },
  { cle: "reglages", icone: "fa-solid fa-gear", label: "Paramètres", desc: "Contact, conditions, déconnexion" },
  { cle: "comptes", icone: "fa-solid fa-users", label: "Ajouter un compte", desc: "Gérer les comptes de cet appareil" },
];

export default function BarreNav({ sessionToken, monUsername, ongletActif, onChangerOnglet, onGererComptes, estEquipe = false, etatConnexion = null }) {
  const [navigateurEnLigne, setNavigateurEnLigne] = useState(() => typeof navigator === "undefined" || navigator.onLine !== false);
  useEffect(() => {
    const enLigne = () => setNavigateurEnLigne(true);
    const horsLigne = () => setNavigateurEnLigne(false);
    window.addEventListener("online", enLigne);
    window.addEventListener("offline", horsLigne);
    return () => {
      window.removeEventListener("online", enLigne);
      window.removeEventListener("offline", horsLigne);
    };
  }, []);
  const connexionEnCours = !navigateurEnLigne || !!etatConnexion?.verification || (etatConnexion?.verifiee && !etatConnexion?.disponible);
  const actualiser = () => window.dispatchEvent(new Event("grind-refresh-request"));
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
        <button
          type="button"
          className={`grind-connection-status ${connexionEnCours ? "is-connecting" : "is-online"}`}
          onClick={actualiser}
          aria-label={connexionEnCours ? "GRIND recherche la connexion" : "Actualiser les nouveautés GRIND"}
          title={connexionEnCours ? "GRIND recherche automatiquement le réseau" : "Appuyer pour actualiser les nouveautés"}
        >
          <span className="grind-connection-status-dot" aria-hidden="true" />
          <span>{connexionEnCours ? "Connexion…" : "Mise à jour"}</span>
        </button>
        <div className="barre-nav-droite">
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
