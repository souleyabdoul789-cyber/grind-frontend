import { useCallback, useEffect, useState } from "react";
import {
  rechercherProfesseurs,
  inviterProfesseurClasse,
  annulerInvitationClasse,
  inviterMembresClasse,
  listerInvitationsEmises,
} from "../api.js";

export default function InvitationsClasse({ classe, sessionToken, monUsername, onChange }) {
  const [emises, setEmises] = useState([]);
  const [ouvert, setOuvert] = useState(false);
  const [recherche, setRecherche] = useState("");
  const [matiere, setMatiere] = useState("");
  const [professeurs, setProfesseurs] = useState([]);
  const [chargement, setChargement] = useState(false);
  const [action, setAction] = useState("");
  const [erreur, setErreur] = useState("");
  const [message, setMessage] = useState("");
  const [membreUsername, setMembreUsername] = useState("");

  const estOwner = classe.owner_username === monUsername;
  const estProfesseurAssigne = classe.enseignant_assigne_username === monUsername;
  const peutInviterMembres = estOwner || estProfesseurAssigne;
  const invitationProfEnAttente = emises.find((x) => x.type === "professeur");

  const actualiser = useCallback(async () => {
    try {
      const sortantes = peutInviterMembres ? await listerInvitationsEmises(sessionToken, classe.classe_id) : [];
      setEmises(sortantes);
    } catch (err) {
      setErreur(err.message || "Impossible de charger les invitations.");
    }
  }, [sessionToken, classe.classe_id, peutInviterMembres]);

  useEffect(() => {
    actualiser();
  }, [actualiser]);

  useEffect(() => {
    if (!ouvert || !estOwner || classe.enseignant_assigne_username) return undefined;
    let actif = true;
    const timer = window.setTimeout(() => {
      setChargement(true);
      rechercherProfesseurs(sessionToken, recherche, matiere)
        .then((items) => { if (actif) setProfesseurs(items); })
        .catch((err) => { if (actif) setErreur(err.message || "Recherche indisponible."); })
        .finally(() => { if (actif) setChargement(false); });
    }, 220);
    return () => { actif = false; window.clearTimeout(timer); };
  }, [ouvert, estOwner, classe.enseignant_assigne_username, sessionToken, recherche, matiere]);


  async function envoyerInvitationProfesseur(username) {
    setAction(username); setErreur(""); setMessage("");
    try {
      await inviterProfesseurClasse(sessionToken, classe.classe_id, username);
      setMessage(`Invitation envoyée à @${username}.`);
      setOuvert(false);
      await actualiser();
    } catch (err) {
      setErreur(err.message || "Impossible d'envoyer l'invitation.");
    } finally { setAction(""); }
  }

  async function annuler(id) {
    setAction(String(id)); setErreur("");
    try {
      await annulerInvitationClasse(sessionToken, id);
      await actualiser();
      setMessage("Invitation annulée.");
    } catch (err) {
      setErreur(err.message || "Impossible d'annuler l'invitation.");
    } finally { setAction(""); }
  }

  async function inviterMembre(event) {
    event.preventDefault();
    const username = membreUsername.trim().replace(/^@/, "");
    if (!username) return;
    setAction("membre"); setErreur(""); setMessage("");
    try {
      const resultat = await inviterMembresClasse(sessionToken, classe.classe_id, [username]);
      const etat = resultat.resultats?.[0]?.status;
      if (etat === "envoyee") setMessage(`Invitation envoyée à @${username}.`);
      else if (etat === "deja_invite") setMessage(`@${username} a déjà une invitation en attente.`);
      else if (etat === "deja_membre") setMessage(`@${username} est déjà membre.`);
      else setMessage("Le compte indiqué est introuvable.");
      setMembreUsername("");
      await actualiser();
    } catch (err) {
      setErreur(err.message || "Impossible d'inviter ce membre.");
    } finally { setAction(""); }
  }

  const sujets = [...new Set(professeurs.flatMap((p) => p.matieres || []))].sort((a, b) => a.localeCompare(b, "fr"));

  return (
    <>
      {peutInviterMembres && (
        <section className="grind-gestion-invitations">
          {estOwner && !classe.enseignant_assigne_username && (
            <div className="grind-invitation-professeur">
              {invitationProfEnAttente ? (
                <div className="grind-invitation-attente">
                  <span>Invitation en attente · @{invitationProfEnAttente.username}</span>
                  <button type="button" className="bouton-retour" disabled={!!action} onClick={() => annuler(invitationProfEnAttente.id)}>Annuler</button>
                </div>
              ) : (
                <button type="button" className="action-post" onClick={() => { setOuvert((v) => !v); setErreur(""); }}>
                  <i className="fa-solid fa-chalkboard-user" /> Inviter un professeur
                </button>
              )}
            </div>
          )}

          {emises.filter((inv) => inv.type === "membre").length > 0 && (
            <div className="grind-invitations-membres-emises">
              <small>Invitations de membres en attente</small>
              {emises.filter((inv) => inv.type === "membre").map((inv) => (
                <div className="grind-invitation-attente" key={inv.id}>
                  <span>{inv.nom} · @{inv.username}</span>
                  <button type="button" className="bouton-retour" disabled={!!action} onClick={() => annuler(inv.id)}>Annuler</button>
                </div>
              ))}
            </div>
          )}

          <form className="grind-inviter-membre" onSubmit={inviterMembre}>
            <input value={membreUsername} onChange={(e) => setMembreUsername(e.target.value)} placeholder="Nom de profil à inviter" aria-label="Nom de profil du membre à inviter" />
            <button type="submit" disabled={action === "membre" || !membreUsername.trim()}>{action === "membre" ? "Envoi…" : "Inviter"}</button>
          </form>

          {ouvert && estOwner && !classe.enseignant_assigne_username && (
            <div className="grind-professeur-recherche">
              <div className="grind-professeur-recherche-entete"><strong>Professeurs GRIND</strong><button type="button" className="bouton-retour" onClick={() => setOuvert(false)} aria-label="Fermer"><i className="fa-solid fa-xmark" /></button></div>
              <input value={recherche} onChange={(e) => setRecherche(e.target.value)} placeholder="Nom ou @profil" autoComplete="off" />
              <select value={matiere} onChange={(e) => setMatiere(e.target.value)} aria-label="Filtrer par matière">
                <option value="">Toutes les matières</option>
                {sujets.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
              {chargement && <small>Recherche…</small>}
              {!chargement && professeurs.length === 0 && <small>Aucun professeur trouvé.</small>}
              {professeurs.map((p) => (
                <div className="grind-professeur-resultat" key={p.username}>
                  <div><b>{p.nom}</b><small>@{p.username} · {(p.matieres || []).join(", ")}</small></div>
                  <button type="button" disabled={!!action} onClick={() => envoyerInvitationProfesseur(p.username)}>{action === p.username ? "Envoi…" : "Inviter"}</button>
                </div>
              ))}
            </div>
          )}
          {erreur && <p className="erreur" role="alert">{erreur}</p>}
          {message && <p className="info" role="status">{message}</p>}
        </section>
      )}
    </>
  );
}
