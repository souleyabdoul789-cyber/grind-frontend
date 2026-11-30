import { useEffect, useRef, useState } from "react";
import { App as CapacitorApp } from "@capacitor/app";
import {
  updaterAndroidDisponible,
  lireInfosAndroidInstallees,
  verifierApkEnCache,
  telechargerApkGrind,
  installerApkGrind,
  supprimerApkGrindEnCache,
  ecouterProgressionMiseAJour,
} from "../grindUpdater.js";

const MANIFESTE_URL = "https://raw.githubusercontent.com/souleyabdoul789-cyber/grind-frontend/main/public/grind-update.json";
const CLE_APK_EN_ATTENTE = "grind_update_pending_v1";
// La clé est conservée pour migrer les anciennes installations qui stockaient seulement le SHA.
const CLE_MAJ_IGNOREE = "grind_update_dismissed_sha256";
const DELAI_REPORT_MAJ = 24 * 60 * 60 * 1000;
const DELAI_VERIFICATION = 15000;
const MAX_APK_BYTES = 200 * 1024 * 1024;

function comparerVersions(a, b) {
  const parse = (value) => {
    if (typeof value !== "string" || !/^\d+\.\d+\.\d+$/.test(value)) return null;
    return value.split(".").map(Number);
  };
  const gauche = parse(a);
  const droite = parse(b);
  if (!gauche || !droite) return null;
  for (let i = 0; i < 3; i += 1) {
    if (gauche[i] > droite[i]) return 1;
    if (gauche[i] < droite[i]) return -1;
  }
  return 0;
}

function validerManifeste(data) {
  if (!data || typeof data !== "object" || Array.isArray(data) || data.platform !== "android") {
    throw new Error("Le catalogue de mise à jour Android est invalide.");
  }
  if (data.packageName !== "com.gsociety.grind") {
    throw new Error("Le catalogue ne correspond pas au package Android de GRIND.");
  }
  if (comparerVersions(data.version, "0.0.0") === null) {
    throw new Error("La version publiée dans le catalogue est invalide.");
  }
  if (!Number.isSafeInteger(Number(data.versionCode)) || Number(data.versionCode) <= 0) {
    throw new Error("Le code de version Android publié est invalide.");
  }
  if (typeof data.sha256 !== "string" || !/^[a-f0-9]{64}$/i.test(data.sha256)) {
    throw new Error("L'empreinte SHA-256 de l'APK n'est pas encore publiée.");
  }
  const url = new URL(data.downloadUrl || "");
  const cheminAutorise = "/souleyabdoul789-cyber/grind-frontend/releases/latest/download/GRIND.apk";
  if (url.protocol !== "https:" || url.hostname !== "github.com" || url.pathname !== cheminAutorise) {
    throw new Error("L'adresse de téléchargement de GRIND n'est pas autorisée.");
  }
  const taille = Number(data.sizeBytes || 0);
  if (!Number.isSafeInteger(taille) || taille <= 0 || taille > MAX_APK_BYTES) {
    throw new Error("La taille de l'APK publiée est invalide.");
  }
  return {
    platform: "android",
    packageName: data.packageName,
    version: data.version,
    versionCode: Number(data.versionCode),
    downloadUrl: url.href,
    sha256: data.sha256.toLowerCase(),
    sizeBytes: taille,
    releaseTag: String(data.releaseTag || ""),
    releaseNotes: Array.isArray(data.releaseNotes)
      ? data.releaseNotes.filter((note) => typeof note === "string").slice(0, 8)
      : [],
  };
}

function lireMiseAJourEnAttente() {
  try {
    const value = JSON.parse(localStorage.getItem(CLE_APK_EN_ATTENTE) || "null");
    if (!value || !/^[a-f0-9]{64}$/i.test(String(value.sha256 || ""))) return null;
    return value;
  } catch {
    return null;
  }
}

