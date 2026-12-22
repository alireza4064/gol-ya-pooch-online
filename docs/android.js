// Android (Capacitor) Native Integration
// Activates ONLY inside the Capacitor Android app; completely inert on Web & Telegram Mini App.
(function () {
  const Cap = window.Capacitor;
  const isNative = !!(Cap && typeof Cap.isNativePlatform === 'function' && Cap.isNativePlatform());
  if (!isNative) return;

  const PUBLIC_WEB_URL = 'https://alireza4064.github.io/gol-ya-pooch-online/';
  const VERSION_CHECK_URL = 'https://alireza4064.github.io/gol-ya-pooch-online/version.json';
  const DEFAULT_APK_URL = 'https://github.com/alireza4064/gol-ya-pooch-online/releases/download/android-latest/gol-ya-pooch.apk';
  const DEFAULT_OTA_URL = 'https://alireza4064.github.io/gol-ya-pooch-online/ota-bundle.zip';
  const APP_VERSION_CODE = 50;
  const Plugins = Cap.Plugins || {};

  document.documentElement.classList.add('in-android');

  function buildPublicInviteUrl(roomCode) {
    return `${PUBLIC_WEB_URL}?room=${encodeURIComponent(roomCode)}`;
  }

  async function initStatusBar() {
    try {
      if (Plugins.StatusBar) {
        await Plugins.StatusBar.hide();
      }
    } catch {}
    if (screen.orientation && screen.orientation.lock) {
      screen.orientation.lock('landscape').catch(() => {});
    }
  }

  async function haptic(kind = 'light') {
    try {
      if (Plugins.Haptics) {
        if (kind === 'success' || kind === 'error' || kind === 'warning') {
          const map = { success: 'SUCCESS', error: 'ERROR', warning: 'WARNING' };
          await Plugins.Haptics.notification({ type: map[kind] || 'SUCCESS' });
          return;
        }
        const styleMap = { light: 'LIGHT', medium: 'MEDIUM', heavy: 'HEAVY' };
        await Plugins.Haptics.impact({ style: styleMap[kind] || 'LIGHT' });
        return;
      }
    } catch {}
    if (navigator.vibrate) {
      navigator.vibrate(kind === 'error' ? [30, 40, 30] : kind === 'heavy' ? 25 : 12);
    }
  }

  async function shareInvite(roomCode) {
    const url = buildPublicInviteUrl(roomCode);
    const text = `🟡 بیا گل یا پوچ بزنیم!\n🔑 کد اتاق: ${roomCode}\nروی لینک بزن و مستقیم وارد اتاق شو:`;
    try {
      if (Plugins.Share) {
        await Plugins.Share.share({
          title: 'گل یا پوچ آنلاین',
          text,
          url,
          dialogTitle: 'دعوت دوستان به اتاق بازی',
        });
        return true;
      }
    } catch {}
    try {
      await navigator.clipboard.writeText(url);
      showNativeToast(`لینک دعوت اتاق ${roomCode} کپی شد!`);
      return true;
    } catch {}
    return false;
  }

  function requestLandscapeFullscreen() {
    try {
      if (Plugins.StatusBar) Plugins.StatusBar.hide().catch(() => {});
    } catch {}
    if (screen.orientation && screen.orientation.lock) {
      screen.orientation.lock('landscape').catch(() => {});
    }
  }

  function showNativeToast(msg) {
    const container = document.getElementById('toast-container');
    if (!container) return;
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = msg;
    container.appendChild(el);
    setTimeout(() => el.remove(), 2600);
  }

  // Upgrade window.TGApp hooks so app.js automatically uses native Android APIs
  const prevTG = window.TGApp || {};
  window.TGApp = {
    ...prevTG,
    isAndroidApp: true,
    buildPublicInviteUrl,
    haptic,
    shareInvite,
    requestLandscapeFullscreen,
  };

  // Update UI labels for native Android once DOM is ready
  function patchAndroidUI() {
    const inviteBtn = document.getElementById('btn-invite-tg');
    if (inviteBtn) {
      inviteBtn.textContent = 'اشتراک‌گذاری لینک دعوت';
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', patchAndroidUI);
  } else {
    patchAndroidUI();
  }

  // Hardware Back Button handling
  let lastBackPress = 0;
  if (Plugins.App && Plugins.App.addListener) {
    Plugins.App.addListener('backButton', () => {
      const cardInspect = document.getElementById('card-inspect-modal');
      if (cardInspect && !cardInspect.classList.contains('hidden')) {
        const btn = document.getElementById('btn-close-inspect');
        if (btn) btn.click();
        return;
      }
      const joinModal = document.getElementById('join-modal');
      if (joinModal && !joinModal.classList.contains('hidden')) {
        const btn = document.getElementById('btn-close-join-modal');
        if (btn) btn.click();
        else joinModal.classList.add('hidden');
        return;
      }
      const helpModal = document.getElementById('help-modal');
      if (helpModal && !helpModal.classList.contains('hidden')) {
        const btn = document.getElementById('btn-close-help');
        if (btn) btn.click();
        else helpModal.classList.add('hidden');
        return;
      }
      const socialModal = document.getElementById('social-modal');
      if (socialModal && !socialModal.classList.contains('hidden')) {
        socialModal.classList.add('hidden');
        return;
      }
      const profileModal = document.getElementById('profile-modal');
      if (profileModal && !profileModal.classList.contains('hidden')) {
        profileModal.classList.add('hidden');
        return;
      }
      const changelogModal = document.getElementById('changelog-modal');
      if (changelogModal && !changelogModal.classList.contains('hidden')) {
        changelogModal.classList.add('hidden');
        return;
      }
      const inviteModal = document.getElementById('incoming-invite-modal');
      if (inviteModal && !inviteModal.classList.contains('hidden')) {
        inviteModal.classList.add('hidden');
        return;
      }
      const settingsModal = document.getElementById('settings-modal');
      if (settingsModal && !settingsModal.classList.contains('hidden')) {
        settingsModal.classList.add('hidden');
        return;
      }
      const botDiffModal = document.getElementById('bot-difficulty-modal');
      if (botDiffModal && !botDiffModal.classList.contains('hidden')) {
        botDiffModal.classList.add('hidden');
        return;
      }
      const viewMode = document.getElementById('view-mode');
      if (viewMode && viewMode.classList.contains('active')) {
        const btn = document.getElementById('btn-mode-back');
        if (btn) btn.click();
        return;
      }

      const updateModal = document.getElementById('update-modal');
      if (updateModal && !updateModal.classList.contains('hidden')) {
        const laterBtn = document.getElementById('btn-update-later');
        if (laterBtn && !laterBtn.classList.contains('hidden')) {
          updateModal.classList.add('hidden');
        }
        return;
      }

      const exitModal = document.getElementById('exit-modal');
      if (exitModal && !exitModal.classList.contains('hidden')) {
        exitModal.classList.add('hidden');
        return;
      }

      if (window.openComicExitModal) {
        window.openComicExitModal('app');
      } else {
        const now = Date.now();
        if (now - lastBackPress < 2000) {
          Plugins.App.exitApp();
        } else {
          lastBackPress = now;
          showNativeToast('برای خروج دوباره دکمه برگشت را بزنید');
        }
      }
    });

    // Native Android foreground/background lifecycle -> true pause & resume!
    Plugins.App.addListener('appStateChange', ({ isActive }) => {
      if (typeof window.onAppBackgroundStateChange === 'function') {
        window.onAppBackgroundStateChange(!isActive);
      } else if (window.SFX && typeof window.SFX.setBackgroundPaused === 'function') {
        window.SFX.setBackgroundPaused(!isActive);
      }
    });

    // Deep link handling (golyapooch://room/1234 or https://.../gol-ya-pooch-online/?room=1234)
    Plugins.App.addListener('appUrlOpen', (event) => {
      if (!event || !event.url) return;
      try {
        const url = new URL(event.url);
        let code = url.searchParams.get('room') || url.searchParams.get('startapp') || '';
        if (!code && url.protocol === 'golyapooch:') {
          const parts = url.pathname.replace(/^\/+/, '').split('/');
          code = parts[parts.length - 1] || '';
        }
        code = String(code).replace(/[^\d]/g, '').slice(0, 4);
        if (code.length === 4) {
          location.href = `${location.origin}${location.pathname}?room=${code}`;
        }
      } catch {}
    });
  }

  const OtaPlugin = Plugins.AppOtaUpdater || null;
  if (OtaPlugin && OtaPlugin.addListener) {
    OtaPlugin.addListener('otaProgress', (ev) => {
      if (window.onNativeUpdateProgress) window.onNativeUpdateProgress(ev.pct, ev.msg);
    });
    OtaPlugin.addListener('otaError', (ev) => {
      if (window.onNativeUpdateError) window.onNativeUpdateError(ev.msg);
    });
  }

  async function getInstalledVersionInfo() {
    try {
      if (OtaPlugin && typeof OtaPlugin.getInstalledVersion === 'function') {
        const res = await OtaPlugin.getInstalledVersion();
        const nativeVer = Number(res && res.nativeVersionCode ? res.nativeVersionCode : 0) || APP_VERSION_CODE;
        const effectiveVer = Math.max(
          nativeVer,
          APP_VERSION_CODE,
          Number(res && res.effectiveVersionCode ? res.effectiveVersionCode : 0)
        );
        return { nativeVersionCode: nativeVer, effectiveVersionCode: effectiveVer, hasOtaPlugin: true };
      }
      if (window.AndroidNativeUpdater && typeof window.AndroidNativeUpdater.getInstalledOtaVersion === 'function') {
        const effectiveVer = Math.max(APP_VERSION_CODE, Number(window.AndroidNativeUpdater.getInstalledOtaVersion() || 0));
        return { nativeVersionCode: APP_VERSION_CODE, effectiveVersionCode: effectiveVer, hasOtaPlugin: true };
      }
    } catch {}
    return { nativeVersionCode: APP_VERSION_CODE, effectiveVersionCode: APP_VERSION_CODE, hasOtaPlugin: false };
  }

  async function fetchUpdateInfo() {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 4500);
    try {
      const res = await fetch(`${VERSION_CHECK_URL}?t=${Date.now()}`, { cache: 'no-store', signal: ctrl.signal });
      clearTimeout(t);
      if (!res.ok) throw new Error('status');
      const data = await res.json();
      const latest = Number(data.latestVersionCode || 0);
      const minSup = Number(data.minSupportedVersionCode || 0);
      const minNative = Number(data.minNativeVersionCode || 1);
      const verInfo = await getInstalledVersionInfo();
      const currentVer = verInfo.effectiveVersionCode;
      // Only require native APK reinstall if the ACTUAL Android PackageManager versionCode is below minNative (or OTA plugin is missing)
      const requiresNativeApk = !verInfo.hasOtaPlugin || minNative > verInfo.nativeVersionCode;
      const isForce = !!data.forceUpdate || minSup > currentVer;
      const hasUpdate = latest > currentVer || isForce || requiresNativeApk;
      return {
        hasUpdate,
        force: isForce,
        requiresNativeApk,
        latestVersionCode: latest,
        otaUrl: data.otaUrl || DEFAULT_OTA_URL,
        apkUrl: data.apkUrl || DEFAULT_APK_URL,
        notes: data.notes || '',
        versionName: data.latestVersionName || '',
      };
    } catch {
      clearTimeout(t);
      return { hasUpdate: false, offline: true };
    }
  }

  function startOtaOrApkUpdate(info) {
    if (!info.requiresNativeApk && OtaPlugin && typeof OtaPlugin.downloadAndApplyOta === 'function') {
      OtaPlugin.downloadAndApplyOta({ zipUrl: info.otaUrl || DEFAULT_OTA_URL, targetVersion: info.latestVersionCode });
      return true;
    }
    if (OtaPlugin && typeof OtaPlugin.downloadAndInstallApk === 'function') {
      OtaPlugin.downloadAndInstallApk({ apkUrl: info.apkUrl || DEFAULT_APK_URL });
      return true;
    }
    if (!info.requiresNativeApk && window.AndroidNativeUpdater && typeof window.AndroidNativeUpdater.downloadAndApplyOta === 'function') {
      window.AndroidNativeUpdater.downloadAndApplyOta(info.otaUrl || DEFAULT_OTA_URL, info.latestVersionCode);
      return true;
    }
    if (window.AndroidNativeUpdater && typeof window.AndroidNativeUpdater.downloadAndInstall === 'function') {
      window.AndroidNativeUpdater.downloadAndInstall(info.apkUrl || DEFAULT_APK_URL);
      return true;
    }
    return false;
  }

  async function checkAppUpdate(manual = false) {
    const info = await fetchUpdateInfo();
    if (info.hasUpdate && window.openComicUpdateModal) {
      window.openComicUpdateModal(info);
    } else if (manual) {
      showNativeToast(info.offline ? 'خطا در بررسی بروزرسانی؛ اینترنت را چک کنید.' : 'نسخه اپلیکیشن شما کاملاً به‌روز است!');
    }
  }

  window.AppUpdater = {
    currentVersionCode: APP_VERSION_CODE,
    check: checkAppUpdate,
    checkForLoadingUpdate: fetchUpdateInfo,
    startUpdate: startOtaOrApkUpdate,
    exitApp: () => {
      if (Plugins.App && Plugins.App.exitApp) Plugins.App.exitApp();
    },
  };

  initStatusBar();
})();
