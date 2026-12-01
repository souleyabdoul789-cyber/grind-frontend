import { useCallback, useEffect, useState } from "react";
import { listerInvitationsRecues, repondreInvitationClasse } from "../api.js";

export default function InvitationsRecues({ sessionToken, onChange }) {
  const [invitations, setInvitations] = useState([]);
  const [action, setAction] = useState("");
  const [erreur, setErreur] = useState("");

  const actualiser = useCallback(() => {
    listerInvitationsRecues(sessionToken)
      .then(setInvitations)
      .catch((err) => setErreur(err.message || "Impossible de charger les invitations."));
  }, [sessionToken]);

  useEffect(() => {
    actualiser();
    const timer = window.setInterval(actualiser, 20000);
    window.addEventListener("focus", actualiser);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", actualiser);
    };
  }, [actualiser]);

  async function repondre(id, choix) {
    setAction(String(id)); setErreur("");
    try {
      await repondreInvitationClasse(sessionToken, id, choix);
      setInvitations((prev) => prev.filter((x) => x.id !== id));
      onChange?.();
    } catch (err) {
      setErreur(err.message || "La réponse n'a pas été enregistrée.");
    } finally { setAction(""); }
  }

  if (!invitations.length && !erreur) return null;
  return (
    <section className="carte-post grind-invitations-recue" aria-label="Invitations de classe reçues">
      <strong>Invitations reçues</strong>
      {invitations.map((inv) => (
        <div className="grind-invitation-ligne" key={inv.id}>
          <div><b>{inv.classe_nom}</b><small>{inv.type === "professeur" ? "Invitation comme professeur" : "Invitation à rejoindre une classe"} · {inv.invitant_nom}</small></div>
          <button type="button" disabled={!!action} onClick={() => repondre(inv.id, "accepter")}>Accepter</button>
          <button type="button" className="bouton-retour" disabled={!!action} onClick={() => repondre(inv.id, "refuser")}>Refuser</button>
        </div>
      ))}
      {erreur && <p className="erreur" role="alert">{erreur}</p>}
    </section>
  );
}
