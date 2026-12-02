import { useState, useEffect, useCallback } from "react";
import {
  adminListerEquipe,
  adminNommer,
  adminRetirerDeLEquipe,
  adminChercherUtilisateurs,
  adminCertifier,
  adminPublierAnnonce,
  adminSupprimerAnnonce,
  listerAnnonces,
  uploaderMedia,
  uploaderDocument,
} from "../api.js";
import ConfirmModal from "../components/ConfirmModal.jsx";
import BadgeCompte from "../components/BadgeCompte.jsx";
import EditeurVideo from "../components/EditeurVideo.jsx";
import EditeurPhoto from "../components/EditeurPhoto.jsx";
import { ROLES_EQUIPE, libelleRole, formaterDate } from "../moderationInfos.js";

/* ------------------------------- Équipe ------------------------------- */
export function SalleEquipe({ sessionToken, role = "admin" }) {
  const [equipe, setEquipe] = useState([]);
  const [username, setUsername] = useState("");
  const [roleChoisi, setRoleChoisi] = useState("controleur");
  const [chargement, setChargement] = useState(true);
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState(null);
  const [message, setMessage] = useState(null);
  const [aRetirer, setARetirer] = useState(null);

  const charger = useCallback(async () => {
    try {
      const res = await adminListerEquipe(sessionToken);
      setEquipe(res.equipe);
    } catch (err) {
      setErreur(err.message);
    } finally {
      setChargement(false);
    }
  }, [sessionToken]);

  useEffect(() => {
    charger();
  }, [charger]);

  async function nommer() {
    if (!username.trim()) {
      setErreur("Indique le pseudo GRIND de la personne");
      return;
    }
    setEnvoi(true);
    setErreur(null);
    setMessage(null);
    try {
      await adminNommer(sessionToken, username.trim(), roleChoisi);
      setMessage(`${username.trim()} est maintenant ${libelleRole(roleChoisi).toLowerCase()}.`);
      setUsername("");
      await charger();
    } catch (err) {
      setErreur(err.message);
    } finally {
      setEnvoi(false);
    }
  }

  async function retirer(nom) {
    setARetirer(null);
    setErreur(null);
    try {
      await adminRetirerDeLEquipe(sessionToken, nom);
      await charger();
    } catch (err) {
      setErreur(err.message);
    }
  }

  return (
    <div className="admin-grille">
      <div className="carte-post">
        <div className="sous-titre" style={{ marginBottom: 10 }}>
          <i className="fa-solid fa-user-plus"></i> Nommer un membre
        </div>
        <div className="info" style={{ fontSize: 13, marginBottom: 10 }}>
          La personne doit déjà posséder un compte GRIND. Chaque rôle dispose d’un périmètre précis. Les nominations d’associés, d’annonceurs et de responsables des retraits sont réservées au compte officiel.
        </div>
        <input
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          placeholder="Pseudo GRIND"
          style={{ marginBottom: 10 }}
        />
        <div className="choix-categorie" style={{ flexWrap: "wrap" }}>
          {(role === "admin" ? ["controleur", "associe", "annonceur", "supprimeur"] : ["controleur"]).map((r) => (
            <button key={r} type="button" aria-pressed={roleChoisi === r} className={`chip ${roleChoisi === r ? "chip-actif" : ""}`} onClick={() => setRoleChoisi(r)}>
              <i className={ROLES_EQUIPE[r].icone}></i> {ROLES_EQUIPE[r].label}
            </button>
          ))}
        </div>
        <div className="equipe-role-description">
          <i className={ROLES_EQUIPE[roleChoisi].icone} aria-hidden="true" />
          <span>{ROLES_EQUIPE[roleChoisi].description}</span>
        </div>
        <button type="button" className="bouton-admin" onClick={nommer} disabled={envoi}>
          {envoi ? <span className="grind-spinner" aria-label="Envoi" /> : "Nommer"}
        </button>
        {message && <div className="info" style={{ color: "var(--succes)", marginTop: 10 }}>{message}</div>}
        {erreur && <div className="erreur" style={{ marginTop: 10 }}>{erreur}</div>}
      </div>

      <div className="carte-post">
        <div className="sous-titre" style={{ marginBottom: 6 }}>
          <i className="fa-solid fa-people-group"></i> L'équipe
        </div>
        {chargement && <div className="info"><i className="fa-solid fa-spinner fa-spin"></i> Chargement...</div>}
        {!chargement && equipe.length === 0 && <div className="info">Personne pour l'instant.</div>}
        {equipe.map((m) => (
          <div key={m.username} className="ligne-membre equipe-membre">
            <div className="equipe-membre-identite">
              <strong>{m.username}</strong>
              <BadgeCompte badge={{ role: m.role, certifie: m.certifie }} taille={15} />
              <span className="bureau-role">{libelleRole(m.role)}</span>
            </div>
            <button
              type="button"
              className="bouton-admin bouton-admin-doux"
              onClick={() => setARetirer(m.username)}
              disabled={role !== "admin" && m.role !== "controleur"}
              title={role !== "admin" && m.role !== "controleur" ? "Seul le compte officiel peut retirer ce rôle." : "Retirer de l’équipe"}
            >
              <i className="fa-solid fa-user-minus" aria-hidden="true" /> Retirer
            </button>
          </div>
        ))}
      </div>

      {aRetirer && (
        <ConfirmModal
          message={`Retirer ${aRetirer} de l'équipe ? Il redevient un élève ordinaire.`}
          texteConfirmer="Retirer"
          onConfirmer={() => retirer(aRetirer)}
          onAnnuler={() => setARetirer(null)}
        />
      )}
    </div>
  );
}

/* ----------------------------- Certification ----------------------------- */
export function SalleCertification({ sessionToken }) {
  const [recherche, setRecherche] = useState("");
  const [filtre, setFiltre] = useState("tous"); // "tous" / "certifies"
  const [comptes, setComptes] = useState([]);
  const [chargement, setChargement] = useState(true);
  const [erreur, setErreur] = useState(null);
  const [enCours, setEnCours] = useState(null);

  const charger = useCallback(async () => {
    setChargement(true);
    setErreur(null);
    try {
      const res = await adminChercherUtilisateurs(sessionToken, recherche);
      setComptes(res.utilisateurs);
    } catch (err) {
      setErreur(err.message);
    } finally {
      setChargement(false);
    }
  }, [sessionToken, recherche]);

  useEffect(() => {
    charger();
    // recherche au clic / Entrée
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function basculer(u) {
    setEnCours(u.username);
    setErreur(null);
    try {
      await adminCertifier(sessionToken, u.username, !u.certifie);
      setComptes((liste) => liste.map((c) => (c.username === u.username ? { ...c, certifie: !u.certifie } : c)));
    } catch (err) {
      setErreur(err.message);
    } finally {
      setEnCours(null);
    }
  }

  const visibles = filtre === "certifies" ? comptes.filter((c) => c.certifie) : comptes;

  return (
    <>
      <div className="carte-post" style={{ marginBottom: 14 }}>
        <div className="sous-titre" style={{ marginBottom: 6 }}>
          <i className="fa-solid fa-circle-check"></i> Certification
        </div>
        <div className="info" style={{ fontSize: 13 }}>
          Un compte certifié reçoit le badge de certification aux couleurs de GRIND, visible partout à côté de son pseudo.
          Les frais de certification arriveront avec la monnaie G : pour l'instant, c'est l'équipe qui l'accorde ou la retire.
        </div>
      </div>

      <div className="recherche-admin">
        <input
          value={recherche}
          onChange={(e) => setRecherche(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && charger()}
          placeholder="Rechercher un pseudo..."
        />
        <button type="button" className="bouton-admin" onClick={charger}>
          <i className="fa-solid fa-magnifying-glass"></i>
        </button>
      </div>

      <div className="choix-categorie" style={{ marginBottom: 14 }}>
        <button type="button" className={`chip ${filtre === "tous" ? "chip-actif" : ""}`} onClick={() => setFiltre("tous")}>Tous</button>
        <button type="button" className={`chip ${filtre === "certifies" ? "chip-actif" : ""}`} onClick={() => setFiltre("certifies")}>Certifiés</button>
      </div>

      {erreur && <div className="erreur">{erreur}</div>}
      {chargement && <div className="info"><i className="fa-solid fa-spinner fa-spin"></i> Chargement...</div>}
      {!chargement && visibles.length === 0 && <div className="info">Aucun compte à afficher.</div>}

      <div className="admin-grille">
        {visibles.map((u) => (
          <div key={u.username} className="carte-post carte-signalement">
            <div className="entete-signalement">
              <strong style={{ fontSize: 15 }}>{u.username}</strong>
              <BadgeCompte badge={{ role: u.role, certifie: u.certifie }} taille={14} />
            </div>
            <button
              type="button"
              className={`bouton-admin ${u.certifie ? "bouton-admin-doux" : ""}`}
              onClick={() => basculer(u)}
              disabled={enCours === u.username}
            >
              <i className="fa-solid fa-circle-check"></i> {u.certifie ? "Retirer la certification" : "Certifier"}
            </button>
          </div>
        ))}
      </div>
    </>
  );
}

/* ------------------------------- Annonces ------------------------------- */
export function SalleAnnonces({ sessionToken, role = "admin", username = "" }) {
  const estAdministrateur = role === "admin";
  const [titre, setTitre] = useState("");
  const [contenu, setContenu] = useState("");
  const [annonces, setAnnonces] = useState([]);
  const [fichier, setFichier] = useState(null);
  const [apercu, setApercu] = useState(null);
  const [editionVideo, setEditionVideo] = useState(null);
  const [editionPhoto, setEditionPhoto] = useState(null);
  const [decoupeVideo, setDecoupeVideo] = useState(null);
  const [important, setImportant] = useState(false);
  const [epinglee, setEpinglee] = useState(false);
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState(null);
  const [message, setMessage] = useState(null);
  const [aSupprimer, setASupprimer] = useState(null);

  useEffect(() => {
    const url = apercu?.url;
    return () => { if (url) URL.revokeObjectURL(url); };
  }, [apercu?.url]);

  const charger = useCallback(async () => {
    try { const res = await listerAnnonces(sessionToken); setAnnonces(res.annonces || []); }
    catch (err) { setErreur(err.message); }
  }, [sessionToken]);
  useEffect(() => { charger(); }, [charger]);

  function choisirFichier(e) {
    const f = e.target.files?.[0] || null;
    setFichier(f);
    setEditionVideo(null);
    setEditionPhoto(null);
    setDecoupeVideo(null);
    if (!f) { setApercu(null); return; }
    const extension = String(f.name || "").split(".").pop().toLowerCase();
    const type = f.type.startsWith("image/") || ["jpg", "jpeg", "png", "webp"].includes(extension)
      ? "image"
      : f.type.startsWith("video/") || ["mp4", "mov", "webm"].includes(extension)
        ? "video"
        : "document";
    const documentOk = ["application/pdf", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"].includes(f.type) ||
      ((f.type === "" || f.type === "application/octet-stream") && ["pdf", "docx"].includes(extension));
    if (type === "document" && !documentOk) {
      setErreur("Format non accepté. Choisis une image, une vidéo, un PDF ou un DOCX."); setFichier(null); setApercu(null); return;
    }
    if (f.size > (type === "document" ? 15 : 25) * 1024 * 1024) {
      setErreur(`Fichier trop lourd (max ${type === "document" ? 15 : 25} Mo).`); setFichier(null); setApercu(null); return;
    }
    if (type === "video") { setEditionVideo(f); setApercu(null); setErreur(null); return; }
    if (type === "image") { setEditionPhoto(f); setApercu(null); setErreur(null); return; }
    setApercu({ url: null, type, nom: f.name });
    setErreur(null);
  }

  async function publier() {
    setEnvoi(true); setErreur(null); setMessage(null);
    try {
      let media = {}; let document = {};
      if (fichier && apercu?.type === "document") document = await uploaderDocument(sessionToken, fichier);
      else if (fichier) media = await uploaderMedia(sessionToken, fichier, decoupeVideo);
      await adminPublierAnnonce(sessionToken, {
        titre, contenu, media_url: media.media_url, media_type: media.media_type,
        document_url: document.document_url, document_name: document.document_name, document_type: document.document_type,
        important, epinglee,
      });
      setMessage(estAdministrateur ? "Annonce GRIND publiée. Les utilisateurs connectés sont notifiés." : "Annonce publiée. Les utilisateurs connectés sont notifiés.");
      setTitre(""); setContenu(""); setFichier(null); setApercu(null); setEditionVideo(null); setEditionPhoto(null); setDecoupeVideo(null); setImportant(false); setEpinglee(false);
      await charger();
    } catch (err) { setErreur(err.message); }
    finally { setEnvoi(false); }
  }

  async function supprimer(id) {
    setASupprimer(null);
    try { await adminSupprimerAnnonce(sessionToken, id); await charger(); }
    catch (err) { setErreur(err.message); }
  }

  return (
    <div className="admin-grille salle-annonces">
      <div className="carte-post annonce-editeur-admin">
        <div className="sous-titre annonce-editeur-titre" style={{ marginBottom: 10 }}><i className="fa-solid fa-bullhorn"></i> {estAdministrateur ? "Nouvelle annonce GRIND" : "Nouvelle annonce communautaire"}</div>
        <div className="info annonce-editeur-intro" style={{ fontSize: 13, marginBottom: 10 }}>
          {estAdministrateur
            ? "Communique une information de la plateforme à tous les utilisateurs. L’administrateur peut définir le niveau de priorité et épingler une annonce."
            : "Tu es habilité à publier des annonces pour la communauté GRIND. Les annonces importantes et épinglées restent sous la responsabilité de l’administrateur."}
        </div>
        <input value={titre} onChange={(e) => setTitre(e.target.value)} placeholder="Titre de l'annonce" maxLength={120} style={{ marginBottom: 10 }} />
        <textarea value={contenu} onChange={(e) => setContenu(e.target.value)} placeholder="Légende ou message officiel..." rows={5} maxLength={3000} style={{ resize: "vertical", marginBottom: 12 }} />
        <div className="compteur-caracteres">{contenu.length} / 3 000</div>
        {editionPhoto && <div className="annonce-editeur-photo"><p className="info">Ajuste la photo officielle avant publication.</p><EditeurPhoto fichier={editionPhoto} onValider={(blob) => { const photo = new File([blob], "annonce-grind.jpg", { type: "image/jpeg" }); setFichier(photo); setApercu({ url: URL.createObjectURL(photo), type: "image", nom: photo.name }); setEditionPhoto(null); }} onAnnuler={() => { setFichier(null); setEditionPhoto(null); }} /></div>}
        {editionVideo && <div className="annonce-editeur-video"><p className="info">Prépare le clip de l'annonce (59 minutes maximum).</p><EditeurVideo fichier={editionVideo} onValider={({ debut, fin }) => { setDecoupeVideo({ debut, fin }); setEditionVideo(null); setApercu({ url: URL.createObjectURL(fichier), type: "video", nom: fichier.name }); }} onAnnuler={() => { setFichier(null); setEditionVideo(null); setDecoupeVideo(null); }} /></div>}
        {apercu && <div className="apercu-media-form annonce-apercu-admin">
          {apercu.type === "image" ? <img src={apercu.url} alt="Aperçu de l'annonce" /> : apercu.type === "video" ? <video src={apercu.url} controls playsInline preload="metadata" /> : <div className="apercu-document"><i className="fa-solid fa-file-lines"></i><span>{apercu.nom}</span></div>}
          <button type="button" className="bouton-retirer-media" onClick={() => { setFichier(null); setApercu(null); setEditionVideo(null); setDecoupeVideo(null); }} aria-label="Retirer la pièce jointe"><i className="fa-solid fa-xmark"></i></button>
        </div>}
        {!editionPhoto && !editionVideo && <label className="bouton-ajouter-media bouton-document-annonce"><i className="fa-solid fa-paperclip"></i> Ajouter photo, vidéo ou document<input type="file" accept="image/*,video/*,.pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" onChange={choisirFichier} hidden /></label>}
        {estAdministrateur && (
          <div className="options-annonce-admin">
            <label><input type="checkbox" checked={important} onChange={(e) => setImportant(e.target.checked)} /> <span><strong>Information importante</strong><small>Reste visible dans le centre de notifications et ne peut pas être masquée.</small></span></label>
            <label><input type="checkbox" checked={epinglee} onChange={(e) => setEpinglee(e.target.checked)} /> <span><strong>Épingler l’annonce</strong><small>Place l’annonce en tête des informations publiées.</small></span></label>
          </div>
        )}
        <button type="button" className="bouton-admin" onClick={publier} disabled={envoi || !!editionVideo || !!editionPhoto || titre.trim().length < 3 || (!contenu.trim() && !fichier)}><i className="fa-solid fa-paper-plane"></i> {envoi ? <><span className="grind-spinner" aria-hidden="true" /> Publication en cours</> : "Publier à tous"}</button>
        {message && <div className="info" style={{ color: "var(--succes)", marginTop: 10 }}>{message}</div>}
        {erreur && <div className="erreur" style={{ marginTop: 10 }}>{erreur}</div>}
      </div>
      <div className="carte-post annonce-historique-admin">
        <div className="sous-titre" style={{ marginBottom: 6 }}><i className="fa-solid fa-clock-rotate-left"></i> {estAdministrateur ? "Historique des annonces" : "Mes annonces publiées"}</div>
        {annonces.length === 0 && <div className="info">Aucune annonce pour l'instant.</div>}
        {annonces.map((a) => <div key={a.id} className="ligne-membre ligne-annonce-admin"><span style={{ minWidth: 0 }}><strong>{a.epinglee ? "📌 " : ""}{a.titre}</strong><div className="bureau-role">{formaterDate(a.created_at)} · {a.role === "annonceur" ? "Annonceur" : a.role === "associe" ? "Associé" : "Administration"}{a.important ? " · IMPORTANT" : ""}{a.media_type ? ` · ${a.media_type}` : ""}{a.document_url ? " · DOCUMENT" : ""}</div></span>{(estAdministrateur || a.auteur_username === username) && <button type="button" className="bouton-admin bouton-admin-doux" onClick={() => setASupprimer(a)} aria-label="Supprimer l'annonce"><i className="fa-solid fa-trash"></i></button>}</div>)}
      </div>
      {aSupprimer && <ConfirmModal message={`Supprimer l'annonce « ${aSupprimer.titre} » ?`} onConfirmer={() => supprimer(aSupprimer.id)} onAnnuler={() => setASupprimer(null)} />}
    </div>
  );
}
