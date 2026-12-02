package __APP_PACKAGE__;

import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;

import androidx.core.content.FileProvider;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.BufferedInputStream;
import java.io.BufferedOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.util.Locale;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

@CapacitorPlugin(name = "GrindUpdater")
public class GrindUpdaterPlugin extends Plugin {
    private static final ExecutorService IO = Executors.newSingleThreadExecutor();
    private static final String APK_NAME = "GRIND-update.apk";
    private static final String APK_MIME = "application/vnd.android.package-archive";
    private static final long MAX_APK_BYTES = 200L * 1024L * 1024L;

    private static long lireEntierLong(PluginCall call, String nom, long valeurParDefaut) {
        if (call == null || call.getData() == null) return valeurParDefaut;

        // Capacitor 8.6.0 peut décoder un entier JSON en Integer.
        // PluginCall.getLong() n'accepte que les objets Long et renvoie alors 0.
        Object valeur = call.getData().opt(nom);
        if (!(valeur instanceof Number)) return valeurParDefaut;

        Number nombre = (Number) valeur;
        double decimal = nombre.doubleValue();
        if (Double.isNaN(decimal) || Double.isInfinite(decimal)
            || decimal < 0d || decimal > Long.MAX_VALUE
            || decimal != Math.rint(decimal)) {
            return valeurParDefaut;
        }

        long entier = nombre.longValue();
        return (double) entier == decimal ? entier : valeurParDefaut;
    }

    private File updateDirectory() throws Exception {
        File directory = new File(getContext().getCacheDir(), "grind-updates");
        if (!directory.isDirectory() && !directory.mkdirs()) {
            throw new Exception("Le dossier temporaire de mise à jour GRIND est indisponible.");
        }
        return directory;
    }

    private File updateFile() throws Exception {
        return new File(updateDirectory(), APK_NAME);
    }

    private static String toHex(byte[] bytes) {
        StringBuilder output = new StringBuilder(bytes.length * 2);
        for (byte value : bytes) output.append(String.format(Locale.US, "%02x", value & 0xff));
        return output.toString();
    }

    private static String sha256(File file) throws Exception {
        MessageDigest digest = MessageDigest.getInstance("SHA-256");
        byte[] buffer = new byte[65536];
        try (InputStream input = new BufferedInputStream(new FileInputStream(file))) {
            int count;
            while ((count = input.read(buffer)) != -1) digest.update(buffer, 0, count);
        }
        return toHex(digest.digest());
    }

    private static boolean estSha256(String value) {
        return value != null && value.matches("(?i)^[a-f0-9]{64}$");
    }

    @PluginMethod
    public void getInstalledInfo(PluginCall call) {
        IO.execute(() -> {
            try {
                PackageManager manager = getContext().getPackageManager();
                PackageInfo info = manager.getPackageInfo(getContext().getPackageName(), 0);
                long versionCode = Build.VERSION.SDK_INT >= 28
                    ? info.getLongVersionCode()
                    : info.versionCode;
                String apkPath = info.applicationInfo != null ? info.applicationInfo.sourceDir : null;
                if (apkPath == null || !new File(apkPath).isFile()) {
                    throw new Exception("Android n'a pas localisé l'APK installé de GRIND.");
                }
                JSObject result = new JSObject();
                result.put("packageName", getContext().getPackageName());
                result.put("version", info.versionName == null ? "" : info.versionName);
                result.put("versionCode", versionCode);
                result.put("sha256", sha256(new File(apkPath)));
                call.resolve(result);
            } catch (Exception error) {
                call.reject("Impossible de lire l'identité de l'APK installé.", error);
            }
        });
    }

    @PluginMethod
    public void hasCachedApk(PluginCall call) {
        final String expectedSha = call.getString("sha256", "").toLowerCase(Locale.ROOT);
        IO.execute(() -> {
            try {
                File file = updateFile();
                boolean exists = file.isFile() && file.length() > 0;
                String actualSha = exists ? sha256(file) : "";
                if (exists && (!estSha256(expectedSha) || !expectedSha.equals(actualSha))) {
                    if (!file.delete()) throw new Exception("L'ancien fichier temporaire n'a pas pu être supprimé.");
                    exists = false;
                    actualSha = "";
                }
                JSObject result = new JSObject();
                result.put("exists", exists);
                result.put("sha256", actualSha);
                if (exists) result.put("sizeBytes", file.length());
                call.resolve(result);
            } catch (Exception error) {
                call.reject("Impossible de vérifier le fichier de mise à jour en cache.", error);
            }
        });
    }

    private boolean sourceAutorisee(URL url) {
        return "https".equalsIgnoreCase(url.getProtocol())
            && "github.com".equalsIgnoreCase(url.getHost())
            && url.getUserInfo() == null
            && "/souleyabdoul789-cyber/grind-frontend/releases/latest/download/GRIND.apk".equals(url.getPath());
    }

