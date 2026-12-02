import { useEffect, useState } from "react";
import { modifierImageClasse, uploaderImageClasse } from "../api.js";

export default function ImageClassePartagee({ sessionToken, classeId, imageUrl, peutModifier, onChange }) {
  const [image, setImage] = useState(imageUrl || "");
  const [pleinEcran, setPleinEcran] = useState(false);
  const [transfert, setTransfert] = useState(false);
  const [erreur, setErreur] = useState("");

  useEffect(() => setImage(imageUrl || ""), [imageUrl]);

  useEffect(() => {
    if (!pleinEcran) return undefined;
    const fermerAvecEchap = (event) => {
      if (event.key === "Escape") setPleinEcran(false);
    };
    window.addEventListener("keydown", fermerAvecEchap);
    return () => window.removeEventListener("keydown", fermerAvecEchap);
  }, [pleinEcran]);

  async function choisirImage(event) {
    const fichier = event.target.files?.[0];
    event.target.value = "";
    if (!fichier) return;
    setErreur(""); setTransfert(true);
    try {
      const resultat = await uploaderImageClasse(sessionToken, fichier);
      const sauvegarde = await modifierImageClasse(sessionToken, classeId, resultat.media_url);
      setImage(sauvegarde.image_url || resultat.media_url);
      onChange?.(sauvegarde);
    } catch (err) {
      setErreur(err.message || "Impossible de modifier l'image de la classe.");
    } finally { setTransfert(false); }
  }

  return (
    <>
      <section className="grind-image-classe" aria-label="Image partagée de la classe">
        <button type="button" className="grind-image-classe-vignette" onClick={() => image && setPleinEcran(true)} disabled={!image} aria-label="Afficher l'image de la classe en plein écran">
          {image ? <img src={image} alt="Image partagée de la classe" /> : <span><i className="fa-regular fa-image" /> Image de la classe</span>}
        </button>
        <div className="grind-image-classe-actions">
          <small>Image de la classe</small>
          {peutModifier && (
            <label className="grind-image-classe-modifier">
              <i className={transfert ? "fa-solid fa-circle-notch fa-spin" : "fa-solid fa-camera"} />
              {transfert ? "Envoi…" : image ? "Modifier" : "Ajouter"}
              <input type="file" accept="image/jpeg,image/png,image/webp" onChange={choisirImage} disabled={transfert} hidden />
            </label>
          )}
        </div>
        {erreur && <small className="erreur" role="alert">{erreur}</small>}
      </section>
      {pleinEcran && image && (
        <div className="grind-image-classe-plein-ecran" role="presentation" onClick={(e) => { if (e.target === e.currentTarget) setPleinEcran(false); }}>
          <button type="button" className="grind-image-classe-fermer" onClick={() => setPleinEcran(false)} aria-label="Fermer l'image"><i className="fa-solid fa-xmark" /></button>
          <img src={image} alt="Image de la classe en plein écran" />
        </div>
      )}
    </>
  );
}
