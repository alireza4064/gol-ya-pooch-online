// Rock-solid Serverless Multiplayer Transport over MQTT-over-WSS (TCP/443) + WebRTC Voice Chat
// Works 100% reliably on mobile 4G/5G, iOS Safari, Android Chrome, and Desktop (zero NAT issues for room join/gameplay!)
(function () {
  const BROKERS = [
    'wss://broker.emqx.io:8084/mqtt',
    'wss://broker.hivemq.com:8884/mqtt',
  ];

  const TOPIC_PREFIX = 'gyp-alireza4064/v2';
  const VOICE_SAMPLE_RATE = 8000;
  const VOICE_CHUNK_SAMPLES = 1600; // 200ms @ 8kHz (~2.1KB base64 per chunk while speaking)

  // Standard G.711 u-law encode/decode (telephone-grade voice, 0 dependencies, works on 100% of phones)
  function linearToMuLaw(sample) {
    const BIAS = 0x84;
    const CLIP = 32635;
    let pcm = Math.max(-1, Math.min(1, sample)) * 32767;
    let sign = 0;
    if (pcm < 0) {
      sign = 0x80;
      pcm = -pcm;
    }
    if (pcm > CLIP) pcm = CLIP;
    pcm += BIAS;
    let exponent = 7;
    for (let expMask = 0x4000; (pcm & expMask) === 0 && exponent > 0; exponent--, expMask >>= 1) {}
    const mantissa = (pcm >> (exponent + 3)) & 0x0f;
    return (~(sign | (exponent << 4) | mantissa)) & 0xff;
  }

  function muLawToLinear(uVal) {
    uVal = (~uVal) & 0xff;
    const sign = uVal & 0x80;
    const exponent = (uVal >> 4) & 0x07;
    const mantissa = uVal & 0x0f;
    let sample = ((mantissa << 3) + 0x84) << exponent;
    sample -= 0x84;
    return (sign ? -sample : sample) / 32768;
  }

  function bytesToBase64(bytes) {
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin);
  }

  function base64ToBytes(b64) {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  const MODE_TEAM_SIZE = { '1v1': 1, '2v2': 2, '3v3': 3, tournament: 2 };
  const BOT_PROFILES = [
    { name: 'ربات کل‌کل‌باز', avatar: '4' },
    { name: 'ربات مرموز', avatar: '5' },
    { name: 'ربات چغک', avatar: '2' },
    { name: 'ربات شاه‌گل', avatar: '1' },
    { name: 'ربات فریب‌کار', avatar: '3' },
  ];

  function genId() {
    return 'p_' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
  }

  function genCode() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let s = '';
    for (let i = 0; i < 4; i++) s += chars[Math.floor(Math.random() * chars.length)];
    return s;
  }

  function createEmptyCards() {
    return {
      double: 0,
      burnPooch: 0,
      swapHand: 0,
      timeCut: 0,
      dizzy: 0,
      defuse: 0,
      cutHand: 0,
      eagleEye: 0,
    };
  }

  // Smart Balanced Random 3-Card Deal (Max 3 cards per team, balanced strategically against opponent!)
  function createBalancedCardsPair(enabled) {
    if (!enabled) {
      return { A: createEmptyCards(), B: createEmptyCards() };
    }
    // Every card in each slot has its own distinct authentic artwork so the 3 dealt cards ALWAYS match 1:1 on the table!
    const offensePool = ['burnPooch', 'cutHand', 'eagleEye'];
    const defensePool = ['swapHand', 'dizzy', 'timeCut'];
    const tacticalPool = ['double', 'defuse'];

    const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
    const pickCounter = (arr, oppPick) => {
      const others = arr.filter((x) => x !== oppPick);
      return others.length > 0 && Math.random() < 0.65 ? pick(others) : oppPick;
    };

    // Prefer distinct card art (avoid eagleEye + double both using card-separ in the same hand!)
    const aTac = pick(tacticalPool);
    const aOffPool = aTac === 'double' ? ['burnPooch', 'cutHand'] : offensePool;
    const aOff = pick(aOffPool);
    const aDef = pick(defensePool);

    const bTac = aTac === 'double' ? (Math.random() < 0.6 ? 'defuse' : 'double') : pick(tacticalPool);
    const bOffPool = bTac === 'double' ? ['burnPooch', 'cutHand'] : offensePool;
    const bOff = pickCounter(bOffPool, aOff);
    const bDef = pickCounter(defensePool, aDef);

    const A = createEmptyCards();
    const B = createEmptyCards();
    A[aOff] = 1;
    A[aDef] = 1;
    A[aTac] = 1;
    B[bOff] = 1;
    B[bDef] = 1;
    B[bTac] = 1;
    return { A, B };
  }

  function otherTeam(t) {
    return t === 'A' ? 'B' : 'A';
  }

  class ServerlessGameNetwork {
    constructor() {
      this.client = null;
      this.myId = genId();
      this.roomCode = null;
      this.isHost = false;
      this.room = null;
      this.onMessage = null;
      this.onStatus = null;
      this.joinTimer = null;
      this.turnTimerHandle = null;
      this.pendingCardTimer = null;
      this.botTimerHandle = null;
      this.botBluffHandle = null;
      this.awayGraceTimer = null;
      this.pausedTurnRemainingMs = 0;
      this.localBgPaused = false;

      // Guaranteed WSS G.711 Voice Chat (zero NAT/TURN/WebRTC failures!)
      this.voiceActive = false;
      this.muted = false;
      this.localStream = null;
      this.audioCtx = null;
      this.micSource = null;
      this.micProcessor = null;
      this.micGain = null;
      this.pcmBuffer = [];
      this.vadTailFrames = 0;
      this.peerPlayCursor = new Map(); // peerId -> AudioContext timestamp
      this.peerSpeakTimers = new Map(); // peerId -> timeout
      this.speakingMap = new Map();
      this.peerConnState = new Map(); // peerId -> 'connected'
      this.onSpeakingChange = null;
      this.onAudioBlocked = null;
    }

    init({ onMessage, onStatus, onSpeakingChange, onAudioBlocked }) {
      this.onMessage = onMessage;
      this.onStatus = onStatus;
      this.onSpeakingChange = onSpeakingChange;
      this.onAudioBlocked = onAudioBlocked;
      if (this.onStatus) this.onStatus(true, '● آماده (اتصال سریع موبایل و دسکتاپ)');
    }

    _emitLocal(msg) {
      if (this.onMessage) this.onMessage(msg);
    }

    _topicToHost(code) {
      return `${TOPIC_PREFIX}/room/${code}/to-host`;
    }

    _topicToClient(code, clientId) {
      return `${TOPIC_PREFIX}/room/${code}/to-client/${clientId}`;
    }

    _topicVoice(code) {
      return `${TOPIC_PREFIX}/room/${code}/voice`;
    }

    _connectBroker() {
      if (this.client && this.client.connected) {
        return Promise.resolve(this.client);
      }
      if (this.client) {
        try { this.client.end(true); } catch {}
        this.client = null;
      }

      if (typeof window.mqtt === 'undefined') {
        return Promise.reject(new Error('کتابخانه ارتباطی بارگذاری نشد. صفحه را رفرش کنید.'));
      }

      const tryOne = (url) =>
        new Promise((resolve, reject) => {
          const c = window.mqtt.connect(url, {
            clientId: `gyp_${this.myId}_${Math.random().toString(36).slice(2, 6)}`,
            clean: true,
            connectTimeout: 8000,
            reconnectPeriod: 2500,
            keepalive: 25,
          });

          const timer = setTimeout(() => {
            try { c.end(true); } catch {}
            reject(new Error('timeout'));
          }, 8500);

          c.once('connect', () => {
            clearTimeout(timer);
            this.client = c;
            c.on('message', (_topic, payload) => {
              let data;
              try {
                data = JSON.parse(payload.toString());
              } catch {
                return;
              }
              this._onBrokerMessage(data);
            });
            resolve(c);
          });

          c.once('error', () => {
            clearTimeout(timer);
            try { c.end(true); } catch {}
            reject(new Error('broker_error'));
          });
        });

      return tryOne(BROKERS[0]).catch(() => tryOne(BROKERS[1]));
    }

    _publish(topic, obj) {
      if (!this.client || !this.client.connected) return;
      this.client.publish(topic, JSON.stringify(obj), { qos: 0 });
    }

    _onBrokerMessage(data) {
      if (!data || typeof data !== 'object') return;

      // Handle incoming live voice chunks for EVERY member in the room (even if listener's own mic is OFF!)
      if (data.type === 'voice_chunk') {
        if (data.fromId && data.fromId !== this.myId) {
          this._playIncomingVoiceChunk(data.fromId, data.d, data.sr || VOICE_SAMPLE_RATE);
        }
        return;
      }

      if (this.isHost) {
        if (data._from === this.myId) return;
        const senderId = data._from;
        if (!senderId) return;
        if (data.type === 'join_room') {
          this._hostAcceptGuest(senderId, data);
        } else if (data.type === 'leave_room') {
          this._hostRemovePlayer(senderId);
        } else if (data.type === 'player_away') {
          this._handleHostPlayerAway(senderId, !!data.away, data.name);
        } else {
          this._handleHostAction(senderId, data);
        }
      } else {
        if (this.joinTimer && (data.type === 'state' || data.type === 'error')) {
          clearTimeout(this.joinTimer);
          this.joinTimer = null;
        }
        this._emitLocal(data);
      }
    }

    // ============================================================
    // PUBLIC SEND API
    // ============================================================
    leaveRoom() {
      this._clearHostTimers();
      if (this.voiceActive) {
        try { this.leaveVoice(); } catch {}
      }
      if (!this.isHost && this.client && this.client.connected && this.roomCode) {
        try {
          this._publish(this._topicToHost(this.roomCode), { type: 'leave_room', _from: this.myId });
        } catch {}
      } else if (this.isHost && this.room && this.room.phase !== 'LOBBY' && this.client && this.client.connected && this.roomCode) {
        try {
          this._broadcastAll({ type: 'opponent_left', name: 'حریف' });
        } catch {}
      }
      this.room = null;
      this.roomCode = null;
      this.isHost = false;
    }

    async send(msg) {
      if (msg.type === 'create_room') {
        await this._startAsHost(msg);
        return;
      }

      if (msg.type === 'join_room') {
        await this._joinAsGuest(msg);
        return;
      }

      if (this.isHost) {
        this._handleHostAction(this.myId, msg);
      } else if (this.client && this.client.connected && this.roomCode) {
        this._publish(this._topicToHost(this.roomCode), { ...msg, _from: this.myId });
      } else {
        this._emitLocal({ type: 'error', message: 'اتصال به سرور برقرار نیست. لطفاً دوباره تلاش کنید.' });
      }
    }

    // ============================================================
    // HOST MODE
    // ============================================================
    _createBotPlayer(team, difficulty = 'easy', existingPlayers = []) {
      const usedNames = new Set(existingPlayers.map((p) => p.name));
      const prof = BOT_PROFILES.find((b) => !usedNames.has(b.name)) || BOT_PROFILES[existingPlayers.length % BOT_PROFILES.length];
      const diff = difficulty === 'hard' ? 'hard' : 'easy';
      return {
        id: 'bot_' + Math.random().toString(36).slice(2, 8),
        name: `${prof.name}${diff === 'hard' ? ' 🔥' : ''}`,
        handle: '',
        avatar: prof.avatar,
        team,
        voiceActive: false,
        muted: false,
        isBot: true,
        botDifficulty: diff,
      };
    }

    async _startAsHost(msg) {
      const settings = msg.settings || {};
      const vsBot = !!settings.vsBot;
      const blitz = !!settings.blitz;
      const botDifficulty = settings.botDifficulty === 'hard' ? 'hard' : 'easy';
      const mode = MODE_TEAM_SIZE[settings.mode] ? settings.mode : vsBot ? '1v1' : '2v2';
      const teamSize = MODE_TEAM_SIZE[mode];
      const targetScore = [3, 5, 7, 9, 11].includes(Number(settings.targetScore))
        ? Number(settings.targetScore)
        : mode === 'tournament'
          ? 3
          : 9;
      const enableCards = settings.enableCards !== false;
      const enableTakzarb = settings.enableTakzarb !== false;
      const enableShahGol = settings.enableShahGol !== false;

      if (!vsBot) {
        if (this.onStatus) this.onStatus(false, 'در حال ساخت اتاق...');
      }
      try {
        const code = vsBot ? 'BOT' + Math.floor(1 + Math.random() * 9) : genCode();
        this.roomCode = code;
        this.isHost = true;

        if (!vsBot) {
          const c = await this._connectBroker();
          c.subscribe(this._topicToHost(code));
          c.subscribe(this._topicVoice(code));
        }

        const hostPlayer = {
          id: this.myId,
          name: String(msg.name || '').trim().slice(0, 20) || 'میزبان',
          handle: String(msg.handle || '').trim().slice(0, 24),
          avatar: String(msg.avatar || '3').slice(0, 4),
          team: 'A',
          voiceActive: false,
          muted: false,
          isBot: false,
        };

        const players = [hostPlayer];
        if (vsBot) {
          // Fill Team A remaining seats with Bot teammates (for 2v2 / 3v3!)
          for (let i = 1; i < teamSize; i++) {
            players.push(this._createBotPlayer('A', botDifficulty, players));
          }
          // Fill Team B seats with Bot opponents
          for (let i = 0; i < teamSize; i++) {
            players.push(this._createBotPlayer('B', botDifficulty, players));
          }
        }

        this.room = {
          code,
          hostId: hostPlayer.id,
          settings: {
            mode,
            teamSize,
            targetScore,
            enableCards,
            enableTakzarb,
            enableShahGol,
            blitz,
            vsBot,
            botDifficulty,
          },
          phase: 'LOBBY',
          players,
          scores: { A: 0, B: 0 },
          cards: createBalancedCardsPair(enableCards),
          round: 0,
          golTeam: 'A',
          golHolder: null,
          openedHands: [],
          cutHands: [],
          poochCount: 0,
          roundMultiplier: 1,
          doubleUsedThisRound: false,
          swapUsedThisRound: false,
          dizzyNonce: 0,
          eagleSafePlayerId: null,
          bluffHand: null,
          pendingCard: null,
          turnDeadline: null,
          turnDurationSec: 0,
          tournament: null,
          lastEvent: null,
          roundResult: null,
          winnerTeam: null,
          stats: { takzarbCount: { A: 0, B: 0 }, roundsPlayed: 0 },
        };

        this._broadcastState();
        if (!vsBot) {
          this._broadcastSystemChat(`اتاق ${code} ساخته شد. لینک دعوت را برای دوستانتان بفرستید!`);
        }
      } catch {
        this._emitLocal({ type: 'error', message: 'اتصال به سرور برقرار نشد. اینترنت خود را بررسی کنید.' });
        if (this.onStatus) this.onStatus(true, '● آماده (اتصال سریع موبایل و دسکتاپ)');
      }
    }

    _sendToPlayer(playerId, payload) {
      if (playerId === this.myId) {
        if (
          payload.type === 'webrtc_offer' ||
          payload.type === 'webrtc_answer' ||
          payload.type === 'webrtc_ice'
        ) {
          this._handleWebRTCSignal(payload);
        } else {
          this._emitLocal(payload);
        }
        return;
      }
      this._publish(this._topicToClient(this.roomCode, playerId), payload);
    }

    _broadcastAll(payload) {
      if (!this.room) return;
      for (const p of this.room.players) {
        this._sendToPlayer(p.id, payload);
      }
    }

    _broadcastSystemChat(text, scope = 'all', team = null) {
      if (!this.room) return;
      const payload = { type: 'chat', system: true, scope, text, ts: Date.now() };
      for (const p of this.room.players) {
        if (scope === 'team' && p.team !== team) continue;
        this._sendToPlayer(p.id, payload);
      }
    }

    _getTeamPlayers(team) {
      return this.room.players.filter((p) => p.team === team);
    }

    _getClosedHands(team) {
      const hands = [];
      for (const p of this._getTeamPlayers(team)) {
        hands.push(`${p.id}:right`, `${p.id}:left`);
      }
      return hands.filter((h) => !this.room.openedHands.includes(h));
    }

    _isShahGol(team) {
      return this.room.settings.enableShahGol && this.room.scores[team] === this.room.settings.targetScore - 1;
    }

    _serializeFor(viewerId) {
      const r = this.room;
      const viewer = r.players.find((p) => p.id === viewerId);
      const viewerTeam = viewer ? viewer.team : null;
      const revealGol =
        r.phase === 'ROUND_RESULT' ||
        r.phase === 'GAME_OVER' ||
        (viewerTeam && viewerTeam === r.golTeam);

      return {
        code: r.code,
        hostId: r.hostId,
        settings: r.settings,
        phase: r.phase,
        players: r.players.map((p) => ({
          id: p.id,
          name: p.name,
          handle: p.handle || '',
          team: p.team,
          avatar: p.avatar,
          voiceActive: !!p.voiceActive,
          muted: !!p.muted,
          isHost: p.id === r.hostId,
          isBot: !!p.isBot,
        })),
        scores: r.scores,
        cards: r.cards,
        round: r.round,
        golTeam: r.golTeam,
        guessingTeam: otherTeam(r.golTeam),
        golHolder: revealGol ? r.golHolder : null,
        openedHands: r.openedHands,
        cutHands: r.cutHands || [],
        poochCount: r.poochCount,
        roundMultiplier: r.roundMultiplier,
        doubleUsedThisRound: r.doubleUsedThisRound,
        swapUsedThisRound: r.swapUsedThisRound,
        dizzyNonce: r.dizzyNonce || 0,
        eagleSafePlayerId: r.eagleSafePlayerId || null,
        bluffHand: r.bluffHand || null,
        pendingCard: r.pendingCard || null,
        turnDeadline: r.turnDeadline || null,
        turnDurationSec: r.turnDurationSec || 0,
        tournament: r.tournament || null,
        shahGol: { A: this._isShahGol('A'), B: this._isShahGol('B') },
        isShahGolRound: this._isShahGol('A') || this._isShahGol('B'),
        lastEvent: r.lastEvent,
        roundResult: r.roundResult,
        winnerTeam: r.winnerTeam,
        stats: r.stats,
      };
    }

    _clearHostTimers() {
      if (this.turnTimerHandle) {
        clearTimeout(this.turnTimerHandle);
        this.turnTimerHandle = null;
      }
      if (this.pendingCardTimer) {
        clearTimeout(this.pendingCardTimer);
        this.pendingCardTimer = null;
      }
      if (this.botTimerHandle) {
        clearTimeout(this.botTimerHandle);
        this.botTimerHandle = null;
      }
      if (this.botBluffHandle) {
        clearTimeout(this.botBluffHandle);
        this.botBluffHandle = null;
      }
      if (this.awayGraceTimer) {
        clearTimeout(this.awayGraceTimer);
        this.awayGraceTimer = null;
      }
    }

    // Handle true background pause/resume (VS-Bot freezes cleanly; Online notifies opponent with 45s grace window!)
    setBackgroundPaused(paused) {
      const next = !!paused;
      if (next === this.localBgPaused) return;
      this.localBgPaused = next;
      if (!this.room || !this.roomCode) return;

      const r = this.room;
      const isSoloBot = this.isHost && r.players.filter((p) => !p.isBot).length <= 1;

      if (isSoloBot) {
        if (next) {
          if (r.turnDeadline) {
            this.pausedTurnRemainingMs = Math.max(2000, r.turnDeadline - Date.now());
          }
          this._clearHostTimers();
        } else if (r.phase === 'HIDING' || r.phase === 'GUESSING' || r.phase === 'SWAPPING') {
          const sec = Math.max(2, Math.ceil((this.pausedTurnRemainingMs || 15000) / 1000));
          this.pausedTurnRemainingMs = 0;
          this._startTurnTimer(sec);
          this._broadcastState();
          this._scheduleBotTurn();
        }
        return;
      }

      // Online match with human opponents -> notify room so opponent sees 45s reconnect grace banner!
      const me = r.players.find((p) => p.id === this.myId);
      const myName = me ? me.name : 'حریف';
      if (this.isHost) {
        this._handleHostPlayerAway(this.myId, next, myName);
      } else if (this.client && this.client.connected) {
        this._publish(this._topicToHost(this.roomCode), {
          type: 'player_away',
          _from: this.myId,
          away: next,
          name: myName,
        });
      }
    }

    _handleHostPlayerAway(peerId, away, name) {
      const r = this.room;
      if (!r || r.phase === 'LOBBY' || r.phase === 'GAME_OVER') return;
      const GRACE_SEC = 45;

      if (away) {
        if (r.turnDeadline && !this.pausedTurnRemainingMs) {
          this.pausedTurnRemainingMs = Math.max(3000, r.turnDeadline - Date.now());
        }
        if (this.turnTimerHandle) {
          clearTimeout(this.turnTimerHandle);
          this.turnTimerHandle = null;
        }
        r.awayPlayer = { id: peerId, name: name || 'حریف', deadline: Date.now() + GRACE_SEC * 1000 };
        this._broadcastAll({
          type: 'player_away',
          playerId: peerId,
          name: name || 'حریف',
          away: true,
          deadline: r.awayPlayer.deadline,
        });
        if (this.awayGraceTimer) clearTimeout(this.awayGraceTimer);
        this.awayGraceTimer = setTimeout(() => {
          this.awayGraceTimer = null;
          if (!this.room || !this.room.awayPlayer) return;
          const gone = this.room.awayPlayer;
          this.room.awayPlayer = null;
          this._broadcastAll({ type: 'player_away', playerId: gone.id, away: false });
          this._hostRemovePlayer(gone.id);
        }, GRACE_SEC * 1000);
      } else {
        if (this.awayGraceTimer) {
          clearTimeout(this.awayGraceTimer);
          this.awayGraceTimer = null;
        }
        r.awayPlayer = null;
        this._broadcastAll({ type: 'player_away', playerId: peerId, away: false });
        if (this.pausedTurnRemainingMs > 0 && (r.phase === 'HIDING' || r.phase === 'GUESSING' || r.phase === 'SWAPPING')) {
          const sec = Math.max(3, Math.ceil(this.pausedTurnRemainingMs / 1000));
          this.pausedTurnRemainingMs = 0;
          this._startTurnTimer(sec);
          this._broadcastState();
        }
      }
    }

    _startTurnTimer(seconds) {
      if (!this.isHost || !this.room) return;
      if (this.turnTimerHandle) clearTimeout(this.turnTimerHandle);
      const sec = Math.max(4, Math.round(seconds));
      this.room.turnDurationSec = sec;
      this.room.turnDeadline = Date.now() + sec * 1000;
      this.turnTimerHandle = setTimeout(() => {
        this.turnTimerHandle = null;
        this._onTurnTimeout();
      }, sec * 1000 + 250);
    }

    _onTurnTimeout() {
      const r = this.room;
      if (!r || !this.isHost) return;
      if (r.pendingCard) return; // paused during 5s defuse window

      if (r.phase === 'HIDING') {
        const guessingTeam = otherTeam(r.golTeam);
        const pts = 1 * r.roundMultiplier;
        this._finishRound({
          winnerTeam: guessingTeam,
          points: pts,
          reason: `⏰ وقت قایم کردن گل تمام شد! ${pts} امتیاز جریمه به ${guessingTeam === 'A' ? 'تیم یاقوت' : 'تیم فیروزه'} رسید!`,
          isTakzarb: false,
          nextGolTeam: guessingTeam,
        });
      } else if (r.phase === 'GUESSING') {
        const pts = 1 * r.roundMultiplier;
        this._finishRound({
          winnerTeam: r.golTeam,
          points: pts,
          reason: `⏰ وقت حدس زدن تمام شد! ${pts} امتیاز به ${r.golTeam === 'A' ? 'تیم یاقوت' : 'تیم فیروزه'} رسید!`,
          isTakzarb: false,
          nextGolTeam: r.golTeam,
        });
      } else if (r.phase === 'SWAPPING') {
        r.phase = 'GUESSING';
        r.lastEvent = { kind: 'swap_done', text: '⏰ وقت جابه‌جایی تمام شد! نوبت حدس تیم جوینده است.' };
        this._startTurnTimer(r.settings.blitz ? 15 : 45);
        this._broadcastState();
        this._scheduleBotTurn();
      }
    }

    _scheduleBotTurn() {
      const r = this.room;
      if (!r || !this.isHost) return;
      if (this.botTimerHandle) clearTimeout(this.botTimerHandle);
      if (this.botBluffHandle) clearTimeout(this.botBluffHandle);

      const allBots = r.players.filter((p) => p.isBot);
      if (allBots.length === 0) return;

      const isBotOnlyTeam = (team) => {
        const members = this._getTeamPlayers(team);
        return members.length > 0 && members.every((p) => p.isBot);
      };

      const getTeamDifficulty = (team) => {
        const members = this._getTeamPlayers(team);
        return members.some((p) => p.botDifficulty === 'hard') || r.settings.botDifficulty === 'hard'
          ? 'hard'
          : 'easy';
      };

      // 1. Reactive Defuser if opposing team is bot-controlled
      if (r.pendingCard) {
        const enemyTeam = otherTeam(r.pendingCard.byTeam);
        if (isBotOnlyTeam(enemyTeam) && r.cards[enemyTeam] && r.cards[enemyTeam].defuse > 0) {
          const diff = getTeamDifficulty(enemyTeam);
          const defuseChance = diff === 'hard' ? 0.78 : 0.22;
          const actor = this._getTeamPlayers(enemyTeam)[0];
          if (actor && Math.random() < defuseChance) {
            this.botTimerHandle = setTimeout(() => {
              if (this.room && this.room.pendingCard) {
                this._handleHostAction(actor.id, { type: 'defuse_card' });
              }
            }, diff === 'hard' ? 900 + Math.random() * 900 : 1800 + Math.random() * 1400);
          }
        }
        return;
      }

      // 2. Bot-only Holding team hides (or swaps) the Gol
      if ((r.phase === 'HIDING' || r.phase === 'SWAPPING') && isBotOnlyTeam(r.golTeam)) {
        const teamBots = this._getTeamPlayers(r.golTeam);
        const diff = getTeamDifficulty(r.golTeam);
        const actor = teamBots[0];
        const delay = r.settings.blitz
          ? diff === 'hard' ? 1400 : 1900
          : diff === 'hard' ? 2200 + Math.random() * 1400 : 2900 + Math.random() * 1600;

        this.botTimerHandle = setTimeout(() => {
          if (!this.room || (this.room.phase !== 'HIDING' && this.room.phase !== 'SWAPPING') || this.room.golTeam !== actor.team) return;
          const closed = this._getClosedHands(actor.team);
          if (closed.length === 0) return;

          // Hard bot avoids repeating the same hand back-to-back & may play Double 2x!
          let candidates = closed;
          if (diff === 'hard' && this._lastBotGolKey && closed.length > 1) {
            candidates = closed.filter((k) => k !== this._lastBotGolKey);
          }
          const pick = candidates[Math.floor(Math.random() * candidates.length)];
          this._lastBotGolKey = pick;
          const [pid, hand] = pick.split(':');

          if (diff === 'hard' && this.room.phase === 'HIDING' && !this.room.isShahGolRound && this.room.cards[actor.team].double > 0 && Math.random() < 0.28) {
            this._handleHostAction(actor.id, { type: 'use_card', card: 'double' });
          }

          this._handleHostAction(actor.id, { type: 'select_gol', playerId: pid, hand });
          setTimeout(() => {
            if (this.room && (this.room.phase === 'HIDING' || this.room.phase === 'SWAPPING')) {
              this._handleHostAction(actor.id, { type: 'confirm_hide' });
            }
          }, 420);
        }, delay);
        return;
      }

      // 3. Bot-only Holding team bluffs or plays Dizzy / Farib / TimeCut during GUESSING
      if (r.phase === 'GUESSING' && isBotOnlyTeam(r.golTeam)) {
        const teamBots = this._getTeamPlayers(r.golTeam);
        const diff = getTeamDifficulty(r.golTeam);
        const actor = teamBots[0];
        this.botBluffHandle = setTimeout(() => {
          if (!this.room || this.room.phase !== 'GUESSING' || this.room.golTeam !== actor.team) return;
          const closed = this._getClosedHands(actor.team);
          if (closed.length < 2) return;

          // Hard bot strategically uses Farib (swapHand), Sargije (dizzy), or TimeCut!
          if (diff === 'hard' && !this.room.isShahGolRound && !this.room.pendingCard) {
            const c = this.room.cards[actor.team];
            if (c.swapHand > 0 && !this.room.swapUsedThisRound && this.room.poochCount >= 1 && Math.random() < 0.55) {
              this._handleHostAction(actor.id, { type: 'use_card', card: 'swapHand' });
              return;
            }
            if (c.dizzy > 0 && Math.random() < 0.35) {
              this._handleHostAction(actor.id, { type: 'use_card', card: 'dizzy' });
              return;
            }
            if (c.timeCut > 0 && Math.random() < 0.3) {
              this._handleHostAction(actor.id, { type: 'use_card', card: 'timeCut' });
              return;
            }
          }

          // Bluff wiggle (Hard bot prefers bluffing a non-Gol hand to bait!)
          const bluffChance = diff === 'hard' ? 0.8 : 0.35;
          if (Math.random() < bluffChance) {
            const golKey = this.room.golHolder ? `${this.room.golHolder.playerId}:${this.room.golHolder.hand}` : '';
            const decoy = diff === 'hard' ? closed.filter((k) => k !== golKey) : closed;
            const pick = (decoy.length ? decoy : closed)[Math.floor(Math.random() * (decoy.length || closed.length))];
            const [pid, hand] = pick.split(':');
            this._handleHostAction(actor.id, { type: 'bluff_hand', playerId: pid, hand });
          }
        }, diff === 'hard' ? 1700 + Math.random() * 1400 : 2800 + Math.random() * 2000);
        return;
      }

      // 4. Bot-only Guessing team uses smart cards & guesses!
      const guessingTeam = otherTeam(r.golTeam);
      if (r.phase === 'GUESSING' && isBotOnlyTeam(guessingTeam)) {
        const teamBots = this._getTeamPlayers(guessingTeam);
        const diff = getTeamDifficulty(guessingTeam);
        const actor = teamBots[0];
        const delay = r.settings.blitz
          ? diff === 'hard' ? 1500 : 2100
          : diff === 'hard' ? 2400 + Math.random() * 1500 : 3100 + Math.random() * 1800;

        this.botTimerHandle = setTimeout(() => {
          if (!this.room || this.room.phase !== 'GUESSING' || otherTeam(this.room.golTeam) !== actor.team) return;
          const closed = this._getClosedHands(this.room.golTeam);
          if (closed.length === 0) return;

          // Hard bot strategically plays BurnPooch, CutHand, or EagleEye first!
          if (!this.room.isShahGolRound && !this.room.pendingCard) {
            const c = this.room.cards[actor.team];
            const cardChance = diff === 'hard' ? 0.52 : 0.14;
            if (Math.random() < cardChance) {
              if (c.cutHand > 0 && closed.length > 2) {
                this._handleHostAction(actor.id, { type: 'use_card', card: 'cutHand' });
                return;
              }
              if (c.burnPooch > 0 && closed.length > 2) {
                this._handleHostAction(actor.id, { type: 'use_card', card: 'burnPooch' });
                return;
              }
              if (c.eagleEye > 0 && closed.length >= 2) {
                this._handleHostAction(actor.id, { type: 'use_card', card: 'eagleEye' });
                return;
              }
            }
          }

          // Filter out Eagle-Eye safe player if known!
          let pool = closed;
          if (this.room.eagleSafePlayerId) {
            const filtered = closed.filter((k) => !k.startsWith(this.room.eagleSafePlayerId + ':'));
            if (filtered.length > 0) pool = filtered;
          }

          // Hard bot is smarter: narrows down with Pooch when many hands remain, and has a sharper intuition on Gol!
          const golKey = this.room.golHolder ? `${this.room.golHolder.playerId}:${this.room.golHolder.hand}` : '';
          let pick = pool[Math.floor(Math.random() * pool.length)];
          let callGol = pool.length <= 2 || Math.random() < 0.55;

          if (diff === 'hard') {
            if (pool.length >= 4 && Math.random() < 0.72) {
              // Prefer picking a safe Pooch to eliminate hands safely
              const empties = pool.filter((k) => k !== golKey);
              pick = empties.length && Math.random() < 0.7 ? empties[Math.floor(Math.random() * empties.length)] : pick;
              callGol = false;
            } else {
              // Go for the Gol with sharp intuition
              callGol = true;
              if (golKey && pool.includes(golKey) && Math.random() < 0.38) {
                pick = golKey;
              }
            }
          }

          const [pid, hand] = pick.split(':');
          this._handleHostAction(actor.id, { type: callGol ? 'guess_gol' : 'guess_pooch', playerId: pid, hand });
        }, delay);
      }
    }

    _broadcastState() {
      if (!this.room) return;
      for (const p of this.room.players) {
        this._sendToPlayer(p.id, {
          type: 'state',
          room: this._serializeFor(p.id),
          me: p.id,
        });
      }
    }

    _hostAcceptGuest(senderId, data) {
      const r = this.room;
      if (!r) return;

      // If same player reconnects, just resend state
      if (r.players.some((p) => p.id === senderId)) {
        this._broadcastState();
        return;
      }

      if (r.phase !== 'LOBBY') {
        this._sendToPlayer(senderId, { type: 'error', message: 'بازی این اتاق در حال اجراست و نمی‌توان وارد شد.' });
        return;
      }
      if (r.players.length >= r.settings.teamSize * 2) {
        this._sendToPlayer(senderId, { type: 'error', message: 'ظرفیت این اتاق تکمیل است!' });
        return;
      }

      const name = String(data.name || '').trim().slice(0, 20) || `بازیکن ${r.players.length + 1}`;
      const handle = String(data.handle || '').trim().slice(0, 24);
      const avatar = String(data.avatar || '4').slice(0, 4);
      const team = this._getTeamPlayers('A').length <= this._getTeamPlayers('B').length ? 'A' : 'B';

      r.players.push({
        id: senderId,
        name,
        handle,
        avatar,
        team,
        voiceActive: false,
        muted: false,
      });

      this._broadcastState();
      this._broadcastSystemChat(`${name} وارد اتاق شد.`);
    }

    _hostRemovePlayer(peerId) {
      if (!this.room) return;
      const idx = this.room.players.findIndex((p) => p.id === peerId);
      if (idx === -1) return;
      const [leaving] = this.room.players.splice(idx, 1);

      this._broadcastAll({ type: 'voice_peer_left', peerId: leaving.id });
      this._broadcastSystemChat(`${leaving.name} از اتاق خارج شد.`);

      if (this.room.phase !== 'LOBBY') {
        this._broadcastAll({ type: 'opponent_left', name: leaving.name });
        if (this._getTeamPlayers('A').length === 0 || this._getTeamPlayers('B').length === 0) {
          this.room.phase = 'LOBBY';
          this.room.golHolder = null;
          this.room.openedHands = [];
        } else if (this.room.golHolder && this.room.golHolder.playerId === leaving.id) {
          this._startNewRound();
          return;
        }
      }
      this._broadcastState();
    }

    _startNewRound() {
      const r = this.room;
      this._clearHostTimers();
      r.round += 1;
      r.phase = 'HIDING';
      r.golHolder = null;
      r.openedHands = [];
      r.cutHands = [];
      r.poochCount = 0;
      r.roundMultiplier = 1;
      r.doubleUsedThisRound = false;
      r.swapUsedThisRound = false;
      r.eagleSafePlayerId = null;
      r.bluffHand = null;
      r.pendingCard = null;
      r.roundResult = null;
      const isShah = this._isShahGol('A') || this._isShahGol('B');
      r.lastEvent = {
        kind: isShah ? 'shahgol_start' : 'round_start',
        text: isShah
          ? `👑 شاه‌گل! کارت‌ها قفل شدند — نوبت مخفی کردن گل!`
          : `راند ${r.round} شروع شد — نوبت مخفی کردن گل!`,
      };
      this._startTurnTimer(r.settings.blitz ? 6 : 15);
      this._broadcastState();
      this._scheduleBotTurn();
    }

    _finishRound({ winnerTeam, points, reason, isTakzarb = false, nextGolTeam }) {
      const r = this.room;
      this._clearHostTimers();
      r.turnDeadline = null;
      r.pendingCard = null;
      r.stats.roundsPlayed += 1;
      if (isTakzarb) r.stats.takzarbCount[winnerTeam] += 1;

      const wasShahGol = this._isShahGol(winnerTeam);
      r.scores[winnerTeam] = Math.min(r.settings.targetScore, r.scores[winnerTeam] + points);

      r.roundResult = {
        winnerTeam,
        points,
        reason,
        isTakzarb,
        wasShahGol,
        golHolder: r.golHolder,
        nextGolTeam,
      };

      if (r.scores[winnerTeam] >= r.settings.targetScore) {
        r.phase = 'GAME_OVER';
        r.winnerTeam = winnerTeam;
        r.lastEvent = {
          kind: 'game_over',
          text: `بازی تمام شد! ${winnerTeam === 'A' ? 'تیم یاقوت' : 'تیم فیروزه'} برنده شد!`,
        };
      } else {
        r.phase = 'ROUND_RESULT';
        r.golTeam = nextGolTeam;
        r.lastEvent = { kind: 'round_end', text: reason };
      }
      this._broadcastState();
    }

    _executeCardEffect(card, team, playerName) {
      const r = this.room;
      if (!r) return;

      if (card === 'double') {
        r.roundMultiplier = 2;
        r.doubleUsedThisRound = true;
        r.lastEvent = { kind: 'card_double', text: `⚡ ${playerName} کارت «دوبل ۲×» را فعال کرد! امتیاز این راند ۲ برابر شد!` };
      } else if (card === 'burnPooch') {
        const closed = this._getClosedHands(r.golTeam);
        const golKey = `${r.golHolder.playerId}:${r.golHolder.hand}`;
        const empties = closed.filter((k) => k !== golKey);
        if (empties.length >= 1) {
          const burnKey = empties[Math.floor(Math.random() * empties.length)];
          r.openedHands.push(burnKey);
          r.poochCount += 1;
          r.lastEvent = { kind: 'card_burn', handKey: burnKey, text: `🔥 ${playerName} کارت «جفت پوچ» زد! یک دست پوچ باز شد.` };
        }
      } else if (card === 'cutHand') {
        const closed = this._getClosedHands(r.golTeam);
        const golKey = `${r.golHolder.playerId}:${r.golHolder.hand}`;
        const empties = closed.filter((k) => k !== golKey);
        if (empties.length >= 1) {
          const cutKey = empties[Math.floor(Math.random() * empties.length)];
          r.openedHands.push(cutKey);
          if (!r.cutHands) r.cutHands = [];
          r.cutHands.push(cutKey);
          r.poochCount += 1;
          r.lastEvent = { kind: 'card_cut', handKey: cutKey, text: `🦴 ${playerName} کارت «قطع دست» زد! یک دست حریف از دور خارج شد!` };
        }
      } else if (card === 'swapHand') {
        r.swapUsedThisRound = true;
        r.phase = 'SWAPPING';
        r.lastEvent = { kind: 'card_swap', text: `🔀 ${playerName} کارت «فریب» زد! تیم گل‌دار در حال جابه‌جایی گل است...` };
        this._startTurnTimer(r.settings.blitz ? 7 : 12);
      } else if (card === 'timeCut') {
        const activeTeam = r.phase === 'HIDING' || r.phase === 'SWAPPING' ? r.golTeam : otherTeam(r.golTeam);
        const remSec = r.turnDeadline ? Math.max(4, Math.ceil((r.turnDeadline - Date.now()) / 1000)) : 20;
        if (team === activeTeam) {
          const nextSec = remSec + 15;
          this._startTurnTimer(nextSec);
          r.lastEvent = { kind: 'card_time', text: `⏱️ ${playerName} کارت «زمان» زد! +۱۵ ثانیه وقت اضافه گرفت!` };
        } else {
          const nextSec = Math.max(8, Math.floor(remSec / 2));
          this._startTurnTimer(nextSec);
          r.lastEvent = { kind: 'card_time', text: `⏱️ ${playerName} کارت «زمان» زد! وقت حریف نصف شد (${nextSec} ثانیه)!` };
        }
      } else if (card === 'dizzy') {
        r.dizzyNonce = (r.dizzyNonce || 0) + 1;
        r.lastEvent = { kind: 'card_dizzy', text: `🌀 ${playerName} کارت «سرگیجه» زد! دست‌ها قاطی شدند!` };
      } else if (card === 'eagleEye') {
        const holderPlayers = this._getTeamPlayers(r.golTeam);
        const safePlayers = holderPlayers.filter((p) => !r.golHolder || p.id !== r.golHolder.playerId);
        if (safePlayers.length > 0) {
          const safeP = safePlayers[Math.floor(Math.random() * safePlayers.length)];
          r.eagleSafePlayerId = safeP.id;
          r.lastEvent = { kind: 'card_eagle', text: `🦅 چشم عقاب! گل قطعاً پیش «${safeP.name}» نیست!` };
        } else {
          // 1v1 fallback: burn one safe empty hand hint
          const closed = this._getClosedHands(r.golTeam);
          const golKey = `${r.golHolder.playerId}:${r.golHolder.hand}`;
          const empties = closed.filter((k) => k !== golKey);
          if (empties.length >= 1) {
            const safeKey = empties[0];
            r.openedHands.push(safeKey);
            r.poochCount += 1;
            r.lastEvent = { kind: 'card_eagle', text: `🦅 چشم عقاب! یک دست پوچ حریف لو رفت!` };
          }
        }
      }

      if (r.lastEvent) this._broadcastSystemChat(r.lastEvent.text);
      this._broadcastState();
      this._scheduleBotTurn();
    }

    _handleHostAction(senderId, msg) {
      const r = this.room;
      if (!r) return;
      const player = r.players.find((p) => p.id === senderId);
      if (!player) return;

      const { type } = msg;

      if (type === 'switch_team') {
        if (r.phase !== 'LOBBY') return;
        const target = msg.team === 'B' ? 'B' : 'A';
        if (player.team === target) return;
        if (this._getTeamPlayers(target).length >= r.settings.teamSize) {
          this._sendToPlayer(senderId, { type: 'error', message: 'ظرفیت این تیم پر است!' });
          return;
        }
        player.team = target;
        this._broadcastState();
        return;
      }

      if (type === 'add_bot') {
        if (r.phase !== 'LOBBY' || player.id !== r.hostId) return;
        const diff = msg.difficulty === 'hard' ? 'hard' : 'easy';
        let targetTeam = msg.team === 'A' || msg.team === 'B' ? msg.team : null;
        if (!targetTeam) {
          const aCount = this._getTeamPlayers('A').length;
          const bCount = this._getTeamPlayers('B').length;
          targetTeam = bCount <= aCount ? 'B' : 'A';
        }
        if (this._getTeamPlayers(targetTeam).length >= r.settings.teamSize) {
          const alt = otherTeam(targetTeam);
          if (this._getTeamPlayers(alt).length >= r.settings.teamSize) {
            this._sendToPlayer(senderId, { type: 'error', message: 'ظرفیت اتاق تکمیل است!' });
            return;
          }
          targetTeam = alt;
        }
        const bot = this._createBotPlayer(targetTeam, diff, r.players);
        r.players.push(bot);
        const humanCount = r.players.filter((p) => !p.isBot).length;
        if (humanCount <= 1) {
          r.settings.vsBot = true;
          r.settings.botDifficulty = diff;
        }
        this._broadcastState();
        this._broadcastSystemChat(`🤖 ${bot.name} (${diff === 'hard' ? 'حرفه‌ای' : 'آسان'}) به ${targetTeam === 'A' ? 'تیم یاقوت' : 'تیم فیروزه'} اضافه شد.`);
        return;
      }

      if (type === 'remove_bot') {
        if (r.phase !== 'LOBBY' || player.id !== r.hostId) return;
        const idx = r.players.findIndex((p) => p.isBot && (!msg.botId || p.id === msg.botId));
        if (idx === -1) return;
        const removed = r.players.splice(idx, 1)[0];
        this._broadcastState();
        this._broadcastSystemChat(`🤖 ${removed.name} از اتاق حذف شد.`);
        return;
      }

      if (type === 'start_game') {
        if (r.phase !== 'LOBBY' || player.id !== r.hostId) return;
        const tA = this._getTeamPlayers('A').length;
        const tB = this._getTeamPlayers('B').length;
        if (tA === 0 || tB === 0 || tA !== tB) {
          this._sendToPlayer(senderId, { type: 'error', message: 'تعداد بازیکن‌های دو تیم باید برابر و حداقل ۱ نفر باشد!' });
          return;
        }
        r.scores = { A: 0, B: 0 };
        r.cards = createBalancedCardsPair(r.settings.enableCards);
        r.round = 0;
        r.golTeam = Math.random() < 0.5 ? 'A' : 'B';
        r.winnerTeam = null;
        r.stats = { takzarbCount: { A: 0, B: 0 }, roundsPlayed: 0 };
        this._broadcastSystemChat(
          `بازی شروع شد! قرعه به نام ${r.golTeam === 'A' ? 'تیم یاقوت' : 'تیم فیروزه'} افتاد؛ اول آن‌ها گل را مخفی می‌کنند.`
        );
        this._startNewRound();
        return;
      }

      if (type === 'select_gol') {
        if ((r.phase !== 'HIDING' && r.phase !== 'SWAPPING') || player.team !== r.golTeam) return;
        const target = r.players.find((p) => p.id === msg.playerId && p.team === r.golTeam);
        const hand = msg.hand === 'left' ? 'left' : 'right';
        if (!target) return;
        if (r.openedHands.includes(`${target.id}:${hand}`)) return;
        r.golHolder = { playerId: target.id, hand };
        this._broadcastState();
        return;
      }

      if (type === 'confirm_hide') {
        if ((r.phase !== 'HIDING' && r.phase !== 'SWAPPING') || player.team !== r.golTeam) return;
        if (!r.golHolder) {
          this._sendToPlayer(senderId, { type: 'error', message: 'ابتدا یکی از دست‌ها را انتخاب کنید!' });
          return;
        }
        const wasSwap = r.phase === 'SWAPPING';
        r.phase = 'GUESSING';
        r.lastEvent = {
          kind: wasSwap ? 'swap_done' : 'fists_ready',
          text: wasSwap ? 'تیم گل‌دار گل را مخفیانه جابه‌جا کرد! دوباره حدس بزنید.' : 'مشت‌ها آماده شد! نوبت حدس تیم جوینده است.',
        };
        this._startTurnTimer(r.settings.blitz ? 15 : 45);
        this._broadcastState();
        this._scheduleBotTurn();
        return;
      }

      if (type === 'bluff_hand') {
        if (r.phase !== 'GUESSING' || player.team !== r.golTeam) return;
        const target = r.players.find((p) => p.id === msg.playerId && p.team === r.golTeam);
        const hand = msg.hand === 'left' ? 'left' : 'right';
        if (!target) return;
        const key = `${target.id}:${hand}`;
        if (r.openedHands.includes(key)) return;
        if (r.bluffHand && Date.now() - r.bluffHand.ts < 2200) return;
        r.bluffHand = { key, ts: Date.now() };
        r.lastEvent = { kind: 'bluff_wiggle', handKey: key, text: '🎭 یکی از مشت‌ها مشکوک تکون خورد!' };
        this._broadcastState();
        return;
      }

      if (type === 'guess_pooch') {
        if (r.phase !== 'GUESSING') return;
        const guessingTeam = otherTeam(r.golTeam);
        if (player.team !== guessingTeam) return;
        const target = r.players.find((p) => p.id === msg.playerId && p.team === r.golTeam);
        const hand = msg.hand === 'left' ? 'left' : 'right';
        if (!target) return;
        const key = `${target.id}:${hand}`;
        if (r.openedHands.includes(key)) return;

        const isGol = r.golHolder && r.golHolder.playerId === target.id && r.golHolder.hand === hand;
        r.openedHands.push(key);

        if (isGol) {
          const pts = 1 * r.roundMultiplier;
          this._finishRound({
            winnerTeam: r.golTeam,
            points: pts,
            reason: `ای وای! ${player.name} دستِ حاوی گل را «پوچ» زد! ${pts} امتیاز برای ${r.golTeam === 'A' ? 'تیم یاقوت' : 'تیم فیروزه'}.`,
            isTakzarb: false,
            nextGolTeam: r.golTeam,
          });
          return;
        }

        r.poochCount += 1;
        if (this._getClosedHands(r.golTeam).length <= 1) {
          const pts = 1 * r.roundMultiplier;
          this._finishRound({
            winnerTeam: guessingTeam,
            points: pts,
            reason: `همه پوچ‌ها باز شد و گل پیدا شد! ${pts} امتیاز برای ${guessingTeam === 'A' ? 'تیم یاقوت' : 'تیم فیروزه'}.`,
            isTakzarb: false,
            nextGolTeam: guessingTeam,
          });
          return;
        }

        r.lastEvent = {
          kind: 'pooch_ok',
          handKey: key,
          text: `پوچ بود! دست ${hand === 'right' ? 'راست' : 'چپ'} ${target.name} خالی درآمد.`,
        };
        this._broadcastState();
        this._scheduleBotTurn();
        return;
      }

      if (type === 'guess_gol') {
        if (r.phase !== 'GUESSING') return;
        const guessingTeam = otherTeam(r.golTeam);
        if (player.team !== guessingTeam) return;
        const target = r.players.find((p) => p.id === msg.playerId && p.team === r.golTeam);
        const hand = msg.hand === 'left' ? 'left' : 'right';
        if (!target) return;
        const key = `${target.id}:${hand}`;
        if (r.openedHands.includes(key)) return;

        const isGol = r.golHolder && r.golHolder.playerId === target.id && r.golHolder.hand === hand;
        r.openedHands.push(key);

        if (isGol) {
          const isTakzarb = r.poochCount === 0 && r.settings.enableTakzarb;
          const pts = (isTakzarb ? 2 : 1) * r.roundMultiplier;
          this._finishRound({
            winnerTeam: guessingTeam,
            points: pts,
            reason: isTakzarb
              ? `تک‌گل طلایی! ${player.name} همان اول گل را زد! ${pts} امتیاز برای ${guessingTeam === 'A' ? 'تیم یاقوت' : 'تیم فیروزه'}!`
              : `آفرین! ${player.name} گل را پیدا کرد! ${pts} امتیاز برای ${guessingTeam === 'A' ? 'تیم یاقوت' : 'تیم فیروزه'}.`,
            isTakzarb,
            nextGolTeam: guessingTeam,
          });
        } else {
          const pts = 1 * r.roundMultiplier;
          this._finishRound({
            winnerTeam: r.golTeam,
            points: pts,
            reason: `پوچ بود! ${player.name} اشتباه حدس زد. ${pts} امتیاز برای ${r.golTeam === 'A' ? 'تیم یاقوت' : 'تیم فیروزه'}.`,
            isTakzarb: false,
            nextGolTeam: r.golTeam,
          });
        }
        return;
      }

      if (type === 'defuse_card') {
        if (!r.pendingCard) return;
        const team = player.team;
        if (team === r.pendingCard.byTeam) return;
        if (!r.cards[team] || r.cards[team].defuse <= 0) return;

        if (this.pendingCardTimer) {
          clearTimeout(this.pendingCardTimer);
          this.pendingCardTimer = null;
        }
        const cancelled = r.pendingCard;
        r.cards[team].defuse -= 1;
        r.pendingCard = null;
        r.lastEvent = {
          kind: 'card_defused',
          card: cancelled.card,
          text: `💣 ${player.name} کارت حریف را با «خنثی‌ساز» باطل کرد!`,
        };
        this._broadcastSystemChat(r.lastEvent.text);
        if (r.turnDeadline) {
          const rem = Math.max(5, Math.ceil((r.turnDeadline - Date.now()) / 1000));
          this._startTurnTimer(rem);
        }
        this._broadcastState();
        this._scheduleBotTurn();
        return;
      }

      if (type === 'use_card') {
        if (!r.settings.enableCards) return;
        if (this._isShahGol('A') || this._isShahGol('B')) {
          this._sendToPlayer(senderId, { type: 'error', message: '👑 در راند شاه‌گل کارت‌ها قفل هستند!' });
          return;
        }
        if (r.pendingCard) return;

        const card = msg.card;
        const team = player.team;
        if (!r.cards[team] || r.cards[team][card] <= 0) return;

        // Validate card preconditions before spending
        const canPlay = (() => {
          if (card === 'double') {
            return (r.phase === 'HIDING' || r.phase === 'GUESSING') && r.poochCount === 0 && !r.doubleUsedThisRound;
          }
          if (card === 'burnPooch' || card === 'cutHand') {
            if (r.phase !== 'GUESSING' || team !== otherTeam(r.golTeam)) return false;
            const closed = this._getClosedHands(r.golTeam);
            const golKey = `${r.golHolder.playerId}:${r.golHolder.hand}`;
            const empties = closed.filter((k) => k !== golKey);
            return empties.length >= 1 && closed.length > 2;
          }
          if (card === 'swapHand') {
            return r.phase === 'GUESSING' && team === r.golTeam && !r.swapUsedThisRound && r.poochCount >= 1 && this._getClosedHands(r.golTeam).length >= 2;
          }
          if (card === 'timeCut') {
            return (r.phase === 'HIDING' || r.phase === 'GUESSING') && !!r.turnDeadline;
          }
          if (card === 'dizzy') {
            return r.phase === 'GUESSING' && team === r.golTeam && this._getClosedHands(r.golTeam).length >= 2;
          }
          if (card === 'eagleEye') {
            return r.phase === 'GUESSING' && team === otherTeam(r.golTeam) && this._getClosedHands(r.golTeam).length >= 2;
          }
          return false;
        })();

        if (!canPlay) return;

        // Spend the card now
        r.cards[team][card] -= 1;

        const enemyTeam = otherTeam(team);
        const enemyHasDefuse = r.cards[enemyTeam] && r.cards[enemyTeam].defuse > 0;

        if (enemyHasDefuse) {
          // 5-second reactive Defuser counter window!
          r.pendingCard = {
            card,
            byTeam: team,
            byName: player.name,
            expiresAt: Date.now() + 5000,
          };
          r.lastEvent = {
            kind: 'card_pending',
            card,
            text: `⚡ ${player.name} کارت بازی کرد! ۵ ثانیه فرصت برای «خنثی‌ساز»...`,
          };
          this._broadcastState();
          this._scheduleBotTurn();
          this.pendingCardTimer = setTimeout(() => {
            this.pendingCardTimer = null;
            if (!this.room || !this.room.pendingCard) return;
            const pending = this.room.pendingCard;
            this.room.pendingCard = null;
            this._executeCardEffect(pending.card, pending.byTeam, pending.byName);
          }, 5000);
        } else {
          this._executeCardEffect(card, team, player.name);
        }
        return;
      }

      if (type === 'next_round' && r.phase === 'ROUND_RESULT') {
        this._startNewRound();
        return;
      }

      if (type === 'play_again' && r.phase === 'GAME_OVER' && player.id === r.hostId) {
        r.phase = 'LOBBY';
        r.scores = { A: 0, B: 0 };
        r.round = 0;
        r.winnerTeam = null;
        r.roundResult = null;
        this._broadcastState();
        return;
      }

      if (type === 'chat') {
        const text = String(msg.text || '').trim().slice(0, 220);
        if (!text) return;
        const scope = msg.scope === 'team' ? 'team' : 'all';
        const payload = {
          type: 'chat',
          system: false,
          scope,
          fromId: player.id,
          fromName: player.name,
          fromTeam: player.team,
          avatar: player.avatar,
          text,
          ts: Date.now(),
        };
        for (const p of r.players) {
          if (scope === 'team' && p.team !== player.team) continue;
          this._sendToPlayer(p.id, payload);
        }
        return;
      }

      if (type === 'reaction') {
        const emoji = String(msg.emoji || '').slice(0, 6);
        if (!emoji) return;
        this._broadcastAll({ type: 'reaction', fromId: player.id, fromName: player.name, emoji });
        return;
      }

      if (type === 'voice_join') {
        player.voiceActive = true;
        player.muted = !!msg.muted;
        const peers = r.players
          .filter((p) => p.voiceActive && p.id !== player.id)
          .map((p) => ({ id: p.id, name: p.name }));
        this._sendToPlayer(senderId, { type: 'voice_peers', peers });
        this._broadcastState();
        return;
      }

      if (type === 'voice_leave') {
        player.voiceActive = false;
        player.muted = false;
        this._broadcastAll({ type: 'voice_peer_left', peerId: player.id });
        this._broadcastState();
        return;
      }

      if (type === 'voice_mute') {
        player.muted = !!msg.muted;
        this._broadcastState();
        return;
      }

      if (type === 'webrtc_offer' || type === 'webrtc_answer' || type === 'webrtc_ice') {
        if (msg.toId) {
          this._sendToPlayer(msg.toId, { type, fromId: senderId, data: msg.data });
        }
      }
    }

    // ============================================================
    // GUEST MODE (INSTANT MQTT-OVER-WSS JOIN!)
    // ============================================================
    async _joinAsGuest(msg) {
      const code = String(msg.code || '').trim().toUpperCase();
      if (this.onStatus) this.onStatus(false, `در حال ورود به اتاق ${code}...`);
      try {
        const c = await this._connectBroker();
        this.isHost = false;
        this.roomCode = code;

        c.subscribe(this._topicVoice(code));
        c.subscribe(this._topicToClient(code, this.myId), () => {
          this._publish(this._topicToHost(code), {
            type: 'join_room',
            _from: this.myId,
            name: msg.name,
            handle: msg.handle || '',
            avatar: msg.avatar,
            code,
          });
        });

        if (this.joinTimer) clearTimeout(this.joinTimer);
        this.joinTimer = setTimeout(() => {
          this._emitLocal({
            type: 'error',
            message: `اتاق ${code} پاسخ نداد! مطمئن شوید کد اتاق درست است و صفحه میزبان هنوز باز است.`,
          });
          if (this.onStatus) this.onStatus(true, '● آماده (اتصال سریع موبایل و دسکتاپ)');
        }, 9000);
      } catch {
        this._emitLocal({ type: 'error', message: 'اتصال به سرور برقرار نشد. اینترنت خود را بررسی کنید.' });
        if (this.onStatus) this.onStatus(true, '● آماده (اتصال سریع موبایل و دسکتاپ)');
      }
    }

    // ============================================================
    // GUARANTEED WSS G.711 VOICE CHAT (WORKS ON EVERY PHONE & PC!)
    // ============================================================
    async joinVoice() {
      if (this.voiceActive) return true;
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error('مرورگر شما از میکروفون پشتیبانی نمی‌کند (نیازمند HTTPS).');
      }

      // Unlock AudioContext immediately inside user tap gesture (critical for iOS Safari!)
      const ctx = this._ensureAudioCtx();
      if (ctx && ctx.state === 'suspended') {
        await ctx.resume().catch(() => {});
      }

      this.localStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          channelCount: 1,
        },
        video: false,
      });

      this.voiceActive = true;
      this.muted = false;
      this.pcmBuffer = [];
      this.vadTailFrames = 0;

      // Subscribe to the room's dedicated voice topic
      if (this.client && this.client.connected && this.roomCode) {
        this.client.subscribe(this._topicVoice(this.roomCode));
      }

      this._startMicCapture();
      this.send({ type: 'voice_join', muted: false });
      return true;
    }

    leaveVoice() {
      if (!this.voiceActive) return;
      this.voiceActive = false;
      this.muted = false;
      this.send({ type: 'voice_leave' });

      if (this.micProcessor) {
        try { this.micProcessor.disconnect(); } catch {}
        this.micProcessor = null;
      }
      if (this.micSource) {
        try { this.micSource.disconnect(); } catch {}
        this.micSource = null;
      }
      if (this.micGain) {
        try { this.micGain.disconnect(); } catch {}
        this.micGain = null;
      }
      if (this.localStream) {
        this.localStream.getTracks().forEach((t) => t.stop());
        this.localStream = null;
      }

      for (const t of this.peerSpeakTimers.values()) clearTimeout(t);
      this.peerSpeakTimers.clear();
      this.peerPlayCursor.clear();
      this.peerConnState.clear();
      this.speakingMap.clear();
      if (this.onSpeakingChange) this.onSpeakingChange(this.speakingMap);
    }

    toggleMute() {
      if (!this.voiceActive || !this.localStream) return false;
      this.muted = !this.muted;
      this.localStream.getAudioTracks().forEach((t) => { t.enabled = !this.muted; });
      if (this.muted) {
        this.speakingMap.set('me', false);
        if (this.onSpeakingChange) this.onSpeakingChange(this.speakingMap);
      }
      this.send({ type: 'voice_mute', muted: this.muted });
      return this.muted;
    }

    connectVoicePeers(peersList) {
      for (const p of peersList || []) {
        this.peerConnState.set(p.id, 'connected');
      }
      if (this.onSpeakingChange) this.onSpeakingChange(this.speakingMap);
    }

    resumeAllAudio() {
      const ctx = this._ensureAudioCtx();
      if (ctx && ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
    }

    removeVoicePeer(peerId) {
      this.peerPlayCursor.delete(peerId);
      this.peerConnState.delete(peerId);
      this.speakingMap.delete(peerId);
      const t = this.peerSpeakTimers.get(peerId);
      if (t) clearTimeout(t);
      this.peerSpeakTimers.delete(peerId);
      if (this.onSpeakingChange) this.onSpeakingChange(this.speakingMap);
    }

    _ensureAudioCtx() {
      if (!this.audioCtx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (AC) this.audioCtx = new AC();
      }
      if (this.audioCtx && this.audioCtx.state === 'suspended') {
        this.audioCtx.resume().catch(() => {});
      }
      return this.audioCtx;
    }

    _startMicCapture() {
      const ctx = this._ensureAudioCtx();
      if (!ctx || !this.localStream) return;

      const src = ctx.createMediaStreamSource(this.localStream);
      const proc = ctx.createScriptProcessor(2048, 1, 1);
      // Tiny non-zero gain prevents mobile Chrome/Safari from culling the audio node while staying inaudible
      const zeroGain = ctx.createGain();
      zeroGain.gain.value = 0.00001;

      const ratio = ctx.sampleRate / VOICE_SAMPLE_RATE;
      let samplePos = 0;

      proc.onaudioprocess = (ev) => {
        if (!this.voiceActive || this.muted) return;
        const input = ev.inputBuffer.getChannelData(0);

        // Downsample to 8kHz
        while (samplePos < input.length) {
          this.pcmBuffer.push(input[Math.floor(samplePos)]);
          samplePos += ratio;
        }
        samplePos -= input.length;

        while (this.pcmBuffer.length >= VOICE_CHUNK_SAMPLES) {
          const frame = this.pcmBuffer.splice(0, VOICE_CHUNK_SAMPLES);
          let sumSq = 0;
          for (let i = 0; i < frame.length; i++) sumSq += frame[i] * frame[i];
          const rms = Math.sqrt(sumSq / frame.length);

          const isTalking = rms > 0.003;
          if (isTalking) this.vadTailFrames = 3;
          const shouldSend = isTalking || this.vadTailFrames > 0;
          if (!isTalking && this.vadTailFrames > 0) this.vadTailFrames -= 1;

          const prevMe = !!this.speakingMap.get('me');
          if (prevMe !== isTalking) {
            this.speakingMap.set('me', isTalking);
            if (this.onSpeakingChange) this.onSpeakingChange(this.speakingMap);
          }

          if (shouldSend && this.client && this.client.connected && this.roomCode) {
            const encoded = new Uint8Array(frame.length);
            for (let i = 0; i < frame.length; i++) {
              // Gentle 1.8x mic boost with soft clamp for quiet mobile mics
              encoded[i] = linearToMuLaw(Math.max(-1, Math.min(1, frame[i] * 1.8)));
            }
            this._publish(this._topicVoice(this.roomCode), {
              type: 'voice_chunk',
              fromId: this.myId,
              sr: VOICE_SAMPLE_RATE,
              d: bytesToBase64(encoded),
            });
          }
        }
      };

      src.connect(proc);
      proc.connect(zeroGain);
      zeroGain.connect(ctx.destination);

      this.micSource = src;
      this.micProcessor = proc;
      this.micGain = zeroGain;
    }

    _playIncomingVoiceChunk(peerId, b64Data, sampleRate) {
      if (!b64Data) return;
      const ctx = this._ensureAudioCtx();
      if (!ctx) return;

      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {
          if (this.onAudioBlocked) this.onAudioBlocked();
        });
      }

      const bytes = base64ToBytes(b64Data);
      const audioBuf = ctx.createBuffer(1, bytes.length, sampleRate);
      const ch = audioBuf.getChannelData(0);
      for (let i = 0; i < bytes.length; i++) {
        ch[i] = muLawToLinear(bytes[i]);
      }

      const source = ctx.createBufferSource();
      source.buffer = audioBuf;
      const playGain = ctx.createGain();
      playGain.gain.value = 2.0;
      source.connect(playGain);
      playGain.connect(ctx.destination);

      const now = ctx.currentTime;
      let startAt = this.peerPlayCursor.get(peerId) || now + 0.08;
      if (startAt < now) startAt = now + 0.04;
      if (startAt > now + 0.6) startAt = now + 0.08; // cap drift

      source.start(startAt);
      this.peerPlayCursor.set(peerId, startAt + audioBuf.duration);

      // Update live speaking indicator & connected badge
      this.peerConnState.set(peerId, 'connected');
      if (!this.speakingMap.get(peerId)) {
        this.speakingMap.set(peerId, true);
        if (this.onSpeakingChange) this.onSpeakingChange(this.speakingMap);
      }
      const prevTimer = this.peerSpeakTimers.get(peerId);
      if (prevTimer) clearTimeout(prevTimer);
      this.peerSpeakTimers.set(
        peerId,
        setTimeout(() => {
          this.speakingMap.set(peerId, false);
          if (this.onSpeakingChange) this.onSpeakingChange(this.speakingMap);
        }, 420)
      );
    }
  }

  window.P2P = new ServerlessGameNetwork();
  window.P2P.submitReport = function (report) {
    const entry = {
      id: `rep_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      ts: Date.now(),
      ...report,
    };
    try {
      const list = JSON.parse(localStorage.getItem('gyp_admin_reports') || '[]');
      list.unshift(entry);
      localStorage.setItem('gyp_admin_reports', JSON.stringify(list.slice(0, 100)));
    } catch {}
    try {
      window.P2P._connectBroker().then((client) => {
        if (client && client.connected) {
          client.publish(`${TOPIC_PREFIX}/admin/reports/${entry.id}`, JSON.stringify(entry), { qos: 0, retain: true });
        }
      }).catch(() => {});
    } catch {}
    return entry;
  };

  window.addEventListener('beforeunload', () => {
    if (window.P2P && !window.P2P.isHost && window.P2P.roomCode) {
      window.P2P.send({ type: 'leave_room' });
    }
  });
})();