    private boolean destinationAutorisee(URL source, URL destination) {
        if (!"https".equalsIgnoreCase(destination.getProtocol()) || destination.getUserInfo() != null) return false;
        String host = destination.getHost().toLowerCase(Locale.ROOT);
        if (host.equals(source.getHost().toLowerCase(Locale.ROOT))) return true;
        if ("github.com".equalsIgnoreCase(source.getHost())) {
            return host.equals("release-assets.githubusercontent.com")
                || host.equals("objects.githubusercontent.com");
        }
        return false;
    }

    @PluginMethod
    public void downloadApk(PluginCall call) {
        final String urlText = call.getString("url", "");
        final String expectedSha = call.getString("expectedSha256", "").toLowerCase(Locale.ROOT);
        final long expectedSize = Math.max(0L, lireEntierLong(call, "expectedSizeBytes", 0L));
        final long requestedMax = Math.max(1L, lireEntierLong(call, "maxBytes", MAX_APK_BYTES));
        final long maxBytes = Math.min(requestedMax, MAX_APK_BYTES);
        final String requestId = call.getString("requestId", UUID.randomUUID().toString());

        if (!estSha256(expectedSha)) {
            call.reject("L'empreinte SHA-256 fournie pour l'APK est invalide.");
            return;
        }
        if (expectedSize <= 0 || expectedSize > maxBytes) {
            call.reject("La taille de l'APK publiée est invalide.");
            return;
        }

        IO.execute(() -> {
            HttpURLConnection connection = null;
            File partial = null;
            try {
                URL source = new URL(urlText);
                if (!sourceAutorisee(source)) {
                    throw new Exception("L'adresse de téléchargement ne correspond pas à la Release officielle de GRIND.");
                }

                File target = updateFile();
                partial = new File(target.getParentFile(), APK_NAME + ".part");
                if (target.isFile() && target.length() == expectedSize && expectedSha.equals(sha256(target))) {
                    envoyerProgression(requestId, target.length(), target.length(), 100);
                    JSObject cached = new JSObject();
                    cached.put("success", true);
                    cached.put("cached", true);
                    cached.put("sha256", expectedSha);
                    cached.put("sizeBytes", target.length());
                    cached.put("fileName", APK_NAME);
                    call.resolve(cached);
                    return;
                }
                if (target.exists() && !target.delete()) {
                    throw new Exception("L'ancien APK temporaire n'a pas pu être remplacé.");
                }

                String actualSha = null;
                long received = 0L;
                byte[] buffer = new byte[32768];

                // Une coupure de transfert ne condamne pas immédiatement la mise à jour :
                // on recommence proprement jusqu'à trois fois. La taille réelle et le SHA-256
                // restent obligatoires avant de conserver l'APK.
                for (int tentative = 1; tentative <= 3; tentative++) {
                    if (connection != null) {
                        connection.disconnect();
                        connection = null;
                    }
                    if (partial.exists() && !partial.delete()) {
                        throw new Exception("Le fichier temporaire incomplet n'a pas pu être remplacé.");
                    }

                    try {
                        URL current = source;
                        int status = 0;
                        for (int redirect = 0; redirect <= 5; redirect++) {
                            connection = (HttpURLConnection) current.openConnection();
                            connection.setRequestMethod("GET");
                            connection.setConnectTimeout(20000);
                            connection.setReadTimeout(60000);
                            connection.setInstanceFollowRedirects(false);
                            connection.setRequestProperty("Accept-Encoding", "identity");
                            connection.setRequestProperty("Accept", "application/vnd.android.package-archive, application/octet-stream");
                            connection.setRequestProperty("User-Agent", "GRIND-Android-Updater/1.0");
                            status = connection.getResponseCode();

                            if (status != 301 && status != 302 && status != 303 && status != 307 && status != 308) break;

                            String location = connection.getHeaderField("Location");
                            connection.disconnect();
                            connection = null;
                            if (redirect == 5 || location == null || location.trim().isEmpty()) {
                                throw new Exception("Le serveur GitHub a renvoyé trop de redirections.");
                            }
                            URL destination = new URL(current, location);
                            if (!destinationAutorisee(source, destination)) {
                                throw new Exception("GitHub a redirigé le téléchargement vers un domaine inattendu.");
                            }
                            current = destination;
                        }

                        if (status < 200 || status >= 300 || connection == null) {
                            throw new Exception(status == 404
                                ? "L'APK n'est pas encore disponible dans la Release."
                                : "Le téléchargement GitHub a échoué (HTTP " + status + ").");
                        }

                        // Content-Length est un indice de transport, pas la taille de référence.
                        // Certains CDN/proxies renvoient une valeur absente ou différente du flux décodé.
                        // La taille réellement reçue et le SHA-256 du manifeste restent les contrôles d'intégrité.
                        MessageDigest digest = MessageDigest.getInstance("SHA-256");
                        received = 0L;
                        long total = expectedSize;

                        try (InputStream input = new BufferedInputStream(connection.getInputStream());
                             OutputStream output = new BufferedOutputStream(new FileOutputStream(partial, false))) {
                            int count;
                            while ((count = input.read(buffer)) != -1) {
                                received += count;
                                if (received > maxBytes || received > expectedSize) {
                                    throw new Exception("L'APK dépasse la taille autorisée.");
                                }
                                output.write(buffer, 0, count);
                                digest.update(buffer, 0, count);
                                int percent = total > 0 ? (int) Math.min(99L, (received * 100L) / total) : -1;
                                envoyerProgression(requestId, received, total, percent);
                            }
                        }

                        if (received != expectedSize) {
                            throw new IOException("Le flux téléchargé est incomplet : nouvelle tentative automatique.");
                        }
                        actualSha = toHex(digest.digest());
                        if (!expectedSha.equals(actualSha)) {
                            throw new IOException("L'empreinte reçue est incorrecte : nouvelle tentative automatique.");
                        }
                        break;
                    } catch (IOException transferError) {
                        if (connection != null) {
                            connection.disconnect();
                            connection = null;
                        }
                        if (partial.exists() && !partial.delete()) {
                            throw new Exception("Le transfert a échoué et le fichier temporaire ne peut pas être nettoyé.", transferError);
                        }
                        if (tentative == 3) {
                            throw new Exception("Le téléchargement n'a pas abouti après trois tentatives. Vérifie la connexion puis réessaie.", transferError);
                        }
                        try {
                            Thread.sleep(700L * tentative);
                        } catch (InterruptedException interrupted) {
                            Thread.currentThread().interrupt();
                            throw new Exception("Le téléchargement a été interrompu.", interrupted);
                        }
                    } finally {
                        if (connection != null) {
                            connection.disconnect();
                            connection = null;
                        }
                    }
                }

                if (actualSha == null || received != expectedSize) {
                    throw new Exception("L'APK n'a pas passé les contrôles de taille et d'intégrité.");
                }
                if (!partial.renameTo(target)) {
                    try (InputStream input = new FileInputStream(partial);
                         OutputStream output = new FileOutputStream(target, false)) {
                        int count;
                        while ((count = input.read(buffer)) != -1) output.write(buffer, 0, count);
                    }
                    if (!partial.delete()) partial.deleteOnExit();
                }

                envoyerProgression(requestId, received, received, 100);
                JSObject result = new JSObject();
                result.put("success", true);
                result.put("cached", false);
                result.put("sha256", actualSha);
                result.put("sizeBytes", received);
                result.put("fileName", APK_NAME);
                call.resolve(result);
            } catch (Exception error) {
                try {
                    if (partial != null && partial.exists()) partial.delete();
                } catch (Exception ignored) { }
                call.reject(error.getMessage() == null ? "Le téléchargement de l'APK a échoué." : error.getMessage(), error);
            } finally {
                if (connection != null) connection.disconnect();
            }
        });
    }

