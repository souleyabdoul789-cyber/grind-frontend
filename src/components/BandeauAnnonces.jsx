import { useEffect, useMemo, useState } from "react";
import { estGrindEnLigne, listerAnnonces } from "../api.js";
import { formaterDate } from "../moderationInfos.js";
import LecteurMedia from "./LecteurMedia.jsx";
import ModaleAnnonce from "./ModaleAnnonce.jsx";
import BadgeCompte from "./BadgeCompte.jsx";

const CLE_CACHE_ANNONCES = "grind_annonces_cache_v1";
const CLE_MASQUEES = "grind_annonces_masquees";

function lireCacheAnnonces() {
  try {
    const cache = JSON.parse(localStorage.getItem(CLE_CACHE_ANNONCES) || "null");
    return Array.isArray(cache?.annonces) ? cache.annonces : [];
  } catch {
    return [];
  }
}

function lireMasquees() {
  try {
    return new Set((JSON.parse(localStorage.getItem(CLE_MASQUEES) || "[]") || []).map(Number));
  } catch {
    return new Set();
  }
}

function persisterAnnonces(annonces) {
  try {
    localStorage.setItem(CLE_CACHE_ANNONCES, JSON.stringify({ annonces, savedAt: Date.now() }));
  } catch {}
}

export default function BandeauAnnonces({ sessionToken, monUsername, onVisibiliteChange }) {
  const [annonces, setAnnonces] = useState(lireCacheAnnonces);
  const [masquees, setMasquees] = useState(() => lireMasquees());
  const [selection, setSelection] = useState(null);

  useEffect(() => {
    let actif = true;

    async function actualiser() {
      if (!estGrindEnLigne()) return;
      try {
        const res = await listerAnnonces(sessionToken);
        if (!actif) return;
        if (!Array.isArray(res?.annonces)) {
          throw new Error("Le serveur GRIND a renvoyé une liste d'annonces invalide.");
        }
        setAnnonces(res.annonces);
        persisterAnnonces(res.annonces);
      } catch {
        // Une panne réseau ne doit pas effacer les annonces déjà mises en cache.
      }
    }

    function actualiserApresReconnexion(event) {
      if (event.detail?.online) void actualiser();
    }

    function appliquerNouveautes(event) {
      const detail = event.detail;
      if (!detail || detail.username !== monUsername || !Array.isArray(detail.annonces)) return;
      setAnnonces(detail.annonces);
      persisterAnnonces(detail.annonces);
    }

    void actualiser();
    window.addEventListener("online", actualiser);
    window.addEventListener("grind-api-status", actualiserApresReconnexion);
    window.addEventListener("grind-refresh-request", actualiser);
    window.addEventListener("grind-annonce-publiee", actualiser);
    window.addEventListener("grind-updates-applied", appliquerNouveautes);
    const intervalle = window.setInterval(actualiser, 45000);

    return () => {
      actif = false;
      window.removeEventListener("online", actualiser);
      window.removeEventListener("grind-api-status", actualiserApresReconnexion);
      window.removeEventListener("grind-refresh-request", actualiser);
      window.removeEventListener("grind-annonce-publiee", actualiser);
      window.removeEventListener("grind-updates-applied", appliquerNouveautes);
      window.clearInterval(intervalle);
    };
  }, [sessionToken, monUsername]);

  const visibles = useMemo(() => annonces
    .filter((a) => a.important || !masquees.has(Number(a.id)))
    .sort((a, b) => Number(!!b.important) - Number(!!a.important) || Number(!!b.epinglee) - Number(!!a.epinglee) || Number(b.id) - Number(a.id))
    .slice(0, 3), [annonces, masquees]);

  useEffect(() => {
    onVisibiliteChange?.(visibles.length > 0);
    return () => onVisibiliteChange?.(false);
  }, [visibles.length, onVisibiliteChange]);

  function masquer(id) {
    const annonce = annonces.find((item) => Number(item.id) === Number(id));
    if (!annonce || annonce.important) return;
    const prochaines = new Set(masquees);
    prochaines.add(Number(id));
    setMasquees(prochaines);
    try {
      localStorage.setItem(CLE_MASQUEES, JSON.stringify([...prochaines]));
    } catch {}
    window.dispatchEvent(new Event("grind-annonces-masquees"));
    if (selection && Number(selection.id) === Number(id)) setSelection(null);
  }

  if (visibles.length === 0) return null;

  return (
    <section className="bandeau-annonces" aria-label="Annonces officielles GRIND">
      <div className="bandeau-annonces-titre"><span><i className="fa-solid fa-bullhorn" /> Informations officielles</span><small>GRIND</small></div>
      {visibles.map((annonce) => (
        <article key={annonce.id} className={`carte-annonce-fil ${annonce.important ? "annonce-fil-importante" : ""}`}>
          <div className="carte-annonce-fil-entete">
            <span className="annonce-fil-auteur">
              <i className="fa-solid fa-bullhorn" />
              <span>{annonce.auteur || "GRIND"}</span>
              <BadgeCompte badge={{ role: annonce.role || "admin" }} taille={13} />
              <small>{annonce.role === "annonceur" ? "Annonceur autorisé" : annonce.role === "associe" ? "Associé de l’administration GRIND" : "Administration GRIND"}</small>
            </span>
            <time>{formaterDate(annonce.created_at)}</time>
          </div>
          <div className="carte-annonce-fil-tags">
            {annonce.important && <span className="tag-annonce-important"><i className="fa-solid fa-circle-exclamation" /> Important</span>}
            {annonce.epinglee && <span><i className="fa-solid fa-thumbtack" /> Épinglé</span>}
          </div>
          <h3>{annonce.titre}</h3>
          {annonce.media_url && <LecteurMedia url={annonce.media_url} type={annonce.media_type} />}
          {!!annonce.contenu && <p>{annonce.contenu}</p>}
          {annonce.document_url && <a className="piece-jointe-document" href={annonce.document_url} target="_blank" rel="noopener noreferrer" download>
            <span className="icone-document"><i className="fa-solid fa-file-lines" /></span>
            <span><strong>{annonce.document_name || "Document officiel"}</strong><small>{annonce.document_type === "application/pdf" ? "PDF" : "DOCX"} · Ouvrir ou télécharger</small></span>
            <i className="fa-solid fa-download" />
          </a>}
          <div className="carte-annonce-fil-actions">
            <button type="button" onClick={() => setSelection(annonce)}><i className="fa-regular fa-eye" /> Voir l'annonce</button>
            {!annonce.important && <button type="button" className="annonce-fil-masquer" onClick={() => masquer(annonce.id)}>Masquer</button>}
          </div>
        </article>
      ))}
      {selection && <ModaleAnnonce annonce={selection} onFermer={() => setSelection(null)} onMasquer={masquer} />}
    </section>
  );
}
