import { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { listerPosts } from "../api.js";
import "../recherche-fil.css";

const FILTRES = [
  { id: "tout", label: "Tout" },
  { id: "probleme", label: "Problèmes" },
  { id: "demonstration", label: "Démonstrations" },
];

const MOTS_VIDES = new Set([
  "alors", "au", "aux", "avec", "ce", "ces", "dans", "de", "des", "du",
  "elle", "en", "et", "eux", "il", "je", "la", "le", "les", "leur", "lui",
  "ma", "mais", "me", "mes", "moi", "mon", "ne", "nos", "notre", "nous",
  "on", "ou", "par", "pas", "pour", "qu", "que", "qui", "sa", "se", "ses",
  "son", "sur", "ta", "te", "tes", "toi", "ton", "tu", "un", "une", "vos",
  "votre", "vous", "y", "est", "sont", "être", "avoir",
]);

function normaliserRecherche(value) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("fr-FR")
    .replace(/[^\p{L}\p{N}@#]+/gu, " ")
    .trim();
}

function decouperRequete(value) {
  const mots = normaliserRecherche(value)
    .split(/\s+/)
    .map((mot) => mot.replace(/^[@#]/, ""))
    .filter((mot) => mot.length >= 2 && !MOTS_VIDES.has(mot));
  return [...new Set(mots)].slice(0, 10);
}

function distanceUnCaractere(a, b) {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1 || Math.min(a.length, b.length) < 4) return false;

  let i = 0;
  let j = 0;
  let differences = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i += 1;
      j += 1;
      continue;
    }
    differences += 1;
    if (differences > 1) return false;
    if (a.length > b.length) i += 1;
    else if (b.length > a.length) j += 1;
    else {
      i += 1;
      j += 1;
    }
  }
  if (i < a.length || j < b.length) differences += 1;
  return differences <= 1;
}

function construireChamps(post) {
  return [
    { valeur: post.document_title || post.titre || "", poids: 10 },
    { valeur: post.contenu || post.description || "", poids: 7 },
    { valeur: post.auteur_nom || post.auteur || post.auteur_username || post.username || "", poids: 6 },
    { valeur: post.document_name || "", poids: 5 },
    { valeur: post.etablissement_nom || "", poids: 4 },
    { valeur: post.categorie || "", poids: 2 },
  ].map((champ) => {
    const texte = normaliserRecherche(champ.valeur);
    return { ...champ, texte, mots: texte.split(/\s+/).filter(Boolean) };
  });
}

function calculerPertinence(post, termes, phrase) {
  if (!termes.length) return 1;
  const champs = construireChamps(post);
  let score = 0;
  let termesTrouves = 0;

  for (const terme of termes) {
    let meilleurScore = 0;
    for (const champ of champs) {
      if (!champ.texte) continue;
      if (champ.texte === terme) meilleurScore = Math.max(meilleurScore, champ.poids * 2.2);
      else if (champ.texte.startsWith(terme)) meilleurScore = Math.max(meilleurScore, champ.poids * 1.7);
      else if (champ.texte.includes(terme)) meilleurScore = Math.max(meilleurScore, champ.poids * 1.25);
      else if (terme.length >= 5 && champ.mots.some((mot) => distanceUnCaractere(mot, terme))) {
        meilleurScore = Math.max(meilleurScore, champ.poids * 0.55);
      }
    }
    if (meilleurScore > 0) {
      termesTrouves += 1;
      score += meilleurScore;
    }
  }

  if (!termesTrouves) return 0;
  if (termes.length > 1 && termesTrouves / termes.length < 0.5) return 0;

  const phraseNormalisee = normaliserRecherche(phrase);
  if (phraseNormalisee.length >= 3) {
    for (const champ of champs) {
      if (champ.texte.includes(phraseNormalisee)) score += 14;
    }
  }

  const date = Date.parse(post.created_at || "");
  if (Number.isFinite(date)) {
    const ageJours = Math.max(0, (Date.now() - date) / 86400000);
    score += Math.max(0, 3 - ageJours / 10);
  }
  return score;
}

function extraitPublication(post, query) {
  const contenu = String(post.contenu || post.document_title || post.document_name || "Publication sans texte").replace(/\s+/g, " ").trim();
  if (contenu.length <= 190) return contenu;
  const cible = normaliserRecherche(query).split(/\s+/).find((mot) => mot.length >= 3);
  if (!cible) return `${contenu.slice(0, 187)}…`;

  const position = normaliserRecherche(contenu).indexOf(cible);
  if (position < 0) return `${contenu.slice(0, 187)}…`;
  const debut = Math.max(0, Math.min(contenu.length - 170, position - 65));
  return `${debut > 0 ? "…" : ""}${contenu.slice(debut, debut + 170)}${debut + 170 < contenu.length ? "…" : ""}`;
}

function formaterDate(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", year: "numeric" }).format(date);
}

function chercherDansPublications(posts, query, filtre) {
  const termes = decouperRequete(query);
  return (posts || [])
    .filter((post) => filtre === "tout" || post.categorie === filtre)
    .map((post) => ({ post, score: calculerPertinence(post, termes, query) }))
    .filter((item) => !termes.length || item.score > 0)
    .sort((a, b) => {
      if (termes.length && b.score !== a.score) return b.score - a.score;
      return (Date.parse(b.post.created_at || "") || 0) - (Date.parse(a.post.created_at || "") || 0);
    })
    .slice(0, 60);
}

export default function RechercheFil({ sessionToken }) {
  const [ouverte, setOuverte] = useState(false);
  const [requete, setRequete] = useState("");
  const [filtre, setFiltre] = useState("tout");
  const [publications, setPublications] = useState([]);
  const [chargement, setChargement] = useState(false);
  const [erreur, setErreur] = useState("");
  const [actualisation, setActualisation] = useState(0);


  const fermer = useCallback(() => setOuverte(false), []);
  const ouvrir = useCallback(() => {
    setRequete("");
    setFiltre("tout");
    setOuverte(true);
  }, []);

  useEffect(() => {
    if (!ouverte) return undefined;
    let actif = true;

    async function chargerPublications() {
      setChargement(true);
      setErreur("");
      try {
        if (!sessionToken) throw new Error("Reconnecte-toi à GRIND pour rechercher dans les publications.");
        const resultat = await listerPosts(null, sessionToken);
        if (!Array.isArray(resultat?.posts)) {
          throw new Error(typeof resultat?.detail === "string"
            ? resultat.detail
            : "Le serveur n'a pas renvoyé la liste des publications.");
        }
        if (actif) setPublications(resultat.posts);
      } catch (cause) {
        if (actif && cause?.name !== "AbortError") {
          setErreur(cause?.message || "La recherche est momentanément indisponible.");
        }
      } finally {
        if (actif) setChargement(false);
      }
    }

    void chargerPublications();
    return () => {
      actif = false;
    };
  }, [ouverte, actualisation, sessionToken]);

  useEffect(() => {
    if (!ouverte) return undefined;
    const clavier = (event) => {
      if (event.key === "Escape") fermer();
    };
    window.addEventListener("keydown", clavier);
    return () => window.removeEventListener("keydown", clavier);
  }, [ouverte, fermer]);

  useEffect(() => {
    const raccourci = (event) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        ouvrir();
      }
    };
    window.addEventListener("keydown", raccourci);
    return () => window.removeEventListener("keydown", raccourci);
  }, [ouvrir]);

  const resultats = useMemo(
    () => chercherDansPublications(publications, requete, filtre),
    [publications, requete, filtre]
  );

  const choisirPublication = (post) => {
    const postId = Number(post?.id);
    if (!Number.isInteger(postId) || postId <= 0) return;
    fermer();
    window.dispatchEvent(new CustomEvent("grind-navigate-post", {
      detail: { post_id: postId },
    }));
  };

  const bouton = (
    <button
      type="button"
      className="grind-search-trigger"
      onClick={ouvrir}
      aria-label="Rechercher une publication"
      title="Rechercher dans les publications (Ctrl+K)"
    >
      <i className="fa-solid fa-magnifying-glass" aria-hidden="true" />
    </button>
  );

  const dialogue = ouverte && createPortal(
    <div className="grind-search-backdrop" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget) fermer();
    }}>
      <section className="grind-search-dialog" role="dialog" aria-modal="true" aria-labelledby="grind-search-title">
        <header className="grind-search-header">
          <div>
            <span className="grind-search-eyebrow">FIL D'ACTUALITÉ</span>
            <h2 id="grind-search-title">Rechercher une publication</h2>
            <p>Texte, auteur, établissement ou document</p>
          </div>
          <button type="button" className="grind-search-close" onClick={fermer} aria-label="Fermer la recherche">
            <i className="fa-solid fa-xmark" aria-hidden="true" />
          </button>
        </header>

        <div className="grind-search-input-wrap">
          <i className="fa-solid fa-magnifying-glass" aria-hidden="true" />
          <input
            autoFocus
            type="search"
            value={requete}
            onChange={(event) => setRequete(event.target.value)}
            placeholder="Ex. : exercice de mathématiques, @auteur…"
            aria-label="Mots à rechercher dans les publications"
            maxLength={120}
          />
          {requete && <button type="button" onClick={() => setRequete("")} aria-label="Effacer la recherche"><i className="fa-solid fa-circle-xmark" /></button>}
        </div>

        <div className="grind-search-filters" role="group" aria-label="Filtrer les publications">
          {FILTRES.map((item) => (
            <button key={item.id} type="button" className={filtre === item.id ? "is-active" : ""} onClick={() => setFiltre(item.id)}>
              {item.label}
            </button>
          ))}
          <button type="button" className="grind-search-refresh" onClick={() => setActualisation((value) => value + 1)} disabled={chargement} title="Actualiser les résultats" aria-label="Actualiser les résultats">
            <i className={`fa-solid fa-rotate ${chargement ? "is-spinning" : ""}`} />
          </button>
        </div>

        <div className="grind-search-results" aria-live="polite">
          {chargement && <div className="grind-search-state"><span className="grind-search-loader" />Recherche des publications…</div>}
          {!chargement && erreur && <div className="grind-search-state is-error"><i className="fa-solid fa-triangle-exclamation" />{erreur}</div>}
          {!chargement && !erreur && resultats.length === 0 && (
            <div className="grind-search-state">
              <i className="fa-regular fa-folder-open" />
              {requete.trim() ? "Aucune publication ne correspond à cette recherche." : "Aucune publication disponible dans ce filtre."}
            </div>
          )}
          {resultats.map(({ post }) => {
            const auteur = post.auteur_nom || post.auteur || post.auteur_username || post.username || "Membre GRIND";
            const categorie = post.categorie === "probleme" ? "Problème" : "Démonstration";
            const titre = post.document_title || post.titre || "";
            return (
              <button key={post.id} type="button" className="grind-search-result" onClick={() => choisirPublication(post)}>
                <span className={`grind-search-result-type ${post.categorie === "probleme" ? "is-problem" : "is-demo"}`}>{categorie}</span>
                <span className="grind-search-result-heading">
                  <strong>{titre || auteur}</strong>
                  <time>{formaterDate(post.created_at)}</time>
                </span>
                <span className="grind-search-result-excerpt">{extraitPublication(post, requete)}</span>
                <span className="grind-search-result-meta">
                  <span><i className="fa-regular fa-user" />{auteur.startsWith("@") ? auteur : `@${auteur}`}</span>
                  {post.etablissement_nom && <span><i className="fa-regular fa-building" />{post.etablissement_nom}</span>}
                  <i className="fa-solid fa-arrow-up-right-from-square grind-search-result-open" aria-hidden="true" />
                </span>
              </button>
            );
          })}
        </div>
        <footer className="grind-search-footer">
          <span>{resultats.length} résultat{resultats.length > 1 ? "s" : ""}</span>
          <span><kbd>Esc</kbd> pour fermer</span>
        </footer>
      </section>
    </div>,
    document.body
  );

  return <>{bouton}{dialogue}</>;
}
