import { useId } from "react";

const COULEURS_AURA = {
  brand: ["#d8bfa6", "#c9b6e4"],
  or: ["#f5d485", "#e8b74a"],
};

/**
 * AvatarPersonnage — le modèle validé par ASP (celui d'avant la
 * tentative "façon Duolingo", jugée moins belle). Seul changement
 * par rapport à cette version-là : les bras portent la couleur du
 * VÊTEMENT (manche), plus la couleur de peau — seule la main, au
 * bout, reste en peau (ou en gant si équipé). C'était le bug signalé.
 *
 * Le genre change vraiment la silhouette :
 * - fille   : épaules fines, jupe, cheveux mi-longs/longs avec mèches, cils, petit nœud
 * - garçon  : épaules larges, pantalon, cheveux en pics, sourcils plus marqués
 * - neutre  : entre les deux, cheveux courts arrondis
 */
export default function AvatarPersonnage({ config, parle = false, taille = 140, vue = "complet" }) {
  const enTete = vue === "tete";
  const svgId = useId().replace(/:/g, "");
  const auraId = "auraGlow-" + svgId;
  const tenueId = "vetementDegrade-" + svgId;
  const extras = config?.accessoires || {};
  const [auraA, auraB] = COULEURS_AURA[config?.couleur_aura] || COULEURS_AURA.brand;

  const genre = (config?.genre || "genre_neutre").replace("genre_", "");
  const estFille = genre === "fille";
  const estGarcon = genre === "garcon";

  const couleurCheveuxEnregistree = config?.couleur_cheveux;
  const couleurCheveux = couleurCheveuxEnregistree && !(estFille && couleurCheveuxEnregistree.toLowerCase() === "#2a2a35") ? couleurCheveuxEnregistree : (estFille ? "#4a2a35" : estGarcon ? "#1f1f28" : "#2a2a35");
  const couleurPeau = config?.peau || "#e8c4a0";
  const couleurGants = ({gants_sport:"#c9b6e4",gants_blancs:"#f4eee2",gants_brun:"#79543b",gants_violet:"#b9a2d5",gants_mitaines:"#9c765b"})[config?.gants] || "#5a4a3a";
  const couleurChaussures = ({chaussures_montantes:"#3a2a2f",chaussures_baskets_blanches:"#f4eee2",chaussures_baskets_violettes:"#aa91c9",chaussures_bottes:"#79543b",chaussures_classiques:"#4a3b36",chaussures_running:"#718eaa"})[config?.chaussures] || "#d8bfa6";
  const couleurTenue = ({vetement_hoodie_brun:"#8a654c",vetement_hoodie_violet:"#a994c5",vetement_cardigan:"#e9dfc9",vetement_veste_jean:"#547a9b",vetement_manteau:"#6d5b52",vetement_polo:"#eee7d7",vetement_sweat_grind:"#c9b6e4",vetement_chemise:"#dce5e8"})[config?.vetement] || null;
  const couleurManche = config?.vetement === "vetement_veste" ? "#2a2a35" : (couleurTenue || "url(#" + tenueId + ")");

  const demiTorse = estGarcon ? 44 : estFille ? 34 : 40;
  const decalageBras = demiTorse - 7;
  const basTorse = estFille ? 172 : 200;
  const epaisseurSourcil = estGarcon ? 3.4 : 2.4;
  const intensiteJoues = estFille ? 0.55 : 0.3;

  const typeCheveux = config?.cheveux || "cheveux_base";
  const longueur = ["cheveux_long","cheveux_tresses_longues"].includes(typeCheveux) ? "long" : (estFille || ["cheveux_boucles","cheveux_tresses","cheveux_chignon","cheveux_carre"].includes(typeCheveux)) ? "mi" : "court";
  const aMechesEtNoeud = longueur !== "court" && (estFille || config?.cheveux === "cheveux_long");

  const gaucheX = 80 - demiTorse;
  const droiteX = 80 + demiTorse;

  return (
    <svg
      width={taille}
      height={enTete ? taille : taille * 1.5}
      viewBox={enTete ? "28 24 104 104" : "0 0 160 240"}
      xmlns="http://www.w3.org/2000/svg"
      className={enTete ? undefined : "avatar-respire"}
    >
      <defs>
        <radialGradient id={auraId}>
          <stop offset="0%" stopColor={auraA} stopOpacity="0.55" />
          <stop offset="100%" stopColor={auraB} stopOpacity="0" />
        </radialGradient>
        <linearGradient id={tenueId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#d8bfa6" />
          <stop offset="1" stopColor="#c9b6e4" />
        </linearGradient>
      </defs>

      {parle && <circle cx="80" cy="120" r="90" fill={"url(#" + auraId + ")"}  className="aura-personnage" />}

      {["sac_dos","sac_bandouliere"].includes(extras.sac) && <g><path d="M40 128 Q34 130 37 177 L60 184 L62 139 Z" fill="#8a654c" stroke="#59483d" strokeWidth="2"/><path d="M120 128 Q126 130 123 177 L100 184 L98 139 Z" fill="#8a654c" stroke="#59483d" strokeWidth="2"/>{extras.sac === "sac_bandouliere" && <path d="M44 116 Q80 150 116 184" stroke="#59483d" strokeWidth="6" fill="none"/>}</g>}
      {longueur === "mi" && (
        <path d="M38 74 Q30 30 80 28 Q130 30 122 74 L128 138 Q104 126 80 128 Q56 126 32 138 Z" fill={couleurCheveux} />
      )}
      {longueur === "long" && (
        <path d="M38 74 Q30 30 80 28 Q130 30 122 74 L130 196 Q104 184 80 186 Q56 184 30 196 Z" fill={couleurCheveux} />
      )}

      <rect x="58" y="192" width="18" height="38" rx="6" fill="#2a2a35" />
      <rect x="84" y="192" width="18" height="38" rx="6" fill="#2a2a35" />
      <ellipse cx="67" cy="232" rx="14" ry="7" fill={couleurChaussures} />
      <ellipse cx="93" cy="232" rx="14" ry="7" fill={couleurChaussures} />

      {/* ---- Bras : manche = couleur du vêtement, main = peau/gant ---- */}
      <g className={parle ? "bras-gauche bras-anime" : "bras-gauche"} style={{ transformOrigin: `${80 - decalageBras}px 128px` }}>
        <path d={`M${80 - decalageBras} 128 Q${80 - decalageBras - 20} 145 ${80 - decalageBras - 18} 172`} stroke={couleurManche} strokeWidth="14" strokeLinecap="round" fill="none" />
        <circle cx={80 - decalageBras - 18} cy="174" r="9" fill={config?.gants ? couleurGants : couleurPeau} />
      </g>
      <g className={parle ? "bras-droit bras-anime" : "bras-droit"} style={{ transformOrigin: `${80 + decalageBras}px 128px` }}>
        <path d={`M${80 + decalageBras} 128 Q${80 + decalageBras + 20} 145 ${80 + decalageBras + 18} 172`} stroke={couleurManche} strokeWidth="14" strokeLinecap="round" fill="none" />
        <circle cx={80 + decalageBras + 18} cy="174" r="9" fill={config?.gants ? couleurGants : couleurPeau} />
      </g>

      {/* ---- Buste ---- */}
      <path d={`M${gaucheX} ${basTorse} Q${gaucheX} 122 80 120 Q${droiteX} 122 ${droiteX} ${basTorse} Z`} fill={couleurTenue || "url(#" + tenueId + ")"}  />
      {estFille && (
        <path d={`M${gaucheX} 166 L${gaucheX - 14} 204 L${droiteX + 14} 204 L${droiteX} 166 Z`} fill={couleurTenue || "url(#" + tenueId + ")"}  opacity="0.92" />
      )}
      {config?.vetement === "vetement_veste" && (
        <>
          <path d={`M${gaucheX} ${basTorse} Q${gaucheX} 124 74 122 L72 ${basTorse} Z`} fill="#2a2a35" />
          <path d={`M${droiteX} ${basTorse} Q${droiteX} 124 86 122 L88 ${basTorse} Z`} fill="#2a2a35" />
        </>
      )}
      <path d="M65 124 L80 140 L95 124" stroke="#0a0a0f" strokeWidth="3" fill="none" strokeLinecap="round" />

      <rect x="70" y="104" width="20" height="20" fill={couleurPeau} />
      <ellipse cx="80" cy="78" rx="38" ry="40" fill={couleurPeau} />

      <path d="M42 72 Q38 32 80 30 Q122 32 118 72 Q118 52 80 50 Q42 52 42 72 Z" fill={couleurCheveux} />

      <ellipse cx="63" cy="82" rx="8" ry="11" fill="#1a1a22" className="avatar-oeil" />
      <ellipse cx="97" cy="82" rx="8" ry="11" fill="#1a1a22" className="avatar-oeil" style={{ animationDelay: "0.05s" }} />
      <circle cx="65" cy="78" r="2.6" fill="#ffffff" />
      <circle cx="99" cy="78" r="2.6" fill="#ffffff" />

      {estFille && (
        <g stroke="#1a1a22" strokeWidth="2" strokeLinecap="round" fill="none">
          <path d="M56 74 L49 70 M58 72 L54 65" />
          <path d="M104 74 L111 70 M102 72 L106 65" />
        </g>
      )}

      <path d="M55 68 Q63 64 71 68" stroke={couleurCheveux} strokeWidth={epaisseurSourcil} fill="none" strokeLinecap="round" />
      <path d="M89 68 Q97 64 105 68" stroke={couleurCheveux} strokeWidth={epaisseurSourcil} fill="none" strokeLinecap="round" />

      <path d="M80 88 L78 94 L82 94" stroke="#c99a76" strokeWidth="1.6" fill="none" strokeLinecap="round" />
      <path d="M70 100 Q80 106 90 100" stroke="#8a5a45" strokeWidth="2.2" fill="none" strokeLinecap="round" />

      <ellipse cx="58" cy="92" rx="6" ry="4" fill="#e59a8a" opacity={intensiteJoues} />
      <ellipse cx="102" cy="92" rx="6" ry="4" fill="#e59a8a" opacity={intensiteJoues} />

      {estGarcon && longueur === "court" ? (
        <path d="M44 58 L52 34 L62 46 L72 28 L82 44 L94 28 L102 46 L110 34 L116 58 Q100 44 80 44 Q60 44 44 58 Z" fill={couleurCheveux} />
      ) : (
        <path d="M44 58 Q50 36 80 34 Q110 36 116 58 Q100 44 80 44 Q60 44 44 58 Z" fill={couleurCheveux} />
      )}

      {typeCheveux === "cheveux_afro" && <path d="M35 68 Q27 31 52 27 Q58 15 72 24 Q88 12 98 25 Q126 18 125 53 Q136 74 119 78 Q110 48 80 45 Q49 46 41 78 Z" fill={couleurCheveux}/>}
      {typeCheveux === "cheveux_boucles" && <path d="M39 62 Q27 40 45 31 Q43 16 62 26 Q73 13 85 27 Q105 15 111 34 Q130 38 120 63 Q107 45 80 43 Q54 44 39 62 Z" fill={couleurCheveux}/>}
      {typeCheveux === "cheveux_tresses" && <g stroke={couleurCheveux} strokeWidth="7" fill="none" strokeLinecap="round"><path d="M43 61 Q35 84 44 120"/><path d="M117 61 Q125 84 116 120"/></g>}
      {typeCheveux === "cheveux_chignon" && <circle cx="80" cy="28" r="12" fill={couleurCheveux}/>}
      {typeCheveux === "cheveux_carre" && <path d="M39 63 Q35 31 80 29 Q125 31 121 63 L116 116 Q102 125 100 105 L100 60 Q80 48 60 60 L60 105 Q58 125 44 116 Z" fill={couleurCheveux}/>}
      {typeCheveux === "cheveux_tresses_longues" && <g stroke={couleurCheveux} strokeWidth="6" fill="none" strokeLinecap="round"><path d="M43 64 Q30 115 42 176"/><path d="M117 64 Q130 115 118 176"/></g>}
      {aMechesEtNoeud && (
        <>
          <path d="M42 64 Q36 92 44 120 Q54 100 52 68 Z" fill={couleurCheveux} />
          <path d="M118 64 Q124 92 116 120 Q106 100 108 68 Z" fill={couleurCheveux} />
          <g transform="translate(108 46)">
            <path d="M0 0 L-12 -7 L-12 7 Z" fill="#c9b6e4" />
            <path d="M0 0 L12 -7 L12 7 Z" fill="#c9b6e4" />
            <circle r="3.5" fill="#d8bfa6" />
          </g>
        </>
      )}

      {config?.chapeau && <g>
        {config.chapeau === "chapeau_casquette" && <><path d="M46 46 Q80 20 114 46 L114 38 Q80 16 46 38 Z" fill="#7a5a45"/><path d="M108 42 Q128 42 132 52 L112 52 Z" fill="#7a5a45"/></>}
        {config.chapeau === "chapeau_bonnet" && <path d="M43 54 Q42 22 80 22 Q118 22 117 54 Z" fill="#a994c5"/>}
        {config.chapeau === "chapeau_beret" && <path d="M40 49 Q43 21 82 25 Q116 24 120 48 Q85 43 40 49 Z" fill="#79543b"/>}
        {config.chapeau === "chapeau_fedora" && <><path d="M42 48 Q80 28 118 48 L113 54 L47 54 Z" fill="#8b6d55"/><path d="M53 48 Q55 18 80 19 Q105 18 107 48 Z" fill="#79543b"/></>}
        {config.chapeau === "chapeau_paille" && <><path d="M22 48 Q80 30 138 48 L130 57 L30 57 Z" fill="#e2c77e"/><path d="M52 48 Q53 22 80 22 Q107 22 108 48 Z" fill="#d9b96b"/></>}
        {config.chapeau === "chapeau_couronne" && <path d="M49 43 L54 23 L69 37 L80 15 L91 37 L106 23 L111 43 Z" fill="#e4bd55" stroke="#9c782c" strokeWidth="2"/>}
        {config.chapeau === "chapeau_bandeau" && <path d="M43 49 Q80 39 117 49 L115 58 Q80 48 45 58 Z" fill="#b59acb"/>}
        {config.chapeau === "chapeau_casque_audio" && <g fill="none" stroke="#38333f" strokeWidth="8"><path d="M45 63 Q43 18 80 18 Q117 18 115 63"/><rect x="39" y="54" width="12" height="25" rx="5" fill="#77717e" stroke="none"/><rect x="109" y="54" width="12" height="25" rx="5" fill="#77717e" stroke="none"/></g>}
      </g>}

      {config?.lunettes && <g stroke="#2a2a35" strokeWidth="2.5" fill={config.lunettes === "lunettes_soleil" ? "#514d60" : "none"}>
        {config.lunettes === "lunettes_monocle" ? <circle cx="97" cy="82" r="13"/> : config.lunettes === "lunettes_rondes" ? <><circle cx="63" cy="82" r="12"/><circle cx="97" cy="82" r="12"/><path d="M75 82 L85 82" fill="none"/></> : <><rect x="49" y="71" width="28" height="22" rx={config.lunettes === "lunettes_ovales" ? 11 : 4}/><rect x="84" y="71" width="28" height="22" rx={config.lunettes === "lunettes_ovales" ? 11 : 4}/><path d="M76 81 L84 81" fill="none"/></>}
        {config.lunettes === "lunettes_etoile" && <path d="M63 69 L67 78 L77 79 L69 85 L71 95 L63 89 L55 95 L57 85 L49 79 L59 78 Z M97 69 L101 78 L111 79 L103 85 L105 95 L97 89 L89 95 L91 85 L83 79 L93 78 Z" fill="#e7c86c"/>}
      </g>}
      {extras.collier && <g fill="none" stroke={extras.collier.includes("echarpe") ? (extras.collier.endsWith("brun") ? "#a87954" : "#b39bcf") : "#d8bd74"} strokeWidth={extras.collier.includes("echarpe") ? 8 : 2.2}><path d="M61 117 Q80 145 99 117"/>{extras.collier === "collier_medaille" && <circle cx="80" cy="137" r="5" fill="#d8bd74"/>}</g>}
      {extras.visage_accessoire === "visage_masque_tissu" && <path d="M57 91 Q80 84 103 91 L99 106 Q80 115 61 106 Z" fill="#b7a3ca" stroke="#746383" strokeWidth="1.5"/>}
      {extras.visage_accessoire === "visage_pansement" && <rect x="98" y="93" width="16" height="7" rx="3" fill="#e5c7a7" stroke="#ad8a6d"/>}
      {extras.boucles && <g fill="#d7b45d"><circle cx="43" cy="91" r="3.5"/><circle cx="117" cy="91" r="3.5"/>{extras.boucles === "boucles_fleurs" && <><circle cx="43" cy="85" r="3" fill="#b79acb"/><circle cx="117" cy="85" r="3" fill="#b79acb"/></>}</g>}
      {extras.poignet === "poignet_montre" && <g><rect x="48" y="164" width="9" height="15" rx="3" fill="#8c765b"/><circle cx="52.5" cy="171" r="4" fill="#e5d4a7" stroke="#5e5144"/></g>}
    </svg>
  );
}
