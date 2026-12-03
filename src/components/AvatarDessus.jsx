import useAvatarConfig from "./useAvatarConfig.js";

const PEAU = "#e8c4a0";
const COULEURS_AURA = { brand: "#c9b6e4", or: "#f5d485" };
const COULEURS_OBJETS = {
  chapeau_bonnet: "#a994c5", chapeau_beret: "#79543b",
  chapeau_fedora: "#79543b", chapeau_paille: "#e2c77e",
  chapeau_couronne: "#e4bd55", chapeau_bandeau: "#b59acb",
  chapeau_casquette: "#7a5a45",
};

/** Vue de dessus/dos : même état versionné que le profil et les publications. */
export default function AvatarDessus({ config, username = null, parle = false }) {
  const etat = useAvatarConfig(username, config);
  const cfg = etat || config || {};
  const genre = (cfg.genre || "genre_neutre").replace("genre_", "");
  const fille = genre === "fille";
  const garcon = genre === "garcon";
  const couleurCheveuxEnregistree = cfg.couleur_cheveux;
  const cheveux = couleurCheveuxEnregistree && !(fille && couleurCheveuxEnregistree.toLowerCase() === "#2a2a35") ? couleurCheveuxEnregistree : (fille ? "#4a2a35" : garcon ? "#1f1f28" : "#2a2a35");
  const peau = cfg.peau || PEAU;
  const extras = cfg.accessoires || {};
  const veste = cfg.vetement === "vetement_veste";
  const demi = garcon ? 31 : fille ? 24 : 28;
  const couleurTorse = ({
    vetement_hoodie_brun: "#8a654c", vetement_hoodie_violet: "#a994c5",
    vetement_cardigan: "#e9dfc9", vetement_veste_jean: "#547a9b",
    vetement_manteau: "#6d5b52", vetement_polo: "#eee7d7",
    vetement_sweat_grind: "#c9b6e4", vetement_chemise: "#dce5e8",
  })[cfg.vetement] || (veste ? "#2a2a35" : "#d4c0d8");
  const couleurMain = cfg.gants === "gants_sport" ? "#c9b6e4"
    : cfg.gants === "gants_blancs" ? "#f4eee2"
    : cfg.gants === "gants_brun" ? "#79543b"
    : cfg.gants === "gants_violet" ? "#b9a2d5"
    : cfg.gants === "gants_mitaines" ? "#9c765b"
    : cfg.gants ? "#5a4a3a" : peau;
  const aura = COULEURS_AURA[cfg.couleur_aura] || COULEURS_AURA.brand;
  const typeCheveux = cfg.cheveux || "cheveux_base";
  const long = ["cheveux_long", "cheveux_tresses_longues"].includes(typeCheveux);
  const mi = !long && (fille || ["cheveux_boucles", "cheveux_tresses", "cheveux_carre"].includes(typeCheveux));
  const bras = (cote) => `M ${cote * (demi - 8)} 19 Q ${cote * (demi - 1)} -7 ${cote * 12} -31`;
  const chapeau = cfg.chapeau;

  return (
    <g className={parle ? "avatar-dessus avatar-dessus-parle" : "avatar-dessus"}>
      {parle && <>
        <circle cx="0" cy="10" r="46" fill={aura} opacity="0.16" />
        <circle className="anneau-parole" cx="0" cy="10" r="42" fill="none" stroke={aura} strokeWidth="3" />
      </>}
      {["sac_dos", "sac_bandouliere"].includes(extras.sac) && <g>
        <rect x="-24" y="20" width="48" height="31" rx="9" fill="#8a654c" stroke="#59483d" strokeWidth="2" />
        {extras.sac === "sac_bandouliere" && <path d="M-20 4 Q0 27 21 47" stroke="#59483d" strokeWidth="5" fill="none" />}
      </g>}

      <ellipse cx="0" cy="24" rx={demi} ry="17" fill={couleurTorse} />
      <ellipse cx="0" cy="19" rx={demi - 7} ry="7" fill="#ffffff" opacity={veste ? 0.06 : 0.22} />
      <path d="M0 12 L0 41" stroke="#000000" strokeWidth="1.4" opacity="0.12" />
      {veste && <path d="M-9 10 Q0 17 9 10" stroke="#4a4a58" strokeWidth="2" fill="none" strokeLinecap="round" />}

      <path d={bras(-1)} stroke={couleurTorse} strokeWidth="11" strokeLinecap="round" fill="none" />
      <path d={bras(1)} stroke={couleurTorse} strokeWidth="11" strokeLinecap="round" fill="none" />
      <circle cx="-11" cy="-32" r="5.6" fill={couleurMain} />
      <circle cx="11" cy="-32" r="5.6" fill={couleurMain} />
      {extras.poignet === "poignet_montre" && <g>
        <path d="M-18 -29 L-18 -22 M18 -29 L18 -22" stroke="#8c765b" strokeWidth="3" />
        <circle cx="-18" cy="-25.5" r="3.2" fill="#e5d4a7" stroke="#5e5144" strokeWidth="1" />
        <circle cx="18" cy="-25.5" r="3.2" fill="#e5d4a7" stroke="#5e5144" strokeWidth="1" />
      </g>}

      <ellipse cx="0" cy="14" rx="8" ry="6" fill={peau} />
      {long && <path d="M-17 -2 Q-23 28 -15 48 Q0 55 15 48 Q23 28 17 -2 Z" fill={cheveux} />}
      {mi && <path d="M-17 -2 Q-21 18 -14 31 Q0 36 14 31 Q21 18 17 -2 Z" fill={cheveux} />}
      {typeCheveux === "cheveux_afro" && <path d="M-23 2 Q-29 -16 -13 -22 Q-5 -31 4 -23 Q20 -28 25 -9 Q31 8 18 15 L-18 15 Z" fill={cheveux} />}
      {typeCheveux === "cheveux_boucles" && <g fill={cheveux}>
        {[-17,-9,0,9,17].map((x,i)=><circle key={i} cx={x} cy={i%2?-12:-16} r="7" />)}
        <circle cx="-20" cy="-3" r="6" /><circle cx="20" cy="-3" r="6" />
      </g>}
      {typeCheveux === "cheveux_tresses" && <g stroke={cheveux} strokeWidth="5" fill="none" strokeLinecap="round">
        <path d="M-15 -4 Q-23 12 -15 30" /><path d="M15 -4 Q23 12 15 30" />
        <path d="M-15 5 l4 4 -4 4 4 4 M15 5 l-4 4 4 4 -4 4" />
      </g>}
      {typeCheveux === "cheveux_tresses_longues" && <g stroke={cheveux} strokeWidth="5" fill="none" strokeLinecap="round">
        <path d="M-15 -3 Q-22 28 -17 53" /><path d="M15 -3 Q22 28 17 53" />
        <path d="M-17 14 l4 4 -4 4 4 4 M17 14 l-4 4 4 4 -4 4" />
      </g>}
      {typeCheveux === "cheveux_carre" && <path d="M-19 -3 Q-22 -22 0 -23 Q22 -22 19 -3 L16 27 Q0 34 -16 27 Z" fill={cheveux} />}
      {typeCheveux === "cheveux_chignon" && <circle cx="0" cy="-21" r="9" fill={cheveux} />}
      {(long || mi) && <path d="M0 6 L0 40" stroke="#ffffff" strokeWidth="1.2" opacity="0.1" />}

      <circle cx="-18" cy="2" r="3.6" fill={peau} />
      <circle cx="18" cy="2" r="3.6" fill={peau} />
      {extras.boucles && <g fill="#d7b45d">
        <circle cx="-20" cy="8" r="3.5" /><circle cx="20" cy="8" r="3.5" />
        {extras.boucles === "boucles_fleurs" && <>
          <circle cx="-20" cy="3" r="2.5" fill="#b79acb" /><circle cx="20" cy="3" r="2.5" fill="#b79acb" />
        </>}
      </g>}
      {cfg.lunettes && <g stroke="#2a2a35" strokeWidth="2.2" strokeLinecap="round" fill="none">
        <path d="M-20 0 L-17 -11 Q0 -19 17 -11 L20 0" />
        {cfg.lunettes === "lunettes_soleil" && <path d="M-19 -4 L-17 -10 M19 -4 L17 -10" strokeWidth="3" />}
      </g>}

      {extras.collier && <g fill="none" stroke={extras.collier === "collier_echarpe_brun" ? "#a87954" : extras.collier === "collier_echarpe_violet" ? "#b39bcf" : "#d8bd74"} strokeWidth={extras.collier.includes("echarpe") ? 7 : 2}>
        <path d="M-12 16 Q0 27 12 16" />
        {extras.collier === "collier_medaille" && <circle cx="0" cy="25" r="3.4" fill="#d8bd74" />}
      </g>}
      {extras.visage_accessoire === "visage_masque_tissu" && <g stroke="#b7a3ca" strokeWidth="2" fill="none">
        <path d="M-17 -1 Q-24 -2 -25 5 M17 -1 Q24 -2 25 5" />
      </g>}

      {chapeau === "chapeau_bonnet" && <circle cx="0" cy="0" r="19" fill={COULEURS_OBJETS[chapeau]} />}
      {chapeau === "chapeau_beret" && <g><ellipse cx="-3" cy="-5" rx="21" ry="14" fill={COULEURS_OBJETS[chapeau]} /><circle cx="-8" cy="-13" r="2" fill="#c7a47a" /></g>}
      {chapeau === "chapeau_fedora" && <g><ellipse cx="0" cy="0" rx="25" ry="10" fill="#8b6d55" /><ellipse cx="0" cy="-2" rx="15" ry="12" fill={COULEURS_OBJETS[chapeau]} /><path d="M-12 -2 Q0 -8 12 -2" stroke="#59483d" strokeWidth="2" fill="none" /></g>}
      {chapeau === "chapeau_paille" && <g><ellipse cx="0" cy="1" rx="30" ry="11" fill={COULEURS_OBJETS[chapeau]} stroke="#c49a54" strokeWidth="1.2" /><ellipse cx="0" cy="-5" rx="15" ry="12" fill="#d9b96b" /><path d="M-20 1 H20 M-13 6 H13" stroke="#c49a54" strokeWidth="1" /></g>}
      {chapeau === "chapeau_couronne" && <path d="M-15 -9 L-11 -24 L0 -15 L11 -24 L15 -9 Z" fill={COULEURS_OBJETS[chapeau]} stroke="#9c782c" strokeWidth="1.5" />}
      {chapeau === "chapeau_bandeau" && <path d="M-18 -7 Q0 -14 18 -7 L18 0 Q0 -6 -18 0 Z" fill={COULEURS_OBJETS[chapeau]} />}
      {chapeau === "chapeau_casquette" && <g><circle cx="0" cy="0" r="16" fill={COULEURS_OBJETS[chapeau]} /><path d="M-12 -8 Q0 -22 12 -8 Q0 -2 -12 -8 Z" fill="#6a4c39" /><path d="M-10 0 Q0 5 10 0" stroke="#5e4332" strokeWidth="1.2" fill="none" /></g>}
      {chapeau === "chapeau_casque_audio" && <g fill="none" stroke="#38333f" strokeWidth="6">
        <path d="M-22 5 Q-23 -25 0 -25 Q23 -25 22 5" /><rect x="-25" y="-1" width="9" height="17" rx="4" fill="#77717e" stroke="none" /><rect x="16" y="-1" width="9" height="17" rx="4" fill="#77717e" stroke="none" />
      </g>}
      {!chapeau && (fille || long) && <g transform="translate(12 -13) rotate(20)">
        <path d="M0 0 L-8 -5 L-8 5 Z" fill="#c9b6e4" /><path d="M0 0 L8 -5 L8 5 Z" fill="#c9b6e4" /><circle r="2.6" fill="#d8bfa6" />
      </g>}
    </g>
  );
}
