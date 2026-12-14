// Telegram Mini App (WebApp) Integration
// Works seamlessly inside Telegram AND gracefully no-ops in regular browsers!
(function () {
  const tg = window.Telegram && window.Telegram.WebApp ? window.Telegram.WebApp : null;
  const isTelegram = !!(tg && (tg.initData || tg.platform && tg.platform !== 'unknown'));

  function init() {
    if (!tg) return;
    try {
      tg.ready();
      tg.expand();
      if (tg.setHeaderColor) tg.setHeaderColor('#f6ecd7');
      if (tg.setBackgroundColor) tg.setBackgroundColor('#f6ecd7');
      if (tg.disableVerticalSwipes) tg.disableVerticalSwipes();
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

  function shareInvite(roomCode, fallbackUrl) {
    const text = `🟡 بیا گل یا پوچ بزنیم!\nکد اتاق: ${roomCode}`;
    const shareUrl = `https://t.me/share/url?url=${encodeURIComponent(fallbackUrl)}&text=${encodeURIComponent(text)}`;
    if (tg && tg.openTelegramLink) {
      tg.openTelegramLink(shareUrl);
      return true;
    }
    return false;
  }

  init();

  window.TGApp = {
    isTelegram,
    getUserName,
    getStartRoomCode,
    haptic,
    setClosingGuard,
    shareInvite,
  };
})();
