import { useCallback, useEffect, useState } from "react";
import {
  rechercherUtilisateursClasse,
  inviterProfesseurClasse,
  annulerInvitationClasse,
  inviterMembresClasse,
  listerInvitationsEmises,
} from "../api.js";

export default function InvitationsClasse({ classe, sessionToken, monUsername, onRetour, onChange }) {
  const [utilisateurs, setUtilisateurs] = useState([]);
  const [emises, setEmises] = useState([]);
  const [recherche, setRecherche] = useState("");
  const [chargement, setChargement] = useState(true);
  const [action, setAction] = useState("");
  const [erreur, setErreur] = useState("");
  const [message, setMessage] = useState("");

  const estOwner = classe.owner_username === monUsername;
  const estProfesseurAssigne = classe.enseignant_assigne_username === monUsername;
  const peutInviter = estOwner || estProfesseurAssigne;
  const invitationProfEnAttente = emises.find((x) => x.type === "professeur");

  const actualiser = useCallback(async () => {
    if (!peutInviter) return;
    try {
      const sortantes = await listerInvitationsEmises(sessionToken, classe.classe_id);
      setEmises(sortantes);
    } catch (err) {
      setErreur(err.message || "Impossible de charger les invitations en attente.");
    }
  }, [sessionToken, classe.classe_id, peutInviter]);

  useEffect(() => {
    void actualiser();
  }, [actualiser]);

  useEffect(() => {
    let actif = true;
    const timer = window.setTimeout(() => {
      setChargement(true);
      setErreur("");
      rechercherUtilisateursClasse(sessionToken, classe.classe_id, recherche.trim())
        .then((items) => { if (actif) setUtilisateurs(items); })
        .catch((err) => { if (actif) setErreur(err.message || "Recherche indisponible."); })
        .finally(() => { if (actif) setChargement(false); });
    }, recherche.trim() ? 220 : 0);
    return () => {
      actif = false;
      window.clearTimeout(timer);
    };
  }, [sessionToken, classe.classe_id, recherche]);

  async function rafraichirResultats() {
    try {
      const [sortantes, comptes] = await Promise.all([
        listerInvitationsEmises(sessionToken, classe.classe_id),
        rechercherUtilisateursClasse(sessionToken, classe.classe_id, recherche.trim()),
      ]);
      setEmises(sortantes);
      setUtilisateurs(comptes);
    } catch (err) {
      setErreur(err.message || "Actualisation impossible.");
    }
    onChange?.();
  }

  async function annuler(id) {
    setAction(`annuler-${id}`);
    setErreur("");
    setMessage("");
    try {
      await annulerInvitationClasse(sessionToken, id);
      setMessage("Invitation annulée.");
      await rafraichirResultats();
    } catch (err) {
      setErreur(err.message || "Impossible d'annuler l'invitation.");
    } finally {
      setAction("");
    }
  }

  async function inviter(utilisateur) {
    if (!utilisateur?.username || action) return;
    setAction(utilisateur.username);
    setErreur("");
    setMessage("");
    try {
      const inviterCommeProfesseur =
        utilisateur.type_compte === "professeur"
        && estOwner
        && !classe.enseignant_assigne_username
        && !invitationProfEnAttente;

      if (inviterCommeProfesseur) {
        await inviterProfesseurClasse(sessionToken, classe.classe_id, utilisateur.username);
        setMessage(`Invitation de professeur envoyée à @${utilisateur.username}.`);
      } else {
        const resultat = await inviterMembresClasse(sessionToken, classe.classe_id, [utilisateur.username]);
        const statut = resultat.resultats?.[0]?.status;
        if (statut === "deja_membre") {
          setMessage(`@${utilisateur.username} fait déjà partie de la classe.`);
        } else if (statut === "deja_invite") {
          setMessage(`@${utilisateur.username} a déjà une invitation en attente.`);
        } else if (statut === "introuvable") {
          throw new Error("Ce compte GRIND est introuvable.");
        } else {
          setMessage(`Invitation envoyée à @${utilisateur.username}.`);
        }
      }
      await rafraichirResultats();
    } catch (err) {
      setErreur(err.message || "Impossible d'envoyer l'invitation.");
    } finally {
      setAction("");
    }
  }

  function actionUtilisateur(utilisateur) {
    if (utilisateur.statut === "deja_membre") {
      return (
        <button
          type="button"
          className="grind-invitation-check"
          disabled
          title="Déjà membre de la classe"
          aria-label={`@${utilisateur.username} est déjà membre`}
        >
          <i className="fa-solid fa-check" />
        </button>
      );
    }
    if (utilisateur.statut === "deja_invite" && utilisateur.invitation_id) {
      return (
        <button
          type="button"
          className="grind-invitation-check"
          disabled={!!action}
          onClick={() => annuler(utilisateur.invitation_id)}
          title="Invitation envoyée — appuyer pour annuler"
          aria-label={`Annuler l'invitation envoyée à @${utilisateur.username}`}
        >
          {action === `annuler-${utilisateur.invitation_id}`
            ? <i className="fa-solid fa-circle-notch fa-spin" />
            : <i className="fa-solid fa-check" />}
        </button>
      );
    }

    const autreProfesseurEnAttente = utilisateur.type_compte === "professeur"
      && estOwner
      && !classe.enseignant_assigne_username
      && invitationProfEnAttente
      && invitationProfEnAttente.username !== utilisateur.username;

    if (autreProfesseurEnAttente) {
      return <span className="grind-invitation-bloquee">Un professeur est déjà invité</span>;
    }

    return (
      <button
        type="button"
        className="grind-invitation-send"
        disabled={!!action}
        onClick={() => inviter(utilisateur)}
      >
        {action === utilisateur.username
          ? <><i className="fa-solid fa-circle-notch fa-spin" /> Envoi…</>
          : <><i className="fa-solid fa-user-plus" /> Inviter</>}
      </button>
    );
  }

  return (
    <section className="grind-invitation-page" aria-labelledby="grind-invitation-title">
      <button type="button" className="grind-invitation-back" onClick={onRetour}>
        <i className="fa-solid fa-arrow-left" /> Retour aux classes
      </button>

      <header className="grind-invitation-heading">
        <span className="grind-invitation-heading-icon"><i className="fa-solid fa-user-plus" /></span>
        <div>
          <h1 id="grind-invitation-title">Inviter dans la classe</h1>
          <p>{classe.nom}</p>
        </div>
      </header>

      <div className="grind-invitation-search">
        <i className="fa-solid fa-magnifying-glass" aria-hidden="true" />
        <input
          type="search"
          value={recherche}
          onChange={(event) => setRecherche(event.target.value)}
          placeholder="Rechercher par nom ou @nom_de_profil"
          aria-label="Rechercher un élève ou un professeur par nom ou nom de profil"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
        />
        {recherche && (
          <button type="button" onClick={() => setRecherche("")} aria-label="Effacer la recherche">
            <i className="fa-solid fa-xmark" />
          </button>
        )}
      </div>

      <p className="grind-invitation-help">
        Recherche instantanée parmi les élèves et les professeurs GRIND. Les suggestions s’affichent dès l’ouverture.
      </p>

      {message && <p className="grind-invitation-feedback is-success" role="status">{message}</p>}
      {erreur && <p className="grind-invitation-feedback is-error" role="alert">{erreur}</p>}

      {emises.length > 0 && (
        <section className="grind-invitation-pending" aria-label="Invitations envoyées en attente">
          <div className="grind-invitation-section-title">
            <strong>Invitations en attente</strong>
            <span>{emises.length}</span>
          </div>
          {emises.map((inv) => (
            <div className="grind-invitation-pending-row" key={inv.id}>
              <span>
                <b>{inv.nom}</b>
                <small>@{inv.username} · {inv.type === "professeur" ? "Professeur" : "Élève"}</small>
              </span>
              <button
                type="button"
                className="grind-invitation-cancel"
                disabled={!!action}
                onClick={() => annuler(inv.id)}
              >
                {action === `annuler-${inv.id}` ? "Annulation…" : "Annuler"}
              </button>
            </div>
          ))}
        </section>
      )}

      <section className="grind-invitation-results" aria-label="Résultats de recherche">
        <div className="grind-invitation-section-title">
          <strong>{recherche.trim() ? "Résultats" : "Suggestions"}</strong>
          {!chargement && <span>{utilisateurs.length}</span>}
        </div>

        {chargement ? (
          <div className="grind-invitation-empty"><i className="fa-solid fa-circle-notch fa-spin" /> Recherche des comptes GRIND…</div>
        ) : utilisateurs.length === 0 ? (
          <div className="grind-invitation-empty">
            <i className="fa-solid fa-user-magnifying-glass" />
            {recherche.trim() ? "Aucun compte ne correspond à cette recherche." : "Aucune suggestion disponible pour le moment."}
          </div>
        ) : (
          <div className="grind-invitation-user-list">
            {utilisateurs.map((utilisateur) => (
              <article className="grind-invitation-user" key={utilisateur.username}>
                <span className="grind-invitation-avatar">
                  {String(utilisateur.nom || utilisateur.username).trim().charAt(0).toUpperCase()}
                </span>
                <span className="grind-invitation-user-details">
                  <strong>{utilisateur.nom || utilisateur.username}</strong>
                  <small>@{utilisateur.username}</small>
                  <em>{utilisateur.type_compte === "professeur" ? "Professeur" : "Élève"}</em>
                </span>
                {actionUtilisateur(utilisateur)}
              </article>
            ))}
          </div>
        )}
      </section>
    </section>
  );
}
