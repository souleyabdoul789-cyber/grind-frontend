import useAvatarConfig from "./useAvatarConfig.js";
import AvatarPersonnage from "./AvatarPersonnage.jsx";

export default function AvatarIcone({ username, taille = 28, config = null, onClic }) {
  const cfg = useAvatarConfig(username, config);
  return (
    <button
      type="button"
      className="avatar-icone"
      style={{ width: taille, height: taille }}
      onClick={() => onClic && onClic(username)}
      aria-label={`Voir le profil de ${username}`}
    >
      <AvatarPersonnage config={cfg} taille={taille} vue="tete" />
    </button>
  );
}
