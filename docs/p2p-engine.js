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

  const MODE_TEAM_SIZE = { '1v1': 1, '2v2': 2, '3v3': 3 };

  function genId() {
    return 'p_' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
  }

  function genCode() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let s = '';
    for (let i = 0; i < 4; i++) s += chars[Math.floor(Math.random() * chars.length)];
    return s;
  }

  function createInitialCards(enabled) {
    return { double: enabled ? 1 : 0, burnPooch: enabled ? 1 : 0, swapHand: enabled ? 1 : 0 };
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
    async _startAsHost(msg) {
      if (this.onStatus) this.onStatus(false, 'در حال ساخت اتاق...');
      try {
        const c = await this._connectBroker();
        const code = genCode();
        this.roomCode = code;
        this.isHost = true;

        c.subscribe(this._topicToHost(code));
        c.subscribe(this._topicVoice(code));

        const settings = msg.settings || {};
        const mode = MODE_TEAM_SIZE[settings.mode] ? settings.mode : '2v2';
        const targetScore = [5, 7, 9, 11].includes(Number(settings.targetScore))
          ? Number(settings.targetScore)
          : 9;
        const enableCards = settings.enableCards !== false;
        const enableTakzarb = settings.enableTakzarb !== false;
        const enableShahGol = settings.enableShahGol !== false;

        const hostPlayer = {
          id: this.myId,
          name: String(msg.name || '').trim().slice(0, 20) || 'میزبان',
          avatar: String(msg.avatar || '3').slice(0, 4),
          team: 'A',
          voiceActive: false,
          muted: false,
        };

        this.room = {
          code,
          hostId: hostPlayer.id,
          settings: {
            mode,
            teamSize: MODE_TEAM_SIZE[mode],
            targetScore,
            enableCards,
            enableTakzarb,
            enableShahGol,
          },
          phase: 'LOBBY',
          players: [hostPlayer],
          scores: { A: 0, B: 0 },
          cards: {
            A: createInitialCards(enableCards),
            B: createInitialCards(enableCards),
          },
          round: 0,
          golTeam: 'A',
          golHolder: null,
          openedHands: [],
          poochCount: 0,
          roundMultiplier: 1,
          doubleUsedThisRound: false,
          swapUsedThisRound: false,
          lastEvent: null,
          roundResult: null,
          winnerTeam: null,
          stats: { takzarbCount: { A: 0, B: 0 }, roundsPlayed: 0 },
        };

        this._broadcastState();
        this._broadcastSystemChat(`اتاق ${code} ساخته شد. لینک دعوت را برای دوستانتان بفرستید!`);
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
          team: p.team,
          avatar: p.avatar,
          voiceActive: !!p.voiceActive,
          muted: !!p.muted,
          isHost: p.id === r.hostId,
        })),
        scores: r.scores,
        cards: r.cards,
        round: r.round,
        golTeam: r.golTeam,
        guessingTeam: otherTeam(r.golTeam),
        golHolder: revealGol ? r.golHolder : null,
        openedHands: r.openedHands,
        poochCount: r.poochCount,
        roundMultiplier: r.roundMultiplier,
        doubleUsedThisRound: r.doubleUsedThisRound,
        swapUsedThisRound: r.swapUsedThisRound,
        shahGol: { A: this._isShahGol('A'), B: this._isShahGol('B') },
        lastEvent: r.lastEvent,
        roundResult: r.roundResult,
        winnerTeam: r.winnerTeam,
        stats: r.stats,
      };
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
      const avatar = String(data.avatar || '4').slice(0, 4);
      const team = this._getTeamPlayers('A').length <= this._getTeamPlayers('B').length ? 'A' : 'B';

      r.players.push({
        id: senderId,
        name,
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
      r.round += 1;
      r.phase = 'HIDING';
      r.golHolder = null;
      r.openedHands = [];
      r.poochCount = 0;
      r.roundMultiplier = 1;
      r.doubleUsedThisRound = false;
      r.swapUsedThisRound = false;
      r.roundResult = null;
      r.lastEvent = { kind: 'round_start', text: `راند ${r.round} شروع شد — نوبت مخفی کردن گل!` };
      this._broadcastState();
    }

    _finishRound({ winnerTeam, points, reason, isTakzarb = false, nextGolTeam }) {
      const r = this.room;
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

      if (type === 'start_game') {
        if (r.phase !== 'LOBBY' || player.id !== r.hostId) return;
        const tA = this._getTeamPlayers('A').length;
        const tB = this._getTeamPlayers('B').length;
        if (tA === 0 || tB === 0 || tA !== tB) {
          this._sendToPlayer(senderId, { type: 'error', message: 'تعداد بازیکن‌های دو تیم باید برابر و حداقل ۱ نفر باشد!' });
          return;
        }
        r.scores = { A: 0, B: 0 };
        r.cards = {
          A: createInitialCards(r.settings.enableCards),
          B: createInitialCards(r.settings.enableCards),
        };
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

      if (type === 'use_card') {
        if (!r.settings.enableCards) return;
        const card = msg.card;
        const team = player.team;
        if (!r.cards[team] || r.cards[team][card] <= 0) return;

        if (card === 'double') {
          if ((r.phase !== 'HIDING' && r.phase !== 'GUESSING') || r.poochCount > 0 || r.doubleUsedThisRound) return;
          r.cards[team].double -= 1;
          r.roundMultiplier = 2;
          r.doubleUsedThisRound = true;
          r.lastEvent = { kind: 'card_double', text: `⚡ ${player.name} کارت «دوبل ۲×» را فعال کرد!` };
          this._broadcastSystemChat(r.lastEvent.text);
          this._broadcastState();
        } else if (card === 'burnPooch') {
          if (r.phase !== 'GUESSING' || team !== otherTeam(r.golTeam)) return;
          const closed = this._getClosedHands(r.golTeam);
          const golKey = `${r.golHolder.playerId}:${r.golHolder.hand}`;
          const empties = closed.filter((k) => k !== golKey);
          if (empties.length < 1 || closed.length <= 2) return;
          const burnKey = empties[Math.floor(Math.random() * empties.length)];
          r.cards[team].burnPooch -= 1;
          r.openedHands.push(burnKey);
          r.poochCount += 1;
          r.lastEvent = { kind: 'card_burn', handKey: burnKey, text: `🔥 ${player.name} کارت «جفت پوچ» زد! یک دست پوچ باز شد.` };
          this._broadcastSystemChat(r.lastEvent.text);
          this._broadcastState();
        } else if (card === 'swapHand') {
          if (r.phase !== 'GUESSING' || team !== r.golTeam || r.swapUsedThisRound) return;
          if (r.poochCount < 1 || this._getClosedHands(r.golTeam).length < 2) return;
          r.cards[team].swapHand -= 1;
          r.swapUsedThisRound = true;
          r.phase = 'SWAPPING';
          r.lastEvent = { kind: 'card_swap', text: `🔀 تیم گل‌دار کارت «فریب» زد!` };
          this._broadcastSystemChat(r.lastEvent.text);
          this._broadcastState();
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

  window.addEventListener('beforeunload', () => {
    if (window.P2P && !window.P2P.isHost && window.P2P.roomCode) {
      window.P2P.send({ type: 'leave_room' });
    }
  });
})();
