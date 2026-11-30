import "./grindApiFailover.js";
import React from "react";
import { Capacitor } from "@capacitor/core";
import ReactDOM from "react-dom/client";
import App from "./App.jsx";
import MiseAJourGrind from "./components/MiseAJourGrind.jsx";
import "./styles.css";
import "./grind-ui-improvements.css";
import "./grind-annonces-professional.css";
import "./grind-annonces-ajustements.css";
import "./grind-production-fixes.css";
import "./grind-update.css";
import "./grind-update-compact.css";
import "./menu-actions-compact.css";

// Le service worker reste actif sur le site web, mais pas dans l'APK Capacitor :
// le cache PWA ne doit pas servir une ancienne version du bundle natif.
if (!Capacitor.isNativePlatform() && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" }).catch(() => {});
  });
}

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <App />
    <MiseAJourGrind />
  </React.StrictMode>
);
