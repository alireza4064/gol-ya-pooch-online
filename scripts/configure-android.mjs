import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const manifestPath = path.join(root, 'android', 'app', 'src', 'main', 'AndroidManifest.xml');
const buildGradlePath = path.join(root, 'android', 'app', 'build.gradle');
const mainActivityPath = path.join(
  root,
  'android',
  'app',
  'src',
  'main',
  'java',
  'com',
  'golyapooch',
  'online',
  'MainActivity.java'
);

// 1. Patch AndroidManifest.xml: permissions, forced sensorLandscape, Note 9 / Android 9-10 compatibility, deep links
if (fs.existsSync(manifestPath)) {
  let manifest = fs.readFileSync(manifestPath, 'utf8');

  const permissions = [
    '<uses-permission android:name="android.permission.INTERNET" />',
    '<uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />',
    '<uses-permission android:name="android.permission.RECORD_AUDIO" />',
    '<uses-permission android:name="android.permission.MODIFY_AUDIO_SETTINGS" />',
    '<uses-permission android:name="android.permission.VIBRATE" />',
    '<uses-permission android:name="android.permission.REQUEST_INSTALL_PACKAGES" />',
    '<uses-feature android:name="android.hardware.microphone" android:required="false" />',
  ];

  const missingPerms = permissions.filter((line) => !manifest.includes(line));
  if (missingPerms.length > 0) {
    manifest = manifest.replace(
      '</manifest>',
      `    ${missingPerms.join('\n    ')}\n</manifest>`
    );
  }

  // Ensure application attributes for broad Android 9/10+ compatibility
  if (!manifest.includes('android:usesCleartextTraffic=')) {
    manifest = manifest.replace(
      '<application',
      '<application\n        android:usesCleartextTraffic="true"\n        android:extractNativeLibs="true"'
    );
  }

  // Lock MainActivity to sensorLandscape
  if (!manifest.includes('android:screenOrientation=')) {
    manifest = manifest.replace(
      'android:name=".MainActivity"',
      'android:name=".MainActivity"\n            android:screenOrientation="sensorLandscape"'
    );
  }

  // Add custom scheme & GitHub Pages deep links if not present
  if (!manifest.includes('android:scheme="golyapooch"')) {
    const deepLinkFilter = `
            <intent-filter>
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <category android:name="android.intent.category.BROWSABLE" />
                <data android:scheme="golyapooch" />
            </intent-filter>
            <intent-filter>
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <category android:name="android.intent.category.BROWSABLE" />
                <data android:scheme="https" android:host="alireza4064.github.io" android:pathPrefix="/gol-ya-pooch-online" />
            </intent-filter>
        </activity>`;
    manifest = manifest.replace('</activity>', deepLinkFilter);
  }

  fs.writeFileSync(manifestPath, manifest, 'utf8');
  console.log('Patched AndroidManifest.xml (sensorLandscape + permissions + deep links)');
} else {
  console.error('AndroidManifest.xml not found at:', manifestPath);
  process.exit(1);
}

