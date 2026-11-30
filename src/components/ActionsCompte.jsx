import { useState, useEffect } from "react";
import MenuTroisPoints from "./MenuTroisPoints.jsx";
import ModaleSignalement from "./ModaleSignalement.jsx";
import ChargementGrind from "./ChargementGrind.jsx";
import { bloquerCompte, debloquerCompte } from "../api.js";
import { chargerBloques, estBloque, memoriserBlocage } from "../blocages.js";

/**
 * ActionsCompte — actions de signalement et de filtrage d'un compte ou d'une publication.
 * Les libellés restent accessibles par le lecteur d'écran et le survol ; l'interface
 * affiche uniquement les icônes pour conserver un menu court sur mobile.
 */
export default function ActionsCompte({ sessionToken, username, extras = [], direction = "bas", onChange }) {
  const [bloque, setBloque] = useState(estBloque(username));
  const [signalement, setSignalement] = useState(false);
  const [traitement, setTraitement] = useState(null);

  useEffect(() => {
    let actif = true;
    chargerBloques(sessionToken).then((ensemble) => {
      if (actif) setBloque(ensemble.has(username));
    });
    return () => {
      actif = false;
    };
  }, [sessionToken, username]);

  async function basculerBlocage() {
    const vouloirBloquer = !bloque;
    setTraitement({
      etat: "cours",
      texte: vouloirBloquer ? "Mise en place du filtre..." : "Rétablissement de ses contenus...",
    });
    try {
      if (vouloirBloquer) await bloquerCompte(sessionToken, username);
      else await debloquerCompte(sessionToken, username);
      memoriserBlocage(username, vouloirBloquer);
      setBloque(vouloirBloquer);
      setTraitement({
        etat: "fait",
        texte: vouloirBloquer
          ? `Tu ne verras plus les contenus de ${username}.`
          : `Les contenus de ${username} réapparaîtront dans ton fil.`,
        annulable: vouloirBloquer,
      });
      if (onChange) onChange(username, vouloirBloquer);
    } catch (err) {
      setTraitement({ etat: "erreur", texte: err.message });
    }
  }

  const actions = [
    ...extras,
    { cle: "signaler-compte", icone: "fa-regular fa-flag", label: "Signaler le compte", onClick: () => setSignalement(true) },
    {
      cle: "blocage",
      icone: bloque ? "fa-regular fa-eye" : "fa-regular fa-eye-slash",
      label: bloque ? "Réafficher ses contenus" : "Ne plus voir ses contenus",
      onClick: basculerBlocage,
    },
  ];

  return (
    <>
      <MenuTroisPoints actions={actions} direction={direction} compact />

      {signalement && (
        <ModaleSignalement
          sessionToken={sessionToken}
          typeCible="profil"
          cibleId={username}
          libelle={`le compte de ${username}`}
          compteCible={username}
          onFermer={() => setSignalement(false)}
          onChange={(u, b) => {
            setBloque(b);
            if (onChange) onChange(u, b);
          }}
        />
      )}

      {traitement && (
        <div className="voile-modal" onClick={traitement.etat === "cours" ? undefined : () => setTraitement(null)}>
          <div className="carte-modal" onClick={(e) => e.stopPropagation()}>
            {traitement.etat === "cours" && <ChargementGrind texte={traitement.texte} />}

            {traitement.etat === "fait" && (
              <>
                <div className="message-modal" style={{ color: "var(--succes)" }}>
                  <i className="fa-solid fa-circle-check"></i>
                  {traitement.texte}
                </div>
                <div className="rangee-boutons">
                  {traitement.annulable && (
                    <button type="button" className="bouton-retour" onClick={basculerBlocage}>Annuler</button>
                  )}
                  <button type="button" onClick={() => setTraitement(null)}>OK</button>
                </div>
              </>
            )}

            {traitement.etat === "erreur" && (
              <>
                <div className="erreur" style={{ marginBottom: 12 }}>{traitement.texte}</div>
                <button type="button" onClick={() => setTraitement(null)}>Fermer</button>
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
}
