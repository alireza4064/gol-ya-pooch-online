(function () {
  // ============================================================
  // Client State
  // ============================================================
  let ws = null;
  let meId = null;
  let room = null;
  let selectedAvatar = '🦁';
  let selectedMode = '2v2';
  let selectedTargetScore = 9;
  let chatScope = 'all';
  let selectedGuessHand = null; // { playerId, hand }
  let unreadChat = 0;
  let lastPhase = null;
  let lastEventKey = '';

  const $ = (id) => document.getElementById(id);

  // ============================================================
  // Toast & Floating Reactions
  // ============================================================
  function showToast(text, isError = false) {
    const el = document.createElement('div');
    el.className = 'toast' + (isError ? ' error' : '');
    el.textContent = text;
    $('toast-container').appendChild(el);
    setTimeout(() => el.remove(), 3200);
  }

  function spawnFloatingReaction(emoji, name) {
    const el = document.createElement('div');
    el.className = 'float-emoji';
    el.style.left = `${15 + Math.random() * 70}%`;
    el.innerHTML = `${emoji}<span>${escapeHtml(name)}</span>`;
    $('floating-reactions').appendChild(el);
    setTimeout(() => el.remove(), 2300);
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  // ============================================================
  // WebSocket Connection
  // ============================================================
  function connectWS() {
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${proto}//${location.host}`;
    ws = new WebSocket(url);

    ws.onopen = () => {
      const pill = $('home-conn-status');
      pill.textContent = '● متصل به سرور بازی';
      pill.classList.add('online');
    };

    ws.onclose = () => {
      const pill = $('home-conn-status');
      pill.textContent = '○ اتصال قطع شد — در حال تلاش مجدد...';
      pill.classList.remove('online');
      setTimeout(connectWS, 2000);
    };

    ws.onmessage = (event) => {
      let msg;
      try {
        msg = JSON.parse(event.data);
      } catch {
        return;
      }
      handleServerMessage(msg);
    };
  }

  function send(payload) {
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      showToast('اتصال به سرور برقرار نیست!', true);
      return;
    }
    ws.send(JSON.stringify(payload));
  }

  // ============================================================
  // Server Message Dispatcher
  // ============================================================
  function handleServerMessage(msg) {
    if (msg.type === 'error') {
      showToast(msg.message, true);
      return;
    }

    if (msg.type === 'state') {
      meId = msg.me;
      room = msg.room;
      renderAll();
      return;
    }

    if (msg.type === 'chat') {
      appendChatMessage(msg);
      return;
    }

    if (msg.type === 'reaction') {
      spawnFloatingReaction(msg.emoji, msg.fromName);
      window.SFX.click();
      return;
    }

    if (msg.type === 'voice_peers') {
      window.Voice.connectToPeers(msg.peers || []);
      return;
    }

    if (msg.type === 'voice_peer_left') {
      window.Voice.removePeer(msg.peerId);
      return;
    }

    if (
      msg.type === 'webrtc_offer' ||
      msg.type === 'webrtc_answer' ||
      msg.type === 'webrtc_ice'
    ) {
      window.Voice.handleSignal(msg);
    }
  }

  // ============================================================
  // Render Logic
  // ============================================================
  function getMe() {
    if (!room) return null;
    return room.players.find((p) => p.id === meId) || null;
  }

  function teamLabel(team) {
    return team === 'A' ? 'تیم یاقوت' : 'تیم فیروزه';
  }

  function modeLabel(mode) {
    if (mode === '1v1') return '۱ به ۱';
    if (mode === '3v3') return '۳ به ۳';
    return '۲ به ۲';
  }

  function renderAll() {
    if (!room) return;
    const me = getMe();
    if (!me) return;

    // Switch to room view
    $('view-home').classList.remove('active');
    $('view-room').classList.add('active');

    // Update URL cleanly without reload
    const desiredUrl = `${location.pathname}?room=${room.code}`;
    if (location.search !== `?room=${room.code}`) {
      history.replaceState(null, '', desiredUrl);
    }

    // Topbar
    $('room-code-text').textContent = room.code;
    $('room-mode-badge').textContent = modeLabel(room.settings.mode);

    // Voice strip
    renderVoiceStrip();

    // Audio SFX on transitions
    if (room.lastEvent) {
      const evKey = `${room.round}:${room.phase}:${room.lastEvent.kind}:${room.openedHands.length}`;
      if (evKey !== lastEventKey) {
        lastEventKey = evKey;
        if (room.lastEvent.kind === 'pooch_ok') window.SFX.pooch();
        if (room.lastEvent.kind === 'card_double' || room.lastEvent.kind === 'card_burn' || room.lastEvent.kind === 'card_swap') {
          window.SFX.card();
        }
      }
    }

    if (room.phase !== lastPhase) {
      selectedGuessHand = null;
      if (room.phase === 'ROUND_RESULT' || room.phase === 'GAME_OVER') {
        if (room.roundResult) {
          if (room.roundResult.isTakzarb) window.SFX.takzarb();
          else if (room.roundResult.winnerTeam === me.team) window.SFX.golWin();
          else window.SFX.lose();
        }
      }
      lastPhase = room.phase;
    }

    // Lobby vs Game
    if (room.phase === 'LOBBY') {
      $('panel-lobby').classList.remove('hidden');
      $('panel-game').classList.add('hidden');
      $('result-modal').classList.add('hidden');
      renderLobby(me);
    } else {
      $('panel-lobby').classList.add('hidden');
      $('panel-game').classList.remove('hidden');
      renderGame(me);
    }
  }

  function renderVoiceStrip() {
    const voicePlayers = room.players.filter((p) => p.voiceActive);
    const strip = $('voice-strip');
    const list = $('voice-peers-list');
    if (voicePlayers.length === 0) {
      strip.classList.add('hidden');
      return;
    }
    strip.classList.remove('hidden');
    list.innerHTML = voicePlayers
      .map((p) => {
        const spKey = p.id === meId ? 'me' : p.id;
        const speaking = window.Voice.speakingMap.get(spKey);
        return `<span class="voice-pill ${speaking ? 'speaking' : ''}" data-vpeer="${p.id}">
          ${p.avatar} ${escapeHtml(p.name)} ${p.muted ? '🔇' : '🎙️'}
        </span>`;
      })
      .join('');
  }

  function renderLobby(me) {
    const teamA = room.players.filter((p) => p.team === 'A');
    const teamB = room.players.filter((p) => p.team === 'B');
    const cap = room.settings.teamSize;

    $('lobby-count-a').textContent = `${teamA.length}/${cap}`;
    $('lobby-count-b').textContent = `${teamB.length}/${cap}`;

    const renderList = (arr) =>
      arr
        .map(
          (p) => `<li class="player-item">
            <span>${p.avatar} ${escapeHtml(p.name)} ${p.id === meId ? '<span class="me-tag">(شما)</span>' : ''}</span>
            <span>${p.isHost ? '👑 میزبان' : ''}</span>
          </li>`
        )
        .join('') || '<li class="player-item" style="opacity:.45">خالی...</li>';

    $('lobby-list-a').innerHTML = renderList(teamA);
    $('lobby-list-b').innerHTML = renderList(teamB);

    const chips = [
      `حالت ${modeLabel(room.settings.mode)}`,
      `سقف ${room.settings.targetScore} امتیاز`,
      room.settings.enableCards ? '⚡ کارت‌های ویژه روشن' : 'بدون کارت ویژه',
      room.settings.enableTakzarb ? '🎯 تک‌ضرب ۲ امتیازی' : 'تک‌ضرب خاموش',
      room.settings.enableShahGol ? '👑 شاه‌گل روشن' : 'شاه‌گل خاموش',
    ];
    $('lobby-rules-summary').innerHTML = chips.map((c) => `<span class="rule-chip">${c}</span>`).join('');

    const isHost = me.id === room.hostId;
    const canStart = teamA.length > 0 && teamA.length === teamB.length;
    const startBtn = $('btn-start-game');
    const waitMsg = $('lobby-wait-msg');

    if (isHost) {
      startBtn.classList.remove('hidden');
      startBtn.disabled = !canStart;
      waitMsg.textContent = canStart
        ? 'همه آماده هستند! برای شروع دکمه بالا را بزنید.'
        : 'برای شروع، تعداد بازیکن‌های هر دو تیم باید برابر و حداقل ۱ نفر باشد.';
    } else {
      startBtn.classList.add('hidden');
      waitMsg.textContent = 'منتظر شروع بازی توسط میزبان اتاق...';
    }
  }

  function renderGame(me) {
    // Scoreboard
    $('score-a').textContent = room.scores.A;
    $('score-b').textContent = room.scores.B;
    $('round-num').textContent = room.round;
    $('target-score-num').textContent = room.settings.targetScore;

    $('score-box-a').classList.toggle('has-gol', room.golTeam === 'A');
    $('score-box-b').classList.toggle('has-gol', room.golTeam === 'B');
    $('shahgol-a').classList.toggle('hidden', !room.shahGol.A);
    $('shahgol-b').classList.toggle('hidden', !room.shahGol.B);
    $('mult-pill').classList.toggle('hidden', room.roundMultiplier <= 1);

    const iAmHiding = me.team === room.golTeam;
    const iAmGuessing = me.team === room.guessingTeam;

    // Status Banner
    let banner = room.lastEvent ? room.lastEvent.text : '';
    if (room.phase === 'HIDING') {
      banner = iAmHiding
        ? '🤫 نوبت تیم شماست! یکی از دست‌ها را برای مخفی کردن گل انتخاب کنید و «مشت‌ها آماده!» را بزنید.'
        : `⏳ ${teamLabel(room.golTeam)} در حال مخفی کردن گل است...`;
    } else if (room.phase === 'SWAPPING') {
      banner = iAmHiding
        ? '🔀 کارت جابه‌جایی فعال شد! دست جدید گل را از بین دست‌های بسته انتخاب و تایید کنید.'
        : `🔀 ${teamLabel(room.golTeam)} در حال جابه‌جایی مخفیانه گل است...`;
    } else if (room.phase === 'GUESSING') {
      banner = iAmGuessing
        ? '🎯 نوبت حدس تیم شماست! روی یک دست کلیک کنید و بگویید «پوچ» یا «گل!».'
        : `👀 ${teamLabel(room.guessingTeam)} در حال حدس زدن دست‌های شماست...`;
    }
    $('status-banner').textContent = banner;

    // Hands Arena
    const hidingPlayers = room.players.filter((p) => p.team === room.golTeam);
    $('arena-title').textContent = `دست‌های ${teamLabel(room.golTeam)} (تیم گل‌دار)`;
    $('arena-hint').textContent =
      room.phase === 'GUESSING' && room.poochCount === 0 && room.settings.enableTakzarb
        ? '🎯 فرصت تک‌ضرب فعال (۲ امتیاز!)'
        : `دست‌های بازشده: ${room.openedHands.length}`;

    const grid = $('hands-grid');
    grid.innerHTML = hidingPlayers
      .map((p) => {
        const rightHtml = renderHandButton(p, 'right', iAmHiding, iAmGuessing);
        const leftHtml = renderHandButton(p, 'left', iAmHiding, iAmGuessing);
        return `<div class="player-hands-card">
          <div class="player-hands-name">${p.avatar} ${escapeHtml(p.name)}</div>
          <div class="two-hands">${rightHtml}${leftHtml}</div>
        </div>`;
      })
      .join('');

    // Bind hand clicks
    grid.querySelectorAll('.hand-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const playerId = btn.dataset.pid;
        const hand = btn.dataset.hand;
        if ((room.phase === 'HIDING' || room.phase === 'SWAPPING') && iAmHiding) {
          window.SFX.click();
          send({ type: 'select_gol', playerId, hand });
        } else if (room.phase === 'GUESSING' && iAmGuessing) {
          window.SFX.click();
          selectedGuessHand = { playerId, hand };
          renderGame(me);
        }
      });
    });

    // Action bar
    const actionBar = $('action-bar');
    if ((room.phase === 'HIDING' || room.phase === 'SWAPPING') && iAmHiding) {
      const hasPicked = !!room.golHolder;
      actionBar.innerHTML = `<button type="button" id="btn-confirm-hide" class="btn btn-gold" ${
        hasPicked ? '' : 'disabled'
      }>✊ مشت‌ها آماده! (قفل انتخاب)</button>`;
      $('btn-confirm-hide').onclick = () => {
        window.SFX.click();
        send({ type: 'confirm_hide' });
      };
    } else if (room.phase === 'GUESSING' && iAmGuessing) {
      if (selectedGuessHand) {
        const target = hidingPlayers.find((p) => p.id === selectedGuessHand.playerId);
        const sideText = selectedGuessHand.hand === 'right' ? 'راست' : 'چپ';
        actionBar.innerHTML = `
          <button type="button" id="btn-guess-pooch" class="btn btn-pooch">🖐️ پوچ! (دست ${sideText} ${escapeHtml(
            target ? target.name : ''
          )} خالیه)</button>
          <button type="button" id="btn-guess-gol" class="btn btn-gold">✨ گل! (اینجاست!)</button>
        `;
        $('btn-guess-pooch').onclick = () => {
          send({ type: 'guess_pooch', ...selectedGuessHand });
          selectedGuessHand = null;
        };
        $('btn-guess-gol').onclick = () => {
          send({ type: 'guess_gol', ...selectedGuessHand });
          selectedGuessHand = null;
        };
      } else {
        actionBar.innerHTML = `<span class="arena-hint">روی یکی از مشت‌های بسته کلیک کنید تا دکمه‌های «پوچ» و «گل» ظاهر شوند.</span>`;
      }
    } else {
      actionBar.innerHTML = '';
    }

    // Special Cards Bar
    const cardsBar = $('cards-bar');
    if (!room.settings.enableCards) {
      cardsBar.classList.add('hidden');
    } else {
      cardsBar.classList.remove('hidden');
      const myCards = room.cards[me.team] || { double: 0, burnPooch: 0, swapHand: 0 };
      $('qty-double').textContent = myCards.double;
      $('qty-burnPooch').textContent = myCards.burnPooch;
      $('qty-swapHand').textContent = myCards.swapHand;

      const totalHands = hidingPlayers.length * 2;
      const closedCount = totalHands - room.openedHands.length;

      $('card-double').disabled =
        myCards.double <= 0 ||
        room.doubleUsedThisRound ||
        room.poochCount > 0 ||
        (room.phase !== 'HIDING' && room.phase !== 'GUESSING');

      $('card-burnPooch').disabled =
        myCards.burnPooch <= 0 ||
        room.phase !== 'GUESSING' ||
        !iAmGuessing ||
        closedCount <= 2;

      $('card-swapHand').disabled =
        myCards.swapHand <= 0 ||
        room.swapUsedThisRound ||
        room.phase !== 'GUESSING' ||
        !iAmHiding ||
        room.poochCount < 1 ||
        closedCount < 2;
    }

    // Round Result / Game Over Modal
    renderResultModal(me);
  }

  function renderHandButton(player, hand, iAmHiding, iAmGuessing) {
    const key = `${player.id}:${hand}`;
    const isOpened = room.openedHands.includes(key);
    const isGol =
      room.golHolder && room.golHolder.playerId === player.id && room.golHolder.hand === hand;
    const isRevealed = room.phase === 'ROUND_RESULT' || room.phase === 'GAME_OVER';
    const isSelectedGuess =
      selectedGuessHand &&
      selectedGuessHand.playerId === player.id &&
      selectedGuessHand.hand === hand;

    let cls = 'hand-btn';
    let emoji = '✊';
    let label = hand === 'right' ? 'دست راست' : 'دست چپ';
    let disabled = true;

    if (isRevealed) {
      if (isGol) {
        cls += ' opened-gol';
        emoji = '🟡';
        label = 'گل اینجاست!';
      } else {
        cls += ' opened-pooch';
        emoji = '🖐️';
        label = 'پوچ';
      }
    } else if (isOpened) {
      cls += ' opened-pooch';
      emoji = '🖐️';
      label = 'پوچ (باز شد)';
    } else {
      // Closed hand
      if ((room.phase === 'HIDING' || room.phase === 'SWAPPING') && iAmHiding) {
        disabled = false;
        if (isGol) {
          cls += ' has-gol-secret';
          emoji = '🟡';
          label += ' (گل)';
        }
      } else if (room.phase === 'GUESSING') {
        if (iAmHiding && isGol) {
          cls += ' has-gol-secret';
          emoji = '🟡';
          label += ' (گل)';
        }
        if (iAmGuessing) {
          disabled = false;
          if (isSelectedGuess) cls += ' selected';
        }
      }
    }

    return `<button type="button" class="${cls}" data-pid="${player.id}" data-hand="${hand}" ${
      disabled ? 'disabled' : ''
    }>
      <span class="hand-emoji">${emoji}</span>
      <span class="hand-side">${label}</span>
    </button>`;
  }

  function renderResultModal(me) {
    const modal = $('result-modal');
    if (room.phase !== 'ROUND_RESULT' && room.phase !== 'GAME_OVER') {
      modal.classList.add('hidden');
      return;
    }

    modal.classList.remove('hidden');
    const res = room.roundResult || {};
    const isOver = room.phase === 'GAME_OVER';

    if (isOver) {
      $('modal-badge').textContent = '🏆 پایان بازی';
      $('modal-title').textContent = `${teamLabel(room.winnerTeam)} برنده بازی شد!`;
      $('modal-desc').textContent = res.reason || '';
      const statsEl = $('modal-stats');
      statsEl.classList.remove('hidden');
      statsEl.innerHTML = `
        <div>امتیاز نهایی: <strong>یاقوت ${room.scores.A}</strong> — <strong>فیروزه ${room.scores.B}</strong></div>
        <div>تعداد راندها: <strong>${room.stats.roundsPlayed}</strong></div>
        <div>تک‌ضرب‌ها: یاقوت <strong>${room.stats.takzarbCount.A}</strong> | فیروزه <strong>${room.stats.takzarbCount.B}</strong></div>
      `;
      $('btn-next-round').classList.add('hidden');
      const playAgainBtn = $('btn-play-again');
      playAgainBtn.classList.toggle('hidden', me.id !== room.hostId);
    } else {
      $('modal-badge').textContent = res.isTakzarb ? '🎯 تک‌ضرب طلایی!' : '✨ نتیجه راند';
      $('modal-title').textContent = `+${res.points || 1} امتیاز برای ${teamLabel(res.winnerTeam)}`;
      $('modal-desc').textContent = res.reason || '';
      $('modal-stats').classList.add('hidden');
      $('btn-next-round').classList.remove('hidden');
      $('btn-play-again').classList.add('hidden');
    }
  }

  // ============================================================
  // Chat Rendering
  // ============================================================
  function appendChatMessage(msg) {
    const box = $('chat-messages');
    const el = document.createElement('div');
    if (msg.system) {
      el.className = 'chat-msg system';
      el.textContent = msg.text;
    } else {
      el.className = 'chat-msg' + (msg.scope === 'team' ? ' team-secret' : '');
      const tag = msg.scope === 'team' ? ' 🔒(تیمی)' : '';
      el.innerHTML = `
        <div class="chat-sender ${msg.fromTeam === 'A' ? 'team-a' : 'team-b'}">
          ${msg.avatar || ''} ${escapeHtml(msg.fromName)}${tag}
        </div>
        <div>${escapeHtml(msg.text)}</div>
      `;
    }
    box.appendChild(el);
    box.scrollTop = box.scrollHeight;

    // Mobile unread badge
    const drawer = $('chat-drawer');
    if (window.innerWidth <= 900 && !drawer.classList.contains('open') && !msg.system) {
      unreadChat += 1;
      const b = $('unread-badge');
      b.textContent = unreadChat;
      b.classList.remove('hidden');
    }
  }

  // ============================================================
  // UI Event Bindings
  // ============================================================
  function initUI() {
    // Avatar selection
    $('avatar-picker').querySelectorAll('.avatar-opt').forEach((btn) => {
      btn.addEventListener('click', () => {
        $('avatar-picker').querySelectorAll('.avatar-opt').forEach((b) => b.classList.remove('selected'));
        btn.classList.add('selected');
        selectedAvatar = btn.dataset.avatar;
      });
    });

    // Home tabs
    document.querySelectorAll('.tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('active'));
        document.querySelectorAll('.tab-panel').forEach((p) => p.classList.remove('active'));
        btn.classList.add('active');
        $(`tab-${btn.dataset.tab}`).classList.add('active');
      });
    });

    // Mode & Score selectors
    $('mode-select').querySelectorAll('.seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        $('mode-select').querySelectorAll('.seg-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        selectedMode = btn.dataset.mode;
      });
    });

    $('score-select').querySelectorAll('.seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        $('score-select').querySelectorAll('.seg-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        selectedTargetScore = Number(btn.dataset.score);
      });
    });

    // Create Room
    $('btn-create-room').addEventListener('click', () => {
      const name = $('input-name').value.trim();
      if (!name) {
        showToast('لطفاً ابتدا نام خود را وارد کنید.', true);
        $('input-name').focus();
        return;
      }
      localStorage.setItem('gyp_name', name);
      send({
        type: 'create_room',
        name,
        avatar: selectedAvatar,
        settings: {
          mode: selectedMode,
          targetScore: selectedTargetScore,
          enableCards: $('opt-cards').checked,
          enableTakzarb: $('opt-takzarb').checked,
          enableShahGol: $('opt-shahgol').checked,
        },
      });
    });

    // Join Room
    $('btn-join-room').addEventListener('click', () => {
      const name = $('input-name').value.trim();
      const code = $('input-code').value.trim().toUpperCase();
      if (!name) {
        showToast('لطفاً ابتدا نام خود را وارد کنید.', true);
        $('input-name').focus();
        return;
      }
      if (code.length < 4) {
        showToast('کد ۴ حرفی اتاق را وارد کنید.', true);
        $('input-code').focus();
        return;
      }
      localStorage.setItem('gyp_name', name);
      send({ type: 'join_room', name, avatar: selectedAvatar, code });
    });

    // Switch team in Lobby
    document.querySelectorAll('[data-switch-team]').forEach((btn) => {
      btn.addEventListener('click', () => {
        window.SFX.click();
        send({ type: 'switch_team', team: btn.dataset.switchTeam });
      });
    });

    // Start game
    $('btn-start-game').addEventListener('click', () => {
      window.SFX.click();
      send({ type: 'start_game' });
    });

    // Copy invite link
    $('btn-copy-invite').addEventListener('click', async () => {
      if (!room) return;
      const inviteUrl = `${location.origin}${location.pathname}?room=${room.code}`;
      try {
        await navigator.clipboard.writeText(inviteUrl);
        showToast(`لینک دعوت اتاق ${room.code} کپی شد!`);
      } catch {
        showToast(`کد اتاق: ${room.code}`);
      }
    });

    // Special cards
    document.querySelectorAll('.card-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        send({ type: 'use_card', card: btn.dataset.card });
      });
    });

    // Modal buttons
    $('btn-next-round').addEventListener('click', () => {
      window.SFX.click();
      send({ type: 'next_round' });
    });

    $('btn-play-again').addEventListener('click', () => {
      window.SFX.click();
      send({ type: 'play_again' });
    });

    // Chat scope tabs
    document.querySelectorAll('.scope-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.scope-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        chatScope = btn.dataset.scope;
        $('chat-input').placeholder =
          chatScope === 'team' ? 'پیام مخفی فقط برای هم‌تیمی‌ها...' : 'پیام عمومی برای همه...';
      });
    });

    // Chat submit
    $('chat-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const input = $('chat-input');
      const text = input.value.trim();
      if (!text) return;
      send({ type: 'chat', text, scope: chatScope });
      input.value = '';
    });

    // Reactions
    document.querySelectorAll('.react-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        send({ type: 'reaction', emoji: btn.dataset.emoji });
      });
    });

    // Mobile chat drawer
    $('btn-mobile-chat').addEventListener('click', () => {
      $('chat-drawer').classList.add('open');
      unreadChat = 0;
      $('unread-badge').classList.add('hidden');
    });
    $('btn-close-chat').addEventListener('click', () => {
      $('chat-drawer').classList.remove('open');
    });

    // SFX toggle
    $('btn-sfx-toggle').addEventListener('click', () => {
      const next = !window.SFX.isEnabled();
      window.SFX.setEnabled(next);
      $('btn-sfx-toggle').textContent = next ? '🔔' : '🔕';
      showToast(next ? 'صدای افکت‌های بازی روشن شد.' : 'صدای افکت‌های بازی خاموش شد.');
    });

    // Voice Chat Controls
    window.Voice.init({
      sendFn: send,
      onSpeakingChange: () => {
        if (room) renderVoiceStrip();
      },
    });

    $('btn-voice-toggle').addEventListener('click', async () => {
      const btn = $('btn-voice-toggle');
      const muteBtn = $('btn-mic-mute');
      if (!window.Voice.active) {
        try {
          await window.Voice.join();
          btn.textContent = '📞 خروج از چت صوتی';
          btn.classList.add('active');
          muteBtn.classList.remove('hidden');
          muteBtn.textContent = '🔊 میکروفون';
          showToast('وارد چت صوتی اتاق شدید!');
        } catch (err) {
          showToast(err.message || 'دسترسی به میکروفون رد شد.', true);
        }
      } else {
        window.Voice.leave();
        btn.textContent = '🎙️ ورود به چت صوتی';
        btn.classList.remove('active');
        muteBtn.classList.add('hidden');
        showToast('از چت صوتی خارج شدید.');
      }
    });

    $('btn-mic-mute').addEventListener('click', () => {
      const muted = window.Voice.toggleMute();
      $('btn-mic-mute').textContent = muted ? '🔇 بی‌صدا' : '🔊 میکروفون';
    });

    // Restore saved name & check ?room=XXXX invite param
    const savedName = localStorage.getItem('gyp_name');
    if (savedName) $('input-name').value = savedName;

    const params = new URLSearchParams(location.search);
    const inviteCode = params.get('room');
    if (inviteCode) {
      $('input-code').value = inviteCode.toUpperCase().slice(0, 4);
      document.querySelector('[data-tab="join"]').click();
    }
  }

  initUI();
  connectWS();
})();
