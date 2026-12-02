import { useState, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { urlNotifs, listerAnnonces, listerNotifications, marquerNotificationLue, marquerToutesNotificationsLues, enregistrerJetonPush } from "../api.js";
import ModaleAnnonce from "./ModaleAnnonce.jsx";
import { Capacitor } from "@capacitor/core";
import { App as CapacitorApp } from "@capacitor/app";
import { PushNotifications } from "@capacitor/push-notifications";

const CLE_ANNONCE_VUE = "grind_annonce_vue"; // plus grand numéro d'annonce déjà vu
const CLE_ANNONCES_MASQUEES = "grind_annonces_masquees";

function normaliserNotificationPersistante(n, idsLues = new Set(), forcerLue = false) {
  const notificationId = Number(n.notificationId ?? n.id);
  return {
    ...n,
    id: `persist-${notificationId}`,
    notificationId,
    eventType: n.eventType || n.type,
    type: "persistante",
    lu: forcerLue || Boolean(n.lu) || idsLues.has(notificationId),
  };
}

function dernierNumeroVu() {
  return Number(localStorage.getItem(CLE_ANNONCE_VUE) || 0);
}

function memoriserNumero(numero) {
  if (numero > dernierNumeroVu()) localStorage.setItem(CLE_ANNONCE_VUE, String(numero));
}

export default function Notifications({ sessionToken }) {
  const [ouvert, setOuvert] = useState(false);
  const [notifs, setNotifs] = useState([]);
  const [annonceOuverte, setAnnonceOuverte] = useState(null);
  const socketRef = useRef(null);
  const panneauOuvertRef = useRef(false);
  const idsMasques = useRef(new Set());
  const idsNotificationsLues = useRef(new Set());

  async function ouvrirCiblePush(data = {}) {
    const type = data.event_type || "";
    if (data.resource_type === "library_document" && data.resource_id) {
      window.dispatchEvent(new CustomEvent("grind-open-library-doc", { detail: Number(data.resource_id) }));
    } else if (data.resource_type === "classe_discussion_message" && data.classe_id) {
      window.dispatchEvent(new CustomEvent("grind-open-discussion", { detail: { classe_id: Number(data.classe_id), message_id: Number(data.resource_id || 0) } }));
    } else if (data.post_id) {
      window.dispatchEvent(new CustomEvent("grind-navigate-post", { detail: { post_id: Number(data.post_id), commentaire_id: data.commentaire_id ? Number(data.commentaire_id) : null } }));
    } else if (type === "annonce" && data.annonce_id) {
      try {
        const res = await listerAnnonces(sessionToken);
        const annonce = (res.annonces || []).find(a => Number(a.id) === Number(data.annonce_id));
        if (annonce) setAnnonceOuverte({ ...annonce, type: "annonce", id: `annonce-${annonce.id}`, numero: annonce.id });
      } catch {}
    } else if (type === "nouveau_membre_classe" && data.classe_id) {
      window.dispatchEvent(new CustomEvent("grind-open-class", { detail: { classe_id: Number(data.classe_id) } }));
    } else if ((type === "invitation_classe" || type === "invitation_professeur") || data.resource_type === "classe_invitation") {
      window.dispatchEvent(new CustomEvent("grind-open-class", { detail: { classe_id: Number(data.classe_id || 0), invitations: true } }));
    } else if (type === "support_reponse") {
      window.dispatchEvent(new CustomEvent("grind-open-support", { detail: { conversation_id: Number(data.conversation_id || 0) } }));
    } else if ((type === "nouvelle_demande" || type === "participant_rejoint") && data.demande_id) {
      window.dispatchEvent(new CustomEvent("grind-open-help-request", { detail: { demande_id: Number(data.demande_id) } }));
    }
  }

  useEffect(() => {
    const actualiserMasquees = () => {
      try { idsMasques.current = new Set(JSON.parse(localStorage.getItem(CLE_ANNONCES_MASQUEES) || "[]").map(Number)); }
      catch { idsMasques.current = new Set(); }
      setNotifs((prev) => prev.filter((n) => n.type !== "annonce" || n.important || !idsMasques.current.has(Number(n.numero || n.id))));
    };
    actualiserMasquees();
    window.addEventListener("grind-annonces-masquees", actualiserMasquees);
    return () => window.removeEventListener("grind-annonces-masquees", actualiserMasquees);
  }, []);

  // Notifications Android natives (FCM). Le site web garde son système actuel.
  // Le jeton est conservé sur l'appareil et rattaché à la session active à chaque reprise réseau.
  useEffect(() => {
    if (!sessionToken || Capacitor.getPlatform() !== "android") return undefined;
    let actif = true;
    let associationEnCours = false;
    let jeton = localStorage.getItem("grind_push_token") || "";
    const ecouteurs = [];
    let ecouteurCycle = null;

    const synchroniserJeton = async (nouveauJeton = jeton) => {
      if (!actif || !nouveauJeton || navigator.onLine === false || associationEnCours) return;
      associationEnCours = true;
      try {
        await enregistrerJetonPush(sessionToken, nouveauJeton);
        jeton = nouveauJeton;
        try { localStorage.setItem("grind_push_token", nouveauJeton); } catch {}
      } catch (erreur) {
        // Le jeton reste local : la reprise réseau ou le retour dans l'application relancera l'association.
        console.warn("Association du jeton FCM GRIND différée", erreur?.message || "réseau indisponible");
      } finally {
        associationEnCours = false;
      }
    };

    const initialiser = async () => {
      try {
        ecouteurs.push(await PushNotifications.addListener("registration", ({ value }) => {
          const valeur = String(value || "").trim();
          if (!valeur) return;
          jeton = valeur;
          try { localStorage.setItem("grind_push_token", valeur); } catch {}
          void synchroniserJeton(valeur);
        }));
        ecouteurs.push(await PushNotifications.addListener("registrationError", (error) => {
          console.warn("Enregistrement des notifications GRIND impossible", error?.error || error);
        }));
        ecouteurs.push(await PushNotifications.addListener("pushNotificationReceived", async (notification) => {
          if (!actif) return;
          const dataPush = notification?.data || {};
          const notificationId = Number(dataPush.notification_id || 0);
          if (!notificationId) {
            setNotifs(prev => [{
              id: `push-${Date.now()}`, type: "push", title: notification?.title || "GRIND",
              body: notification?.body || "Nouvelle activité", data: dataPush, lu: panneauOuvertRef.current,
            }, ...prev].slice(0, 50));
          }
          try {
            const res = await listerNotifications(sessionToken);
            if (!actif) return;
            const persistantes = (res.notifications || []).map(n => normaliserNotificationPersistante(n, idsNotificationsLues.current, panneauOuvertRef.current));
            if (panneauOuvertRef.current && (res.notifications || []).some(n => !n.lu)) {
              (res.notifications || []).forEach(n => idsNotificationsLues.current.add(Number(n.id)));
              marquerToutesNotificationsLues(sessionToken).catch(() => {});
            }
            setNotifs(prev => {
              const autres = prev.filter(n => n.type !== "persistante");
              const idsServeur = new Set(persistantes.map(n => n.notificationId));
              const temporaires = autres.filter(n => !(n.type === "push" && Number(n.data?.notification_id || 0) && idsServeur.has(Number(n.data.notification_id))));
              return [...persistantes, ...temporaires].slice(0, 50);
            });
          } catch {}
        }));
        ecouteurs.push(await PushNotifications.addListener("pushNotificationActionPerformed", ({ notification }) => {
          if (!actif) return;
          void ouvrirCiblePush(notification?.data || {});
        }));

        const permissions = await PushNotifications.checkPermissions();
        let reception = permissions.receive;
        if (reception === "prompt" || reception === "prompt-with-rationale") {
          reception = (await PushNotifications.requestPermissions()).receive;
        }
        if (!actif || reception !== "granted") return;
        await PushNotifications.createChannel({ id: "grind-notifications", name: "GRIND", description: "Notifications de ton activité GRIND", importance: 5, visibility: 1 });
        await PushNotifications.register();
        // Une session peut déjà disposer d'un jeton enregistré lors d'un lancement précédent.
        if (jeton) void synchroniserJeton(jeton);
      } catch (error) {
        console.warn("Notifications Android GRIND indisponibles", error?.message || error);
      }
    };

    const reprendre = (event) => {
      if (event?.isActive === false) return;
      void synchroniserJeton();
    };
    const enLigne = () => { void synchroniserJeton(); };
    const visibilite = () => { if (document.visibilityState === "visible") void synchroniserJeton(); };
    window.addEventListener("online", enLigne);
    window.addEventListener("grind-api-status", enLigne);
    document.addEventListener("visibilitychange", visibilite);
    initialiser();
    ecouteurCycle = CapacitorApp.addListener("appStateChange", reprendre);

    return () => {
      actif = false;
      window.removeEventListener("online", enLigne);
      window.removeEventListener("grind-api-status", enLigne);
      document.removeEventListener("visibilitychange", visibilite);
      for (const ecouteur of ecouteurs) ecouteur.remove().catch(() => {});
      ecouteurCycle?.then(handle => handle.remove()).catch(() => {});
      // Ne pas désenregistrer ici : un démontage peut simplement correspondre
      // à un changement de compte. La déconnexion explicite appelle /api/push/unregister.
    };
  }, [sessionToken]);

  // Notifications persistantes de mentions : rattrapage à l'ouverture et actualisation périodique.
  useEffect(() => {
    let actif = true;
    const chargerMentions = async () => {
      try {
        const res = await listerNotifications(sessionToken);
        if (!actif) return;
        const persistantes = (res.notifications || []).map(n => normaliserNotificationPersistante(n, idsNotificationsLues.current, panneauOuvertRef.current));
        if (panneauOuvertRef.current && (res.notifications || []).some(n => !n.lu)) {
          (res.notifications || []).forEach(n => idsNotificationsLues.current.add(Number(n.id)));
          marquerToutesNotificationsLues(sessionToken).catch(() => {});
        }
        setNotifs(prev => {
          const autres = prev.filter(n => n.type !== "persistante");
          return [...persistantes, ...autres].slice(0, 50);
        });
      } catch {}
    };
    chargerMentions();
    const timer = window.setInterval(chargerMentions, 30000);
    return () => { actif = false; window.clearInterval(timer); };
  }, [sessionToken]);

  // Notifications en direct (WebSocket)
  useEffect(() => {
    const socket = new WebSocket(urlNotifs(sessionToken));
    socketRef.current = socket;

    socket.onmessage = (event) => {
      const data = JSON.parse(event.data);
      if (data.type === "annonce") {
        window.dispatchEvent(new CustomEvent("grind-annonce-publiee", { detail: { annonce_id: Number(data.id) } }));
      }
      // L'annonce arrive avec son numéro dans `id` : on le range dans `numero`
      // avant de donner à la notification son identifiant local.
      const base = data.type === "annonce" ? { ...data, numero: data.id } : data;
      if (data.type === "persistante") {
        const notificationId = Number(data.notificationId || 0);
        const estVue = panneauOuvertRef.current;
        if (estVue && notificationId) {
          idsNotificationsLues.current.add(notificationId);
          marquerNotificationLue(sessionToken, notificationId).catch(() => {});
        }
        const notification = normaliserNotificationPersistante({ ...data, lu: estVue || data.lu }, idsNotificationsLues.current, estVue);
        setNotifs(prev => [notification, ...prev.filter(n => n.notificationId !== notification.notificationId)].slice(0, 50));
        return;
      }
      if (data.type !== "annonce" || data.important || !idsMasques.current.has(Number(data.id))) {
        setNotifs((prev) => {
          if (data.type === "annonce" && prev.some((n) => n.type === "annonce" && Number(n.numero || n.id) === Number(data.id))) return prev;
          const lue = panneauOuvertRef.current;
          if (lue && data.type === "annonce") memoriserNumero(Number(data.id) || 0);
          return [{ ...base, id: crypto.randomUUID(), lu: lue }, ...prev].slice(0, 30);
        });
      }
    };

    socket.onerror = () => {
      // La connexion retentera au prochain montage — pas de blocage de l'UI pour ça
    };

    return () => socket.close();
  }, [sessionToken]);

  // Rattrapage : les annonces publiées pendant qu'on n'était pas connecté.
  useEffect(() => {
    let actif = true;
    listerAnnonces(sessionToken)
      .then((res) => {
        if (!actif) return;
        const plusGrand = res.annonces.reduce((m, a) => Math.max(m, a.id), 0);
        // Premier lancement sur cet appareil : on ne réveille pas les vieilles annonces.
        const premiereVisite = localStorage.getItem(CLE_ANNONCE_VUE) === null;
        if (premiereVisite) memoriserNumero(plusGrand);
        const vu = premiereVisite ? plusGrand : dernierNumeroVu();
        const nouvelles = res.annonces
          .filter((a) => (a.important || a.id > vu) && (a.important || !idsMasques.current.has(Number(a.id))))
          .map((a) => ({ ...a, type: "annonce", id: `annonce-${a.id}`, numero: a.id, lu: panneauOuvertRef.current }));
        if (panneauOuvertRef.current && nouvelles.length) memoriserNumero(plusGrand);
        if (nouvelles.length > 0) {
          setNotifs((prev) => {
            const presentes = new Set(prev.filter((n) => n.type === "annonce").map((n) => Number(n.numero || n.id)));
            return [...nouvelles.filter((n) => !presentes.has(Number(n.numero))), ...prev].slice(0, 30);
          });
        }
      })
      .catch(() => {});
    return () => {
      actif = false;
    };
  }, [sessionToken]);

  const nonLues = notifs.filter((n) => !n.lu).length;

  useEffect(() => {
    if (!ouvert) return undefined;
    const overflowPrecedent = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const gererRetourAndroid = (event) => {
      if (event.defaultPrevented) return;
      event.preventDefault();
      fermerPanneau();
    };
    const gererEchap = (event) => {
      if (event.key === "Escape") fermerPanneau();
    };

    window.addEventListener("grind-back", gererRetourAndroid);
    window.addEventListener("keydown", gererEchap);
    return () => {
      window.removeEventListener("grind-back", gererRetourAndroid);
      window.removeEventListener("keydown", gererEchap);
      document.body.style.overflow = overflowPrecedent;
      panneauOuvertRef.current = false;
    };
  }, [ouvert]);

  function ouvrirPanneau() {
    const ouvrir = !ouvert;
    panneauOuvertRef.current = ouvrir;
    setOuvert(ouvrir);
    if (ouvrir) {
      for (const n of notifs) {
        if (n.type === "persistante" && n.notificationId) idsNotificationsLues.current.add(Number(n.notificationId));
      }
      const numeroAnnonceVu = notifs.filter(n => n.type === "annonce").reduce((max, n) => Math.max(max, Number(n.numero || n.id) || 0), 0);
      if (numeroAnnonceVu) memoriserNumero(numeroAnnonceVu);
      setNotifs(prev => prev.map(n => ({ ...n, lu: true })));
      // L'acquittement est persistant côté serveur : le prochain rafraîchissement
      // ne doit pas réafficher le badge pour les notifications déjà consultées.
      marquerToutesNotificationsLues(sessionToken).catch(erreur => {
        console.warn("Acquittement des notifications GRIND différé", erreur?.message || erreur);
      });
    }
  }

  function fermerPanneau() {
    panneauOuvertRef.current = false;
    setOuvert(false);
  }

  function ouvrirAnnonce(n) {
    memoriserNumero(n.numero || n.id || 0);
    setAnnonceOuverte(n);
    fermerPanneau();
  }

  function masquerAnnonce(id) {
    // Une annonce signalée comme importante reste visible et ne peut pas être masquée localement.
    if (annonceOuverte?.important) return;
    const nouveaux = new Set(idsMasques.current); nouveaux.add(Number(id));
    idsMasques.current = nouveaux;
    localStorage.setItem(CLE_ANNONCES_MASQUEES, JSON.stringify([...nouveaux]));
    setNotifs((prev) => prev.filter((n) => Number(n.numero || n.id) !== Number(id)));
    setAnnonceOuverte(null);
  }

  function texteNotif(n) {
    if (n.type === "push") return n.title || n.body || "Nouvelle activité GRIND";
    if (n.type === "persistante") {
      const nom = n.acteur_nom || n.acteur || "Un membre";
      if (n.eventType === "message_classe") return `Classe · ${n.classe_nom || "Discussion"}`;
      if (n.eventType === "nouveau_membre_classe") return `Classe · ${n.classe_nom || "Nouvelle adhésion"}`;
      if (n.eventType === "invitation_classe") return `Invitation à rejoindre · ${n.classe_nom || "une classe"}`;
      if (n.eventType === "invitation_professeur") return `Invitation comme professeur · ${n.classe_nom || "une classe"}`;
      if (n.eventType === "invitation_acceptee") return `${nom} a accepté ton invitation`;
      if (n.eventType === "invitation_refusee") return `${nom} a refusé ton invitation`;
      if (n.eventType === "mention") return `${nom} t’a mentionné`;
      if (n.eventType === "mention_classe") return `${nom} t’a mentionné dans une discussion de classe`;
      if (n.eventType === "like_publication") return `${nom} a aimé ta publication`;
      if (n.eventType === "commentaire") return `${nom} a commenté ta publication`;
      if (n.eventType === "reponse_commentaire") return `${nom} a répondu à ton commentaire`;
      if (n.eventType === "like_commentaire") return `${nom} a aimé ton commentaire`;
      if (n.eventType === "avis_doc") return `${nom} a évalué un document de ta Library`;
      if (n.eventType === "commentaire_doc") return `${nom} a donné son avis sur un document de ta Library`;
      return `${nom} a interagi avec ton contenu`;
    }
    if (n.type === "nouvelle_demande") return `${n.demandeur} a besoin d'aide en ${n.sujet}`;
    if (n.type === "participant_rejoint") return `${n.username} a rejoint ta demande d'aide`;
    if (n.type === "nouveau_membre_classe") return `Classe · ${n.nom_classe || "Nouvelle adhésion"}`;
    if (n.type === "support_reponse") return "L'équipe a répondu à ta demande";
    return "Nouvelle activité";
  }

  function detailNotif(n) {
    const nom = n.acteur_nom || n.acteur || n.nouveau_membre || n.username || "Un membre";
    if (n.type === "persistante" && n.eventType === "message_classe") {
      const salle = n.discussion_nom ? `${n.discussion_nom} · ` : "";
      return `${salle}${nom} : ${n.extrait || "Nouveau message"}`;
    }
    if (n.type === "persistante" && n.eventType === "nouveau_membre_classe") {
      return n.resource_type === "classe_discussion"
        ? `${nom} a rejoint la discussion${n.discussion_nom ? ` « ${n.discussion_nom} »` : ""}`
        : `${nom} a rejoint la classe`;
    }
    return n.extrait || n.body || "Ouvrir le contenu";
  }

  return (
    <div className="notifs-conteneur">
      <button className="bouton-cloche" onClick={ouvrirPanneau} type="button" aria-label="Notifications" aria-expanded={ouvert}>
        <i className="fa-solid fa-bell"></i>
        {nonLues > 0 && <span className="badge-notif">{nonLues > 99 ? "99+" : nonLues}</span>}
      </button>

      {ouvert && createPortal(
        <div className="grind-notifications-overlay">
          <section className="grind-notifications-screen" role="dialog" aria-modal="true" aria-label="Notifications">
            <header className="grind-notifications-header">
              <button
                type="button"
                className="grind-notifications-back"
                onClick={fermerPanneau}
                aria-label="Fermer les notifications"
              >
                <i className="fa-solid fa-arrow-left" />
              </button>
              <div className="grind-notifications-heading">
                <h1>Notifications</h1>
                <p>Les nouveautés et les activités de ton réseau GRIND</p>
              </div>
              <span className="grind-notifications-total">{notifs.length}</span>
            </header>

            <div className="grind-notifications-content">
              <div className="grind-notifications-section-title">
                <strong>Activité récente</strong>
                <span>{notifs.length} élément{notifs.length > 1 ? "s" : ""}</span>
              </div>

              {notifs.length === 0 ? (
                <div className="grind-notifications-empty">
                  <span><i className="fa-regular fa-bell-slash" /></span>
                  <strong>Rien pour l’instant</strong>
                  <p>Tes nouvelles activités apparaîtront ici.</p>
                </div>
              ) : (
                <div className="grind-notifications-list">
                  {notifs.map((n) =>
                    n.type === "persistante" ? (
                      <button key={n.id} type="button" className={`ligne-notif grind-notif-card ${n.lu ? "" : "notification-non-lue"}`} onClick={async () => {
                        if (!n.lu) marquerNotificationLue(sessionToken, n.notificationId).catch(() => {});
                        setNotifs(prev => prev.map(x => x.id === n.id ? { ...x, lu: true } : x));
                        fermerPanneau();
                        if (n.resource_type === "library_document") window.dispatchEvent(new CustomEvent("grind-open-library-doc", { detail: n.resource_id }));
                        else if (n.resource_type === "classe_discussion_message" && n.classe_id) window.dispatchEvent(new CustomEvent("grind-open-discussion", { detail: { classe_id: n.classe_id, message_id: n.resource_id } }));
                        else if (n.eventType === "nouveau_membre_classe" && n.classe_id) window.dispatchEvent(new CustomEvent("grind-open-class", { detail: { classe_id: Number(n.classe_id) } }));
                        else if (["invitation_classe", "invitation_professeur", "invitation_acceptee", "invitation_refusee"].includes(n.eventType)) window.dispatchEvent(new CustomEvent("grind-open-class", { detail: { classe_id: Number(n.classe_id || 0), invitations: true } }));
                        else if (n.post_id) window.dispatchEvent(new CustomEvent("grind-navigate-post", { detail: { post_id: n.post_id, commentaire_id: n.commentaire_id || null } }));
                      }}>
                        <i className={n.eventType === "mention" || n.eventType === "mention_classe" ? "fa-solid fa-at" : n.eventType?.includes("like") || n.eventType === "avis_doc" ? "fa-solid fa-heart" : n.eventType === "nouveau_membre_classe" || n.eventType?.startsWith("invitation_") ? "fa-solid fa-user-plus" : "fa-solid fa-comment"}></i>
                        <span><strong>{texteNotif(n)}</strong><small>{detailNotif(n)}</small></span>
                        {!n.lu && <span className="grind-notification-dot" aria-label="Non lue" />}
                      </button>
                    ) : n.type === "push" ? (
                      <button key={n.id} type="button" className="ligne-notif grind-notif-card" onClick={() => { fermerPanneau(); ouvrirCiblePush(n.data || {}); }}>
                        <i className="fa-solid fa-bell"></i>
                        <span><strong>{texteNotif(n)}</strong><small>{n.body || "Ouvrir GRIND"}</small></span>
                      </button>
                    ) : n.type === "annonce" ? (
                      <button key={n.id} type="button" className={`ligne-notif grind-notif-card ligne-notif-annonce ${n.important ? "ligne-notif-importante" : ""}`} onClick={() => ouvrirAnnonce(n)}>
                        <i className="fa-solid fa-bullhorn"></i>
                        <span><strong>Annonce : {n.titre}</strong>{n.important ? <small>IMPORTANT</small> : null}</span>
                      </button>
                    ) : (
                      <div key={n.id} className="ligne-notif grind-notif-card">
                        <i className="fa-solid fa-circle-notch"></i>
                        <span><strong>{texteNotif(n)}</strong></span>
                      </div>
                    )
                  )}
                </div>
              )}
            </div>
          </section>
        </div>,
        document.body
      )}

      {annonceOuverte && createPortal(
        <ModaleAnnonce annonce={annonceOuverte} onFermer={() => setAnnonceOuverte(null)} onMasquer={masquerAnnonce} />,
        document.body
      )}
    </div>
  );
}
