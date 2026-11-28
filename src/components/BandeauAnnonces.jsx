import { useEffect, useMemo, useRef, useState } from "react";
import { listerAnnonces } from "../api.js";
import { formaterDate } from "../moderationInfos.js";
import BadgeCompte from "./BadgeCompte.jsx";
import LecteurMedia from "./LecteurMedia.jsx";
import ModaleAnnonce from "./ModaleAnnonce.jsx";

const CLE_MASQUEES = "grind_annonces_masquees";
const CLE_CACHE_ANNONCES = "grind_annonces_cache_v1";

function lireMasquees() {
  try {
    const valeur = JSON.parse(localStorage.getItem(CLE_MASQUEES) || "[]");
    return new Set((Array.isArray(valeur) ? valeur : []).map(Number));
  } catch {
    return new Set();
  }
}

function lireCacheAnnonces() {
  try {
    const valeur = JSON.parse(localStorage.getItem(CLE_CACHE_ANNONCES) || "null");
    if (!valeur || !Array.isArray(valeur.annonces)) return [];
    return valeur.annonces.filter((annonce) => annonce && Number.isFinite(Number(annonce.id)));
  } catch {
    return [];
  }
}

function libelleAuteur(role) {
  if (role === "annonceur") return "Annonceur habilité";
  if (role === "associe") return "Associé GRIND";
  return "Équipe GRIND";
}

