import { useState, useEffect, useRef } from "react";

/**
 * MenuTroisPoints — le menu « ⋮ » : une petite liste d'actions qui s'ouvre au clic.
 * Se ferme en touchant ailleurs ou avec Échap. Aucun composant natif du navigateur.
 *
 * actions   : [{ cle, icone, label, onClick, danger? }]
 * direction : "bas" ou "haut"
 * compact   : conserve les icônes seules, tout en gardant les libellés accessibles.
 */
export default function MenuTroisPoints({ actions, direction = "bas", libelle = "Plus d'options", compact = false }) {
  const [ouvert, setOuvert] = useState(false);
  const racine = useRef(null);

  useEffect(() => {
    if (!ouvert) return undefined;
    const fermerSiDehors = (e) => {
      if (racine.current && !racine.current.contains(e.target)) setOuvert(false);
    };
    const fermerAuClavier = (e) => {
      if (e.key === "Escape") setOuvert(false);
    };
    document.addEventListener("mousedown", fermerSiDehors);
    document.addEventListener("touchstart", fermerSiDehors);
    document.addEventListener("keydown", fermerAuClavier);
    return () => {
      document.removeEventListener("mousedown", fermerSiDehors);
      document.removeEventListener("touchstart", fermerSiDehors);
      document.removeEventListener("keydown", fermerAuClavier);
    };
  }, [ouvert]);

  return (
    <div className="menu-points" ref={racine}>
      <button
        type="button"
        className="menu-points-bouton"
        aria-label={libelle}
        aria-expanded={ouvert}
        aria-haspopup="menu"
        onClick={() => setOuvert((o) => !o)}
      >
        <i className="fa-solid fa-ellipsis-vertical" aria-hidden="true"></i>
      </button>

      {ouvert && (
        <div className={`menu-points-liste menu-points-${direction} ${compact ? "menu-points-compact" : ""}`} role="menu">
          {actions.map((a) => (
            <button
              key={a.cle}
              type="button"
              role="menuitem"
              className={`menu-points-item ${compact ? "menu-points-item-compact" : ""} ${a.danger ? "menu-points-danger" : ""}`}
              aria-label={compact ? a.label : undefined}
              title={a.label}
              onClick={() => {
                setOuvert(false);
                a.onClick();
              }}
            >
              <i className={a.icone} aria-hidden="true"></i>
              {compact ? <span className="grind-visually-hidden">{a.label}</span> : <> {a.label}</>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
