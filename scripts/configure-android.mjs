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

// 3. Patch MainActivity.java: immersive sticky landscape fullscreen, Supercell-style silent OTA live updater (no APK reinstall!), + APK fallback
if (fs.existsSync(mainActivityPath)) {
  const mainActivitySource = `package com.golyapooch.online;

import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ActivityInfo;
import android.content.pm.PackageInfo;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.view.View;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebSettings;
import android.webkit.WebView;
import androidx.core.content.FileProvider;
import com.getcapacitor.BridgeActivity;
import java.io.BufferedInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

public class MainActivity extends BridgeActivity {
    private static final String OTA_PREFS = "gyp_ota_prefs";
    private static final String KEY_OTA_DIR = "active_ota_dir";
    private static final String KEY_OTA_VER = "active_ota_ver";

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            WindowManager.LayoutParams lp = getWindow().getAttributes();
            lp.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            getWindow().setAttributes(lp);
        }
        enableImmersiveFullscreen();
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

    @Override
    public void onStart() {
        super.onStart();
        if (this.bridge != null && this.bridge.getWebView() != null) {
            WebView wv = this.bridge.getWebView();
            WebSettings settings = wv.getSettings();
            settings.setMediaPlaybackRequiresUserGesture(false);
            wv.addJavascriptInterface(new InAppUpdaterBridge(), "AndroidNativeUpdater");

            // Boot straight into downloaded Supercell-style OTA bundle if newer than installed APK!
            SharedPreferences prefs = getSharedPreferences(OTA_PREFS, MODE_PRIVATE);
            int savedVer = prefs.getInt(KEY_OTA_VER, 0);
            String savedDir = prefs.getString(KEY_OTA_DIR, null);
            if (savedVer > getNativeVersionCode() && savedDir != null) {
                File idx = new File(savedDir, "index.html");
                if (idx.exists()) {
                    String currentBase = this.bridge.getServerBasePath();
                    if (!savedDir.equals(currentBase)) {
                        this.bridge.setServerBasePath(savedDir);
                    }
                }
            }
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

    private void notifyJs(final String js) {
        runOnUiThread(() -> {
            if (bridge != null && bridge.getWebView() != null) {
                bridge.getWebView().evaluateJavascript(js, null);
            }
        });
    }

    private HttpURLConnection openFollowingRedirects(String urlStr) throws Exception {
        String current = urlStr;
        for (int i = 0; i < 6; i++) {
            HttpURLConnection conn = (HttpURLConnection) new URL(current).openConnection();
            conn.setInstanceFollowRedirects(false);
            conn.setConnectTimeout(15000);
            conn.setReadTimeout(30000);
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

    public class InAppUpdaterBridge {
        @JavascriptInterface
        public int getInstalledOtaVersion() {
            SharedPreferences prefs = getSharedPreferences(OTA_PREFS, MODE_PRIVATE);
            int savedVer = prefs.getInt(KEY_OTA_VER, 0);
            String savedDir = prefs.getString(KEY_OTA_DIR, null);
            if (savedDir != null && new File(savedDir, "index.html").exists()) {
                return Math.max(savedVer, getNativeVersionCode());
            }
            return getNativeVersionCode();
        }

        // SUPERCELL-STYLE SILENT IN-APP OTA UPDATE (Downloads, extracts & hot-reloads with ZERO Android Install screen!)
        @JavascriptInterface
        public void downloadAndApplyOta(final String zipUrl, final int targetVersion) {
            new Thread(() -> {
                File zipFile = new File(getCacheDir(), "ota-bundle-" + targetVersion + ".zip");
                File targetDir = new File(getFilesDir(), "ota_v" + targetVersion);
                try {
                    notifyJs("window.onNativeUpdateProgress && window.onNativeUpdateProgress(6, 'در حال دریافت فایل‌های نسخه جدید...')");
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
                                notifyJs("window.onNativeUpdateProgress && window.onNativeUpdateProgress(" + pct + ", 'در حال دریافت بروزرسانی...')");
                            }
                        }
                    }
                    out.flush();
                    out.close();
                    in.close();
                    conn.disconnect();

                    notifyJs("window.onNativeUpdateProgress && window.onNativeUpdateProgress(84, 'در حال اعمال تغییرات...')");
                    deleteRecursive(targetDir);
                    targetDir.mkdirs();

                    String canonicalTarget = targetDir.getCanonicalPath() + File.separator;
                    try (ZipInputStream zis = new ZipInputStream(new BufferedInputStream(new FileInputStream(zipFile)))) {
                        ZipEntry entry;
                        while ((entry = zis.getNextEntry()) != null) {
                            File outF = new File(targetDir, entry.getName());
                            String canonicalOut = outF.getCanonicalPath();
                            if (!canonicalOut.startsWith(canonicalTarget)) {
                                continue;
                            }
                            if (entry.isDirectory()) {
                                outF.mkdirs();
                            } else {
                                File parent = outF.getParentFile();
                                if (parent != null && !parent.exists()) parent.mkdirs();
                                try (FileOutputStream fos = new FileOutputStream(outF)) {
                                    int r;
                                    while ((r = zis.read(buf)) != -1) {
                                        fos.write(buf, 0, r);
                                    }
                                }
                            }
                            zis.closeEntry();
                        }
                    }
                    zipFile.delete();

                    if (!new File(targetDir, "index.html").exists()) {
                        deleteRecursive(targetDir);
                        notifyJs("window.onNativeUpdateError && window.onNativeUpdateError('بسته بروزرسانی ناقص بود')");
                        return;
                    }

                    // Clean old OTA bundles to save phone storage
                    File[] files = getFilesDir().listFiles();
                    if (files != null) {
                        for (File f : files) {
                            if (f.isDirectory() && f.getName().startsWith("ota_v") && !f.getName().equals("ota_v" + targetVersion)) {
                                deleteRecursive(f);
                            }
                        }
                    }

                    getSharedPreferences(OTA_PREFS, MODE_PRIVATE)
                        .edit()
                        .putString(KEY_OTA_DIR, targetDir.getAbsolutePath())
                        .putInt(KEY_OTA_VER, targetVersion)
                        .apply();

                    notifyJs("window.onNativeUpdateProgress && window.onNativeUpdateProgress(100, 'بروزرسانی کامل شد! در حال ورود...')");

                    runOnUiThread(() -> {
                        try {
                            if (bridge != null) {
                                bridge.setServerBasePath(targetDir.getAbsolutePath());
                            }
                        } catch (Exception ex) {
                            notifyJs("window.onNativeUpdateError && window.onNativeUpdateError('خطا در بارگذاری نسخه جدید')");
                        }
                    });
                } catch (Exception e) {
                    if (zipFile.exists()) zipFile.delete();
                    notifyJs("window.onNativeUpdateError && window.onNativeUpdateError('خطا در دریافت بروزرسانی')");
                }
            }).start();
        }

        // Fallback APK installer (only used when native Android code itself changes)
        @JavascriptInterface
        public void downloadAndInstall(final String apkUrl) {
            new Thread(() -> {
                try {
                    notifyJs("window.onNativeUpdateProgress && window.onNativeUpdateProgress(5, 'در حال اتصال به سرور...')");
                    File outFile = new File(getCacheDir(), "gol-ya-pooch-update.apk");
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
                                notifyJs("window.onNativeUpdateProgress && window.onNativeUpdateProgress(" + pct + ", 'در حال دانلود نسخه جدید...')");
                            }
                        }
                    }
                    out.flush();
                    out.close();
                    in.close();
                    conn.disconnect();

                    notifyJs("window.onNativeUpdateProgress && window.onNativeUpdateProgress(100, 'دانلود کامل شد! در حال نصب...')");

                    runOnUiThread(() -> {
                        try {
                            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !getPackageManager().canRequestPackageInstalls()) {
                                Intent permIntent = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getPackageName()));
                                permIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                                startActivity(permIntent);
                                notifyJs("window.onNativeUpdateProgress && window.onNativeUpdateProgress(100, 'اجازه نصب را فعال کن و دوباره روی بروزرسانی بزن')");
                                return;
                            }
                            Uri apkUri = FileProvider.getUriForFile(MainActivity.this, getPackageName() + ".fileprovider", outFile);
                            Intent installIntent = new Intent(Intent.ACTION_VIEW);
                            installIntent.setDataAndType(apkUri, "application/vnd.android.package-archive");
                            installIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
                            startActivity(installIntent);
                        } catch (Exception ex) {
                            notifyJs("window.onNativeUpdateError && window.onNativeUpdateError('خطا در باز کردن نصاب اندروید')");
                        }
                    });
                } catch (Exception e) {
                    notifyJs("window.onNativeUpdateError && window.onNativeUpdateError('خطا در دانلود فایل آپدیت')");
                }
            }).start();
        }
    }
}
`;
  fs.writeFileSync(mainActivityPath, mainActivitySource, 'utf8');
  console.log('Patched MainActivity.java (Supercell-style silent OTA updater + immersive fullscreen)');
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
