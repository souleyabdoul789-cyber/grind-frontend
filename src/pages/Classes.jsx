import FormulaireClasse from "../components/FormulaireClasse.jsx";
import GrindScannerQR from "../components/GrindScannerQR.jsx";
import { useState, useEffect, useRef } from "react";
import QRCode from "qrcode";
import { apercuClasseInvitation, obtenirCapaciteVocale, rejoindreClasse, rejoindreDiscussion, listerMesClasses, renommerClasse, supprimerClasse, extraireCode, estGrindEnLigne } from "../api.js";
import SalleClasse from "../components/SalleClasse.jsx";
import ConfirmModal from "../components/ConfirmModal.jsx";
import EtatVide from "../components/EtatVide.jsx";
import DiscussionClasse from "../components/DiscussionClasse.jsx";
import ProfilPublic from "../components/ProfilPublic.jsx";
import InvitationsClasse from "../components/InvitationsClasse.jsx";
import InvitationsRecues from "../components/InvitationsRecues.jsx";

export default function Classes({ sessionToken, monUsername, codeAttente, codeAttenteVersion = 0, onCodeConsomme, discussionAouvrir, onDiscussionOuverte, onModeDiscussion }) {
  const cleCacheClasses = `grind_classes_${monUsername || "compte"}`;
  const classesDepuisCache = (() => { try { const data = JSON.parse(localStorage.getItem(cleCacheClasses) || "[]"); return Array.isArray(data) ? data : []; } catch { return []; } })();
  const [classes, setClasses] = useState(classesDepuisCache);
  const [chargement, setChargement] = useState(classesDepuisCache.length === 0);
  const [salleActive, setSalleActive] = useState(null); // salle LiveKit de la classe réelle
  const [permissionMicroInitiale, setPermissionMicroInitiale] = useState("attente");
  const [discussionActive, setDiscussionActive] = useState(null);
  const [messageInitialDiscussion, setMessageInitialDiscussion] = useState(null);
  const [profilConsulte, setProfilConsulte] = useState(null);
  const [classePourInvitation, setClassePourInvitation] = useState(null);
  const [ouvertureSalleId, setOuvertureSalleId] = useState(null);

  const [formulaireOuvert, setFormulaireOuvert] = useState(codeAttente ? "rejoindre" : null);
  const [codeDiscussion, setCodeDiscussion] = useState("");
  const [erreurDiscussion, setErreurDiscussion] = useState("");
  const [adhesionDiscussion, setAdhesionDiscussion] = useState(false);
  const [erreurScanner, setErreurScanner] = useState("");
  const [codeInvitationSaisi, setCodeInvitationSaisi] = useState("");
  const [apercuClasse, setApercuClasse] = useState(null);
  const [etatApercuClasse, setEtatApercuClasse] = useState("idle");
  const [erreurApercuClasse, setErreurApercuClasse] = useState("");
  const [scannerEnCours, setScannerEnCours] = useState(false);
  const [scannerOuvert, setScannerOuvert] = useState(false);
  const [qrClasse, setQrClasse] = useState(null);
  const [qrDataUrl, setQrDataUrl] = useState("");
  const codeLienTraite = useRef(null);
  const [erreur, setErreur] = useState(null);
  const [erreurChargement, setErreurChargement] = useState(null);
  const [envoiEnCours, setEnvoiEnCours] = useState(false);
  const [lienCopie, setLienCopie] = useState(null);
  const [infoProfesseurVisible, setInfoProfesseurVisible] = useState(() => {
    try {
      return localStorage.getItem(`grind_professeur_intro_4_${monUsername}`) !== "1";
    } catch { return false; }
  });

  const [classeEnEdition, setClasseEnEdition] = useState(null);
  const [nomEdition, setNomEdition] = useState("");
  const [classeASupprimer, setClasseASupprimer] = useState(null);
  const retourInterneRef = useRef({});
  retourInterneRef.current = {
    qrClasse, classeASupprimer, profilConsulte, classePourInvitation, discussionActive, salleActive,
    classeEnEdition, formulaireOuvert, scannerOuvert,
    actualiserClasses: () => charger({ silencieux: true }),
  };

  async function charger({ silencieux = false } = {}) {
    if (!estGrindEnLigne()) { setChargement(false); return; }
    setErreurChargement(null);
    try {
      const res = await listerMesClasses(sessionToken);
      const entrantes = Array.isArray(res.classes) ? res.classes : [];
      setClasses((anciennes) => {
        const idsServeur = new Set(entrantes.map((c) => Number(c.classe_id)));
        // Les cartes déjà affichées gardent leur contenu et leur ordre.
        // On retire uniquement les accès révoqués, puis on ajoute les nouvelles classes à la fin.
        const serveurParId = new Map(entrantes.map((c) => [Number(c.classe_id), c]));
        // On garde l'ordre local, mais on remplace chaque carte par les données
        // fraîches du serveur (nom, compteurs, rôles et accès révoqués compris).
        const fusion = anciennes
          .filter((c) => serveurParId.has(Number(c.classe_id)))
          .map((c) => ({ ...c, ...serveurParId.get(Number(c.classe_id)) }));
        const idsAffiches = new Set(fusion.map((c) => Number(c.classe_id)));
        entrantes.forEach((c) => { if (!idsAffiches.has(Number(c.classe_id))) fusion.push(c); });
        try { localStorage.setItem(cleCacheClasses, JSON.stringify(fusion.slice(-100))); } catch {}
        return fusion;
      });
    } catch (err) {
      if (err.status === 401) {
        // Le serveur a invalidé la session : ne plus réafficher les classes du cache local.
        localStorage.removeItem(cleCacheClasses);
        setClasses([]);
      }
      setErreurChargement(err.message || "Impossible de charger les classes. Réessaie.");
    } finally { setChargement(false); }
  }

  useEffect(() => {
    charger();
    const actualiser = () => charger({ silencieux: true });
    const statutApi = event => { if (event.detail?.online) actualiser(); };
    const visibilite = () => { if (document.visibilityState === "visible") actualiser(); };
    window.addEventListener("online", actualiser);
    window.addEventListener("grind-api-status", statutApi);
    window.addEventListener("focus", actualiser);
    document.addEventListener("visibilitychange", visibilite);
    const intervalle = window.setInterval(actualiser, 20000);
    return () => {
      window.removeEventListener("online", actualiser);
      window.removeEventListener("grind-api-status", statutApi);
      window.removeEventListener("focus", actualiser);
      document.removeEventListener("visibilitychange", visibilite);
      window.clearInterval(intervalle);
    };
  }, [sessionToken, cleCacheClasses]);

  useEffect(() => {
    const code = extraireCode(String(codeInvitationSaisi || "").trim());
    if (!code || !/^[A-Za-z0-9_-]{6,80}$/.test(code)) {
      setApercuClasse(null);
      setErreurApercuClasse("");
      setEtatApercuClasse("idle");
      return undefined;
    }

    const controleur = new AbortController();
    let actif = true;
    setApercuClasse(null);
    setErreurApercuClasse("");
    setEtatApercuClasse("loading");
    const delai = window.setTimeout(() => {
      apercuClasseInvitation(sessionToken, code, controleur.signal)
        .then(resultat => {
          if (!actif) return;
          setApercuClasse({ ...resultat, code_invitation: code });
          setEtatApercuClasse("ready");
        })
        .catch(error => {
          if (!actif || error?.name === "AbortError") return;
          setApercuClasse(null);
          setErreurApercuClasse(error.message || "Impossible de vérifier ce code.");
          setEtatApercuClasse("error");
        });
    }, 280);

    return () => {
      actif = false;
      window.clearTimeout(delai);
      controleur.abort();
    };
  }, [codeInvitationSaisi, sessionToken]);

  useEffect(() => {
    try { localStorage.setItem(cleCacheClasses, JSON.stringify(classes.slice(-100))); } catch {}
  }, [classes, cleCacheClasses]);

  useEffect(() => {
    onModeDiscussion?.(Boolean(discussionActive && !profilConsulte && !salleActive));
    return () => onModeDiscussion?.(false);
  }, [discussionActive, profilConsulte, salleActive, onModeDiscussion]);

  // Le retour matériel Android ferme d'abord le sous-écran ou la modale active.
  useEffect(() => {
    const gererRetourInterne = (event) => {
      if (event.defaultPrevented) return;
      const vue = retourInterneRef.current;
      if (vue.scannerOuvert) { setScannerOuvert(false); event.preventDefault(); return; }
      if (vue.qrClasse) { setQrClasse(null); event.preventDefault(); return; }
      if (vue.classeASupprimer) { setClasseASupprimer(null); event.preventDefault(); return; }
      if (vue.classePourInvitation) { setClassePourInvitation(null); event.preventDefault(); return; }
      if (vue.profilConsulte) { setProfilConsulte(null); event.preventDefault(); return; }
      if (vue.discussionActive) {
        setDiscussionActive(null);
        setMessageInitialDiscussion(null);
        vue.actualiserClasses?.();
        event.preventDefault();
        return;
      }
      if (vue.salleActive) { setSalleActive(null); event.preventDefault(); return; }
      if (vue.classeEnEdition !== null) { setClasseEnEdition(null); event.preventDefault(); return; }
      if (vue.formulaireOuvert) {
        setFormulaireOuvert(null);
        setCodeInvitationSaisi("");
        setErreurScanner("");
        event.preventDefault();
      }
    };
    window.addEventListener("grind-back", gererRetourInterne);
    return () => window.removeEventListener("grind-back", gererRetourInterne);
  }, []);

  useEffect(() => {
    let actif = true;
    if (!qrClasse?.code_invitation) { setQrDataUrl(""); return undefined; }
    QRCode.toDataURL(String(qrClasse.code_invitation), { width: 240, margin: 2, errorCorrectionLevel: "M" })
      .then(url => { if (actif) setQrDataUrl(url); })
      .catch(() => { if (actif) setQrDataUrl(""); });
    return () => { actif = false; };
  }, [qrClasse]);

  useEffect(() => {
    const ouvrirProfil = (event) => {
      const username = typeof event.detail === "string" ? event.detail : event.detail?.username;
      if (username) setProfilConsulte(username);
    };
    window.addEventListener("grind-open-profil", ouvrirProfil);
    return () => window.removeEventListener("grind-open-profil", ouvrirProfil);
  }, []);

  useEffect(() => {
    if (!discussionAouvrir?.classe_id || chargement) return;
    const cible = classes.find(c => Number(c.classe_id) === Number(discussionAouvrir.classe_id));
    if (cible) {
      setSalleActive(null);
      setMessageInitialDiscussion(discussionAouvrir.message_id || null);
      setDiscussionActive(cible);
      if (onDiscussionOuverte) onDiscussionOuverte();
    }
  }, [discussionAouvrir, classes, chargement, onDiscussionOuverte]);

  async function gererAdhesionDiscussion(event) {
    event.preventDefault();
    if (adhesionDiscussion) return;
    setErreurDiscussion("");
    if (!estGrindEnLigne()) {
      setErreurDiscussion("Une connexion Internet est nécessaire pour rejoindre une discussion.");
      return;
    }
    setAdhesionDiscussion(true);
    try {
      const resultat = await rejoindreDiscussion(sessionToken, extraireCode(codeDiscussion));
      const actualisees = await listerMesClasses(sessionToken);
      const liste = Array.isArray(actualisees.classes) ? actualisees.classes : [];
      setClasses(liste);
      try { localStorage.setItem(cleCacheClasses, JSON.stringify(liste.slice(-100))); } catch {}
      const cible = liste.find((item) => Number(item.classe_id) === Number(resultat.classe_id));
      if (!cible) throw new Error("Tu as rejoint le groupe, mais sa discussion n'a pas pu être chargée. Réessaie d'actualiser les classes.");
      setCodeDiscussion("");
      setDiscussionActive(cible);
    } catch (err) {
      setErreurDiscussion(err.message || "Impossible de rejoindre cette discussion.");
    } finally {
      setAdhesionDiscussion(false);
    }
  }

  async function rejoindreAvecCode(codeBrut) {
    if (!estGrindEnLigne()) {
      window.dispatchEvent(new CustomEvent("grind-toast", { detail: "Connexion requise pour rejoindre une classe." }));
      return;
    }
    const code = extraireCode(String(codeBrut || "").trim());
    if (!/^[A-Za-z0-9_-]{6,80}$/.test(code)) {
      setErreurScanner("Ce code ou QR code ne correspond pas à une invitation GRIND valide.");
      return;
    }
    setErreurScanner("");
    setScannerEnCours(true);
    try {
      const adhesion = await rejoindreClasse(sessionToken, code);
      const dejaMembre = adhesion?.message === "Déjà membre" || adhesion?.deja_membre === true;
      setFormulaireOuvert(null);
      setCodeInvitationSaisi("");
      setApercuClasse(null);
      setEtatApercuClasse("idle");
      setErreurApercuClasse("");
      setQrClasse(null);
      onCodeConsomme?.();
      await charger({ silencieux: true });
      window.dispatchEvent(new CustomEvent("grind-toast", { detail: dejaMembre ? "Tu fais déjà partie de cette classe." : "Tu as rejoint la classe." }));
    } catch (err) {
      const message = err.message || "Impossible de rejoindre cette classe.";
      setErreurScanner(message);
      // Les liens #code peuvent être ouverts depuis un autre onglet, sans
      // que le formulaire Rejoindre soit affiché : le toast garantit le retour.
      window.dispatchEvent(new CustomEvent("grind-toast", { detail: message }));
    } finally { setScannerEnCours(false); }
  }

  function gererAdhesion() {
    if (scannerEnCours || scannerOuvert) return;
    if (!estGrindEnLigne()) {
      window.dispatchEvent(new CustomEvent("grind-toast", { detail: "Connexion requise pour scanner une invitation." }));
      return;
    }
    setErreurScanner("");
    setScannerOuvert(true);
  }

  useEffect(() => {
    if (!codeAttente) {
      codeLienTraite.current = null;
      return undefined;
    }
    const cleTraitement = `${codeAttente}:${codeAttenteVersion}`;
    const traiterLien = () => {
      if (!estGrindEnLigne() || codeLienTraite.current === cleTraitement) return;
      codeLienTraite.current = cleTraitement;
      rejoindreAvecCode(codeAttente);
    };
    traiterLien();
    window.addEventListener("online", traiterLien);
    return () => window.removeEventListener("online", traiterLien);
  }, [codeAttente, codeAttenteVersion]);

  function ouvrirDiscussion(c, messageId = null) {
    setSalleActive(null);
    setMessageInitialDiscussion(messageId);
    setDiscussionActive(c);
  }

  async function preparerAutorisationMicro() {
    if (!navigator.mediaDevices?.getUserMedia) return "refusee";
    try {
      const flux = await navigator.mediaDevices.getUserMedia({ audio: true });
      flux.getTracks().forEach((piste) => piste.stop());
      return "accordee";
    } catch {
      // Le refus du micro ne doit jamais empêcher l'écoute de la salle.
      return "refusee";
    }
  }

  async function ouvrirSalle(classeId) {
    if (!estGrindEnLigne()) {
      window.dispatchEvent(new CustomEvent("grind-toast", { detail: "La salle de classe nécessite une connexion Internet." }));
      return;
    }
    if (ouvertureSalleId !== null) return;
    setOuvertureSalleId(classeId);
    try {
      const capacite = await obtenirCapaciteVocale(sessionToken, classeId);
      const restantes = Math.max(0, Number(capacite.places_restantes) || 0);
      if (restantes === 0) {
        window.dispatchEvent(new CustomEvent("grind-toast", { detail: "La salle audio est complète (10 participants). Réessaie lorsqu'une place se libère." }));
        return;
      }
      if (restantes <= 2) {
        window.dispatchEvent(new CustomEvent("grind-toast", { detail: `Il reste ${restantes} place${restantes > 1 ? "s" : ""} dans la salle audio.` }));
      }
      setPermissionMicroInitiale(await preparerAutorisationMicro());
      setSalleActive(classeId);
    } catch (error) {
      // Le contrôle préalable améliore l'information, mais ne doit pas empêcher
      // l'entrée si l'API de comptage est temporairement indisponible.
      window.dispatchEvent(new CustomEvent("grind-toast", { detail: error.message || "Vérification des places audio indisponible. GRIND va tenter la connexion." }));
      setPermissionMicroInitiale(await preparerAutorisationMicro());
      setSalleActive(classeId);
    } finally {
      setOuvertureSalleId(null);
    }
  }

  function copierLien(code) {
    navigator.clipboard.writeText(code);
    setLienCopie(code);
    setTimeout(() => setLienCopie(null), 2000);
  }

  function commencerEdition(c) {
    setClasseEnEdition(c.classe_id);
    setNomEdition(c.niveau && c.matiere ? c.complement || "" : c.nom);
  }

  async function validerRenommage(classeId) {
    if (!nomEdition.trim()) return;
    try {
      await renommerClasse(sessionToken, classeId, nomEdition.trim());
      setClasses((prev) => prev.map((c) => (c.classe_id === classeId ? { ...c, nom: nomEdition.trim() } : c)));
      setClasseEnEdition(null);
    } catch (err) {
      setErreur(err.message);
    }
  }

  function gererSuppression(classeId) {
    setClasseASupprimer(classeId);
  }

  async function confirmerSuppression() {
    const classeId = classeASupprimer;
    setClasseASupprimer(null);
    try {
      await supprimerClasse(sessionToken, classeId);
      setClasses((prev) => prev.filter((c) => c.classe_id !== classeId));
    } catch (err) {
      setErreur(err.message);
    }
  }

  if (classePourInvitation) {
    return (
      <div className="fil-actu grind-invitation-page-shell">
        <InvitationsClasse
          classe={classePourInvitation}
          sessionToken={sessionToken}
          monUsername={monUsername}
          onRetour={() => setClassePourInvitation(null)}
          onChange={() => charger({ silencieux: true })}
        />
      </div>
    );
  }

  if (profilConsulte) {
    return (
      <div className="fil-actu">
        <ProfilPublic username={profilConsulte} sessionToken={sessionToken} monUsername={monUsername} onRetour={() => setProfilConsulte(null)} />
      </div>
    );
  }

  if (discussionActive) {
    return (
      <div className="fil-actu discussion-page-shell">
        <DiscussionClasse
          sessionToken={sessionToken}
          classe={discussionActive}
          monUsername={monUsername}
          messageAouvrirId={messageInitialDiscussion}
          onQuitter={() => { setDiscussionActive(null); setMessageInitialDiscussion(null); charger(); }}
        />
      </div>
    );
  }

  if (salleActive) {
    const classeOuverte = classes.find((c) => c.classe_id === salleActive);
    return (
      <div className="fil-actu">
        <div className="sous-titre" style={{ marginBottom: 12 }}>
          <i className="fa-solid fa-chalkboard"></i> {classeOuverte?.nom}
        </div>
        <SalleClasse
          sessionToken={sessionToken}
          demandeId={salleActive}
          monUsername={monUsername}
          profInitial={classeOuverte?.prof_actuel}
          nomClasse={classeOuverte?.nom}
          permissionMicroInitiale={permissionMicroInitiale}
          onQuitter={() => setSalleActive(null)}
        />
      </div>
    );
  }

  // L'écran « Rejoindre » est volontairement indépendant de la liste des classes :
  // il sert uniquement à saisir un code ou à scanner un QR d'invitation.
  if (formulaireOuvert === "rejoindre") {
    return (
      <div className="fil-actu classe-rejoindre-page">
        <button
          type="button"
          className="classe-rejoindre-retour"
          onClick={() => { setFormulaireOuvert(null); setCodeInvitationSaisi(""); setErreurScanner(""); }}
        >
          <i className="fa-solid fa-arrow-left" /> Retour aux classes
        </button>

        <section className="carte-post classe-rejoindre-card" aria-labelledby="titre-rejoindre-classe">
          <div className="classe-rejoindre-entete">
            <span className="classe-rejoindre-icone"><i className="fa-solid fa-user-plus" /></span>
            <div>
              <h2 id="titre-rejoindre-classe">Rejoindre une classe</h2>
              <p>Utilise un code d'invitation ou scanne le QR code fourni par le créateur.</p>
            </div>
          </div>

          <form
            className="classe-code-form"
            onSubmit={(event) => {
              event.preventDefault();
              const codeConfirme = extraireCode(String(codeInvitationSaisi || "").trim());
              const apercuCourant = etatApercuClasse === "ready"
                && apercuClasse?.code_invitation === codeConfirme
                && !apercuClasse?.deja_membre
                && apercuClasse?.peut_rejoindre !== false;
              if (!scannerEnCours && apercuCourant) rejoindreAvecCode(codeConfirme);
            }}
          >
            <label htmlFor="grind-code-invitation">Code d'invitation</label>
            <div className="classe-code-ligne">
              <input
                id="grind-code-invitation"
                type="text"
                value={codeInvitationSaisi}
                onChange={(event) => { setCodeInvitationSaisi(event.target.value); if (erreurScanner) setErreurScanner(""); }}
                placeholder="Saisir le code ou coller le lien"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                autoComplete="off"
                maxLength={500}
                disabled={scannerEnCours}
                aria-describedby="aide-code-invitation"
              />
              <button type="submit" disabled={scannerEnCours || etatApercuClasse !== "ready" || apercuClasse?.code_invitation !== extraireCode(String(codeInvitationSaisi || "").trim()) || !!apercuClasse?.deja_membre || apercuClasse?.peut_rejoindre === false}>
                {scannerEnCours || etatApercuClasse === "loading" ? <i className="fa-solid fa-circle-notch fa-spin" /> : <i className="fa-solid fa-arrow-right" />}
                <span>{etatApercuClasse === "loading" ? "Vérification…" : apercuClasse?.deja_membre ? "Déjà membre" : apercuClasse?.peut_rejoindre === false ? "Classe complète" : scannerEnCours ? "Validation…" : "Rejoindre"}</span>
              </button>
            </div>
            <small id="aide-code-invitation">Tu peux saisir le code seul ou coller le lien d'invitation GRIND.</small>
            {etatApercuClasse === "loading" && <div className="info" role="status"><i className="fa-solid fa-circle-notch fa-spin" /> Vérification de l'invitation…</div>}
            {apercuClasse && apercuClasse.code_invitation === extraireCode(String(codeInvitationSaisi || "").trim()) && <div className="info" role="status">
              <span>Classe : <strong>{apercuClasse.nom}</strong> · Créateur : <strong>{apercuClasse.createur}</strong></span>
              {apercuClasse.deja_membre && <span><i className="fa-solid fa-circle-check" /> Tu es déjà membre de cette classe.</span>}
              {!apercuClasse.deja_membre && apercuClasse.peut_rejoindre === false && <span><i className="fa-solid fa-circle-exclamation" /> Cette classe a atteint sa limite de 200 membres.</span>}
            </div>}
            {etatApercuClasse === "error" && erreurApercuClasse && <div className="erreur classe-rejoindre-erreur" role="alert">{erreurApercuClasse}</div>}
          </form>

          <div className="classe-rejoindre-separateur"><span>OU</span></div>

          <button type="button" className="classe-scanner-button" onClick={gererAdhesion} disabled={scannerEnCours}>
            {scannerEnCours ? <i className="fa-solid fa-circle-notch fa-spin" /> : <i className="fa-solid fa-qrcode" />}
            <span>{scannerEnCours ? "Ouverture du scanner…" : "Scanner un QR code"}</span>
          </button>

          {erreurScanner && <div className="erreur classe-rejoindre-erreur" role="alert">{erreurScanner}</div>}
        </section>
        {scannerOuvert && (
          <GrindScannerQR
            onFermer={() => setScannerOuvert(false)}
            onDetected={(valeur) => {
              setScannerOuvert(false);
              void rejoindreAvecCode(valeur);
            }}
          />
        )}
      </div>
    );
  }

  return (
    <div className="fil-actu">
      {infoProfesseurVisible && (
        <section className="carte-post grind-professeur-intro" role="status">
          <button type="button" className="bouton-retour" onClick={() => {
            setInfoProfesseurVisible(false);
            try { localStorage.setItem(`grind_professeur_intro_4_${monUsername}`, "1"); } catch {}
          }} aria-label="Fermer"><i className="fa-solid fa-xmark" /></button>
          <strong>Nouveau : les professeurs dans les classes</strong>
          <p>Les invitations de professeur ou de membre se consultent et s’acceptent ici.</p>
        </section>
      )}
      <InvitationsRecues sessionToken={sessionToken} onChange={() => charger({ silencieux: true })} />

      <form className="discussion-rejoindre-form carte-post" onSubmit={gererAdhesionDiscussion}>
        <div className="discussion-rejoindre-intro">
          <span className="discussion-rejoindre-icone"><i className="fa-solid fa-comments" /></span>
          <span><strong>Rejoindre une discussion</strong><small>Entre le code du groupe. Tu peux discuter même si la classe réelle est complète.</small></span>
        </div>
        <div className="discussion-rejoindre-ligne">
          <input value={codeDiscussion} onChange={(event) => setCodeDiscussion(event.target.value)} placeholder="Code ou lien d'invitation du groupe" aria-label="Code ou lien d'invitation du groupe" />
          <button type="submit" disabled={adhesionDiscussion || !codeDiscussion.trim()}>{adhesionDiscussion ? <i className="fa-solid fa-circle-notch fa-spin" /> : <><i className="fa-solid fa-arrow-right-to-bracket" /> Rejoindre</>}</button>
        </div>
        {erreurDiscussion && <div className="erreur" role="alert">{erreurDiscussion}</div>}
      </form>

      <div className="choix-categorie" style={{ marginBottom: 16 }}>
        <button
          className={formulaireOuvert === "creer" ? "chip chip-actif" : "chip"}
          onClick={() => {
            if (!estGrindEnLigne()) { window.dispatchEvent(new CustomEvent("grind-toast", { detail: "Connexion requise pour créer une classe." })); return; }
            setFormulaireOuvert(formulaireOuvert === "creer" ? null : "creer");
          }}
          type="button"
        >
          <i className="fa-solid fa-plus"></i> Créer une classe
        </button>
        <button
          className={formulaireOuvert === "rejoindre" ? "chip chip-actif" : "chip"}
          onClick={() => {
            if (!estGrindEnLigne()) { window.dispatchEvent(new CustomEvent("grind-toast", { detail: "Connexion requise pour rejoindre une classe." })); return; }
            setFormulaireOuvert(formulaireOuvert === "rejoindre" ? null : "rejoindre"); setErreurScanner("");
          }}
          type="button"
        >
          <i className="fa-solid fa-right-to-bracket"></i> Rejoindre
        </button>
      </div>

      {formulaireOuvert === "creer" && (
        <FormulaireClasse
          sessionToken={sessionToken}
          onCree={() => {
            setFormulaireOuvert(null);
            charger();
          }}
        />
      )}

      {chargement ? (
        <div className="info"><i className="fa-solid fa-spinner fa-spin"></i> Chargement des classes...</div>
      ) : erreurChargement && classes.length === 0 ? (
        <div className="carte-post etat-erreur-reseau" role="alert">
          <p>{erreurChargement}</p>
          <button type="button" onClick={charger}>Réessayer</button>
        </div>
      ) : classes.length === 0 ? (
        <EtatVide texte={!estGrindEnLigne() ? "Aucune classe n'a encore été enregistrée sur cet appareil" : "Aucune classe pour l'instant"} />
      ) : (
        classes.map((c) => (
          <div key={c.classe_id} className="carte-post carte-classe">
            <div className="entete-post">
              <div className="avatar-mini"><i className="fa-solid fa-chalkboard-user"></i></div>
              <div style={{ flex: 1 }}>
                {classeEnEdition === c.classe_id ? (
                  <div className="edition-nom-classe">
                    <input
                      value={nomEdition}
                      placeholder={c.niveau && c.matiere ? "Complément du nom (facultatif)" : "Nom de la classe"}
                      maxLength={c.niveau && c.matiere ? 30 : 128}
                      onChange={(e) => setNomEdition(e.target.value)}
                      onKeyDown={(e) => e.key === "Enter" && validerRenommage(c.classe_id)}
                      autoFocus
                    />
                    <button type="button" onClick={() => validerRenommage(c.classe_id)}><i className="fa-solid fa-check"></i></button>
                    <button type="button" className="bouton-retour" onClick={() => setClasseEnEdition(null)}><i className="fa-solid fa-xmark"></i></button>
                  </div>
                ) : (
                  <div className="auteur-post">{c.nom}</div>
                )}
                <div className="badge-categorie demonstration">
                  <i className="fa-solid fa-users"></i> {c.nb_membres} {c.nb_membres > 1 ? "membres" : "membre"} dans la classe
                </div>
                <div className="discussion-meta-classe">
                  <i className="fa-solid fa-comments" /> {c.discussion_membres ?? 0} / 200 dans la discussion
                  {c.est_membre_classe === false && <span> · membre du groupe uniquement</span>}
                </div>
              </div>
              {(c.owner_username === monUsername || c.enseignant_assigne_username === monUsername) && (
                <button
                  className="classe-invitation-icon"
                  type="button"
                  onClick={() => setClassePourInvitation(c)}
                  title="Inviter des élèves ou des professeurs"
                  aria-label={`Inviter des personnes dans ${c.nom}`}
                >
                  <i className="fa-solid fa-user-plus" />
                </button>
              )}
              {c.owner_username === monUsername && !!c.code_invitation && <button className="classe-qr-action" type="button" onClick={() => setQrClasse(c)} title="Afficher le QR code de la classe" aria-label={`Afficher le QR code de ${c.nom}`}><i className="fa-solid fa-qrcode" /></button>}
              {c.owner_username === monUsername && (
                <div className="badge-statut statut-ouverte">
                  <i className="fa-solid fa-star"></i> Propriétaire
                </div>
              )}
            </div>

            {c.owner_username === monUsername && classeEnEdition !== c.classe_id && (
              <>
                <button className="action-post" onClick={() => copierLien(c.code_invitation)} type="button">
                  <i className={lienCopie === c.code_invitation ? "fa-solid fa-check" : "fa-solid fa-link"}></i>
                  {lienCopie === c.code_invitation ? "Code copié" : "Copier le code d'invitation"}
                </button>
                <button className="action-post" onClick={() => commencerEdition(c)} type="button">
                  <i className="fa-solid fa-pen"></i> Renommer
                </button>
                <button className="action-post action-danger" onClick={() => gererSuppression(c.classe_id)} type="button">
                  <i className="fa-solid fa-trash"></i> Supprimer la classe
                </button>
              </>
            )}

            <div className="discussion-actions-classe">
              {c.est_membre_discussion !== false ? (
                <button className="discussion-ouvrir-groupe" onClick={() => ouvrirDiscussion(c)} type="button">
                  <i className="fa-solid fa-comments" /> Ouvrir la discussion
                  {Number(c.discussion_messages_non_lus || 0) > 0 && (
                    <span
                      className="discussion-non-lus"
                      title={`${Number(c.discussion_messages_non_lus)} message(s) non lu(s)`}
                      aria-label={`${Number(c.discussion_messages_non_lus)} message(s) non lu(s)`}
                    >
                      {Number(c.discussion_messages_non_lus) > 99 ? "99+" : Number(c.discussion_messages_non_lus)}
                    </span>
                  )}
                </button>
              ) : (
                <div className="info discussion-acces-retire"><i className="fa-solid fa-lock" /> Accès à la discussion retiré. Contacte un administrateur du groupe.</div>
              )}
              {c.est_membre_classe !== false && !c.suspendue && (
                <button className="action-post discussion-ouvrir-classe" onClick={() => ouvrirSalle(c.classe_id)} disabled={ouvertureSalleId !== null} type="button">
                  {ouvertureSalleId === c.classe_id ? <><i className="fa-solid fa-circle-notch fa-spin"></i> Ouverture...</> : <><i className="fa-solid fa-phone"></i> Entrer dans la classe</>}
                </button>
              )}
              {c.suspendue && <div className="info classe-suspendue"><i className="fa-solid fa-circle-pause"></i> Classe suspendue par l'administration de GRIND</div>}
            </div>
          </div>
        ))
      )}
      {qrClasse && (
        <div className="classe-qr-backdrop" role="presentation" onClick={event => { if (event.target === event.currentTarget) setQrClasse(null); }}>
          <section className="classe-qr-modal" role="dialog" aria-modal="true" aria-label={`QR code de ${qrClasse.nom}`}>
            <button type="button" className="classe-qr-close" onClick={() => setQrClasse(null)} aria-label="Fermer"><i className="fa-solid fa-xmark" /></button>
            <strong>{qrClasse.nom}</strong>
            <small>Scanne ce code depuis GRIND pour rejoindre la classe.</small>
            {qrDataUrl ? <img src={qrDataUrl} alt={`QR code d'invitation pour ${qrClasse.nom}`} /> : <span className="grind-spinner" />}
            <span className="classe-qr-security"><i className="fa-solid fa-shield-halved" /> L'accès reste vérifié par GRIND.</span>
          </section>
        </div>
      )}

      {classeASupprimer && (
        <ConfirmModal
          message="Supprimer définitivement cette classe ? Tous ses membres seront retirés."
          onConfirmer={confirmerSuppression}
          onAnnuler={() => setClasseASupprimer(null)}
        />
      )}
    </div>
  );
}