export default function BandeauAnnonces({ sessionToken, onVisibiliteChange }) {
  const [annonces, setAnnonces] = useState(() => lireCacheAnnonces());
  const [masquees, setMasquees] = useState(() => lireMasquees());
  const [selection, setSelection] = useState(null);
  const [depuisCache, setDepuisCache] = useState(() => lireCacheAnnonces().length > 0);
  const annonceDejaChargee = useRef(false);

  // Les annonces officielles sont globales : un cache partagé entre comptes
  // permet de conserver les communications déjà reçues pendant une coupure.
  useEffect(() => {
    annonceDejaChargee.current = annonces.length > 0;
  }, []);

  // Chargement initial + actualisation après publication, reconnexion,
  // demande manuelle et retour dans l'application.
  useEffect(() => {
    let actif = true;
    let requeteEnCours = false;
    let actualisationEnAttente = false;

    async function charger() {
      if (navigator.onLine === false || window.__GRIND_API_ONLINE === false) {
        if (annonceDejaChargee.current) setDepuisCache(true);
        return;
      }
      if (!sessionToken) {
        if (annonceDejaChargee.current) setDepuisCache(true);
        return;
      }
      if (requeteEnCours) {
        actualisationEnAttente = true;
        return;
      }

      do {
        actualisationEnAttente = false;
        requeteEnCours = true;
        try {
          const res = await listerAnnonces(sessionToken);
          if (!actif) return;
          const liste = Array.isArray(res?.annonces) ? res.annonces : [];
          setAnnonces(liste);
          annonceDejaChargee.current = liste.length > 0;
          setDepuisCache(false);
          try {
            localStorage.setItem(CLE_CACHE_ANNONCES, JSON.stringify({
              annonces: liste,
              savedAt: Date.now(),
            }));
          } catch {
            // Le fil doit rester utilisable même si le stockage local est plein.
          }
          setSelection((actuelle) => actuelle
            ? liste.find((a) => Number(a.id) === Number(actuelle.id)) || null
            : null);
        } catch {
          if (actif && annonceDejaChargee.current) setDepuisCache(true);
        } finally {
          requeteEnCours = false;
        }
      } while (actif && actualisationEnAttente);
    }

    const actualiser = () => { void charger(); };
    const horsLigne = () => {
      if (annonceDejaChargee.current) setDepuisCache(true);
    };
    const statutApi = (event) => {
      if (event.detail?.online) actualiser();
      else horsLigne();
    };
    const retourVisible = () => {
      if (document.visibilityState === "visible") actualiser();
    };

    actualiser();
    window.addEventListener("grind-annonce-publiee", actualiser);
    window.addEventListener("grind-refresh-request", actualiser);
    window.addEventListener("online", actualiser);
    window.addEventListener("offline", horsLigne);
    window.addEventListener("grind-api-status", statutApi);
    document.addEventListener("visibilitychange", retourVisible);
    const intervalle = window.setInterval(actualiser, 45000);

    return () => {
      actif = false;
      window.removeEventListener("grind-annonce-publiee", actualiser);
      window.removeEventListener("grind-refresh-request", actualiser);
      window.removeEventListener("online", actualiser);
      window.removeEventListener("offline", horsLigne);
      window.removeEventListener("grind-api-status", statutApi);
      document.removeEventListener("visibilitychange", retourVisible);
      window.clearInterval(intervalle);
    };
  }, [sessionToken]);

  // La priorité métier reste inchangée : important, puis épinglé, puis récent.
  const visibles = useMemo(() => annonces
    .filter((a) => a.important || !masquees.has(Number(a.id)))
    .sort((a, b) => Number(!!b.important) - Number(!!a.important) || Number(!!b.epinglee) - Number(!!a.epinglee) || Number(b.id) - Number(a.id))
    .slice(0, 3), [annonces, masquees]);

  useEffect(() => {
    onVisibiliteChange?.(visibles.length > 0);
  }, [visibles.length, onVisibiliteChange]);

  function masquer(id) {
    const annonce = annonces.find((a) => Number(a.id) === Number(id));
    if (!annonce || annonce.important) return;
    const prochaines = new Set(masquees);
    prochaines.add(Number(id));
    setMasquees(prochaines);
    try { localStorage.setItem(CLE_MASQUEES, JSON.stringify([...prochaines])); } catch {}
    window.dispatchEvent(new Event("grind-annonces-masquees"));
    if (selection && Number(selection.id) === Number(id)) setSelection(null);
  }

  if (visibles.length === 0) return null;

  return (
    <section className="bandeau-annonces grind-annonces-section" aria-label="Annonces GRIND">
      <div className="bandeau-annonces-titre grind-annonces-heading">
        <div className="grind-annonces-identite">
          <span className="grind-annonce-brand" aria-label="GRIND">
            <span className="grind-annonce-brand-g" aria-hidden="true">G</span>
            <strong>GRIND</strong>
          </span>
          <span className="grind-annonce-verifie" role="img" aria-label="Compte GRIND vérifié" title="Compte GRIND vérifié">
            <i className="fa-solid fa-check" aria-hidden="true" />
          </span>
        </div>
        <span className="grind-annonces-heading-meta">
          {depuisCache && <small className="grind-annonces-hors-ligne">Hors ligne · annonces enregistrées</small>}
          <span className="grind-annonces-heading-tag">À LA UNE</span>
        </span>
      </div>

      <div className="grind-annonces-liste">
        {visibles.map((annonce) => (
          <article key={annonce.id} className={`carte-annonce-fil grind-annonce-card ${annonce.important ? "annonce-fil-importante" : ""}`}>
            <div className="carte-annonce-fil-entete grind-annonce-card-head">
              <span className="annonce-fil-auteur grind-annonce-author">
                <span className="grind-annonce-author-icon" aria-hidden="true"><i className="fa-solid fa-bullhorn" /></span>
                <span className="grind-annonce-author-text">
                  <strong>{annonce.auteur || "GRIND"}</strong>
                  <small>{libelleAuteur(annonce.role)}</small>
                </span>
                <BadgeCompte badge={{ role: annonce.role || "admin" }} taille={14} />
              </span>
              <time>{formaterDate(annonce.created_at)}</time>
            </div>

            {(annonce.important || annonce.epinglee) && (
              <div className="carte-annonce-fil-tags grind-annonce-tags">
                {annonce.important && <span className="tag-annonce-important"><i className="fa-solid fa-circle-exclamation" /> Important</span>}
                {annonce.epinglee && <span className="grind-annonce-pin"><i className="fa-solid fa-thumbtack" /> Épinglé</span>}
              </div>
            )}

            <button type="button" className="grind-annonce-open" onClick={() => setSelection(annonce)} aria-label={`Lire l'annonce : ${annonce.titre}`}>
              <span className="grind-annonce-title">{annonce.titre}</span>
              {!!annonce.contenu && <span className="grind-annonce-extrait">{annonce.contenu}</span>}
            </button>
            {annonce.media_url && <div className="grind-annonce-media-preview"><LecteurMedia url={annonce.media_url} type={annonce.media_type} /></div>}
            {annonce.document_url && (
              <a className="piece-jointe-document grind-annonce-document" href={annonce.document_url} target="_blank" rel="noopener noreferrer" download>
                <span className="icone-document"><i className="fa-solid fa-file-lines" /></span>
                <span><strong>{annonce.document_name || "Document GRIND"}</strong><small>{annonce.document_type === "application/pdf" ? "PDF" : "DOCX"} · Ouvrir ou télécharger</small></span>
                <i className="fa-solid fa-arrow-up-right-from-square" />
              </a>
            )}

            <div className="carte-annonce-fil-actions grind-annonce-actions">
              <button type="button" onClick={() => setSelection(annonce)}><i className="fa-regular fa-eye" /> Lire l'annonce</button>
              {!annonce.important && <button type="button" className="annonce-fil-masquer" onClick={() => masquer(annonce.id)}>Masquer</button>}
            </div>
          </article>
        ))}
      </div>

      {selection && <ModaleAnnonce annonce={selection} onFermer={() => setSelection(null)} onMasquer={masquer} />}
    </section>
  );
}
