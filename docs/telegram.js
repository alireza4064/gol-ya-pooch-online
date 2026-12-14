// Telegram Mini App (WebApp) Integration
// Works seamlessly inside Telegram AND gracefully in regular browsers!
(function () {
  const tg = window.Telegram && window.Telegram.WebApp ? window.Telegram.WebApp : null;
  const isTelegram = !!(tg && (tg.initData || (tg.platform && tg.platform !== 'unknown')));

  // Set this to 'https://t.me/YOUR_BOT/YOUR_APP' once you have your bot username
  // so invite links open directly inside Telegram Mini App via ?startapp=CODE!
  const MINI_APP_DIRECT_URL = '';

  function requestLandscapeFullscreen() {
    if (tg && tg.requestFullscreen) {
      try { tg.requestFullscreen(); } catch {}
    }
    if (tg && tg.unlockOrientation) {
      try { tg.unlockOrientation(); } catch {}
    }
    if (screen.orientation && screen.orientation.lock) {
      screen.orientation.lock('landscape').catch(() => {});
    }
  }

  function init() {
    if (!tg) return;
    try {
      tg.ready();
      tg.expand();
      if (tg.setHeaderColor) tg.setHeaderColor('#f6ecd7');
      if (tg.setBackgroundColor) tg.setBackgroundColor('#f6ecd7');
      if (tg.disableVerticalSwipes) tg.disableVerticalSwipes();
      if (tg.unlockOrientation) tg.unlockOrientation();
      if (isTelegram) document.documentElement.classList.add('in-telegram');
    } catch {}
  }

  function getUserName() {
    const u = tg && tg.initDataUnsafe && tg.initDataUnsafe.user;
    if (!u) return '';
    return [u.first_name, u.last_name].filter(Boolean).join(' ').trim().slice(0, 20);
  }

  function getStartRoomCode() {
    if (tg && tg.initDataUnsafe && tg.initDataUnsafe.start_param) {
      return String(tg.initDataUnsafe.start_param);
    }
    const params = new URLSearchParams(location.search);
    return params.get('tgWebAppStartParam') || params.get('startapp') || params.get('room') || '';
  }

  function haptic(kind = 'light') {
    if (!tg || !tg.HapticFeedback) return;
    try {
      if (kind === 'success' || kind === 'error' || kind === 'warning') {
        tg.HapticFeedback.notificationOccurred(kind);
      } else {
        tg.HapticFeedback.impactOccurred(kind);
      }
    } catch {}
  }

  function setClosingGuard(enabled) {
    if (!tg) return;
    try {
      if (enabled && tg.enableClosingConfirmation) tg.enableClosingConfirmation();
      if (!enabled && tg.disableClosingConfirmation) tg.disableClosingConfirmation();
    } catch {}
  }

  function buildInviteUrl(roomCode, fallbackWebUrl) {
    if (MINI_APP_DIRECT_URL) {
      return `${MINI_APP_DIRECT_URL}?startapp=${encodeURIComponent(roomCode)}`;
    }
    return fallbackWebUrl;
  }

  function shareInvite(roomCode, fallbackUrl) {
    const targetUrl = buildInviteUrl(roomCode, fallbackUrl);
    const text = `🟡 بیا گل یا پوچ بزنیم!\n🔑 کد اتاق: ${roomCode}\nروی لینک بزن و مستقیم وارد اتاق شو:`;
    const shareUrl = `https://t.me/share/url?url=${encodeURIComponent(targetUrl)}&text=${encodeURIComponent(text)}`;
    if (tg && tg.openTelegramLink) {
      tg.openTelegramLink(shareUrl);
      return true;
    }
    window.open(shareUrl, '_blank', 'noopener');
    return true;
  }

  init();

  window.TGApp = {
    isTelegram,
    getUserName,
    getStartRoomCode,
    haptic,
    setClosingGuard,
    shareInvite,
    requestLandscapeFullscreen,
  };
})();
