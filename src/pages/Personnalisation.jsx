import { useEffect, useMemo, useRef, useState } from "react";
import { obtenirCatalogueAvatar, obtenirMonAvatar, enregistrerAvatar } from "../api.js";
import AvatarPersonnage from "../components/AvatarPersonnage.jsx";
import { publierNouvelAvatar } from "../avatarState.js";
import "./avatar-shop.css";

const CATEGORIES = [
  ["tous","Tout"],["cheveux","Cheveux"],["chapeau","Chapeaux"],["lunettes","Lunettes"],
  ["vetement","Tenues"],["chaussures","Chaussures"],["gants","Gants"],["collier","Colliers"],
  ["visage_accessoire","Visage"],["boucles","Boucles"],["poignet","Poignet"],["sac","Sacs"],
  ["genre","Genre"],["corps","Silhouette"],["visage","Visage de base"],["couleur_aura","Aura"]
];
const EXTRAS = new Set(["collier","visage_accessoire","boucles","poignet","sac"]);
const OPTIONAL = new Set(["chapeau","lunettes","gants",...EXTRAS]);
const clone = c => ({...c, accessoires:{...(c?.accessoires || {})}});
const equipped = (c, cat) => EXTRAS.has(cat) ? c?.accessoires?.[cat] || null : c?.[cat] || null;

