import { Capacitor, registerPlugin } from "@capacitor/core";

const GrindUpdater = registerPlugin("GrindUpdater");

export function updaterAndroidDisponible() {
  return Capacitor.getPlatform() === "android" && Capacitor.isNativePlatform();
}

export async function lireInfosAndroidInstallees() {
  if (!updaterAndroidDisponible()) return null;
  return GrindUpdater.getInstalledInfo();
}

export async function verifierApkEnCache(sha256) {
  if (!updaterAndroidDisponible()) return false;
  const resultat = await GrindUpdater.hasCachedApk({ sha256 });
  return resultat?.exists === true;
}

export async function telechargerApkGrind({ url, sha256, sizeBytes, requestId }) {
  if (!updaterAndroidDisponible()) throw new Error("Le téléchargement intégré est disponible uniquement dans l'application Android.");
  return GrindUpdater.downloadApk({
    url,
    expectedSha256: sha256,
    expectedSizeBytes: sizeBytes,
    requestId,
    maxBytes: 200 * 1024 * 1024,
  });
}

export async function installerApkGrind(sha256) {
  if (!updaterAndroidDisponible()) throw new Error("L'installation intégrée est disponible uniquement sur Android.");
  return GrindUpdater.installApk({ expectedSha256: sha256 });
}

export async function supprimerApkGrindEnCache() {
  if (!updaterAndroidDisponible()) return null;
  return GrindUpdater.clearCachedApk();
}

export async function ecouterProgressionMiseAJour(callback) {
  if (!updaterAndroidDisponible()) return { remove: async () => {} };
  return GrindUpdater.addListener("updateProgress", callback);
}