// 2. Patch android/app/build.gradle: sync versionCode/versionName from docs/version.json + enable v1 + v2 release signing
if (fs.existsSync(buildGradlePath)) {
  let gradle = fs.readFileSync(buildGradlePath, 'utf8');

  const versionJsonPath = path.join(root, 'docs', 'version.json');
  if (fs.existsSync(versionJsonPath)) {
    const vData = JSON.parse(fs.readFileSync(versionJsonPath, 'utf8'));
    const vCode = Number(vData.latestVersionCode || 2);
    const vName = String(vData.latestVersionName || '1.2.0');
    gradle = gradle.replace(/versionCode\s+\d+/, `versionCode ${vCode}`);
    gradle = gradle.replace(/versionName\s+"[^"]+"/, `versionName "${vName}"`);
    console.log(`Synced Android versionCode=${vCode}, versionName="${vName}" from docs/version.json`);

    const androidJsPath = path.join(root, 'docs', 'android.js');
    if (fs.existsSync(androidJsPath)) {
      let ajs = fs.readFileSync(androidJsPath, 'utf8');
      ajs = ajs.replace(/const APP_VERSION_CODE = \d+;/, `const APP_VERSION_CODE = ${vCode};`);
      fs.writeFileSync(androidJsPath, ajs, 'utf8');
    }
  }

  if (!gradle.includes('signingConfigs')) {
    const replacement = `    signingConfigs {
        release {
            storeFile file("release.keystore")
            storePassword System.getenv("KEYSTORE_PASS") ?: "golyapooch1234"
            keyAlias System.getenv("KEY_ALIAS") ?: "golyapooch"
            keyPassword System.getenv("KEY_PASS") ?: "golyapooch1234"
            v1SigningEnabled true
            v2SigningEnabled true
        }
    }
    buildTypes {
        release {
            signingConfig signingConfigs.release
            shrinkResources false`;

    const updated = gradle.replace(/buildTypes\s*\{\s*release\s*\{/, replacement);
    if (updated === gradle) {
      console.error('Could not find buildTypes { release { } in android/app/build.gradle');
      process.exit(1);
    }
    gradle = updated;
    console.log('Patched android/app/build.gradle (v1 + v2 release signing)');
  }
  fs.writeFileSync(buildGradlePath, gradle, 'utf8');
}

// 3. Patch MainActivity.java + AppOtaUpdaterPlugin.java (Official CapacitorPlugin registered BEFORE super.onCreate so it is 100% available on line 1 of index.html!)
const otaPluginPath = path.join(path.dirname(mainActivityPath), 'AppOtaUpdaterPlugin.java');
if (fs.existsSync(mainActivityPath)) {
  const otaPluginSource = `package com.golyapooch.online;

import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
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
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

@CapacitorPlugin(name = "AppOtaUpdater")
public class AppOtaUpdaterPlugin extends Plugin {
    public static final String OTA_PREFS = "gyp_ota_prefs";
    public static final String KEY_OTA_DIR = "active_ota_dir";
    public static final String KEY_OTA_VER = "active_ota_ver";

    private int getNativeVersionCode() {
        try {
            PackageInfo pi = getContext().getPackageManager().getPackageInfo(getContext().getPackageName(), 0);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                return (int) pi.getLongVersionCode();
            }
            return pi.versionCode;
        } catch (Exception e) {
            return 1;
        }
    }

    private void emitProgress(int pct, String msg) {
        JSObject ret = new JSObject();
        ret.put("pct", pct);
        ret.put("msg", msg);
        notifyListeners("otaProgress", ret);
    }

    private void emitError(String msg) {
        JSObject ret = new JSObject();
        ret.put("msg", msg);
        notifyListeners("otaError", ret);
    }

    private HttpURLConnection openFollowingRedirects(String urlStr) throws Exception {
        String current = urlStr;
        for (int i = 0; i < 8; i++) {
            HttpURLConnection conn = (HttpURLConnection) new URL(current).openConnection();
            conn.setInstanceFollowRedirects(false);
            conn.setConnectTimeout(15000);
            conn.setReadTimeout(35000);
            conn.setRequestProperty("User-Agent", "GolYaPoochAndroid/1.7");
            conn.connect();
            int code = conn.getResponseCode();
            if (code == HttpURLConnection.HTTP_MOVED_PERM || code == HttpURLConnection.HTTP_MOVED_TEMP
                    || code == HttpURLConnection.HTTP_SEE_OTHER || code == 307 || code == 308) {
                String loc = conn.getHeaderField("Location");
                conn.disconnect();
                if (loc == null) throw new Exception("Empty redirect");
                current = new URL(new URL(current), loc).toString();
                continue;
            }
            if (code >= 400) {
                conn.disconnect();
                throw new Exception("HTTP " + code);
            }
            return conn;
        }
        throw new Exception("Too many redirects");
    }

    private void deleteRecursive(File f) {
        if (f == null || !f.exists()) return;
        if (f.isDirectory()) {
            File[] children = f.listFiles();
            if (children != null) {
                for (File c : children) deleteRecursive(c);
            }
        }
        f.delete();
    }

    @PluginMethod
    public void getInstalledVersion(PluginCall call) {
        SharedPreferences prefs = getContext().getSharedPreferences(OTA_PREFS, Context.MODE_PRIVATE);
        int nativeVer = getNativeVersionCode();
        int savedVer = prefs.getInt(KEY_OTA_VER, 0);
        String savedDir = prefs.getString(KEY_OTA_DIR, null);
        int effective = nativeVer;
        if (savedDir != null && new File(savedDir, "index.html").exists()) {
            effective = Math.max(savedVer, nativeVer);
        }
        JSObject ret = new JSObject();
        ret.put("nativeVersionCode", nativeVer);
        ret.put("effectiveVersionCode", effective);
        call.resolve(ret);
    }

    @PluginMethod
    public void downloadAndApplyOta(PluginCall call) {
        final String zipUrl = call.getString("zipUrl", "");
        final int targetVersion = call.getInt("targetVersion", 0);
        if (zipUrl == null || zipUrl.isEmpty() || targetVersion <= 0) {
            call.reject("Invalid OTA parameters");
            return;
        }
        call.resolve();

        new Thread(() -> {
            File zipFile = new File(getContext().getCacheDir(), "ota-bundle-" + targetVersion + ".zip");
            File targetDir = new File(getContext().getFilesDir(), "ota_v" + targetVersion);
            try {
                emitProgress(6, "در حال اتصال به سرور بروزرسانی...");
                if (zipFile.exists()) zipFile.delete();

                HttpURLConnection conn = openFollowingRedirects(zipUrl);
                int total = conn.getContentLength();
                InputStream in = conn.getInputStream();
                FileOutputStream out = new FileOutputStream(zipFile);
                byte[] buf = new byte[16384];
                long downloaded = 0;
                int len;
                int lastPct = 6;

                while ((len = in.read(buf)) != -1) {
                    out.write(buf, 0, len);
                    downloaded += len;
                    if (total > 0) {
                        int pct = 6 + (int) ((downloaded * 74L) / total);
                        if (pct > lastPct) {
                            lastPct = pct;
                            emitProgress(pct, "در حال دریافت بروزرسانی...");
                        }
                    }
                }
                out.flush();
                out.close();
                in.close();
                conn.disconnect();

                emitProgress(84, "در حال اعمال نسخه جدید...");
                deleteRecursive(targetDir);
                targetDir.mkdirs();

                String canonicalTarget = targetDir.getCanonicalPath() + File.separator;
                try (ZipInputStream zis = new ZipInputStream(new BufferedInputStream(new FileInputStream(zipFile)))) {
                    ZipEntry entry;
                    while ((entry = zis.getNextEntry()) != null) {
                        File outF = new File(targetDir, entry.getName());
                        String canonicalOut = outF.getCanonicalPath();
                        if (!canonicalOut.startsWith(canonicalTarget)) continue;
                        if (entry.isDirectory()) {
                            outF.mkdirs();
                        } else {
                            File parent = outF.getParentFile();
                            if (parent != null && !parent.exists()) parent.mkdirs();
                            try (FileOutputStream fos = new FileOutputStream(outF)) {
                                int r;
                                while ((r = zis.read(buf)) != -1) fos.write(buf, 0, r);
                            }
                        }
                        zis.closeEntry();
                    }
                }
                zipFile.delete();

                if (!new File(targetDir, "index.html").exists()) {
                    deleteRecursive(targetDir);
                    emitError("فایل بروزرسانی ناقص بود");
                    return;
                }

                File[] files = getContext().getFilesDir().listFiles();
                if (files != null) {
                    for (File f : files) {
                        if (f.isDirectory() && f.getName().startsWith("ota_v") && !f.getName().equals("ota_v" + targetVersion)) {
                            deleteRecursive(f);
                        }
                    }
                }

                getContext().getSharedPreferences(OTA_PREFS, Context.MODE_PRIVATE)
                    .edit()
                    .putString(KEY_OTA_DIR, targetDir.getAbsolutePath())
                    .putInt(KEY_OTA_VER, targetVersion)
                    .apply();

                emitProgress(100, "بروزرسانی انجام شد! در حال ورود...");

                getActivity().runOnUiThread(() -> {
                    try {
                        getBridge().setServerBasePath(targetDir.getAbsolutePath());
                    } catch (Exception ex) {
                        emitError("خطا در بارگذاری نسخه جدید");
                    }
                });
            } catch (Exception e) {
                if (zipFile.exists()) zipFile.delete();
                emitError("خطا در دریافت بروزرسانی (" + e.getMessage() + ")");
            }
        }).start();
    }

    @PluginMethod
    public void downloadAndInstallApk(PluginCall call) {
        final String apkUrl = call.getString("apkUrl", "");
        if (apkUrl == null || apkUrl.isEmpty()) {
            call.reject("Invalid APK URL");
            return;
        }
        call.resolve();

        new Thread(() -> {
            try {
                emitProgress(5, "در حال اتصال برای دانلود نسخه جدید...");
                File outFile = new File(getContext().getCacheDir(), "gol-ya-pooch-update.apk");
                if (outFile.exists()) outFile.delete();

                HttpURLConnection conn = openFollowingRedirects(apkUrl);
                int total = conn.getContentLength();
                InputStream in = conn.getInputStream();
                FileOutputStream out = new FileOutputStream(outFile);
                byte[] buffer = new byte[16384];
                long downloaded = 0;
                int len;
                int lastPct = 5;

                while ((len = in.read(buffer)) != -1) {
                    out.write(buffer, 0, len);
                    downloaded += len;
                    if (total > 0) {
                        int pct = (int) ((downloaded * 100L) / total);
                        if (pct > lastPct) {
                            lastPct = pct;
                            emitProgress(pct, "در حال دانلود فایل نصب...");
                        }
                    }
                }
                out.flush();
                out.close();
                in.close();
                conn.disconnect();

                emitProgress(100, "دانلود کامل شد! در حال باز کردن نصاب...");

                getActivity().runOnUiThread(() -> {
                    try {
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !getContext().getPackageManager().canRequestPackageInstalls()) {
                            Intent permIntent = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getContext().getPackageName()));
                            permIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                            getContext().startActivity(permIntent);
                            emitProgress(100, "اجازه نصب را فعال کن و دوباره روی بروزرسانی بزن");
                            return;
                        }
                        Uri apkUri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", outFile);
                        Intent installIntent = new Intent(Intent.ACTION_VIEW);
                        installIntent.setDataAndType(apkUri, "application/vnd.android.package-archive");
                        installIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
                        getContext().startActivity(installIntent);
                    } catch (Exception ex) {
                        emitError("خطا در باز کردن نصاب اندروید");
                    }
                });
            } catch (Exception e) {
                emitError("خطا در دانلود فایل آپدیت");
            }
        }).start();
    }
}
`;
  fs.writeFileSync(otaPluginPath, otaPluginSource, 'utf8');

  const mainActivitySource = `package com.golyapooch.online;

import android.content.SharedPreferences;
import android.content.pm.ActivityInfo;
import android.content.pm.PackageInfo;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.WindowManager;
import android.webkit.WebSettings;
import com.getcapacitor.BridgeActivity;
import java.io.File;

public class MainActivity extends BridgeActivity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // Register Capacitor OTA plugin BEFORE super.onCreate so it is 100% ready before index.html runs!
        registerPlugin(AppOtaUpdaterPlugin.class);
        super.onCreate(savedInstanceState);
        setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            WindowManager.LayoutParams lp = getWindow().getAttributes();
            lp.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            getWindow().setAttributes(lp);
        }
        enableImmersiveFullscreen();
        applySavedOtaIfNewer();
    }

    private int getNativeVersionCode() {
        try {
            PackageInfo pi = getPackageManager().getPackageInfo(getPackageName(), 0);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                return (int) pi.getLongVersionCode();
            }
            return pi.versionCode;
        } catch (Exception e) {
            return 1;
        }
    }

    private void applySavedOtaIfNewer() {
        if (this.bridge == null) return;
        SharedPreferences prefs = getSharedPreferences(AppOtaUpdaterPlugin.OTA_PREFS, MODE_PRIVATE);
        int savedVer = prefs.getInt(AppOtaUpdaterPlugin.KEY_OTA_VER, 0);
        String savedDir = prefs.getString(AppOtaUpdaterPlugin.KEY_OTA_DIR, null);
        if (savedVer > getNativeVersionCode() && savedDir != null && new File(savedDir, "index.html").exists()) {
            String currentBase = this.bridge.getServerBasePath();
            if (!savedDir.equals(currentBase)) {
                this.bridge.setServerBasePath(savedDir);
            }
        }
    }

    @Override
    public void onStart() {
        super.onStart();
        if (this.bridge != null && this.bridge.getWebView() != null) {
            WebSettings settings = this.bridge.getWebView().getSettings();
            settings.setMediaPlaybackRequiresUserGesture(false);
        }
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) {
            enableImmersiveFullscreen();
        }
    }

    private void enableImmersiveFullscreen() {
        View decorView = getWindow().getDecorView();
        decorView.setSystemUiVisibility(
            View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                | View.SYSTEM_UI_FLAG_FULLSCREEN
        );
    }
}
`;
  fs.writeFileSync(mainActivityPath, mainActivitySource, 'utf8');
  console.log('Patched MainActivity.java + AppOtaUpdaterPlugin.java (Official Capacitor OTA Plugin)');
}

// 3b. Ensure file_paths.xml allows FileProvider to serve cache/ update APK
const filePathsXml = path.join(root, 'android', 'app', 'src', 'main', 'res', 'xml', 'file_paths.xml');
if (fs.existsSync(filePathsXml)) {
  let xml = fs.readFileSync(filePathsXml, 'utf8');
  if (!xml.includes('<cache-path')) {
    xml = xml.replace('</paths>', '    <cache-path name="apk_update_cache" path="." />\n</paths>');
    fs.writeFileSync(filePathsXml, xml, 'utf8');
    console.log('Patched res/xml/file_paths.xml with <cache-path> for in-app APK install');
  }
}

// 4. Stage icon & splash source for @capacitor/assets
const logoSrc = path.join(root, 'docs', 'assets', 'throne-logo.png');
const resourcesDir = path.join(root, 'resources');
if (fs.existsSync(logoSrc)) {
  fs.mkdirSync(resourcesDir, { recursive: true });
  fs.copyFileSync(logoSrc, path.join(resourcesDir, 'icon.png'));
  fs.copyFileSync(logoSrc, path.join(resourcesDir, 'icon-foreground.png'));
  fs.copyFileSync(logoSrc, path.join(resourcesDir, 'splash.png'));
  console.log('Prepared resources/ icon and splash from throne-logo.png');
}