export default function Personnalisation({sessionToken, username="", onRetour=()=>{}, standalone=false}) {
  const [catalogue,setCatalogue]=useState([]);
  const [unlocks,setUnlocks]=useState([]);
  const [config,setConfig]=useState(null);
  const [initial,setInitial]=useState(null);
  const [category,setCategory]=useState("tous");
  const [search,setSearch]=useState("");
  const [loading,setLoading]=useState(true);
  const [saving,setSaving]=useState(false);
  const [error,setError]=useState("");
  const [message,setMessage]=useState("");
  const [talk,setTalk]=useState(false);
  const [previewOuvert,setPreviewOuvert]=useState(false);
  const backRef=useRef(onRetour);
  backRef.current=onRetour;

  useEffect(()=>{
    let active=true;
    async function load(){
      setLoading(true); setError("");
      try {
        const [cat,me]=await Promise.all([obtenirCatalogueAvatar(),obtenirMonAvatar(sessionToken)]);
        if(!Array.isArray(cat.catalogue)||!me.config) throw new Error("Réponse du catalogue incomplète.");
        if(!active)return;
        const c=clone(me.config);
        setCatalogue(cat.catalogue); setUnlocks(Array.isArray(me.items_debloques)?me.items_debloques:[]);
        setConfig(c); setInitial(clone(c));
      } catch(e){if(active)setError(e.message||"Chargement impossible.");}
      finally{if(active)setLoading(false);}
    }
    if(sessionToken) void load(); else {setError("Session GRIND manquante.");setLoading(false);}
    return ()=>{active=false;};
  },[sessionToken]);

  useEffect(()=>{
    if(!previewOuvert)return undefined;
    const fermerAvecEchap=e=>{if(e.key==="Escape")setPreviewOuvert(false);};
    const fermerAvecRetour=e=>{if(e.defaultPrevented)return;e.preventDefault();setPreviewOuvert(false);};
    window.addEventListener("keydown",fermerAvecEchap);
    window.addEventListener("grind-back",fermerAvecRetour);
    return ()=>{window.removeEventListener("keydown",fermerAvecEchap);window.removeEventListener("grind-back",fermerAvecRetour);};
  },[previewOuvert]);

  useEffect(()=>{
    if(!standalone)return undefined;
    const back=e=>{if(e.defaultPrevented)return;backRef.current?.();e.preventDefault();};
    window.addEventListener("grind-back",back);
    return ()=>window.removeEventListener("grind-back",back);
  },[standalone]);

  const filtered=useMemo(()=>{
    const q=search.trim().toLocaleLowerCase("fr");
    return catalogue.filter(x=>(category==="tous"||x.categorie===category)&&(!q||((x.nom||"")+" "+(x.description||"")).toLocaleLowerCase("fr").includes(q)));
  },[catalogue,category,search]);
  const changed=!!config&&!!initial&&JSON.stringify(config)!==JSON.stringify(initial);
  const current=catalogue.find(x=>x.id===equipped(config,category));

  function choose(item){
    if(!item||!(item.gratuit||unlocks.includes(item.id)))return;
    setMessage("");setError("");
    setConfig(prev=>EXTRAS.has(item.categorie)
      ? {...prev,accessoires:{...(prev.accessoires||{}),[item.categorie]:item.id}}
      : {...prev,[item.categorie]:item.id});
  }
  function remove(cat){
    setConfig(prev=>EXTRAS.has(cat)
      ? {...prev,accessoires:{...(prev.accessoires||{}),[cat]:null}}
      : {...prev,[cat]:null});
  }
  async function save(){
    if(!config||saving)return;
    setSaving(true);setError("");setMessage("");
    try{
      const result=await enregistrerAvatar(sessionToken,clone(config));
      const next=clone(result.config||config);
      setConfig(next);setInitial(clone(next));
      publierNouvelAvatar(username, next);
      window.dispatchEvent(new CustomEvent("grind-avatar-updated",{detail:{username,config:next}}));
      setMessage("Avatar enregistré. Les accessoires sont équipés.");
    }catch(e){setError(e.message||"Enregistrement impossible.");}
    finally{setSaving(false);}
  }

  if(loading)return <div className="fil-actu avatar-shop-loading"><div className="info">Chargement du catalogue d’avatars…</div></div>;
  if(!config)return <div className="fil-actu avatar-shop-page"><p className="avatar-shop-error" role="alert">{error||"Personnalisation indisponible."}</p></div>;

  const newCount=catalogue.filter(x=>x.nouveau).length;
  return <main className="fil-actu avatar-shop-page">
    <header className="avatar-shop-header">
      <div><p className="avatar-shop-eyebrow">GRIND STORE · APERÇU</p><h2>Personnalise ton avatar</h2><p>{newCount} nouveaux accessoires gratuits. Les achats seront reliés à GRIND Store plus tard.</p></div>
      <div className="avatar-shop-header-actions">
        <button type="button" className="avatar-shop-preview-open" onClick={()=>setPreviewOuvert(true)}>Aperçu en direct</button>
        {standalone&&<button type="button" className="avatar-shop-back" onClick={onRetour}>Retour</button>}
      </div>
    </header>

    <div className="avatar-shop-toolbar">
      <input type="search" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Rechercher un accessoire…" aria-label="Rechercher un accessoire"/>
      <span>{filtered.length} article(s)</span>
    </div>
    <nav className="avatar-shop-categories" aria-label="Catégories d’accessoires">
      {CATEGORIES.map(([key,label])=><button key={key} type="button" className={category===key?"active":""} onClick={()=>setCategory(key)}>{label}</button>)}
    </nav>
    {OPTIONAL.has(category)&&equipped(config,category)&&<button type="button" className="avatar-shop-remove" onClick={()=>remove(category)}>Retirer cet accessoire</button>}
    <section className="avatar-shop-grid">
      {filtered.map(item=>{
        const unlocked=!!item.gratuit||unlocks.includes(item.id);
        const active=equipped(config,item.categorie)===item.id;
        const preview=EXTRAS.has(item.categorie)?{...config,accessoires:{...config.accessoires,[item.categorie]:item.id}}:{...config,[item.categorie]:item.id};
        return <article className={"avatar-shop-item"+(active?" equipped":"")+(unlocked?"":" locked")} key={item.id}>
          <div className="avatar-shop-item-preview"><AvatarPersonnage config={preview} taille={62}/></div>
          <strong>{item.nom}</strong><small>{item.description||item.categorie}</small>
          <div className="avatar-shop-item-meta">{item.nouveau&&<span>Nouveau</span>}{unlocked?<span>Gratuit</span>:<span>{Number(item.prix_g||0).toLocaleString("fr-FR")} G</span>}</div>
          <button type="button" disabled={!unlocked||active} onClick={()=>choose(item)}>{active?"Équipé":unlocked?"Équiper":"Achat bientôt"}</button>
        </article>;
      })}
      {!filtered.length&&<p className="avatar-shop-empty">Aucun accessoire trouvé.</p>}
    </section>
    <footer className="avatar-shop-footer">
      <button type="button" className="avatar-shop-secondary" disabled={!changed||saving} onClick={()=>{setConfig(clone(initial));setMessage("Aperçu réinitialisé.");setError("");}}>Annuler les changements</button>
      <button type="button" disabled={!changed||saving} onClick={save}>{saving?"Enregistrement…":"Enregistrer l’avatar"}</button>
    </footer>
    {previewOuvert&&<div className="avatar-shop-fullscreen" role="dialog" aria-modal="true" aria-label="Aperçu en direct de l’avatar">
      <header className="avatar-shop-fullscreen-header"><div><strong>Aperçu en direct</strong><span>Ton avatar reflète immédiatement les accessoires sélectionnés.</span></div><button type="button" onClick={()=>setPreviewOuvert(false)} aria-label="Fermer l’aperçu">Fermer</button></header>
      <button type="button" className="avatar-shop-fullscreen-stage" onClick={()=>setTalk(v=>!v)} aria-label="Animer l’aura de l’avatar"><AvatarPersonnage config={config} taille={260} parle={talk}/></button>
      <p className="avatar-shop-fullscreen-hint">Touche l’avatar pour animer son aura.</p>
      {current&&<p className="avatar-shop-fullscreen-equipped">Équipé : {current.nom}</p>}
    </div>}
    {error&&<p className="avatar-shop-error" role="alert">{error}</p>}
    {message&&<p className="avatar-shop-message" role="status">{message}</p>}
  </main>;
}