function lireReportMiseAJour(sha256) {
  try {
    const brut = localStorage.getItem(CLE_MAJ_IGNOREE);
    if (!brut) return null;

    let valeur;
    try {
      valeur = JSON.parse(brut);
    } catch {
      // Compatibilité avec l'ancienne préférence qui mémorisait uniquement le SHA.
      if (brut.toLowerCase() !== sha256.toLowerCase()) return null;
      valeur = { sha256: brut.toLowerCase(), jusqua: Date.now() + DELAI_REPORT_MAJ };
      localStorage.setItem(CLE_MAJ_IGNOREE, JSON.stringify(valeur));
    }

    if (!valeur || String(valeur.sha256 || "").toLowerCase() !== sha256.toLowerCase()) return null;
    const jusqua = Number(valeur.jusqua);
    if (!Number.isFinite(jusqua)) {
      localStorage.removeItem(CLE_MAJ_IGNOREE);
      return null;
    }
    if (jusqua <= Date.now()) {
      localStorage.removeItem(CLE_MAJ_IGNOREE);
      return null;
    }
    return { sha256: sha256.toLowerCase(), jusqua };
  } catch {
    return null;
  }
}

function enregistrerReportMiseAJour(sha256) {
  const jusqua = Date.now() + DELAI_REPORT_MAJ;
  localStorage.setItem(CLE_MAJ_IGNOREE, JSON.stringify({ sha256: sha256.toLowerCase(), jusqua }));
  return jusqua;
}

function formaterTaille(octets) {
  const taille = Number(octets || 0);
  if (!taille) return "";
  return `${(taille / (1024 * 1024)).toFixed(1)} Mo`;
}

