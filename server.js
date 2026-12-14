const express = require('express');
const http = require('http');
const path = require('path');
const { WebSocketServer } = require('ws');
const crypto = require('crypto');

const PORT = process.env.PORT || 3000;
const app = express();
const server = http.createServer(app);
const wss = new WebSocketServer({ server });

app.use(express.static(path.join(__dirname, 'public')));

app.get('/health', (_req, res) => {
  res.json({ status: 'ok', rooms: rooms.size, uptime: Math.floor(process.uptime()) });
});

// Fallback to index.html for invite links like /?room=ABCD
app.get('*', (_req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// ============================================================
// Data Structures & Constants
// ============================================================
const rooms = new Map(); // roomCode -> Room
const clients = new Map(); // ws -> { id, roomCode }

const MODE_TEAM_SIZE = {
  '1v1': 1,
  '2v2': 2,
  '3v3': 3,
};

function genId() {
  return crypto.randomBytes(6).toString('hex');
}

function genRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 4; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return rooms.has(code) ? genRoomCode() : code;
}

function createInitialCards(enabled) {
  return {
    double: enabled ? 1 : 0,
    burnPooch: enabled ? 1 : 0,
    swapHand: enabled ? 1 : 0,
  };
}

function createRoom(hostPlayer, settings = {}) {
  const code = genRoomCode();
  const mode = MODE_TEAM_SIZE[settings.mode] ? settings.mode : '2v2';
  const targetScore = [5, 7, 9, 11].includes(Number(settings.targetScore))
    ? Number(settings.targetScore)
    : 9;
  const enableCards = settings.enableCards !== false;
  const enableTakzarb = settings.enableTakzarb !== false;
  const enableShahGol = settings.enableShahGol !== false;

  const room = {
    code,
    hostId: hostPlayer.id,
    createdAt: Date.now(),
    settings: {
      mode,
      teamSize: MODE_TEAM_SIZE[mode],
      targetScore,
      enableCards,
      enableTakzarb,
      enableShahGol,
    },
    phase: 'LOBBY', // LOBBY | HIDING | SWAPPING | GUESSING | ROUND_RESULT | GAME_OVER
    players: [hostPlayer], // { id, name, team: 'A'|'B', ws, voiceActive, muted, avatar }
    scores: { A: 0, B: 0 },
    cards: {
      A: createInitialCards(enableCards),
      B: createInitialCards(enableCards),
    },
    round: 0,
    golTeam: 'A', // Team currently holding the Gol
    golHolder: null, // { playerId, hand: 'left'|'right' } - NEVER sent to guessing team until reveal!
    openedHands: [], // array of `${playerId}:${hand}`
    poochCount: 0,
    roundMultiplier: 1,
    doubleUsedThisRound: false,
    swapUsedThisRound: false,
    lastEvent: null,
    roundResult: null,
    winnerTeam: null,
    stats: {
      takzarbCount: { A: 0, B: 0 },
      roundsPlayed: 0,
    },
  };

  rooms.set(code, room);
  return room;
}

// ============================================================
// Helper Functions
// ============================================================
function safeSend(ws, payload) {
  if (ws && ws.readyState === 1) {
    ws.send(JSON.stringify(payload));
  }
}

function getTeamPlayers(room, team) {
  return room.players.filter((p) => p.team === team);
}

function otherTeam(team) {
  return team === 'A' ? 'B' : 'A';
}

function getAllHandsForTeam(room, team) {
  const hands = [];
  for (const p of getTeamPlayers(room, team)) {
    hands.push(`${p.id}:right`);
    hands.push(`${p.id}:left`);
  }
  return hands;
}

function getClosedHandsForTeam(room, team) {
  return getAllHandsForTeam(room, team).filter((h) => !room.openedHands.includes(h));
}

function isShahGol(room, team) {
  return room.settings.enableShahGol && room.scores[team] === room.settings.targetScore - 1;
}

function serializeRoomFor(room, viewerId) {
  const viewer = room.players.find((p) => p.id === viewerId);
  const viewerTeam = viewer ? viewer.team : null;
  const revealGol =
    room.phase === 'ROUND_RESULT' ||
    room.phase === 'GAME_OVER' ||
    (viewerTeam && viewerTeam === room.golTeam);

  return {
    code: room.code,
    hostId: room.hostId,
    settings: room.settings,
    phase: room.phase,
    players: room.players.map((p) => ({
      id: p.id,
      name: p.name,
      team: p.team,
      avatar: p.avatar,
      voiceActive: !!p.voiceActive,
      muted: !!p.muted,
      isHost: p.id === room.hostId,
    })),
    scores: room.scores,
    cards: room.cards,
    round: room.round,
    golTeam: room.golTeam,
    guessingTeam: otherTeam(room.golTeam),
    golHolder: revealGol ? room.golHolder : null,
    openedHands: room.openedHands,
    poochCount: room.poochCount,
    roundMultiplier: room.roundMultiplier,
    doubleUsedThisRound: room.doubleUsedThisRound,
    swapUsedThisRound: room.swapUsedThisRound,
    shahGol: {
      A: isShahGol(room, 'A'),
      B: isShahGol(room, 'B'),
    },
    lastEvent: room.lastEvent,
    roundResult: room.roundResult,
    winnerTeam: room.winnerTeam,
    stats: room.stats,
  };
}

function broadcastState(room) {
  for (const p of room.players) {
    safeSend(p.ws, {
      type: 'state',
      room: serializeRoomFor(room, p.id),
      me: p.id,
    });
  }
}

function broadcastAll(room, msg) {
  for (const p of room.players) {
    safeSend(p.ws, msg);
  }
}

function broadcastSystemChat(room, text, scope = 'all', team = null) {
  const payload = {
    type: 'chat',
    system: true,
    scope,
    text,
    ts: Date.now(),
  };
  for (const p of room.players) {
    if (scope === 'team' && p.team !== team) continue;
    safeSend(p.ws, payload);
  }
}

// ============================================================
// Game Flow Functions
// ============================================================
function startNewRound(room) {
  room.round += 1;
  room.phase = 'HIDING';
  room.golHolder = null;
  room.openedHands = [];
  room.poochCount = 0;
  room.roundMultiplier = 1;
  room.doubleUsedThisRound = false;
  room.swapUsedThisRound = false;
  room.roundResult = null;
  room.lastEvent = {
    kind: 'round_start',
    text: `راند ${room.round} شروع شد — نوبت مخفی کردن گل!`,
  };
  broadcastState(room);
}

function finishRound(room, { winnerTeam, points, reason, isTakzarb = false, nextGolTeam }) {
  room.stats.roundsPlayed += 1;
  if (isTakzarb) {
    room.stats.takzarbCount[winnerTeam] += 1;
  }

  const prevScore = room.scores[winnerTeam];
  const wasShahGol = isShahGol(room, winnerTeam);
  let awarded = points;

  // Cap at targetScore
  room.scores[winnerTeam] = Math.min(room.settings.targetScore, prevScore + awarded);

  room.roundResult = {
    winnerTeam,
    points: awarded,
    reason,
    isTakzarb,
    wasShahGol,
    golHolder: room.golHolder,
    nextGolTeam,
  };

  if (room.scores[winnerTeam] >= room.settings.targetScore) {
    room.phase = 'GAME_OVER';
    room.winnerTeam = winnerTeam;
    room.lastEvent = {
      kind: 'game_over',
      text: `بازی تمام شد! ${winnerTeam === 'A' ? 'تیم یاقوت' : 'تیم فیروزه'} برنده شد!`,
    };
  } else {
    room.phase = 'ROUND_RESULT';
    room.golTeam = nextGolTeam;
    room.lastEvent = {
      kind: 'round_end',
      text: reason,
    };
  }

  broadcastState(room);
}

function handleDisconnect(ws) {
  const meta = clients.get(ws);
  if (!meta) return;
  clients.delete(ws);

  const room = rooms.get(meta.roomCode);
  if (!room) return;

  const idx = room.players.findIndex((p) => p.id === meta.id);
  if (idx === -1) return;
  const [leaving] = room.players.splice(idx, 1);

  // Notify voice peers to close peer connection
  broadcastAll(room, { type: 'voice_peer_left', peerId: leaving.id });

  if (room.players.length === 0) {
    rooms.delete(room.code);
    return;
  }

  // Reassign host if needed
  if (room.hostId === leaving.id) {
    room.hostId = room.players[0].id;
  }

  broadcastSystemChat(room, `${leaving.name} از اتاق خارج شد.`);

  // If game was active and a team is now empty, return to lobby
  if (room.phase !== 'LOBBY') {
    const teamA = getTeamPlayers(room, 'A').length;
    const teamB = getTeamPlayers(room, 'B').length;
    if (teamA === 0 || teamB === 0) {
      room.phase = 'LOBBY';
      room.golHolder = null;
      room.openedHands = [];
      room.lastEvent = {
        kind: 'reset',
        text: 'به دلیل خروج بازیکن، بازی به لابی برگشت.',
      };
    } else if (room.golHolder && room.golHolder.playerId === leaving.id) {
      // If the player holding the Gol left mid-round, restart round
      startNewRound(room);
      return;
    }
  }

  broadcastState(room);
}

// ============================================================
// WebSocket Message Handling
// ============================================================
wss.on('connection', (ws) => {
  ws.isAlive = true;
  ws.on('pong', () => {
    ws.isAlive = true;
  });

  ws.on('message', (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw.toString());
    } catch {
      return;
    }

    const { type } = msg;

    // 1. CREATE ROOM
    if (type === 'create_room') {
      const name = String(msg.name || '').trim().slice(0, 20) || 'بازیکن ۱';
      const avatar = String(msg.avatar || '🦁').slice(0, 4);
      const id = genId();
      const player = { id, name, team: 'A', ws, voiceActive: false, muted: false, avatar };
      const room = createRoom(player, msg.settings || {});
      clients.set(ws, { id, roomCode: room.code });
      broadcastState(room);
      broadcastSystemChat(room, `اتاق ${room.code} ساخته شد. کد اتاق یا لینک دعوت را برای دوستانتان بفرستید!`);
      return;
    }

    // 2. JOIN ROOM
    if (type === 'join_room') {
      const code = String(msg.code || '').trim().toUpperCase();
      const room = rooms.get(code);
      if (!room) {
        safeSend(ws, { type: 'error', message: 'اتاقی با این کد پیدا نشد!' });
        return;
      }
      if (room.phase !== 'LOBBY') {
        safeSend(ws, { type: 'error', message: 'بازی این اتاق در حال اجراست و نمی‌توان وارد شد.' });
        return;
      }
      const maxPlayers = room.settings.teamSize * 2;
      if (room.players.length >= maxPlayers) {
        safeSend(ws, { type: 'error', message: 'ظرفیت این اتاق تکمیل است!' });
        return;
      }

      const name = String(msg.name || '').trim().slice(0, 20) || `بازیکن ${room.players.length + 1}`;
      const avatar = String(msg.avatar || '🐯').slice(0, 4);
      const teamACount = getTeamPlayers(room, 'A').length;
      const teamBCount = getTeamPlayers(room, 'B').length;
      const team = teamACount <= teamBCount ? 'A' : 'B';

      const id = genId();
      const player = { id, name, team, ws, voiceActive: false, muted: false, avatar };
      room.players.push(player);
      clients.set(ws, { id, roomCode: room.code });

      broadcastState(room);
      broadcastSystemChat(room, `${name} وارد اتاق شد.`);
      return;
    }

    // All subsequent actions require being in a room
    const meta = clients.get(ws);
    if (!meta) return;
    const room = rooms.get(meta.roomCode);
    if (!room) return;
    const player = room.players.find((p) => p.id === meta.id);
    if (!player) return;

    // 3. SWITCH TEAM (in Lobby)
    if (type === 'switch_team') {
      if (room.phase !== 'LOBBY') return;
      const targetTeam = msg.team === 'B' ? 'B' : 'A';
      if (player.team === targetTeam) return;
      if (getTeamPlayers(room, targetTeam).length >= room.settings.teamSize) {
        safeSend(ws, { type: 'error', message: 'ظرفیت این تیم پر است!' });
        return;
      }
      player.team = targetTeam;
      broadcastState(room);
      return;
    }

    // 4. UPDATE SETTINGS (Host in Lobby)
    if (type === 'update_settings') {
      if (room.phase !== 'LOBBY' || player.id !== room.hostId) return;
      const s = msg.settings || {};
      if (MODE_TEAM_SIZE[s.mode]) {
        room.settings.mode = s.mode;
        room.settings.teamSize = MODE_TEAM_SIZE[s.mode];
      }
      if ([5, 7, 9, 11].includes(Number(s.targetScore))) {
        room.settings.targetScore = Number(s.targetScore);
      }
      if (typeof s.enableCards === 'boolean') room.settings.enableCards = s.enableCards;
      if (typeof s.enableTakzarb === 'boolean') room.settings.enableTakzarb = s.enableTakzarb;
      if (typeof s.enableShahGol === 'boolean') room.settings.enableShahGol = s.enableShahGol;
      broadcastState(room);
      return;
    }

    // 5. START GAME (Host in Lobby)
    if (type === 'start_game') {
      if (room.phase !== 'LOBBY' || player.id !== room.hostId) return;
      const teamA = getTeamPlayers(room, 'A');
      const teamB = getTeamPlayers(room, 'B');
      if (teamA.length === 0 || teamB.length === 0) {
        safeSend(ws, { type: 'error', message: 'هر دو تیم باید حداقل یک بازیکن داشته باشند!' });
        return;
      }
      if (teamA.length !== teamB.length) {
        safeSend(ws, { type: 'error', message: 'تعداد بازیکن‌های دو تیم باید برابر باشد!' });
        return;
      }
      room.scores = { A: 0, B: 0 };
      room.cards = {
        A: createInitialCards(room.settings.enableCards),
        B: createInitialCards(room.settings.enableCards),
      };
      room.round = 0;
      room.golTeam = Math.random() < 0.5 ? 'A' : 'B';
      room.winnerTeam = null;
      room.stats = { takzarbCount: { A: 0, B: 0 }, roundsPlayed: 0 };
      broadcastSystemChat(
        room,
        `بازی شروع شد! قرعه به نام ${room.golTeam === 'A' ? 'تیم یاقوت' : 'تیم فیروزه'} افتاد؛ اول آن‌ها گل را مخفی می‌کنند.`
      );
      startNewRound(room);
      return;
    }

    // 6. SELECT GOL HAND (Hiding team during HIDING or SWAPPING)
    if (type === 'select_gol') {
      if (room.phase !== 'HIDING' && room.phase !== 'SWAPPING') return;
      if (player.team !== room.golTeam) return;
      const targetPlayer = room.players.find(
        (p) => p.id === msg.playerId && p.team === room.golTeam
      );
      const hand = msg.hand === 'left' ? 'left' : 'right';
      if (!targetPlayer) return;
      const key = `${targetPlayer.id}:${hand}`;
      if (room.openedHands.includes(key)) {
        safeSend(ws, { type: 'error', message: 'این دست قبلاً باز شده است!' });
        return;
      }
      room.golHolder = { playerId: targetPlayer.id, hand };
      broadcastState(room);
      return;
    }

    // 7. CONFIRM HIDE / CONFIRM SWAP (Hiding team)
    if (type === 'confirm_hide') {
      if (room.phase !== 'HIDING' && room.phase !== 'SWAPPING') return;
      if (player.team !== room.golTeam) return;
      if (!room.golHolder) {
        safeSend(ws, { type: 'error', message: 'ابتدا یکی از دست‌ها را برای مخفی کردن گل انتخاب کنید!' });
        return;
      }
      const wasSwap = room.phase === 'SWAPPING';
      room.phase = 'GUESSING';
      room.lastEvent = {
        kind: wasSwap ? 'swap_done' : 'fists_ready',
        text: wasSwap
          ? 'تیم گل‌دار از کارت جابه‌جایی استفاده کرد! حالا دوباره حدس بزنید.'
          : 'مشت‌ها آماده شد! نوبت حدس تیم جوینده است.',
      };
      broadcastState(room);
      return;
    }

    // 8. GUESS POOCH (خالی بزن)
    if (type === 'guess_pooch') {
      if (room.phase !== 'GUESSING') return;
      const guessingTeam = otherTeam(room.golTeam);
      if (player.team !== guessingTeam) return;

      const targetPlayer = room.players.find(
        (p) => p.id === msg.playerId && p.team === room.golTeam
      );
      const hand = msg.hand === 'left' ? 'left' : 'right';
      if (!targetPlayer) return;
      const key = `${targetPlayer.id}:${hand}`;
      if (room.openedHands.includes(key)) return;

      const isGol =
        room.golHolder &&
        room.golHolder.playerId === targetPlayer.id &&
        room.golHolder.hand === hand;

      room.openedHands.push(key);

      if (isGol) {
        // Sooti! Clicked Pooch on the hand holding the Gol!
        const pts = 1 * room.roundMultiplier;
        finishRound(room, {
          winnerTeam: room.golTeam,
          points: pts,
          reason: `ای وای! ${player.name} دستِ حاوی گل را «پوچ» زد! ${pts} امتیاز برای ${
            room.golTeam === 'A' ? 'تیم یاقوت' : 'تیم فیروزه'
          }.`,
          isTakzarb: false,
          nextGolTeam: room.golTeam,
        });
        return;
      }

      // Correctly eliminated an empty hand
      room.poochCount += 1;
      const remaining = getClosedHandsForTeam(room, room.golTeam);
      if (remaining.length <= 1) {
        // Only 1 closed hand left -> Gol automatically found!
        const pts = 1 * room.roundMultiplier;
        finishRound(room, {
          winnerTeam: guessingTeam,
          points: pts,
          reason: `همه پوچ‌ها باز شد و گل پیدا شد! ${pts} امتیاز برای ${
            guessingTeam === 'A' ? 'تیم یاقوت' : 'تیم فیروزه'
          } و نوبت گل عوض شد.`,
          isTakzarb: false,
          nextGolTeam: guessingTeam,
        });
        return;
      }

      room.lastEvent = {
        kind: 'pooch_ok',
        handKey: key,
        text: `پوچ بود! دست ${hand === 'right' ? 'راست' : 'چپ'} ${targetPlayer.name} خالی درآمد.`,
      };
      broadcastState(room);
      return;
    }

    // 9. GUESS GOL (اینجاست!)
    if (type === 'guess_gol') {
      if (room.phase !== 'GUESSING') return;
      const guessingTeam = otherTeam(room.golTeam);
      if (player.team !== guessingTeam) return;

      const targetPlayer = room.players.find(
        (p) => p.id === msg.playerId && p.team === room.golTeam
      );
      const hand = msg.hand === 'left' ? 'left' : 'right';
      if (!targetPlayer) return;
      const key = `${targetPlayer.id}:${hand}`;
      if (room.openedHands.includes(key)) return;

      const isGol =
        room.golHolder &&
        room.golHolder.playerId === targetPlayer.id &&
        room.golHolder.hand === hand;

      room.openedHands.push(key);

      if (isGol) {
        const isTakzarb = room.poochCount === 0 && room.settings.enableTakzarb;
        const basePts = isTakzarb ? 2 : 1;
        const pts = basePts * room.roundMultiplier;
        finishRound(room, {
          winnerTeam: guessingTeam,
          points: pts,
          reason: isTakzarb
            ? `تک‌ضرب طلایی! ${player.name} همان اول گل را زد! ${pts} امتیاز برای ${
                guessingTeam === 'A' ? 'تیم یاقوت' : 'تیم فیروزه'
              }!`
            : `آفرین! ${player.name} گل را پیدا کرد! ${pts} امتیاز برای ${
                guessingTeam === 'A' ? 'تیم یاقوت' : 'تیم فیروزه'
              }.`,
          isTakzarb,
          nextGolTeam: guessingTeam,
        });
      } else {
        const pts = 1 * room.roundMultiplier;
        finishRound(room, {
          winnerTeam: room.golTeam,
          points: pts,
          reason: `پوچ بود! ${player.name} اشتباه حدس زد. ${pts} امتیاز برای ${
            room.golTeam === 'A' ? 'تیم یاقوت' : 'تیم فیروزه'
          }.`,
          isTakzarb: false,
          nextGolTeam: room.golTeam,
        });
      }
      return;
    }

    // 10. USE SPECIAL CARD
    if (type === 'use_card') {
      if (!room.settings.enableCards) return;
      const card = msg.card;
      const team = player.team;
      if (!room.cards[team] || room.cards[team][card] <= 0) {
        safeSend(ws, { type: 'error', message: 'این کارت دیگر موجود نیست!' });
        return;
      }

      if (card === 'double') {
        if ((room.phase !== 'HIDING' && room.phase !== 'GUESSING') || room.poochCount > 0 || room.doubleUsedThisRound) {
          safeSend(ws, { type: 'error', message: 'کارت دوبل فقط قبل از اولین حدس قابل استفاده است!' });
          return;
        }
        room.cards[team].double -= 1;
        room.roundMultiplier = 2;
        room.doubleUsedThisRound = true;
        room.lastEvent = {
          kind: 'card_double',
          text: `⚡ ${player.name} کارت «دوبل ۲×» را فعال کرد! امتیاز این راند ۲ برابر است.`,
        };
        broadcastSystemChat(room, room.lastEvent.text);
        broadcastState(room);
        return;
      }

      if (card === 'burnPooch') {
        if (room.phase !== 'GUESSING' || team !== otherTeam(room.golTeam)) {
          safeSend(ws, { type: 'error', message: 'کارت پوچ‌سوز فقط در نوبت حدس تیم جوینده قابل استفاده است!' });
          return;
        }
        const closed = getClosedHandsForTeam(room, room.golTeam);
        const golKey = `${room.golHolder.playerId}:${room.golHolder.hand}`;
        const emptyClosed = closed.filter((k) => k !== golKey);
        if (emptyClosed.length < 1 || closed.length <= 2) {
          safeSend(ws, { type: 'error', message: 'تعداد دست‌های بسته برای استفاده از پوچ‌سوز کم است!' });
          return;
        }
        const burnKey = emptyClosed[Math.floor(Math.random() * emptyClosed.length)];
        room.cards[team].burnPooch -= 1;
        room.openedHands.push(burnKey);
        room.poochCount += 1;
        room.lastEvent = {
          kind: 'card_burn',
          handKey: burnKey,
          text: `🔥 ${player.name} کارت «پوچ‌سوز» زد! یک دست پوچ خودکار باز شد.`,
        };
        broadcastSystemChat(room, room.lastEvent.text);
        broadcastState(room);
        return;
      }

      if (card === 'swapHand') {
        if (room.phase !== 'GUESSING' || team !== room.golTeam || room.swapUsedThisRound) {
          safeSend(ws, { type: 'error', message: 'کارت جابه‌جایی فقط در نوبت حدس حریف و برای تیم گل‌دار است!' });
          return;
        }
        const closed = getClosedHandsForTeam(room, room.golTeam);
        if (room.poochCount < 1 || closed.length < 2) {
          safeSend(ws, { type: 'error', message: 'کارت جابه‌جایی بعد از باز شدن حداقل یک پوچ و وقتی حداقل ۲ دست بسته باقی مانده قابل استفاده است!' });
          return;
        }
        room.cards[team].swapHand -= 1;
        room.swapUsedThisRound = true;
        room.phase = 'SWAPPING';
        room.lastEvent = {
          kind: 'card_swap',
          text: `🔀 تیم گل‌دار کارت «جابه‌جایی مخفی» زد! در حال انتخاب دوباره دست...`,
        };
        broadcastSystemChat(room, room.lastEvent.text);
        broadcastState(room);
        return;
      }
      return;
    }

    // 11. NEXT ROUND / PLAY AGAIN
    if (type === 'next_round') {
      if (room.phase !== 'ROUND_RESULT') return;
      startNewRound(room);
      return;
    }

    if (type === 'play_again') {
      if (room.phase !== 'GAME_OVER' || player.id !== room.hostId) return;
      room.phase = 'LOBBY';
      room.scores = { A: 0, B: 0 };
      room.round = 0;
      room.winnerTeam = null;
      room.roundResult = null;
      room.lastEvent = { kind: 'lobby', text: 'آماده برای بازی جدید!' };
      broadcastState(room);
      return;
    }

    // 12. CHAT & REACTIONS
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
      for (const p of room.players) {
        if (scope === 'team' && p.team !== player.team) continue;
        safeSend(p.ws, payload);
      }
      return;
    }

    if (type === 'reaction') {
      const emoji = String(msg.emoji || '').slice(0, 6);
      if (!emoji) return;
      broadcastAll(room, {
        type: 'reaction',
        fromId: player.id,
        fromName: player.name,
        emoji,
      });
      return;
    }

    // 13. WEBRTC VOICE CHAT SIGNALING
    if (type === 'voice_join') {
      player.voiceActive = true;
      player.muted = !!msg.muted;
      // Tell existing voice peers to initiate connection or notify joiner
      const voicePeers = room.players
        .filter((p) => p.voiceActive && p.id !== player.id)
        .map((p) => ({ id: p.id, name: p.name }));
      safeSend(ws, { type: 'voice_peers', peers: voicePeers });
      broadcastState(room);
      return;
    }

    if (type === 'voice_leave') {
      player.voiceActive = false;
      player.muted = false;
      broadcastAll(room, { type: 'voice_peer_left', peerId: player.id });
      broadcastState(room);
      return;
    }

    if (type === 'voice_mute') {
      player.muted = !!msg.muted;
      broadcastState(room);
      return;
    }

    if (type === 'webrtc_offer' || type === 'webrtc_answer' || type === 'webrtc_ice') {
      const target = room.players.find((p) => p.id === msg.toId);
      if (!target) return;
      safeSend(target.ws, {
        type,
        fromId: player.id,
        data: msg.data,
      });
      return;
    }
  });

  ws.on('close', () => handleDisconnect(ws));
  ws.on('error', () => handleDisconnect(ws));
});

// Heartbeat interval (keeps connections alive on Render / Fly / Cloudflare)
const heartbeat = setInterval(() => {
  wss.clients.forEach((ws) => {
    if (ws.isAlive === false) return ws.terminate();
    ws.isAlive = false;
    ws.ping();
  });
}, 25000);

wss.on('close', () => clearInterval(heartbeat));

server.listen(PORT, () => {
  console.log(`Gol ya Pooch server running on http://localhost:${PORT}`);
});