    private void envoyerProgression(String requestId, long received, long total, int percent) {
        JSObject progress = new JSObject();
        progress.put("requestId", requestId);
        progress.put("received", received);
        progress.put("total", total);
        progress.put("percent", percent);
        notifyListeners("updateProgress", progress);
    }

    @PluginMethod
    public void installApk(PluginCall call) {
        final String expectedSha = call.getString("expectedSha256", "").toLowerCase(Locale.ROOT);
        IO.execute(() -> {
            try {
                if (!estSha256(expectedSha)) throw new Exception("L'empreinte de l'APK à installer est invalide.");
                File apk = updateFile();
                if (!apk.isFile() || apk.length() <= 0) {
                    throw new Exception("L'APK téléchargé n'est plus présent. Relance la mise à jour.");
                }
                String actualSha = sha256(apk);
                if (!expectedSha.equals(actualSha)) {
                    throw new Exception("Le fichier en cache a changé. Télécharge à nouveau la mise à jour.");
                }

                PackageManager manager = getContext().getPackageManager();
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !manager.canRequestPackageInstalls()) {
                    Intent settings = new Intent(
                        Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                        Uri.parse("package:" + getContext().getPackageName())
                    );
                    settings.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    getContext().startActivity(settings);
                    JSObject result = new JSObject();
                    result.put("needsPermission", true);
                    call.resolve(result);
                    return;
                }

                Uri contentUri = FileProvider.getUriForFile(
                    getContext(),
                    getContext().getPackageName() + ".grindmedia.fileprovider",
                    apk
                );
                Intent install = new Intent(Intent.ACTION_INSTALL_PACKAGE);
                install.setDataAndType(contentUri, APK_MIME);
                install.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(install);

                JSObject result = new JSObject();
                result.put("launched", true);
                call.resolve(result);
            } catch (Exception error) {
                call.reject(error.getMessage() == null ? "Impossible d'ouvrir l'installateur Android." : error.getMessage(), error);
            }
        });
    }

    @PluginMethod
    public void clearCachedApk(PluginCall call) {
        IO.execute(() -> {
            try {
                File target = updateFile();
                File partial = new File(target.getParentFile(), APK_NAME + ".part");
                if (target.exists() && !target.delete()) {
                    throw new Exception("L'APK temporaire n'a pas pu être supprimé.");
                }
                if (partial.exists()) partial.delete();
                JSObject result = new JSObject();
                result.put("success", true);
                call.resolve(result);
            } catch (Exception error) {
                call.reject("Le nettoyage du fichier de mise à jour a échoué.", error);
            }
        });
    }
}
