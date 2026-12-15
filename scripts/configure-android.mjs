import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const manifestPath = path.join(root, 'android', 'app', 'src', 'main', 'AndroidManifest.xml');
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

// 1. Patch AndroidManifest.xml with audio/network/vibrate permissions + deep links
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
  console.log('Patched AndroidManifest.xml');
} else {
  console.error('AndroidManifest.xml not found at:', manifestPath);
  process.exit(1);
}

// 2. Patch MainActivity.java: keep screen on & allow WebView audio playback without extra gesture
if (fs.existsSync(mainActivityPath)) {
  const mainActivitySource = `package com.golyapooch.online;

import android.os.Bundle;
import android.view.WindowManager;
import android.webkit.WebSettings;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    }

    @Override
    public void onStart() {
        super.onStart();
        if (this.bridge != null && this.bridge.getWebView() != null) {
            WebSettings settings = this.bridge.getWebView().getSettings();
            settings.setMediaPlaybackRequiresUserGesture(false);
        }
    }
}
`;
  fs.writeFileSync(mainActivityPath, mainActivitySource, 'utf8');
  console.log('Patched MainActivity.java');
}

// 3. Stage icon & splash source for @capacitor/assets
const logoSrc = path.join(root, 'docs', 'assets', 'throne-logo.png');
const resourcesDir = path.join(root, 'resources');
if (fs.existsSync(logoSrc)) {
  fs.mkdirSync(resourcesDir, { recursive: true });
  fs.copyFileSync(logoSrc, path.join(resourcesDir, 'icon.png'));
  fs.copyFileSync(logoSrc, path.join(resourcesDir, 'icon-foreground.png'));
  fs.copyFileSync(logoSrc, path.join(resourcesDir, 'splash.png'));
  console.log('Prepared resources/ icon and splash from throne-logo.png');
}
