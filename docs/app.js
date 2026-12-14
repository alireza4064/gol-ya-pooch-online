(function () {
  let meId = null;
  let room = null;
  let selectedAvatar = '3';
  let selectedMode = '2v2';
  let selectedTargetScore = 9;
  let chatScope = 'all';
  let selectedGuessHand = null;
  let unreadChat = 0;
  let lastPhase = null;
  let lastEventKey = '';

  const $ = (id) => document.getElementById(id);

  function avatarSrc(id) {
    const n = ['1', '2', '3', '4', '5'].includes(String(id)) ? String(id) : '3';
    return `./assets/avatar-${n}.png`;
  }

  function showToast(text, isError = false) {
    const el = document.createElement('div');
    el.className = 'toast' + (isError ? ' error' : '');
    el.textContent = text;
    $('toast-container').appendChild(el);
    setTimeout(() => el.remove(), 3400);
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

  function send(payload) {
    window.P2P.send(payload);
  }

  function normalizeCode(str) {
    const persian = '۰۱۲۳۴۵۶۷۸۹';
    const arabic = '٠١٢٣٤٥٦٧٨٩';
    return String(str || '')
      .replace(/[۰-۹]/g, (d) => String(persian.indexOf(d)))
      .replace(/[٠-٩]/g, (d) => String(arabic.indexOf(d)))
      .replace(/[^A-Za-z0-9]/g, '')
      .toUpperCase()
      .slice(0, 4);
  }

  function setHomeBusy(busy) {
    const createBtn = $('btn-create-room');
    const joinBtn = $('btn-join-room');
    if (createBtn) {
      createBtn.disabled = busy;
      createBtn.textContent = busy ? 'در حال ساخت اتاق...' : 'شروع و ساخت اتاق';
    }
    if (joinBtn) {
      joinBtn.disabled = busy;
      joinBtn.textContent = busy ? 'در حال اتصال به اتاق...' : 'ادامه و ورود به اتاق';
    }
  }

  function handleMessage(msg) {
    if (msg.type === 'error') {
      setHomeBusy(false);
      showToast(msg.message, true);
      return;
    }
    if (msg.type === 'state') {
      setHomeBusy(false);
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
      window.P2P.connectVoicePeers(msg.peers || []);
      return;
    }
    if (msg.type === 'voice_peer_left') {
      window.P2P.removeVoicePeer(msg.peerId);
    }
  }

  function getMe() {
    if (!room) return null;
    return room.players.find((p) => p.id === meId) || null;
  }

  function teamLabel(team) {
    return team === 'A' ? 'تیم یاقوت' : 'تیم فیروزه';
  }

  function modeLabel(mode) {
    if (mode === '1v1') return 'یک به یک';
    if (mode === '3v3') return 'سه به سه';
    return 'دو به دو';
  }

  function renderAll() {
    if (!room) return;
    const me = getMe();
    if (!me) return;

    $('view-home').classList.remove('active');
    $('view-room').classList.add('active');

    const desiredUrl = `${location.pathname}?room=${room.code}`;
    if (location.search !== `?room=${room.code}`) {
      history.replaceState(null, '', desiredUrl);
    }

    $('room-code-text').textContent = room.code;
    $('room-mode-badge').textContent = modeLabel(room.settings.mode);
    renderVoiceStrip();

    if (room.lastEvent) {
      const evKey = `${room.round}:${room.phase}:${room.lastEvent.kind}:${room.openedHands.length}`;
      if (evKey !== lastEventKey) {
        lastEventKey = evKey;
        if (room.lastEvent.kind === 'pooch_ok') window.SFX.pooch();
        if (['card_double', 'card_burn', 'card_swap'].includes(room.lastEvent.kind)) {
          window.SFX.card();
        }
      }
    }

    if (room.phase !== lastPhase) {
      selectedGuessHand = null;
      if ((room.phase === 'ROUND_RESULT' || room.phase === 'GAME_OVER') && room.roundResult) {
        if (room.roundResult.isTakzarb) window.SFX.takzarb();
        else if (room.roundResult.winnerTeam === me.team) window.SFX.golWin();
        else window.SFX.lose();
      }
      lastPhase = room.phase;
    }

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
        const speaking = window.P2P.speakingMap.get(spKey);
        return `<span class="voice-pill ${speaking ? 'speaking' : ''}">
          <img src="${avatarSrc(p.avatar)}" alt="" />
          ${escapeHtml(p.name)} ${p.muted ? '🔇' : '🎙️'}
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
            <span class="player-mini">
              <img src="${avatarSrc(p.avatar)}" alt="" />
              <span>${escapeHtml(p.name)} ${p.id === meId ? '(شما)' : ''}</span>
            </span>
            <span>${p.isHost ? '👑 میزبان' : ''}</span>
          </li>`
        )
        .join('') || '<li class="player-item" style="opacity:.5">در انتظار بازیکن...</li>';

    $('lobby-list-a').innerHTML = renderList(teamA);
    $('lobby-list-b').innerHTML = renderList(teamB);

    const chips = [
      `حالت ${modeLabel(room.settings.mode)}`,
      `سقف ${room.settings.targetScore} امتیاز`,
      room.settings.enableCards ? '🃏 کارت‌های ویژه' : 'بدون کارت',
      room.settings.enableTakzarb ? '🎯 تک‌گل ۲ امتیازی' : 'تک‌گل خاموش',
      room.settings.enableShahGol ? '👑 شاه‌گل' : 'شاه‌گل خاموش',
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
        ? 'همه آماده هستند! برای شروع بازی دکمه بالا را بزنید.'
        : 'تعداد بازیکن‌های دو تیم باید برابر و حداقل ۱ نفر باشد.';
    } else {
      startBtn.classList.add('hidden');
      waitMsg.textContent = 'منتظر شروع بازی توسط میزبان اتاق...';
    }
  }

  function renderGame(me) {
    // Corner avatars & names
    $('me-avatar').src = avatarSrc(me.avatar);
    $('me-name').textContent = me.name;
    const opp = room.players.find((p) => p.team !== me.team);
    if (opp) {
      $('opp-avatar').src = avatarSrc(opp.avatar);
      $('opp-name').textContent = opp.name;
    }

    // Scoreboard & badges
    $('score-a').textContent = room.scores.A;
    $('score-b').textContent = room.scores.B;
    $('round-num').textContent = room.round;
    $('target-score-num').textContent = room.settings.targetScore;
    $('shahgol-pill').classList.toggle('hidden', !room.shahGol.A && !room.shahGol.B);
    $('mult-pill').classList.toggle('hidden', room.roundMultiplier <= 1);

    const iAmHiding = me.team === room.golTeam;
    const iAmGuessing = me.team === room.guessingTeam;
    $('role-pill').textContent = iAmHiding ? '✊ گل‌دار' : '👀 جوینده';

    // Status Banner
    let banner = room.lastEvent ? room.lastEvent.text : '';
    if (room.phase === 'HIDING') {
      banner = iAmHiding
        ? 'یکی از مشت‌ها را برای مخفی کردن گل انتخاب کن!'
        : `${teamLabel(room.golTeam)} در حال مخفی کردن گل است...`;
    } else if (room.phase === 'SWAPPING') {
      banner = iAmHiding
        ? 'کارت فریب! دست جدید گل را انتخاب و تایید کن'
        : `${teamLabel(room.golTeam)} در حال جابه‌جایی مخفی گل است...`;
    } else if (room.phase === 'GUESSING') {
      banner = iAmGuessing
        ? room.poochCount === 0 && room.settings.enableTakzarb
          ? 'نوبت حدس شماست! (فرصت تک‌گل ۲ امتیازی)'
          : 'روی یکی از مشت‌ها کلیک کن: گُل یا پوچ؟'
        : 'حریف در حال حدس زدن دست‌های شماست...';
    }
    $('status-banner').textContent = banner;

    // Hands placement (EXACT APK: opponent hands come from TOP, your hands come from BOTTOM!)
    const hidingPlayers = room.players.filter((p) => p.team === room.golTeam);
    const sleeveColor = room.golTeam === 'A' ? '#b93b3b' : '#3b7a6c';
    const handsHtml = hidingPlayers
      .map((p) => {
        const rightHtml = renderHandSlot(p, 'right', iAmHiding, iAmGuessing, sleeveColor);
        const leftHtml = renderHandSlot(p, 'left', iAmHiding, iAmGuessing, sleeveColor);
        return `<div class="player-hand-pair">
          <div class="pair-hands-row">${rightHtml}${leftHtml}</div>
          <span class="pair-label">${escapeHtml(p.name)}</span>
        </div>`;
      })
      .join('');

    const topBox = $('hands-top');
    const bottomBox = $('hands-bottom');
    if (iAmHiding) {
      topBox.innerHTML = '';
      bottomBox.innerHTML = handsHtml;
    } else {
      bottomBox.innerHTML = '';
      topBox.innerHTML = handsHtml;
    }

    // Bind hand clicks
    const activeContainer = iAmHiding ? bottomBox : topBox;
    activeContainer.querySelectorAll('.hand-slot').forEach((btn) => {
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

    // Dimmer overlay when a hand is selected (EXACT APK!)
    const showSelectDim = room.phase === 'GUESSING' && iAmGuessing && !!selectedGuessHand;
    $('select-dimmer').classList.toggle('hidden', !showSelectDim);

    // Action Bar
    const actionBar = $('action-bar');
    if ((room.phase === 'HIDING' || room.phase === 'SWAPPING') && iAmHiding) {
      actionBar.innerHTML = `<button type="button" id="btn-confirm-hide" class="btn btn-teal" ${
        room.golHolder ? '' : 'disabled'
      }>✊ مشت‌ها آماده! (قفل گل)</button>`;
      $('btn-confirm-hide').onclick = () => {
        window.SFX.click();
        send({ type: 'confirm_hide' });
      };
    } else if (showSelectDim) {
      actionBar.innerHTML = `
        <button type="button" id="btn-guess-gol" class="btn-apk-gol">گُل</button>
        <button type="button" id="btn-guess-pooch" class="btn-apk-pooch">پوچ</button>
        <button type="button" id="btn-cancel-pick" class="btn btn-cream btn-sm">انصراف</button>
      `;
      $('btn-guess-gol').onclick = () => {
        send({ type: 'guess_gol', ...selectedGuessHand });
        selectedGuessHand = null;
      };
      $('btn-guess-pooch').onclick = () => {
        send({ type: 'guess_pooch', ...selectedGuessHand });
        selectedGuessHand = null;
      };
      $('btn-cancel-pick').onclick = () => {
        selectedGuessHand = null;
        renderGame(me);
      };
    } else {
      actionBar.innerHTML = '';
    }

    // Tilted "تعداد پوچز" note
    const maxPooch = Math.max(1, hidingPlayers.length * 2 - 1);
    const dotsHtml = [];
    for (let i = 0; i < maxPooch; i++) {
      const used = i < room.poochCount;
      dotsHtml.push(`<span class="pooch-dot ${used ? 'used' : ''}">${used ? '✕' : ''}</span>`);
    }
    $('pooch-dots').innerHTML = dotsHtml.join('');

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

      const closedCount = hidingPlayers.length * 2 - room.openedHands.length;
      $('card-double').disabled =
        myCards.double <= 0 || room.doubleUsedThisRound || room.poochCount > 0 || (room.phase !== 'HIDING' && room.phase !== 'GUESSING');
      $('card-burnPooch').disabled =
        myCards.burnPooch <= 0 || room.phase !== 'GUESSING' || !iAmGuessing || closedCount <= 2;
      $('card-swapHand').disabled =
        myCards.swapHand <= 0 || room.swapUsedThisRound || room.phase !== 'GUESSING' || !iAmHiding || room.poochCount < 1 || closedCount < 2;
    }

    // Sync table mic button state
    syncMicButtons();

    // Result modal
    renderResultModal(me);
  }

  function renderHandSlot(player, hand, iAmHiding, iAmGuessing, sleeveColor) {
    const key = `${player.id}:${hand}`;
    const isOpened = room.openedHands.includes(key);
    const isGol = room.golHolder && room.golHolder.playerId === player.id && room.golHolder.hand === hand;
    const isRevealed = room.phase === 'ROUND_RESULT' || room.phase === 'GAME_OVER';
    const isSelectedGuess =
      selectedGuessHand && selectedGuessHand.playerId === player.id && selectedGuessHand.hand === hand;

    let cls = 'hand-slot';
    let svg = '';
    let disabled = true;

    if (isRevealed) {
      svg = isGol ? window.HandsArt.openGol(sleeveColor) : window.HandsArt.openPooch(sleeveColor);
      if (!isGol) cls += ' opened-pooch';
    } else if (isOpened) {
      svg = window.HandsArt.openPooch(sleeveColor);
      cls += ' opened-pooch';
    } else {
      const showSecretGol = iAmHiding && isGol;
      svg = window.HandsArt.fist(sleeveColor, showSecretGol);
      if ((room.phase === 'HIDING' || room.phase === 'SWAPPING') && iAmHiding) {
        disabled = false;
      } else if (room.phase === 'GUESSING' && iAmGuessing) {
        disabled = false;
        if (isSelectedGuess) cls += ' selected-hand';
      }
    }

    const sideLabel = hand === 'right' ? 'دست راست' : 'دست چپ';
    return `<button type="button" class="${cls}" data-pid="${player.id}" data-hand="${hand}" title="${escapeHtml(player.name)} - ${sideLabel}" ${
      disabled ? 'disabled' : ''
    }>${svg}</button>`;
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
    const didIWin = (isOver ? room.winnerTeam : res.winnerTeam) === me.team;

    const mascot = $('modal-mascot');
    const title = $('modal-title');
    title.className = 'result-headline ' + (didIWin ? 'win' : 'lose');

    if (isOver) {
      mascot.src = didIWin ? './assets/mascot-win.png' : './assets/mascot-lose.png';
      title.textContent = didIWin ? 'بُردی! دمت گرم 🏆' : 'باختی! دفعه بعد...';
      $('modal-desc').textContent = res.reason || '';
      const statsEl = $('modal-stats');
      statsEl.classList.remove('hidden');
      statsEl.innerHTML = `
        <div>نتیجه نهایی: یاقوت ${room.scores.A} — فیروزه ${room.scores.B}</div>
        <div>تعداد راندها: ${room.stats.roundsPlayed} | تک‌گل‌ها: ${room.stats.takzarbCount.A + room.stats.takzarbCount.B}</div>
      `;
      $('btn-next-round').classList.add('hidden');
      $('btn-play-again').classList.toggle('hidden', me.id !== room.hostId);
    } else {
      if (res.isTakzarb && didIWin) {
        mascot.src = './assets/mascot-takgol.png';
        title.textContent = 'تک گل زدی، ۲ امتیاز تو جیبته!';
      } else if (didIWin) {
        mascot.src = './assets/mascot-win.png';
        title.textContent = 'دست خوش!';
      } else {
        mascot.src = './assets/mascot-lose.png';
        title.textContent = 'نشد که بشه!';
      }
      $('modal-desc').textContent = `${res.reason || ''}  (یاقوت ${room.scores.A} - ${room.scores.B} فیروزه)`;
      $('modal-stats').classList.add('hidden');
      $('btn-next-round').classList.remove('hidden');
      $('btn-play-again').classList.add('hidden');
    }
  }

  function syncMicButtons() {
    const topVoice = $('btn-voice-toggle');
    const topMute = $('btn-mic-mute');
    const tableMic = $('table-mic-btn');

    if (window.P2P.voiceActive) {
      topVoice.textContent = '📞 خروج از صوت';
      topVoice.classList.remove('btn-teal');
      topVoice.classList.add('btn-red');
      topMute.classList.remove('hidden');
      topMute.textContent = window.P2P.muted ? '🔇 بی‌صدا' : '🔊 میکروفون';

      tableMic.classList.add('voice-on');
      tableMic.classList.toggle('voice-muted', window.P2P.muted);
      tableMic.textContent = window.P2P.muted ? '🔇' : '🎙️';
    } else {
      topVoice.textContent = '🎙️ چت صوتی';
      topVoice.classList.remove('btn-red');
      topVoice.classList.add('btn-teal');
      topMute.classList.add('hidden');

      tableMic.classList.remove('voice-on', 'voice-muted');
      tableMic.textContent = '🎙️';
    }
  }

  async function toggleVoiceFlow() {
    if (!window.P2P.voiceActive) {
      try {
        await window.P2P.joinVoice();
        showToast('وارد چت صوتی اتاق شدید!');
      } catch (err) {
        showToast(err.message || 'دسترسی به میکروفون رد شد.', true);
      }
    } else {
      window.P2P.leaveVoice();
      showToast('از چت صوتی خارج شدید.');
    }
    syncMicButtons();
  }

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
          ${escapeHtml(msg.fromName)}${tag}
        </div>
        <div>${escapeHtml(msg.text)}</div>
      `;
    }
    box.appendChild(el);
    box.scrollTop = box.scrollHeight;

    const drawer = $('chat-drawer');
    if (window.innerWidth <= 920 && !drawer.classList.contains('open') && !msg.system) {
      unreadChat += 1;
      const b = $('unread-badge');
      b.textContent = unreadChat;
      b.classList.remove('hidden');
    }
  }

  function initUI() {
    $('avatar-picker').querySelectorAll('.avatar-opt').forEach((btn) => {
      btn.addEventListener('click', () => {
        $('avatar-picker').querySelectorAll('.avatar-opt').forEach((b) => b.classList.remove('selected'));
        btn.classList.add('selected');
        selectedAvatar = btn.dataset.avatar;
      });
    });

    document.querySelectorAll('.tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('active'));
        document.querySelectorAll('.tab-panel').forEach((p) => p.classList.remove('active'));
        btn.classList.add('active');
        $(`tab-${btn.dataset.tab}`).classList.add('active');
      });
    });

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

    $('btn-create-room').addEventListener('click', () => {
      const name = $('input-name').value.trim();
      if (!name) {
        showToast('لطفاً ابتدا نام خود را وارد کنید.', true);
        $('input-name').focus();
        return;
      }
      localStorage.setItem('gyp_name', name);
      setHomeBusy(true);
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

    $('btn-join-room').addEventListener('click', () => {
      const name = $('input-name').value.trim();
      const code = normalizeCode($('input-code').value);
      $('input-code').value = code;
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
      setHomeBusy(true);
      send({ type: 'join_room', name, avatar: selectedAvatar, code });
    });

    document.querySelectorAll('[data-switch-team]').forEach((btn) => {
      btn.addEventListener('click', () => {
        window.SFX.click();
        send({ type: 'switch_team', team: btn.dataset.switchTeam });
      });
    });

    $('btn-start-game').addEventListener('click', () => {
      window.SFX.click();
      send({ type: 'start_game' });
    });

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

    document.querySelectorAll('.card-btn').forEach((btn) => {
      btn.addEventListener('click', () => send({ type: 'use_card', card: btn.dataset.card }));
    });

    $('btn-next-round').addEventListener('click', () => {
      window.SFX.click();
      send({ type: 'next_round' });
    });

    $('btn-play-again').addEventListener('click', () => {
      window.SFX.click();
      send({ type: 'play_again' });
    });

    document.querySelectorAll('.scope-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.scope-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        chatScope = btn.dataset.scope;
        $('chat-input').placeholder =
          chatScope === 'team' ? 'پیام مخفی فقط برای هم‌تیمی‌ها...' : 'پیام عمومی برای همه...';
      });
    });

    $('chat-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const input = $('chat-input');
      const text = input.value.trim();
      if (!text) return;
      send({ type: 'chat', text, scope: chatScope });
      input.value = '';
    });

    document.querySelectorAll('.react-btn').forEach((btn) => {
      btn.addEventListener('click', () => send({ type: 'reaction', emoji: btn.dataset.emoji }));
    });

    $('btn-mobile-chat').addEventListener('click', () => {
      $('chat-drawer').classList.add('open');
      unreadChat = 0;
      $('unread-badge').classList.add('hidden');
    });
    $('btn-close-chat').addEventListener('click', () => $('chat-drawer').classList.remove('open'));

    $('btn-sfx-toggle').addEventListener('click', () => {
      const next = !window.SFX.isEnabled();
      window.SFX.setEnabled(next);
      $('btn-sfx-toggle').textContent = next ? '🔔' : '🔕';
    });

    $('btn-voice-toggle').addEventListener('click', toggleVoiceFlow);
    $('btn-mic-mute').addEventListener('click', () => {
      window.P2P.toggleMute();
      syncMicButtons();
    });
    $('table-mic-btn').addEventListener('click', () => {
      if (!window.P2P.voiceActive) {
        toggleVoiceFlow();
      } else {
        window.P2P.toggleMute();
        syncMicButtons();
      }
    });

    $('select-dimmer').addEventListener('click', () => {
      selectedGuessHand = null;
      if (room && getMe()) renderGame(getMe());
    });

    const savedName = localStorage.getItem('gyp_name');
    if (savedName) $('input-name').value = savedName;

    const params = new URLSearchParams(location.search);
    const inviteCode = params.get('room');
    if (inviteCode) {
      $('input-code').value = inviteCode.toUpperCase().slice(0, 4);
      document.querySelector('[data-tab="join"]').click();
    }
  }

  window.P2P.init({
    onMessage: handleMessage,
    onStatus: (online, text) => {
      const pill = $('home-conn-status');
      pill.textContent = text;
      pill.classList.toggle('online', online);
    },
    onSpeakingChange: () => {
      if (room) renderVoiceStrip();
    },
  });

  initUI();
})();