export default function MiseAJourGrind() {
  const estAndroid = updaterAndroidDisponible();
  const [manifeste, setManifeste] = useState(null);
  const [dialogueOuvert, setDialogueOuvert] = useState(false);
  const [telechargementEnCours, setTelechargementEnCours] = useState(false);
  const [apkEnCache, setApkEnCache] = useState(false);
  const [progression, setProgression] = useState(0);
  const [message, setMessage] = useState("");
  const [erreur, setErreur] = useState(false);
  const [versionInstallee, setVersionInstallee] = useState("");
  const verificationRef = useRef(false);
  const requestIdRef = useRef("");
  const manifesteRef = useRef(null);
  const installeurOccupeRef = useRef(false);
  const rappelRef = useRef(null);

  function signaler(texte, estErreur = false) {
    setMessage(texte);
    setErreur(estErreur);
    window.dispatchEvent(new CustomEvent("grind-update-status", {
      detail: { message: texte, error: estErreur },
    }));
  }

  function annulerRappel() {
    if (rappelRef.current !== null) {
      window.clearTimeout(rappelRef.current);
      rappelRef.current = null;
    }
  }

  function programmerRappel(jusqua) {
    annulerRappel();
    const restant = Math.max(0, Number(jusqua) - Date.now());
    if (!Number.isFinite(restant)) return;
    rappelRef.current = window.setTimeout(() => {
      rappelRef.current = null;
      if (verificationRef.current) {
        programmerRappel(Date.now() + 5000);
        return;
      }
      void verifierMiseAJour(false);
    }, Math.min(restant, 2147480000));
  }

  async function restaurerTelechargement(infoInstallee) {
    const attente = lireMiseAJourEnAttente();
    if (!attente) {
      setApkEnCache(false);
      return null;
    }

    if (String(infoInstallee?.sha256 || "").toLowerCase() === String(attente.sha256).toLowerCase()) {
      await supprimerApkGrindEnCache().catch(() => {});
      localStorage.removeItem(CLE_APK_EN_ATTENTE);
      localStorage.removeItem(CLE_MAJ_IGNOREE);
      annulerRappel();
      setApkEnCache(false);
      setProgression(0);
      signaler(`GRIND ${attente.version || ""} est installé. Le fichier temporaire a été supprimé.`);
      return null;
    }

    const present = await verifierApkEnCache(attente.sha256).catch(() => false);
    if (!present) {
      localStorage.removeItem(CLE_APK_EN_ATTENTE);
      setApkEnCache(false);
      setProgression(0);
      return null;
    }

    const ancienManifeste = attente.manifeste && typeof attente.manifeste === "object"
      ? attente.manifeste
      : attente;
    setManifeste(ancienManifeste);
    manifesteRef.current = ancienManifeste;
    setApkEnCache(true);
    setProgression(100);
    return ancienManifeste;
  }

  async function verifierMiseAJour(force = false) {
    if (!estAndroid || verificationRef.current) return;
    verificationRef.current = true;

    try {
      const infoInstallee = await lireInfosAndroidInstallees();
      if (!infoInstallee?.version || !infoInstallee?.sha256) {
        throw new Error("GRIND n'a pas pu lire l'identité de l'APK installé.");
      }
      setVersionInstallee(infoInstallee.version);
      const attente = await restaurerTelechargement(infoInstallee);

      // La présence du réseau est nécessaire au catalogue distant, pas à la
      // reprise de l'installation d'un APK déjà vérifié et conservé localement.
      if (navigator.onLine === false) {
        if (attente) signaler(`GRIND ${attente.version || ""} est prêt. La reprise de l'installation fonctionne hors ligne.`);
        return;
      }

      const controleur = new AbortController();
      const delai = window.setTimeout(() => controleur.abort(), DELAI_VERIFICATION);
      let reponse;
      try {
        reponse = await fetch(`${MANIFESTE_URL}?t=${Date.now()}`, {
          method: "GET",
          cache: "no-store",
          headers: { Accept: "application/json" },
          signal: controleur.signal,
        });
      } finally {
        window.clearTimeout(delai);
      }
      if (!reponse.ok) throw new Error(`Le catalogue de mise à jour répond HTTP ${reponse.status}.`);
      const nouveauManifeste = validerManifeste(await reponse.json());
      const comparaison = comparerVersions(nouveauManifeste.version, infoInstallee.version);

      if (comparaison !== null && comparaison < 0) {
        signaler("Le catalogue est plus ancien que cette installation. Aucune mise à jour ne sera proposée.");
        setDialogueOuvert(false);
        return;
      }
      if (nouveauManifeste.versionCode < Number(infoInstallee.versionCode || 0)) {
        throw new Error("Le code de version de l'APK publié est inférieur à celui installé.");
      }

      if (nouveauManifeste.sha256 === String(infoInstallee.sha256).toLowerCase()) {
        if (attente?.sha256 === nouveauManifeste.sha256) {
          await supprimerApkGrindEnCache().catch(() => {});
          localStorage.removeItem(CLE_APK_EN_ATTENTE);
          setApkEnCache(false);
        }
        localStorage.removeItem(CLE_MAJ_IGNOREE);
        annulerRappel();
        setManifeste(nouveauManifeste);
        manifesteRef.current = nouveauManifeste;
        setDialogueOuvert(false);
        signaler(`GRIND est à jour (version ${infoInstallee.version}).`);
        return;
      }

      const ancienneAttente = lireMiseAJourEnAttente();
      if (ancienneAttente && ancienneAttente.sha256 !== nouveauManifeste.sha256) {
        await supprimerApkGrindEnCache().catch(() => {});
        localStorage.removeItem(CLE_APK_EN_ATTENTE);
        setApkEnCache(false);
        setProgression(0);
      }

      setManifeste(nouveauManifeste);
      manifesteRef.current = nouveauManifeste;

      const fichierDejaPret = await verifierApkEnCache(nouveauManifeste.sha256).catch(() => false);
      if (fichierDejaPret) {
        const entree = {
          ...nouveauManifeste,
          manifeste: nouveauManifeste,
        };
        localStorage.setItem(CLE_APK_EN_ATTENTE, JSON.stringify(entree));
        setApkEnCache(true);
        setProgression(100);
        signaler(`GRIND ${nouveauManifeste.version} est téléchargé et prêt à être installé.`);
        return;
      }

      setApkEnCache(false);
      const report = lireReportMiseAJour(nouveauManifeste.sha256);
      if (!force && report) {
        setDialogueOuvert(false);
        setMessage("");
        setErreur(false);
        programmerRappel(report.jusqua);
        return;
      }

      if (force) {
        localStorage.removeItem(CLE_MAJ_IGNOREE);
        annulerRappel();
      }
      signaler(`Une mise à jour de GRIND ${nouveauManifeste.version} est disponible.`);
      setDialogueOuvert(true);
    } catch (error) {
      const texte = error?.name === "AbortError"
        ? "La vérification de GRIND a dépassé le délai autorisé."
        : error?.message || "Impossible de vérifier les mises à jour de GRIND.";
      signaler(texte, true);
    } finally {
      verificationRef.current = false;
    }
  }

  async function ouvrirInstallateur(cible = manifesteRef.current) {
    if (!cible || installeurOccupeRef.current) return;
    installeurOccupeRef.current = true;
    try {
      const resultat = await installerApkGrind(cible.sha256);
      if (resultat?.needsPermission) {
        signaler("Autorise GRIND à installer des applications dans les paramètres Android, puis touche le bouton flottant pour reprendre.");
        return;
      }
      signaler("L'installateur Android est ouvert. Termine la confirmation pour installer la mise à jour.");
    } catch (error) {
      signaler(error?.message || "Impossible d'ouvrir l'installateur Android. Le fichier reste conservé dans GRIND.", true);
    } finally {
      installeurOccupeRef.current = false;
    }
  }

  async function telechargerEtInstaller() {
    const cible = manifesteRef.current;
    if (!cible || telechargementEnCours) return;
    setDialogueOuvert(false);
    annulerRappel();
    localStorage.removeItem(CLE_MAJ_IGNOREE);
    setTelechargementEnCours(true);
    setProgression(0);
    setErreur(false);
    signaler(`Téléchargement de GRIND ${cible.version}…`);

    const requestId = `grind-update-${Date.now()}`;
    requestIdRef.current = requestId;

    try {
      const dejaPresent = await verifierApkEnCache(cible.sha256).catch(() => false);
      if (!dejaPresent) {
        await telechargerApkGrind({
          url: cible.downloadUrl,
          sha256: cible.sha256,
          sizeBytes: cible.sizeBytes,
          requestId,
        });
      }
      setProgression(100);
      const attente = { ...cible, manifeste: cible };
      localStorage.setItem(CLE_APK_EN_ATTENTE, JSON.stringify(attente));
      setApkEnCache(true);
      signaler(`GRIND ${cible.version} est téléchargé et vérifié. Ouverture de l'installateur…`);
      await ouvrirInstallateur(cible);
    } catch (error) {
      setApkEnCache(false);
      signaler(error?.message || "Le téléchargement de GRIND a échoué. Réessaie lorsque la connexion est stable.", true);
    } finally {
      setTelechargementEnCours(false);
      requestIdRef.current = "";
    }
  }

  function reporterMiseAJour() {
    if (!manifesteRef.current?.sha256) return;
    const jusqua = enregistrerReportMiseAJour(manifesteRef.current.sha256);
    setDialogueOuvert(false);
    setMessage("");
    setErreur(false);
    programmerRappel(jusqua);
  }

  useEffect(() => {
    if (!estAndroid) return undefined;
    let actif = true;
    let handleProgression = null;
    let handleEtatApp = null;

    ecouterProgressionMiseAJour((event) => {
      if (!actif || event?.requestId !== requestIdRef.current) return;
      const valeur = Number(event.percent);
      if (Number.isFinite(valeur) && valeur >= 0) setProgression(Math.max(0, Math.min(100, valeur)));
    }).then((handle) => {
      if (!actif) handle.remove().catch(() => {});
      else handleProgression = handle;
    }).catch(() => {});

    const lancerVerificationManuelle = () => { void verifierMiseAJour(true); };
    const reprendre = () => {
      if (document.visibilityState === "visible") void verifierMiseAJour(false);
    };
    window.addEventListener("grind-check-updates", lancerVerificationManuelle);
    window.addEventListener("online", reprendre);
    document.addEventListener("visibilitychange", reprendre);

    CapacitorApp.addListener("appStateChange", (event) => {
      if (event.isActive) void verifierMiseAJour(false);
    }).then((handle) => {
      if (!actif) handle.remove().catch(() => {});
      else handleEtatApp = handle;
    }).catch(() => {});

    const initial = window.setTimeout(() => { void verifierMiseAJour(false); }, 1200);
    const intervalle = window.setInterval(() => {
      if (document.visibilityState === "visible") void verifierMiseAJour(false);
    }, 6 * 60 * 60 * 1000);

    return () => {
      actif = false;
      window.clearTimeout(initial);
      window.clearInterval(intervalle);
      annulerRappel();
      window.removeEventListener("grind-check-updates", lancerVerificationManuelle);
      window.removeEventListener("online", reprendre);
      document.removeEventListener("visibilitychange", reprendre);
      handleProgression?.remove().catch(() => {});
      handleEtatApp?.remove().catch(() => {});
    };
  }, [estAndroid]);

  if (!estAndroid) return null;

  const progressStyle = {
    strokeDasharray: 100,
    strokeDashoffset: 100 - Math.max(0, Math.min(100, progression)),
  };

  return (
    <>
      {dialogueOuvert && manifeste && (
        <div className="grind-maj-voile" role="presentation">
          <section className="grind-maj-dialogue" role="dialog" aria-modal="true" aria-labelledby="grind-maj-titre">
            <div className="grind-maj-dialogue-icone" aria-hidden="true">
              <i className="fa-solid fa-brain" />
            </div>
            <p className="grind-maj-surtitre">MISE À JOUR GRIND</p>
            <h2 id="grind-maj-titre">GRIND {manifeste.version}</h2>
            <p className="grind-maj-description">
              Nouvelle version disponible · {formaterTaille(manifeste.sizeBytes)}
            </p>
            <div className="grind-maj-actions">
              <button type="button" className="grind-maj-plus-tard" onClick={reporterMiseAJour}>
                Plus tard
              </button>
              <button type="button" className="grind-maj-confirmer" onClick={telechargerEtInstaller} disabled={telechargementEnCours}>
                <i className="fa-solid fa-download" aria-hidden="true" />
                Mettre à jour
              </button>
            </div>
          </section>
        </div>
      )}

      {(telechargementEnCours || apkEnCache) && (
        <button
          type="button"
          className={`grind-maj-flottant ${telechargementEnCours ? "en-cours" : "pret"}`}
          onClick={() => {
            if (!telechargementEnCours && apkEnCache) void ouvrirInstallateur();
          }}
          disabled={telechargementEnCours}
          aria-label={telechargementEnCours ? `Téléchargement GRIND ${progression}%` : "Installer la mise à jour GRIND"}
          title={telechargementEnCours ? `Téléchargement ${progression}%` : "Reprendre l'installation de GRIND"}
        >
          <svg viewBox="0 0 40 40" className="grind-maj-anneau" aria-hidden="true">
            <circle className="grind-maj-anneau-fond" cx="20" cy="20" r="16" />
            <circle className="grind-maj-anneau-progression" cx="20" cy="20" r="16" style={progressStyle} />
          </svg>
          <span className="grind-maj-flottant-icone">
            <i className={`fa-solid ${telechargementEnCours ? "fa-arrow-down" : "fa-download"}`} aria-hidden="true" />
          </span>
        </button>
      )}

      {!!message && (
        <div className={`grind-maj-message ${erreur ? "erreur" : ""}`} role="status">
          {message}
          <button type="button" onClick={() => setMessage("")} aria-label="Fermer le message">
            <i className="fa-solid fa-xmark" aria-hidden="true" />
          </button>
        </div>
      )}
      <span className="grind-maj-version-cachee" aria-hidden="true">{versionInstallee}</span>
    </>
  );
}
