import { useState } from "react";
import BadgeCompte from "./BadgeCompte.jsx";
import LecteurMedia from "./LecteurMedia.jsx";
import ModaleAnnonce from "./ModaleAnnonce.jsx";
import { formaterDate } from "../moderationInfos.js";

function libelleAuteur(role) {
  if (role === "annonceur") return "Annonceur habilité";
  if (role === "associe") return "Associé GRIND";
  return "Équipe GRIND";
}

/** Une annonce GRIND occupe sa place chronologique dans le fil Tout. */
export default function CarteAnnoncePublication({ annonce, onMasquer }) {
  const [selection, setSelection] = useState(false);

  return (
    <>
      <article className={`carte-post grind-annonce-post ${annonce.important ? "annonce-fil-importante" : ""}`}>
        <div className="grind-annonce-card-head">
          <span className="grind-annonce-author">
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
          <div className="grind-annonce-tags">
            {annonce.important && <span className="tag-annonce-important"><i className="fa-solid fa-circle-exclamation" /> Important</span>}
            {annonce.epinglee && <span className="grind-annonce-pin"><i className="fa-solid fa-thumbtack" /> Épinglé</span>}
          </div>
        )}

        <button type="button" className="grind-annonce-open" onClick={() => setSelection(true)} aria-label={`Lire l'annonce : ${annonce.titre}`}>
          <strong className="grind-annonce-title">{annonce.titre}</strong>
          {!!annonce.contenu && <span className="grind-annonce-extrait">{annonce.contenu}</span>}
        </button>

        {annonce.media_url && (
          <div className="grind-annonce-media-preview">
            <LecteurMedia url={annonce.media_url} type={annonce.media_type} />
          </div>
        )}

        {annonce.document_url && (
          <a className="piece-jointe-document grind-annonce-document" href={annonce.document_url} target="_blank" rel="noopener noreferrer" download>
            <span className="icone-document"><i className="fa-solid fa-file-lines" /></span>
            <span><strong>{annonce.document_name || "Document GRIND"}</strong><small>{annonce.document_type === "application/pdf" ? "PDF" : "DOCX"} · Ouvrir ou télécharger</small></span>
            <i className="fa-solid fa-arrow-up-right-from-square" />
          </a>
        )}

        <div className="grind-annonce-actions">
          <button type="button" onClick={() => setSelection(true)}><i className="fa-regular fa-eye" /> Lire l'annonce</button>
          {!annonce.important && onMasquer && (
            <button type="button" className="annonce-fil-masquer" onClick={() => onMasquer(annonce.id)}>Masquer</button>
          )}
        </div>
      </article>

      {selection && <ModaleAnnonce annonce={annonce} onFermer={() => setSelection(false)} onMasquer={onMasquer} />}
    </>
  );
}
