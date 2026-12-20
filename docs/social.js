// Persistent User Account, Match History, Friends List & Real-Time Cross-Platform Game Invites (Android + Telegram + Web)
(function () {
  const BROKER_URLS = [
    'wss://broker.emqx.io:8084/mqtt',
    'wss://broker.hivemq.com:8884/mqtt',
  ];
  const TOPIC_PREFIX = 'golyapooch/social/v1';
  const PUBLIC_WEB_URL = 'https://alireza4064.github.io/gol-ya-pooch-online/';

  const KEY_ACCOUNT = 'gyp_account_v1';
  const KEY_FRIENDS = 'gyp_friends_v1';
  const KEY_HISTORY = 'gyp_history_v1';

  function sanitizeHandle(raw) {
    const cleaned = String(raw || '')
      .trim()
      .toLowerCase()
      .replace(/^@+/, '')
      .replace(/[^a-z0-9_.-]/g, '')
      .slice(0, 20);
    return cleaned;
  }

  function generateDefaultHandle() {
    const rand = Math.floor(1000 + Math.random() * 9000);
    return `player_${rand}`;
  }

  function loadJson(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  function saveJson(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {}
  }

  class SocialManager {
    constructor() {
      this.account = this._loadOrCreateAccount();
      this.friends = loadJson(KEY_FRIENDS, []);
      this.history = loadJson(KEY_HISTORY, []);
      this.presenceMap = new Map(); // handle -> { online, name, avatar, ts }
      this.client = null;
      this.connected = false;
      this.onIncomingInvite = null;
      this.onUpdate = null;
      this.seenInvites = new Set();
    }

    _loadOrCreateAccount() {
      const saved = loadJson(KEY_ACCOUNT, null);
      const tgUser =
        window.Telegram &&
        window.Telegram.WebApp &&
        window.Telegram.WebApp.initDataUnsafe &&
        window.Telegram.WebApp.initDataUnsafe.user
          ? window.Telegram.WebApp.initDataUnsafe.user
          : null;

      if (saved && saved.handle) {
        if (tgUser && tgUser.username && !saved.tgUsername) {
          saved.tgUsername = sanitizeHandle(tgUser.username);
          saveJson(KEY_ACCOUNT, saved);
        }
        return saved;
      }

      const tgHandle = tgUser && tgUser.username ? sanitizeHandle(tgUser.username) : '';
      const savedName = localStorage.getItem('gyp_name') || '';
      const savedAvatar = localStorage.getItem('gyp_avatar') || '3';
      const account = {
        handle: tgHandle || generateDefaultHandle(),
        displayName: savedName || (tgUser ? [tgUser.first_name, tgUser.last_name].filter(Boolean).join(' ').trim() : ''),
        avatar: savedAvatar,
        tgUsername: tgHandle,
        email: '',
        authProvider: tgHandle ? 'telegram' : 'guest',
        onboarded: !!savedName,
        createdAt: Date.now(),
        stats: { played: 0, wins: 0, losses: 0 },
      };
      saveJson(KEY_ACCOUNT, account);
      return account;
    }

    signInWithEmail({ email, displayName = '', avatar = '3', provider = 'email' }) {
      const cleanEmail = String(email || '').trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        return { ok: false, error: 'لطفاً یک ایمیل معتبر وارد کنید (مثلاً name@gmail.com).' };
      }
      const prefix = cleanEmail.split('@')[0];
      const derivedName = String(displayName || '').trim().slice(0, 20) || prefix.slice(0, 20);
      const derivedHandle = sanitizeHandle(prefix) || this.account.handle;

      this.account.email = cleanEmail;
      this.account.authProvider = provider === 'google' ? 'google' : 'email';
      this.account.displayName = derivedName;
      this.account.avatar = String(avatar || this.account.avatar || '3').slice(0, 4);
      this.account.onboarded = true;
      if (derivedHandle.length >= 3 && (!this.account.handle || this.account.handle.startsWith('player_'))) {
        this.account.handle = derivedHandle;
      }

      try {
        localStorage.setItem('gyp_name', this.account.displayName);
        localStorage.setItem('gyp_avatar', this.account.avatar);
        localStorage.setItem('gyp_onboarded', '1');
      } catch {}
      saveJson(KEY_ACCOUNT, this.account);
      if (this.connected && this.client) this._publishPresence(true);
      if (this.onUpdate) this.onUpdate();
      return { ok: true, account: this.account };
    }

    logout() {
      this.account.onboarded = false;
      this.account.email = '';
      this.account.authProvider = 'guest';
      try {
        localStorage.removeItem('gyp_name');
        localStorage.removeItem('gyp_onboarded');
      } catch {}
      saveJson(KEY_ACCOUNT, this.account);
      if (this.onUpdate) this.onUpdate();
    }

    init({ onIncomingInvite, onUpdate }) {
      this.onIncomingInvite = onIncomingInvite;
      this.onUpdate = onUpdate;
      this.connect();
    }

    getAccount() {
      return this.account;
    }

    updateAccount({ displayName, avatar, handle, tgUsername }) {
      const prevHandle = this.account.handle;
      if (displayName !== undefined) {
        this.account.displayName = String(displayName || '').trim().slice(0, 20) || this.account.displayName || 'بازیکن';
        this.account.onboarded = true;
        try {
          localStorage.setItem('gyp_name', this.account.displayName);
          localStorage.setItem('gyp_onboarded', '1');
        } catch {}
      }
      if (avatar !== undefined) {
        this.account.avatar = String(avatar || '3').slice(0, 4);
        try { localStorage.setItem('gyp_avatar', this.account.avatar); } catch {}
      }
      if (handle !== undefined) {
        const clean = sanitizeHandle(handle);
        if (clean.length >= 3) {
          this.account.handle = clean;
        }
      }
      if (tgUsername !== undefined) {
        this.account.tgUsername = sanitizeHandle(tgUsername);
      }
      saveJson(KEY_ACCOUNT, this.account);

      if (this.connected && this.client) {
        if (prevHandle !== this.account.handle) {
          this.client.unsubscribe(`${TOPIC_PREFIX}/u/${prevHandle}/invite`);
          this.client.subscribe(`${TOPIC_PREFIX}/u/${this.account.handle}/invite`);
        }
        this._publishPresence(true);
      }
      if (this.onUpdate) this.onUpdate();
      return this.account;
    }

    getFriends() {
      return this.friends.map((f) => {
        const p = this.presenceMap.get(f.handle);
        const isOnline = !!(p && p.online && Date.now() - (p.ts || 0) < 180000);
        return {
          ...f,
          online: isOnline,
          avatar: (p && p.avatar) || f.avatar || '3',
          displayName: (p && p.name) || f.displayName || f.handle,
        };
      });
    }

    addFriend({ handle, displayName = '', avatar = '3', tgUsername = '' }) {
      const clean = sanitizeHandle(handle);
      if (clean.length < 3) {
        return { ok: false, error: 'آیدی دوست باید حداقل ۳ کاراکتر انگلیسی یا عدد باشد.' };
      }
      if (clean === this.account.handle) {
        return { ok: false, error: 'نمی‌توانی آیدی خودت را اضافه کنی!' };
      }
      const existing = this.friends.find((f) => f.handle === clean);
      if (existing) {
        if (displayName) existing.displayName = displayName;
        if (avatar) existing.avatar = avatar;
        if (tgUsername) existing.tgUsername = sanitizeHandle(tgUsername);
        saveJson(KEY_FRIENDS, this.friends);
        if (this.onUpdate) this.onUpdate();
        return { ok: true, already: true, friend: existing };
      }

      const friend = {
        handle: clean,
        displayName: String(displayName || clean).slice(0, 20),
        avatar: String(avatar || '3').slice(0, 4),
        tgUsername: sanitizeHandle(tgUsername || clean),
        addedAt: Date.now(),
      };
      this.friends.unshift(friend);
      saveJson(KEY_FRIENDS, this.friends);

      if (this.connected && this.client) {
        this.client.subscribe(`${TOPIC_PREFIX}/u/${clean}/presence`);
      }
      if (this.onUpdate) this.onUpdate();
      return { ok: true, friend };
    }

    removeFriend(handle) {
      const clean = sanitizeHandle(handle);
      this.friends = this.friends.filter((f) => f.handle !== clean);
      saveJson(KEY_FRIENDS, this.friends);
      if (this.connected && this.client) {
        this.client.unsubscribe(`${TOPIC_PREFIX}/u/${clean}/presence`);
      }
      if (this.onUpdate) this.onUpdate();
    }

    getHistory() {
      return this.history;
    }

    recordMatch({ roomCode, mode, myTeam, won, myScore, oppScore, players }) {
      const entry = {
        id: `m_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        roomCode: String(roomCode || '----'),
        mode: String(mode || '1v1'),
        myTeam,
        won: !!won,
        myScore: Number(myScore || 0),
        oppScore: Number(oppScore || 0),
        ts: Date.now(),
        players: (players || []).map((p) => ({
          name: p.name || 'بازیکن',
          handle: sanitizeHandle(p.handle || ''),
          avatar: p.avatar || '3',
          team: p.team || 'A',
          isBot: !!p.isBot,
        })),
      };

      // Avoid duplicate entry for same room within 8 seconds
      if (this.history[0] && this.history[0].roomCode === entry.roomCode && Date.now() - this.history[0].ts < 8000) {
        return;
      }

      this.history.unshift(entry);
      if (this.history.length > 40) this.history = this.history.slice(0, 40);
      saveJson(KEY_HISTORY, this.history);

      this.account.stats = this.account.stats || { played: 0, wins: 0, losses: 0 };
      this.account.stats.played += 1;
      if (won) this.account.stats.wins += 1;
      else this.account.stats.losses += 1;
      saveJson(KEY_ACCOUNT, this.account);

      if (this.onUpdate) this.onUpdate();
    }

    connect() {
      if (typeof window.mqtt === 'undefined') return;
      if (this.client && this.connected) return;

      const tryBroker = (idx) => {
        if (idx >= BROKER_URLS.length) return;
        const url = BROKER_URLS[idx];
        const clientId = `gypsoc_${this.account.handle}_${Math.random().toString(36).slice(2, 7)}`;
        const willPayload = JSON.stringify({
          online: false,
          name: this.account.displayName || this.account.handle,
          avatar: this.account.avatar,
          ts: Date.now(),
        });

        const c = window.mqtt.connect(url, {
          clientId,
          clean: true,
          connectTimeout: 7000,
          reconnectPeriod: 4000,
          keepalive: 30,
          will: {
            topic: `${TOPIC_PREFIX}/u/${this.account.handle}/presence`,
            payload: willPayload,
            qos: 0,
            retain: true,
          },
        });

        let settled = false;
        c.on('connect', () => {
          settled = true;
          this.client = c;
          this.connected = true;
          c.subscribe(`${TOPIC_PREFIX}/u/${this.account.handle}/invite`);
          for (const f of this.friends) {
            c.subscribe(`${TOPIC_PREFIX}/u/${f.handle}/presence`);
          }
          this._publishPresence(true);
          if (this.onUpdate) this.onUpdate();
        });

        c.on('message', (topic, buf) => {
          let data;
          try {
            data = JSON.parse(buf.toString());
          } catch {
            return;
          }
          if (topic.endsWith('/presence')) {
            const parts = topic.split('/');
            const handle = parts[parts.length - 2];
            if (handle) {
              this.presenceMap.set(handle, data);
              if (this.onUpdate) this.onUpdate();
            }
          } else if (topic.endsWith('/invite')) {
            if (!data || !data.id || !data.roomCode) return;
            if (this.seenInvites.has(data.id)) return;
            if (Date.now() - (data.ts || 0) > 120000) return; // ignore stale invites older than 2 min
            this.seenInvites.add(data.id);
            if (this.onIncomingInvite) this.onIncomingInvite(data);
          }
        });

        c.on('error', () => {
          if (!settled) {
            try { c.end(true); } catch {}
            tryBroker(idx + 1);
          }
        });
      };

      tryBroker(0);

      // Keep presence fresh every 45s
      setInterval(() => {
        if (this.connected && this.client) this._publishPresence(true);
      }, 45000);
    }

    _publishPresence(online) {
      if (!this.client || !this.connected) return;
      const payload = JSON.stringify({
        online: !!online,
        name: this.account.displayName || this.account.handle,
        avatar: this.account.avatar || '3',
        ts: Date.now(),
      });
      this.client.publish(`${TOPIC_PREFIX}/u/${this.account.handle}/presence`, payload, { retain: true, qos: 0 });
    }

    sendLiveInvite(targetHandle, { roomCode, mode = '1v1' }) {
      const clean = sanitizeHandle(targetHandle);
      if (!clean || !roomCode) return false;
      const payload = {
        id: `inv_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        fromHandle: this.account.handle,
        fromName: this.account.displayName || this.account.handle,
        fromAvatar: this.account.avatar || '3',
        roomCode: String(roomCode).toUpperCase(),
        mode,
        ts: Date.now(),
      };
      if (this.client && this.connected) {
        this.client.publish(`${TOPIC_PREFIX}/u/${clean}/invite`, JSON.stringify(payload), { qos: 1, retain: false });
        return true;
      }
      return false;
    }

    openTelegramInvite(friend, roomCode) {
      const inviteUrl = `${PUBLIC_WEB_URL}?room=${encodeURIComponent(roomCode)}`;
      const text = `🟡 سلام ${friend.displayName || ''}! بیا گل یا پوچ بزنیم!\n🔑 کد اتاق: ${roomCode}\nروی لینک بزن و مستقیم وارد اتاق شو:`;
      const shareUrl = `https://t.me/share/url?url=${encodeURIComponent(inviteUrl)}&text=${encodeURIComponent(text)}`;
      const tg = window.Telegram && window.Telegram.WebApp;
      if (tg && tg.openTelegramLink) {
        tg.openTelegramLink(shareUrl);
        return;
      }
      window.open(shareUrl, '_blank', 'noopener');
    }
  }

  window.Social = new SocialManager();
})();
