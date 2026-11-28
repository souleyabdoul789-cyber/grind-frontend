import PageCgu from "../components/PageCgu.jsx";
import ContactSupport from "../components/ContactSupport.jsx";
import AideGrind from "../components/AideGrind.jsx";
import { useState, useEffect, useRef } from "react";
import { Capacitor } from "@capacitor/core";
import { obtenirMonProfil, modifierIdentite } from "../api.js";
import "../reglages-extra.css";

export default function Reglages({ sessionToken, monUsername, onDeconnexion }) {
  const [prenom, setPrenom] = useState("");
  const [nom, setNom] = useState("");
  const [identiteChargee, setIdentiteChargee] = useState(false);
  const [editionIdentite, setEditionIdentite] = useState(false);
  const [identiteErreur, setIdentiteErreur] = useState("");
  const [sauvegardeIdentite, setSauvegardeIdentite] = useState(false);
  const [cguOuvertes, setCguOuvertes] = useState(false);
  const [contactOuvert, setContactOuvert] = useState(false);
  const [aideOuverte, setAideOuverte] = useState(false);
  const [messageMiseAJour, setMessageMiseAJour] = useState("");
  const estAndroid = Capacitor.getPlatform() === "android";

  useEffect(() => {
    let actif = true;
    obtenirMonProfil(sessionToken)
      .then((profil) => {
        if (!actif) return;
        setPrenom(profil.prenom || "");
        setNom(profil.nom || "");
        setIdentiteChargee(true);
      })
      .catch((erreur) => {
        if (!actif) return;
        setIdentiteErreur(erreur.message || "Impossible de charger l'identité.");
        setIdentiteChargee(true);
      });
    return () => { actif = false; };
  }, [sessionToken]);

  useEffect(() => {
    const recevoirEtatMiseAJour = (event) => {
      const texte = String(event.detail?.message || "");
      if (texte) setMessageMiseAJour(texte);
    };
    window.addEventListener("grind-update-status", recevoirEtatMiseAJour);
    return () => window.removeEventListener("grind-update-status", recevoirEtatMiseAJour);
  }, []);

  function verifierMiseAJour() {
    setMessageMiseAJour("Vérification des mises à jour demandée…");
    window.dispatchEvent(new Event("grind-check-updates"));
  }

  async function enregistrerIdentite(e) {
    e.preventDefault();
    setIdentiteErreur("");
    setSauvegardeIdentite(true);
    try {
      const resultat = await modifierIdentite(sessionToken, prenom, nom);
      setPrenom(resultat.prenom);
      setNom(resultat.nom);
      setEditionIdentite(false);
    } catch (erreur) {
      setIdentiteErreur(erreur.message || "La modification n'a pas pu être enregistrée.");
    } finally {
      setSauvegardeIdentite(false);
    }
  }

  const retourReglagesRef = useRef({});
  retourReglagesRef.current = { contactOuvert, cguOuvertes, aideOuverte, editionIdentite };

  useEffect(() => {
    const gererRetourReglages = (event) => {
      if (event.defaultPrevented) return;
      const vue = retourReglagesRef.current;
      if (vue.aideOuverte) { setAideOuverte(false); event.preventDefault(); return; }
      if (vue.contactOuvert) { setContactOuvert(false); event.preventDefault(); return; }
      if (vue.cguOuvertes) { setCguOuvertes(false); event.preventDefault(); return; }
      if (vue.editionIdentite) { setEditionIdentite(false); setIdentiteErreur(""); event.preventDefault(); }
    };
    window.addEventListener("grind-back", gererRetourReglages);
    return () => window.removeEventListener("grind-back", gererRetourReglages);
  }, []);

  const [notifAide, setNotifAide] = useState(
    localStorage.getItem("grind_pref_notif_aide") !== "0"
  );
  const [notifClasses, setNotifClasses] = useState(
    localStorage.getItem("grind_pref_notif_classes") !== "0"
  );

  function basculerNotifAide() {
    const val = !notifAide;
    setNotifAide(val);
    localStorage.setItem("grind_pref_notif_aide", val ? "1" : "0");
  }

  function basculerNotifClasses() {
    const val = !notifClasses;
    setNotifClasses(val);
    localStorage.setItem("grind_pref_notif_classes", val ? "1" : "0");
  }

  if (aideOuverte) return <AideGrind onFermer={() => setAideOuverte(false)} />;

  return (
    <div className="fil-actu">
      <div className="carte-post reglages-identite">
        <div className="sous-titre reglages-identite-titre">Identité</div>
        <div className="reglages-identite-username">@{monUsername || ""}</div>
        <div className="reglages-identite-ligne">
          <div className="reglages-identite-valeur">
            <span>{identiteChargee ? ([prenom, nom].filter(Boolean).join(" ") || "Prénom et nom non renseignés") : "Chargement de l'identité…"}</span>
            <small>Prénom et nom associés à ton compte</small>
          </div>
          {!editionIdentite && (
            <button type="button" className="bouton-editer-identite" onClick={() => { setIdentiteErreur(""); setEditionIdentite(true); }} aria-label="Modifier le prénom et le nom" title="Modifier">
              <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L8 18l-4 1 1-4Z"/></svg>
            </button>
          )}
        </div>
        {editionIdentite && (
          <form className="form-identite-reglages" onSubmit={enregistrerIdentite}>
            <label>Prénom<input value={prenom} onChange={(e) => setPrenom(e.target.value)} maxLength={80} autoComplete="given-name" required /></label>
            <label>Nom<input value={nom} onChange={(e) => setNom(e.target.value)} maxLength={80} autoComplete="family-name" required /></label>
            {identiteErreur && <p className="erreur" role="alert">{identiteErreur}</p>}
            <div className="actions-identite-reglages">
              <button type="button" className="bouton-retour" disabled={sauvegardeIdentite} onClick={() => { setEditionIdentite(false); setIdentiteErreur(""); }}>Annuler</button>
              <button type="submit" disabled={sauvegardeIdentite || !prenom.trim() || !nom.trim()}>{sauvegardeIdentite ? "Enregistrement…" : "Enregistrer"}</button>
            </div>
          </form>
        )}
        {!editionIdentite && identiteErreur && <p className="erreur" role="alert">{identiteErreur}</p>}
      </div>

      <div className="carte-post">
        <div className="sous-titre" style={{ marginBottom: 14 }}>
          <i className="fa-solid fa-bell"></i> Notifications
        </div>

        <div className="ligne-reglage">
          <span>Demandes d'aide sur mes matières</span>
          <button type="button" className={`interrupteur ${notifAide ? "interrupteur-actif" : ""}`} onClick={basculerNotifAide} aria-pressed={notifAide} aria-label="Activer ou désactiver les demandes d'aide">
            <span className="curseur-interrupteur"></span>
          </button>
        </div>

        <div className="ligne-reglage">
          <span>Invitations de classe</span>
          <button type="button" className={`interrupteur ${notifClasses ? "interrupteur-actif" : ""}`} onClick={basculerNotifClasses} aria-pressed={notifClasses} aria-label="Activer ou désactiver les invitations de classe">
            <span className="curseur-interrupteur"></span>
          </button>
        </div>
      </div>

      {estAndroid && (
        <section className="carte-post grind-update-card" aria-labelledby="grind-update-title">
          <div className="grind-update-heading">
            <span className="grind-update-icon"><i className="fa-solid fa-arrow-rotate-right" aria-hidden="true" /></span>
            <div>
              <h3 id="grind-update-title">Mise à jour de GRIND</h3>
              <p>Détection automatique des nouvelles versions et des fichiers modifiés.</p>
            </div>
          </div>
          <button type="button" className="grind-update-check" onClick={verifierMiseAJour}>
            <i className="fa-solid fa-rotate" aria-hidden="true" />
            Vérifier les mises à jour
          </button>
          {messageMiseAJour && <p className="grind-update-status" role="status">{messageMiseAJour}</p>}
          <small className="grind-update-note">Le téléchargement, sa vérification et la reprise de l'installation se font directement dans GRIND.</small>
        </section>
      )}

      <button className="carte-post bouton-lien-carte" onClick={() => setContactOuvert(true)} type="button">
        <i className="fa-solid fa-robot"></i> Assistance IA GRIND
      </button>
      {contactOuvert && <ContactSupport sessionToken={sessionToken} onFermer={() => setContactOuvert(false)} />}

      <a className="carte-post bouton-lien-carte grind-human-contact-settings" href="mailto:grind.supportt@gmail.com?subject=Contact%20GRIND">
        <i className="fa-solid fa-envelope"></i> Contacter G-SOCIETY par e-mail · grind.supportt@gmail.com
      </a>

      <button className="carte-post bouton-lien-carte" onClick={() => setCguOuvertes(true)} type="button">
        <i className="fa-solid fa-file-contract"></i> Conditions d'utilisation
      </button>
      {cguOuvertes && <PageCgu onFermer={() => setCguOuvertes(false)} />}

      <button className="carte-post bouton-lien-carte grind-help-entry" onClick={() => setAideOuverte(true)} type="button">
        <span className="grind-help-entry-icon"><i className="fa-solid fa-circle-question" aria-hidden="true" /></span>
        <span><strong>Centre d'aide GRIND</strong><small>Guide détaillé des classes, discussions, comptes, publications, documents et Library</small></span>
        <i className="fa-solid fa-chevron-right" aria-hidden="true" />
      </button>

      <button className="carte-post bouton-danger" onClick={onDeconnexion} type="button">
        <i className="fa-solid fa-right-from-bracket"></i> Se déconnecter
      </button>
    </div>
  );
}
