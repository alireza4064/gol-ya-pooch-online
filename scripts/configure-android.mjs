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

// 3. Patch MainActivity.java: immersive sticky landscape fullscreen, keep screen on, WebView audio autoplay
if (fs.existsSync(mainActivityPath)) {
  const mainActivitySource = `package com.golyapooch.online;

import android.content.pm.ActivityInfo;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.WindowManager;
import android.webkit.WebSettings;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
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
  console.log('Patched MainActivity.java (sensorLandscape + immersive sticky fullscreen)');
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
