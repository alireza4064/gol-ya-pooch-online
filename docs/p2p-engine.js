// Serverless P2P Transport + Authoritative Host Game Engine + PeerJS Voice Chat
// Runs 100% statically on GitHub Pages / Cloudflare Pages / Vercel (zero backend server needed!)
(function () {
  const ICE_SERVERS = [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun.relay.metered.ca:80' },
    {
      urls: 'turn:global.relay.metered.ca:80',
      username: 'e8dd65c92f88c27929546212',
      credential: 'uWdWNmkhvyqTWKjY',
    },
    {
      urls: 'turn:global.relay.metered.ca:80?transport=tcp',
      username: 'e8dd65c92f88c27929546212',
      credential: 'uWdWNmkhvyqTWKjY',
    },
    {
      urls: 'turn:global.relay.metered.ca:443',
      username: 'e8dd65c92f88c27929546212',
      credential: 'uWdWNmkhvyqTWKjY',
    },
    {
      urls: 'turns:global.relay.metered.ca:443?transport=tcp',
      username: 'e8dd65c92f88c27929546212',
      credential: 'uWdWNmkhvyqTWKjY',
    },
  ];

  const MODE_TEAM_SIZE = { '1v1': 1, '2v2': 2, '3v3': 3 };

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

  // ============================================================
  // P2P Client & Host Engine
  // ============================================================
  class P2PGameNetwork {
    constructor() {
      this.peer = null;
      this.myPeerId = null;
      this.isHost = false;
      this.hostConn = null; // guest -> host DataConnection
      this.guestConns = new Map(); // host: peerId -> DataConnection
      this.room = null; // host only
      this.onMessage = null;
      this.onStatus = null;

      // Voice chat (PeerJS MediaConnection)
      this.voiceActive = false;
      this.muted = false;
      this.localStream = null;
      this.voiceCalls = new Map(); // peerId -> { call, audioEl, analyser, dataArray }
      this.audioCtx = null;
      this.localAnalyser = null;
      this.localData = null;
      this.speakingTimer = null;
      this.speakingMap = new Map();
      this.onSpeakingChange = null;
    }

    init({ onMessage, onStatus, onSpeakingChange }) {
      this.onMessage = onMessage;
      this.onStatus = onStatus;
      this.onSpeakingChange = onSpeakingChange;
      if (this.onStatus) this.onStatus(true, '● آماده (بدون نیاز به سرور — P2P)');
    }

    _emitLocal(msg) {
      if (this.onMessage) this.onMessage(msg);
    }

    _createPeer(id) {
      return new Promise((resolve, reject) => {
        if (typeof window.Peer === 'undefined') {
          reject(new Error('کتابخانه PeerJS بارگذاری نشد. اتصال اینترنت را بررسی کنید.'));
          return;
        }
        const p = id
          ? new window.Peer(id, { config: { iceServers: ICE_SERVERS } })
          : new window.Peer({ config: { iceServers: ICE_SERVERS } });

        const timer = setTimeout(() => {
          reject(new Error('اتصال به سرور سیگنالینگ زمان‌بر شد. اینترنت یا VPN را بررسی کنید.'));
        }, 18000);

        p.on('open', (assignedId) => {
          clearTimeout(timer);
          this.peer = p;
          this.myPeerId = assignedId;
          this._bindVoiceIncoming(p);
          resolve(p);
        });

        p.on('error', (err) => {
          clearTimeout(timer);
          if (err && err.type === 'peer-unavailable') {
            this._emitLocal({ type: 'error', message: 'اتاقی با این کد پیدا نشد یا میزبان صفحه را بسته است!' });
          } else if (err && err.type === 'unavailable-id') {
            reject(new Error('RETRY_ID'));
          } else if (err && err.type === 'network') {
            this._emitLocal({ type: 'error', message: 'ارتباط با شبکه P2P برقرار نشد (VPN یا اینترنت را چک کنید).' });
          } else {
            this._emitLocal({ type: 'error', message: 'خطای ارتباط P2P: ' + (err.type || err.message || 'نامشخص') });
          }
          if (this.onStatus) this.onStatus(true, '● آماده (بدون نیاز به سرور — P2P)');
        });
      });
    }

    // ============================================================
    // Public Send API (matches server.js protocol)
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
        this._handleHostAction(this.myPeerId, msg);
      } else if (this.hostConn && this.hostConn.open) {
        this.hostConn.send(msg);
      } else {
        this._emitLocal({ type: 'error', message: 'اتصال با میزبان اتاق قطع شده است.' });
      }
    }

    // ============================================================
    // HOST MODE
    // ============================================================
    async _startAsHost(msg) {
      if (this.peer) {
        try { this.peer.destroy(); } catch {}
      }
      if (this.onStatus) this.onStatus(false, 'در حال ساخت اتاق...');

      let code = genCode();
      let p = null;
      for (let attempt = 0; attempt < 4; attempt++) {
        try {
          p = await this._createPeer(`gyp-${code}`);
          break;
        } catch (e) {
          if (e.message === 'RETRY_ID') {
            code = genCode();
            continue;
          }
          this._emitLocal({ type: 'error', message: e.message });
          if (this.onStatus) this.onStatus(true, '● آماده (بدون نیاز به سرور — P2P)');
          return;
        }
      }
      if (!p) return;

      this.isHost = true;
      this.guestConns.clear();

      const settings = msg.settings || {};
      const mode = MODE_TEAM_SIZE[settings.mode] ? settings.mode : '2v2';
      const targetScore = [5, 7, 9, 11].includes(Number(settings.targetScore))
        ? Number(settings.targetScore)
        : 9;
      const enableCards = settings.enableCards !== false;
      const enableTakzarb = settings.enableTakzarb !== false;
      const enableShahGol = settings.enableShahGol !== false;

      const hostPlayer = {
        id: this.myPeerId,
        name: String(msg.name || '').trim().slice(0, 20) || 'میزبان',
        avatar: String(msg.avatar || '🦁').slice(0, 4),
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

      p.on('connection', (conn) => {
        conn.on('data', (data) => {
          if (!data || typeof data !== 'object') return;
          if (data.type === 'join_room') {
            this._hostAcceptGuest(conn, data);
          } else {
            this._handleHostAction(conn.peer, data);
          }
        });

        conn.on('close', () => {
          this._hostRemovePlayer(conn.peer);
        });
        conn.on('error', () => {
          this._hostRemovePlayer(conn.peer);
        });
      });

      this._broadcastState();
      this._broadcastSystemChat(`اتاق ${code} ساخته شد. لینک دعوت را برای دوستانتان بفرستید!`);
    }

    _sendToPlayer(playerId, payload) {
      if (playerId === this.myPeerId) {
        this._emitLocal(payload);
        return;
      }
      const conn = this.guestConns.get(playerId);
      if (conn && conn.open) {
        conn.send(payload);
      }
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

    _hostAcceptGuest(conn, data) {
      const r = this.room;
      if (!r) return;
      if (r.phase !== 'LOBBY') {
        conn.send({ type: 'error', message: 'بازی این اتاق در حال اجراست و نمی‌توان وارد شد.' });
        return;
      }
      if (r.players.length >= r.settings.teamSize * 2) {
        conn.send({ type: 'error', message: 'ظرفیت این اتاق تکمیل است!' });
        return;
      }

      this.guestConns.set(conn.peer, conn);
      const name = String(data.name || '').trim().slice(0, 20) || `بازیکن ${r.players.length + 1}`;
      const avatar = String(data.avatar || '🐯').slice(0, 4);
      const team = this._getTeamPlayers('A').length <= this._getTeamPlayers('B').length ? 'A' : 'B';

      r.players.push({
        id: conn.peer,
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
      this.guestConns.delete(peerId);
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
              ? `تک‌ضرب طلایی! ${player.name} همان اول گل را زد! ${pts} امتیاز برای ${guessingTeam === 'A' ? 'تیم یاقوت' : 'تیم فیروزه'}!`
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
          r.lastEvent = { kind: 'card_burn', handKey: burnKey, text: `🔥 ${player.name} کارت «پوچ‌سوز» زد! یک دست پوچ باز شد.` };
          this._broadcastSystemChat(r.lastEvent.text);
          this._broadcastState();
        } else if (card === 'swapHand') {
          if (r.phase !== 'GUESSING' || team !== r.golTeam || r.swapUsedThisRound) return;
          if (r.poochCount < 1 || this._getClosedHands(r.golTeam).length < 2) return;
          r.cards[team].swapHand -= 1;
          r.swapUsedThisRound = true;
          r.phase = 'SWAPPING';
          r.lastEvent = { kind: 'card_swap', text: `🔀 تیم گل‌دار کارت «جابه‌جایی مخفی» زد!` };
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
      }
    }

    // ============================================================
    // GUEST MODE
    // ============================================================
    async _joinAsGuest(msg) {
      if (this.peer) {
        try { this.peer.destroy(); } catch {}
      }
      this.isHost = false;
      const code = String(msg.code || '').trim().toUpperCase();
      if (this.onStatus) this.onStatus(false, `در حال اتصال به اتاق ${code}...`);

      try {
        const p = await this._createPeer(null);
        const conn = p.connect(`gyp-${code}`, { reliable: true, serialization: 'json' });
        this.hostConn = conn;

        const joinTimeout = setTimeout(() => {
          if (!conn.open) {
            this._emitLocal({ type: 'error', message: 'اتصال به اتاق برقرار نشد! مطمئن شوید صفحه میزبان باز است (اگر با اینترنت موبایل هستید با VPN یا وای‌فای هم تست کنید).' });
            if (this.onStatus) this.onStatus(true, '● آماده (بدون نیاز به سرور — P2P)');
          }
        }, 20000);

        conn.on('open', () => {
          clearTimeout(joinTimeout);
          conn.send({ type: 'join_room', name: msg.name, avatar: msg.avatar, code });
        });

        conn.on('data', (data) => {
          this._emitLocal(data);
        });

        conn.on('error', (err) => {
          clearTimeout(joinTimeout);
          this._emitLocal({ type: 'error', message: 'خطا در اتصال به اتاق: ' + (err && err.message ? err.message : 'ارتباط قطع شد') });
          if (this.onStatus) this.onStatus(true, '● آماده (بدون نیاز به سرور — P2P)');
        });

        conn.on('close', () => {
          clearTimeout(joinTimeout);
          this._emitLocal({ type: 'error', message: 'ارتباط با میزبان اتاق قطع شد.' });
        });
      } catch (e) {
        this._emitLocal({ type: 'error', message: e.message });
        if (this.onStatus) this.onStatus(true, '● آماده (بدون نیاز به سرور — P2P)');
      }
    }

    // ============================================================
    // PEERJS VOICE CHAT
    // ============================================================
    _bindVoiceIncoming(peer) {
      peer.on('call', (call) => {
        if (!this.voiceActive || !this.localStream) {
          call.close();
          return;
        }
        call.answer(this.localStream);
        this._attachCall(call.peer, call);
      });
    }

    async joinVoice() {
      if (this.voiceActive) return true;
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error('مرورگر شما از میکروفون پشتیبانی نمی‌کند (نیازمند HTTPS).');
      }
      this.localStream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        video: false,
      });
      this.voiceActive = true;
      this.muted = false;
      this._setupLocalAnalyser();
      this._startSpeakingMonitor();
      this.send({ type: 'voice_join', muted: false });
      return true;
    }

    leaveVoice() {
      if (!this.voiceActive) return;
      this.voiceActive = false;
      this.muted = false;
      this.send({ type: 'voice_leave' });
      for (const id of Array.from(this.voiceCalls.keys())) this.removeVoicePeer(id);
      if (this.localStream) {
        this.localStream.getTracks().forEach((t) => t.stop());
        this.localStream = null;
      }
      if (this.speakingTimer) {
        clearInterval(this.speakingTimer);
        this.speakingTimer = null;
      }
      this.speakingMap.clear();
      if (this.onSpeakingChange) this.onSpeakingChange(this.speakingMap);
    }

    toggleMute() {
      if (!this.voiceActive || !this.localStream) return false;
      this.muted = !this.muted;
      this.localStream.getAudioTracks().forEach((t) => { t.enabled = !this.muted; });
      this.send({ type: 'voice_mute', muted: this.muted });
      return this.muted;
    }

    connectVoicePeers(peersList) {
      if (!this.voiceActive || !this.peer || !this.localStream) return;
      for (const p of peersList) {
        if (this.voiceCalls.has(p.id)) continue;
        const call = this.peer.call(p.id, this.localStream);
        if (call) this._attachCall(p.id, call);
      }
    }

    removeVoicePeer(peerId) {
      const entry = this.voiceCalls.get(peerId);
      if (!entry) return;
      try { entry.call.close(); } catch {}
      if (entry.audioEl && entry.audioEl.parentNode) entry.audioEl.parentNode.removeChild(entry.audioEl);
      this.voiceCalls.delete(peerId);
      this.speakingMap.delete(peerId);
    }

    _attachCall(peerId, call) {
      this.removeVoicePeer(peerId);
      const audioEl = document.createElement('audio');
      audioEl.autoplay = true;
      audioEl.playsInline = true;
      audioEl.muted = false;
      audioEl.volume = 1.0;
      const container = document.getElementById('remote-audios');
      if (container) container.appendChild(audioEl);

      const entry = { call, audioEl, analyser: null, dataArray: null };
      this.voiceCalls.set(peerId, entry);

      call.on('stream', (remoteStream) => {
        if (audioEl.srcObject === remoteStream) return;
        audioEl.srcObject = remoteStream;
        audioEl.play().catch(() => {});
        this._attachRemoteAnalyser(entry, remoteStream);
      });

      call.on('close', () => this.removeVoicePeer(peerId));
      call.on('error', () => this.removeVoicePeer(peerId));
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

    _setupLocalAnalyser() {
      const ctx = this._ensureAudioCtx();
      if (!ctx || !this.localStream) return;
      try {
        const src = ctx.createMediaStreamSource(this.localStream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        src.connect(analyser);
        this.localAnalyser = analyser;
        this.localData = new Uint8Array(analyser.frequencyBinCount);
      } catch {}
    }

    _attachRemoteAnalyser(entry, stream) {
      const ctx = this._ensureAudioCtx();
      if (!ctx) return;
      try {
        const src = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        src.connect(analyser);
        entry.analyser = analyser;
        entry.dataArray = new Uint8Array(analyser.frequencyBinCount);
      } catch {}
    }

    _getVol(analyser, arr) {
      if (!analyser || !arr) return 0;
      analyser.getByteFrequencyData(arr);
      let s = 0;
      for (let i = 0; i < arr.length; i++) s += arr[i];
      return s / arr.length;
    }

    _startSpeakingMonitor() {
      if (this.speakingTimer) clearInterval(this.speakingTimer);
      this.speakingTimer = setInterval(() => {
        let changed = false;
        const meSp = !this.muted && this._getVol(this.localAnalyser, this.localData) > 16;
        if (this.speakingMap.get('me') !== meSp) {
          this.speakingMap.set('me', meSp);
          changed = true;
        }
        for (const [id, entry] of this.voiceCalls.entries()) {
          const sp = this._getVol(entry.analyser, entry.dataArray) > 16;
          if (this.speakingMap.get(id) !== sp) {
            this.speakingMap.set(id, sp);
            changed = true;
          }
        }
        if (changed && this.onSpeakingChange) this.onSpeakingChange(this.speakingMap);
      }, 150);
    }
  }

  window.P2P = new P2PGameNetwork();
})();
