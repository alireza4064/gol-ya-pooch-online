(function () {
  let meId = null;
  let room = null;
  let selectedAvatar = '3';
  let selectedTargetScore = 9;
  let selectedBotDifficulty = 'easy';
  let chatScope = 'all';
  let selectedGuessHand = null;
  let unreadChat = 0;
  let lastPhase = null;
  let lastEventKey = '';
  let inspectedCardKey = null;
  let pendingInviteCode = null;
  let cardPopupTimer = null;
  let turnSecondsLeft = 60;
  let turnTimerInterval = null;
  let lastVoiceSignature = '';
  let lastWasMyTurn = false;
  let lastDizzyNonce = 0;
  let hideConfirmOpen = false;
  let cardDealShownForRoom = '';
  let cardDealTimer = null;
  let poochCelebrateTimer = null;
  let tableNoticeTimer = null;
  let pendingBotMode = null;

  const $ = (id) => document.getElementById(id);

  const ICO = {
    mic: '<svg class="ui-comic-ico sm" viewBox="0 0 24 24" aria-hidden="true"><rect x="8.5" y="3" width="7" height="11" rx="3.5" fill="#7c878e" stroke="#18120c" stroke-width="2"/><path d="M5.5,11 C5.5,15 8.5,17.5 12,17.5 C15.5,17.5 18.5,15 18.5,11 M12,17.5 L12,21 M8.5,21 L15.5,21" fill="none" stroke="#18120c" stroke-width="2" stroke-linecap="round"/></svg>',
    micOff: '<svg class="ui-comic-ico sm" viewBox="0 0 24 24" aria-hidden="true"><rect x="8.5" y="3" width="7" height="11" rx="3.5" fill="#d97777" stroke="#18120c" stroke-width="2"/><path d="M5.5,11 C5.5,15 8.5,17.5 12,17.5 C15.5,17.5 18.5,15 18.5,11 M12,17.5 L12,21 M4,4 L20,20" fill="none" stroke="#18120c" stroke-width="2.2" stroke-linecap="round"/></svg>',
    bell: '<svg class="ui-comic-ico sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M6,16 L18,16 L16.5,10 C16.5,6.8 14.5,5 12,5 C9.5,5 7.5,6.8 7.5,10 Z" fill="#f4b838" stroke="#18120c" stroke-width="2" stroke-linejoin="round"/><circle cx="12" cy="18.5" r="2" fill="#18120c"/></svg>',
    bellOff: '<svg class="ui-comic-ico sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M6,16 L18,16 L16.5,10 C16.5,6.8 14.5,5 12,5 C9.5,5 7.5,6.8 7.5,10 Z" fill="#b7aa97" stroke="#18120c" stroke-width="2" stroke-linejoin="round"/><path d="M4,4 L20,20" stroke="#b53c3c" stroke-width="2.4" stroke-linecap="round"/></svg>',
    fist: '<svg class="ui-comic-ico sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M6,10 C6,7 8,6 10,7 L14,6 C17,6 19,8 19,12 L18,17 C17,19 14,20 11,19 L7,18 C5.5,17 5.5,13 6,10 Z" fill="#f3be8d" stroke="#18120c" stroke-width="2" stroke-linejoin="round"/><path d="M9,12 L11,14 L13,12 L15,14" fill="none" stroke="#18120c" stroke-width="1.8" stroke-linecap="round"/></svg>',
    eye: '<svg class="ui-comic-ico sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M2.5,12 C5.5,7 18.5,7 21.5,12 C18.5,17 5.5,17 2.5,12 Z" fill="#f8eed9" stroke="#18120c" stroke-width="2" stroke-linejoin="round"/><circle cx="12" cy="12" r="3" fill="#18120c"/></svg>',
    trophy: '<svg class="ui-comic-ico sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M6,4 L18,4 L16.5,12 C16,15 14,16.5 12,16.5 C10,16.5 8,15 7.5,12 Z" fill="#f4b838" stroke="#18120c" stroke-width="2" stroke-linejoin="round"/><path d="M12,16.5 L12,20 M8,20 L16,20" stroke="#18120c" stroke-width="2" stroke-linecap="round"/></svg>',
    send: '<svg class="ui-comic-ico sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M3,12 L21,4 L17,20 L11,14 Z" fill="#3d786a" stroke="#18120c" stroke-width="2" stroke-linejoin="round"/></svg>',
  };

  function spawnWinConfetti() {
    const layer = $('win-confetti-layer');
    if (!layer) return;
    // Exact 3 design colors: crimson red, teal, warm cream — crisp flat paper triangles & diamonds (no ugly borders!)
    const colors = ['#c43d3d', '#2b8a7e', '#f8eed9'];
    const shapes = ['confetti-diamond', 'confetti-tri', 'confetti-rect'];
    const pieces = [];
    for (let i = 0; i < 22; i++) {
      const left = (4 + Math.random() * 92).toFixed(1);
      const delay = (Math.random() * 2.8).toFixed(2);
      const dur = (2.8 + Math.random() * 2.2).toFixed(2);
      const size = Math.round(10 + Math.random() * 6);
      const rot = Math.round(Math.random() * 360);
      const color = colors[i % colors.length];
      const shape = shapes[i % shapes.length];
      pieces.push(
        `<span class="confetti-scrap ${shape}" style="left:${left}%;width:${size}px;height:${size}px;background:${color};animation-delay:-${delay}s;animation-duration:${dur}s;--start-rot:${rot}deg;"></span>`
      );
    }
    layer.innerHTML = pieces.join('');
    layer.classList.remove('hidden');
  }

  function toFaNum(val) {
    const fa = '۰۱۲۳۴۵۶۷۸۹';
    return String(val).replace(/[0-9]/g, (d) => fa[Number(d)]);
  }

  function showTableNotice(text, isUrgent = false, duration = 3200) {
    const el = $('table-notice-scroll');
    if (!el) return;
    el.textContent = text;
    el.classList.remove('hidden', 'urgent-notice');
    if (isUrgent) el.classList.add('urgent-notice');
    if (tableNoticeTimer) clearTimeout(tableNoticeTimer);
    tableNoticeTimer = setTimeout(() => {
      el.classList.add('hidden');
      el.classList.remove('urgent-notice');
    }, duration);
  }

  function showCardDealOverlay(me) {
    const el = $('card-deal-overlay');
    const pair = $('card-deal-pair');
    if (!el || !pair || !room || !room.settings.enableCards) return;
    const myCards = (room.cards && room.cards[me.team]) || {};
    const keyMap = {
      burnPooch: 'burnPooch',
      cutHand: 'cutHand',
      eagleEye: 'eagleEye',
      swapHand: 'swapHand',
      dizzy: 'dizzy',
      timeCut: 'timeCut',
      double: 'double_guesser',
      defuse: 'defuse',
    };
    const dealt = Object.keys(keyMap)
      .filter((k) => (myCards[k] || 0) > 0)
      .slice(0, 3)
      .map((k) => CARD_CATALOG[keyMap[k]])
      .filter(Boolean);
    if (dealt.length === 0) return;
    pair.innerHTML = dealt
      .map((c) => `<img src="${c.img}" alt="${c.title}" class="deal-card-img" />`)
      .join('');
    el.classList.remove('hidden');
    window.SFX.cardDeal();
    if (cardDealTimer) clearTimeout(cardDealTimer);
    cardDealTimer = setTimeout(() => el.classList.add('hidden'), 2400);
  }

  function showPoochCelebrateOverlay(count) {
    const el = $('pooch-celebrate-overlay');
    const sub = $('pooch-celebrate-sub');
    if (!el || !sub) return;
    sub.textContent = `تونستی ${toFaNum(count || 1)} تا از دستا رو پوچ کنی`;
    el.classList.remove('hidden');
    if (poochCelebrateTimer) clearTimeout(poochCelebrateTimer);
    poochCelebrateTimer = setTimeout(() => el.classList.add('hidden'), 1350);
  }

  function syncTurnTimerFromDeadline() {
    if (turnTimerInterval) clearInterval(turnTimerInterval);
    const update = () => {
      if (!room || !room.turnDeadline || (room.phase !== 'HIDING' && room.phase !== 'GUESSING' && room.phase !== 'SWAPPING')) {
        if (turnTimerInterval) clearInterval(turnTimerInterval);
        turnTimerInterval = null;
        return;
      }
      const nextSec = Math.max(0, Math.ceil((room.turnDeadline - Date.now()) / 1000));
      if (nextSec !== turnSecondsLeft) {
        turnSecondsLeft = nextSec;
        renderTimerDigits();
        if (turnSecondsLeft > 0 && turnSecondsLeft <= 10) {
          window.SFX.tick(turnSecondsLeft <= 5);
          if (turnSecondsLeft <= 5 && window.TGApp) window.TGApp.haptic('light');
          const me = getMe();
          const myTurn =
            me &&
            (((room.phase === 'HIDING' || room.phase === 'SWAPPING') && me.team === room.golTeam) ||
              (room.phase === 'GUESSING' && me.team === room.guessingTeam));
          if (myTurn && turnSecondsLeft === 10 && room.phase === 'GUESSING') {
            showTableNotice('زمانت داره تموم می‌شه! بازی نکنی امتیازت می‌سوزه!', true, 4200);
          }
        }
      }
    };
    update();
    turnTimerInterval = setInterval(update, 300);
  }

  function renderTimerDigits() {
    const el = $('turn-timer');
    const mm = String(Math.floor(turnSecondsLeft / 60)).padStart(2, '0');
    const ss = String(turnSecondsLeft % 60).padStart(2, '0');
    const txt = toFaNum(`${mm}:${ss}`);
    if (el) {
      el.textContent = txt;
      el.classList.toggle('urgent', turnSecondsLeft <= 10);
    }
    const hideEl = $('hide-timer-digits');
    if (hideEl) {
      hideEl.textContent = txt;
      hideEl.classList.toggle('urgent', turnSecondsLeft <= 4);
    }
    const oppHideEl = $('opp-hide-timer-digits');
    if (oppHideEl) {
      oppHideEl.textContent = txt;
    }
  }

  const CARD_CATALOG = {
    burnPooch: {
      title: 'کارت جفت پوچ',
      img: './assets/card-joft-pooch.png',
      desc: 'یک دست پوچِ حریف به‌صورت خودکار باز می‌شود تا راحت‌تر گل را پیدا کنی!',
    },
    cutHand: {
      title: 'کارت قطع دست',
      img: './assets/card-joft-pooch.png',
      desc: 'یک دست خالیِ حریف را از دور خارج (قطع) می‌کند و با دست استخوانی می‌سوزاند!',
    },
    eagleEye: {
      title: 'کارت چشم عقاب',
      img: './assets/card-separ.png',
      desc: 'در بازی تیمی یک بازیکن حریف را لو می‌دهد که گل اصلاً پیش او نیست (در ۱v۱ یک پوچ لو می‌رود)!',
    },
    timeCut: {
      title: 'کارت زمان',
      img: './assets/apk/card-zaman.png',
      desc: 'نوبت حریف باشد وقتش را نصف می‌کند! نوبت خودت باشد +۱۵ ثانیه به تایمرت اضافه می‌کند!',
    },
    dizzy: {
      title: 'کارت سرگیجه',
      img: './assets/apk/card-sargije.png',
      desc: 'دست‌های تیم مخفی‌کننده را با چرخش سریع قاطی می‌کند تا حدس‌زننده گم بشود!',
    },
    double_guesser: {
      title: 'کارت سپر بلا (دوبل ۲×)',
      img: './assets/card-separ.png',
      desc: 'امتیاز این راند را ۲ برابر می‌کند! قبل از اولین حدس بزن و امتیاز دوبل بگیر.',
    },
    double_holder: {
      title: 'کارت دوبل ۲×',
      img: './assets/card-separ.png',
      desc: 'امتیاز این راند را ۲ برابر می‌کند! اگر حریف اشتباه حدس بزند ۲ امتیاز مال شماست.',
    },
    swapHand: {
      title: 'کارت فریب',
      img: './assets/card-farib.png',
      desc: 'بعد از اینکه حریف حداقل یک پوچ گرفت، می‌توانید گل را مخفیانه بین دست‌های باقی‌مانده جابه‌جا کنید!',
    },
    defuse: {
      title: 'کارت خنثی‌ساز',
      img: './assets/card-khonsa.png',
      desc: 'هر وقت حریف کارتی بازی کرد، ۵ ثانیه فرصت داری دکمه «خنثی کن!» را بزنی و کارتش را باطل کنی!',
    },
  };

  function avatarSrc(id) {
    const n = ['1', '2', '3', '4', '5'].includes(String(id)) ? String(id) : '3';
    return `./assets/avatar-${n}.png`;
  }

  function showView(viewId) {
    ['view-home', 'view-main', 'view-mode', 'view-room'].forEach((id) => {
      $(id).classList.toggle('active', id === viewId);
    });
    if (window.SFX && typeof window.SFX.setBgmMode === 'function') {
      if (viewId !== 'view-room') {
        window.SFX.setBgmMode('menu');
      }
    }
  }

  function showToast(text, isError = false) {
    const el = document.createElement('div');
    el.className = 'toast figma-scroll-toast' + (isError ? ' error' : ' success');
    const iconSrc = isError ? './assets/figma/toast-x.png' : './assets/figma/toast-tick.png';
    el.innerHTML = `<img src="${iconSrc}" alt="" class="toast-ico" /><span>${escapeHtml(text)}</span>`;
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

  function showPlayedCardPopup(imgSrc) {
    const box = $('played-card-popup');
    $('played-card-img').src = imgSrc;
    box.classList.remove('hidden');
    if (cardPopupTimer) clearTimeout(cardPopupTimer);
    cardPopupTimer = setTimeout(() => box.classList.add('hidden'), 2400);
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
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

  function setBusy(busy) {
    const joinBtn = $('btn-join-room');
    if (joinBtn) {
      joinBtn.disabled = busy;
      joinBtn.textContent = busy ? 'در حال اتصال...' : 'ورود به اتاق';
    }
    document.querySelectorAll('[data-create-mode]').forEach((b) => {
      b.disabled = busy;
    });
  }

  let pendingFriendToInvite = null;
  let activeIncomingInvite = null;

  function send(payload) {
    if (window.Social && (payload.type === 'create_room' || payload.type === 'join_room')) {
      payload = { ...payload, handle: window.Social.getAccount().handle };
    }
    window.P2P.send(payload);
  }

  function handleMessage(msg) {
    if (msg.type === 'error') {
      setBusy(false);
      pendingFriendToInvite = null;
      window.SFX.error();
      if (room && room.phase !== 'LOBBY') {
        showTableNotice(msg.message, true, 3200);
      } else {
        showToast(msg.message, true);
      }
      return;
    }
    if (msg.type === 'state') {
      setBusy(false);
      $('join-modal').classList.add('hidden');
      meId = msg.me;
      room = msg.room;
      if (pendingFriendToInvite && room && room.code && window.Social) {
        const target = pendingFriendToInvite;
        pendingFriendToInvite = null;
        window.Social.sendLiveInvite(target.handle, { roomCode: room.code, mode: room.settings.mode });
        showToast(`🎮 پیشنهاد بازی برای ${target.displayName || target.handle} ارسال شد! (کد: ${room.code})`);
      }
      renderAll();
      return;
    }
    if (msg.type === 'chat') {
      appendChatMessage(msg);
      if (!msg.system && msg.fromId !== meId) window.SFX.chatMsg();
      return;
    }
    if (msg.type === 'reaction') {
      spawnFloatingReaction(msg.emoji, msg.fromName);
      window.SFX.reaction();
      return;
    }
    if (msg.type === 'voice_peers') {
      window.P2P.connectVoicePeers(msg.peers || []);
      return;
    }
    if (msg.type === 'voice_peer_left') {
      window.P2P.removeVoicePeer(msg.peerId);
      return;
    }
    if (msg.type === 'opponent_left') {
      hideReconnectGraceOverlay();
      showOpponentLeftBanner();
      return;
    }
    if (msg.type === 'player_away') {
      if (msg.away && msg.playerId !== meId) {
        showReconnectGraceOverlay(msg.name, msg.deadline);
      } else {
        hideReconnectGraceOverlay();
      }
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

    showView('view-room');

    const desiredUrl = `${location.pathname}?room=${room.code}`;
    if (location.search !== `?room=${room.code}`) {
      history.replaceState(null, '', desiredUrl);
    }

    $('room-code-text').textContent = room.code;
    const lobbyCodePill = $('lobby-code-pill');
    if (lobbyCodePill) lobbyCodePill.textContent = room.code;
    $('room-mode-badge').textContent = modeLabel(room.settings.mode);
    renderVoiceStrip();

    if (room.lastEvent) {
      const evKey = `${room.round}:${room.phase}:${room.lastEvent.kind}:${room.openedHands.length}`;
      if (evKey !== lastEventKey) {
        lastEventKey = evKey;
        if (room.lastEvent.kind === 'pooch_ok') {
          window.SFX.pooch();
          showPoochCelebrateOverlay(room.poochCount);
        }
        if (room.lastEvent.kind === 'card_double') {
          window.SFX.cardShield();
          showPlayedCardPopup('./assets/card-separ.png');
        } else if (room.lastEvent.kind === 'card_burn') {
          window.SFX.card();
          showPlayedCardPopup('./assets/card-joft-pooch.png');
        } else if (room.lastEvent.kind === 'card_swap') {
          window.SFX.cardSwap();
          showPlayedCardPopup('./assets/card-farib.png');
        } else if (room.lastEvent.kind === 'card_time') {
          window.SFX.cardTime();
          showPlayedCardPopup('./assets/apk/card-zaman.png');
        } else if (room.lastEvent.kind === 'card_dizzy') {
          window.SFX.cardDizzy();
          showPlayedCardPopup('./assets/apk/card-sargije.png');
        } else if (room.lastEvent.kind === 'card_cut') {
          window.SFX.cardCut();
          showPlayedCardPopup('./assets/card-joft-pooch.png');
        } else if (room.lastEvent.kind === 'card_eagle') {
          window.SFX.card();
          showPlayedCardPopup('./assets/card-separ.png');
        } else if (room.lastEvent.kind === 'card_defused') {
          window.SFX.defuse();
          if (window.SFX.audienceGasp) window.SFX.audienceGasp();
          showPlayedCardPopup('./assets/card-khonsa.png');
        } else if (room.lastEvent.kind === 'bluff_wiggle') {
          window.SFX.bluff();
        }
      }
    }

    if (room.turnDeadline) {
      syncTurnTimerFromDeadline();
    }

    document.body.classList.toggle('shahgol-mode', !!room.isShahGolRound && room.phase !== 'LOBBY');
    const isBotMatch =
      !!room.settings.vsBot ||
      (room.players.length > 1 && room.players.filter((p) => p.id !== me.id).every((p) => p.isBot));
    document.body.classList.toggle('vs-bot-mode', isBotMatch);

    const isMyTurnNow =
      ((room.phase === 'HIDING' || room.phase === 'SWAPPING') && me.team === room.golTeam) ||
      (room.phase === 'GUESSING' && me.team === room.guessingTeam);
    if (isMyTurnNow && !lastWasMyTurn) {
      window.SFX.yourTurn();
      if (window.TGApp) window.TGApp.haptic('medium');
    }
    lastWasMyTurn = isMyTurnNow;

    if (room.phase !== lastPhase) {
      selectedGuessHand = null;
      hideConfirmOpen = false;
      if (window.TGApp) window.TGApp.setClosingGuard(room.phase !== 'LOBBY' && room.phase !== 'GAME_OVER');
      if (room.phase === 'HIDING' && (lastPhase === 'LOBBY' || lastPhase === 'ROUND_RESULT' || !lastPhase)) {
        if (room.isShahGolRound) {
          window.SFX.shahGol();
        } else if (lastPhase === 'LOBBY') {
          window.SFX.matchFound();
        }
        if (room.round === 1 && room.settings.enableCards && cardDealShownForRoom !== room.code) {
          cardDealShownForRoom = room.code;
          showCardDealOverlay(me);
        } else {
          showRoleIntroBanner(me.team === room.golTeam);
        }
      }
      if (room.phase === 'GAME_OVER') {
        if (room.winnerTeam === me.team) {
          window.SFX.matchWin();
          if (window.TGApp) window.TGApp.haptic('success');
        } else {
          window.SFX.matchLose();
          if (window.TGApp) window.TGApp.haptic('error');
        }
      } else if (room.phase === 'ROUND_RESULT' && room.roundResult) {
        if (window.SFX.coinDrop && room.roundResult.reason !== 'timeout') window.SFX.coinDrop();
        if (room.roundResult.reason === 'timeout' && window.SFX.audienceGasp) window.SFX.audienceGasp();
        if (room.roundResult.isTakzarb) {
          window.SFX.takzarb();
          if (window.TGApp) window.TGApp.haptic('success');
        } else if (room.roundResult.winnerTeam === me.team) {
          window.SFX.golWin();
          if (window.TGApp) window.TGApp.haptic('success');
        } else {
          window.SFX.lose();
          if (window.TGApp) window.TGApp.haptic('error');
        }
      }
      if (room.phase === 'GAME_OVER' && window.Social) {
        const myScore = me.team === 'A' ? room.scores.A : room.scores.B;
        const oppScore = me.team === 'A' ? room.scores.B : room.scores.A;
        window.Social.recordMatch({
          roomCode: room.code,
          mode: room.settings.vsBot ? 'vsBot' : room.settings.mode,
          myTeam: me.team,
          won: room.winnerTeam === me.team,
          myScore,
          oppScore,
          players: room.players,
        });
      }
      lastPhase = room.phase;
    }

    if (room.phase === 'LOBBY') {
      if (window.SFX && typeof window.SFX.setBgmMode === 'function') window.SFX.setBgmMode('search');
      document.body.classList.remove('in-gameplay');
      document.body.classList.add('in-search');
      $('panel-lobby').classList.remove('hidden');
      $('panel-game').classList.add('hidden');
      $('result-modal').classList.add('hidden');
      renderLobby(me);
    } else {
      if (window.SFX && typeof window.SFX.setBgmMode === 'function') {
        const target = (room.settings && room.settings.targetScore) || 9;
        const isTense = !!room.isShahGolRound || room.scores.A >= target - 1 || room.scores.B >= target - 1;
        if (typeof window.SFX.setGameIntensity === 'function') {
          window.SFX.setGameIntensity(isTense ? 'tense' : 'normal');
        }
        window.SFX.setBgmMode(room.phase === 'GAME_OVER' ? 'none' : 'game');
      }
      stopSearchTimers();
      document.body.classList.remove('in-search');
      document.body.classList.add('in-gameplay');
      $('panel-lobby').classList.add('hidden');
      $('panel-game').classList.remove('hidden');
      renderGame(me);
    }
  }

  let reconnectGraceInterval = null;
  function hideReconnectGraceOverlay() {
    if (reconnectGraceInterval) {
      clearInterval(reconnectGraceInterval);
      reconnectGraceInterval = null;
    }
    const el = $('reconnect-grace-overlay');
    if (el) el.classList.add('hidden');
  }

  function showReconnectGraceOverlay(name, deadlineTs) {
    const el = $('reconnect-grace-overlay');
    const titleEl = $('reconnect-grace-title');
    const secEl = $('reconnect-grace-sec');
    if (!el || !secEl) return;
    if (titleEl) titleEl.textContent = `اینترنت ${name || 'حریف'} دچار مشکل شده...`;
    el.classList.remove('hidden');
    if (reconnectGraceInterval) clearInterval(reconnectGraceInterval);
    const updateSec = () => {
      const left = Math.max(0, Math.ceil(((deadlineTs || Date.now() + 45000) - Date.now()) / 1000));
      const mm = String(Math.floor(left / 60)).padStart(2, '0');
      const ss = String(left % 60).padStart(2, '0');
      secEl.textContent = toFaNum(`${mm}:${ss}`);
      if (left <= 0) hideReconnectGraceOverlay();
    };
    updateSec();
    reconnectGraceInterval = setInterval(updateSec, 350);
  }

  // Unified Background Pause / Resume Handler (Android App State + Web VisibilityChange)
  let appIsInBackground = false;
  window.onAppBackgroundStateChange = (isBg) => {
    const next = !!isBg;
    if (next === appIsInBackground) return;
    appIsInBackground = next;
    if (window.SFX && typeof window.SFX.setBackgroundPaused === 'function') {
      window.SFX.setBackgroundPaused(next);
    }
    if (window.P2P && typeof window.P2P.setBackgroundPaused === 'function') {
      window.P2P.setBackgroundPaused(next);
    }
    if (next && turnTimerInterval) {
      clearInterval(turnTimerInterval);
      turnTimerInterval = null;
    } else if (!next && room && room.turnDeadline) {
      syncTurnTimerFromDeadline();
    }
  };
  document.addEventListener('visibilitychange', () => {
    window.onAppBackgroundStateChange(document.hidden);
  });
  window.addEventListener('pagehide', () => window.onAppBackgroundStateChange(true));
  window.addEventListener('pageshow', () => window.onAppBackgroundStateChange(false));

  function showOpponentLeftBanner() {
    const el = $('role-intro-banner');
    if (!el) return;
    $('role-intro-title').textContent = 'حریف از بازی خارج شد!';
    $('role-intro-sub').textContent = '';
    el.classList.remove('hidden');
    if (window.SFX && window.SFX.paperRustle) window.SFX.paperRustle();
    if (roleIntroTimer) clearTimeout(roleIntroTimer);
    roleIntroTimer = setTimeout(() => el.classList.add('hidden'), 3200);
  }

  let roleIntroTimer = null;
  function showRoleIntroBanner(isHolder) {
    const el = $('role-intro-banner');
    if (!el) return;
    $('role-intro-title').textContent = isHolder ? 'مخفی کننده!' : 'حدس زننده!';
    $('role-intro-sub').textContent = isHolder
      ? 'گل دست توئه، خوب قایمش کن که از دستت در نره.'
      : 'گل دست حریفه، ببین می‌تونی ردش رو بزنی.';
    el.classList.remove('hidden');
    if (roleIntroTimer) clearTimeout(roleIntroTimer);
    roleIntroTimer = setTimeout(() => el.classList.add('hidden'), 2200);
  }

  function renderVoiceStrip(speakingOnly = false) {
    if (!room) return;
    const voicePlayers = room.players.filter((p) => p.voiceActive);
    const strip = $('voice-strip');
    const list = $('voice-peers-list');
    if (voicePlayers.length === 0) {
      strip.classList.add('hidden');
      lastVoiceSignature = '';
      return;
    }
    strip.classList.remove('hidden');

    const sig = voicePlayers
      .map((p) => `${p.id}:${p.muted ? 1 : 0}:${window.P2P.peerConnState.get(p.id) || ''}`)
      .join('|');

    if (speakingOnly && sig === lastVoiceSignature) {
      // Fast path: only toggle CSS class without recreating DOM/images!
      list.querySelectorAll('.voice-pill').forEach((pill) => {
        const pid = pill.dataset.vpeer;
        const spKey = pid === meId ? 'me' : pid;
        pill.classList.toggle('speaking', !!window.P2P.speakingMap.get(spKey));
      });
      return;
    }

    lastVoiceSignature = sig;
    list.innerHTML = voicePlayers
      .map((p) => {
        const spKey = p.id === meId ? 'me' : p.id;
        const speaking = window.P2P.speakingMap.get(spKey);
        let connBadge = '';
        if (p.id !== meId && window.P2P.voiceActive) {
          const st = window.P2P.peerConnState.get(p.id);
          if (st === 'connected') connBadge = ' ✅';
          else if (st === 'failed') connBadge = ' ⚠️';
          else connBadge = ' ⏳';
        }
        return `<span class="voice-pill ${speaking ? 'speaking' : ''}" data-vpeer="${p.id}">
          <img src="${avatarSrc(p.avatar)}" alt="" decoding="async" />
          ${escapeHtml(p.name)} ${p.muted ? '🔇' : '🎙️'}${connBadge}
        </span>`;
      })
      .join('');
  }

  let searchSpinInterval = null;
  let searchLockTimer = null;
  let searchAutoStartTimer = null;
  let searchSpinIdx = 0;
  let searchMatchedRoomCode = null;

  function stopSearchTimers() {
    if (searchSpinInterval) {
      clearInterval(searchSpinInterval);
      searchSpinInterval = null;
    }
    if (searchLockTimer) {
      clearTimeout(searchLockTimer);
      searchLockTimer = null;
    }
    if (searchAutoStartTimer) {
      clearTimeout(searchAutoStartTimer);
      searchAutoStartTimer = null;
    }
    searchMatchedRoomCode = null;
  }

  function startOpponentAvatarSpin() {
    if (searchSpinInterval) return;
    const img = $('search-opp-avatar');
    const ring = $('search-opp-ring');
    if (ring) ring.classList.remove('matched');
    if (img) img.classList.add('spinning-avatar');
    searchSpinInterval = setInterval(() => {
      searchSpinIdx = (searchSpinIdx + 1) % 5;
      if (img) img.src = avatarSrc(String(searchSpinIdx + 1));
      if (window.SFX && typeof window.SFX.avatarSpinTick === 'function') {
        window.SFX.avatarSpinTick(searchSpinIdx);
      }
    }, 125);
  }

  function lockMatchedOpponent(opp, isHost) {
    if (searchSpinInterval) {
      clearInterval(searchSpinInterval);
      searchSpinInterval = null;
    }
    const img = $('search-opp-avatar');
    const ring = $('search-opp-ring');
    if (img) {
      img.classList.remove('spinning-avatar');
      img.src = avatarSrc(opp.avatar);
    }
    if (ring) ring.classList.add('matched');
    if ($('search-opp-name')) $('search-opp-name').textContent = opp.name;
    if ($('search-status-title')) $('search-status-title').textContent = 'حریف پیدا شد، آماده باش!';
    if (window.SFX && typeof window.SFX.opponentLocked === 'function') window.SFX.opponentLocked();
    if ($('btn-search-cancel')) $('btn-search-cancel').classList.add('hidden');
    if ($('btn-lobby-open-bot-diff')) $('btn-lobby-open-bot-diff').classList.add('hidden');
    if ($('btn-invite-tg')) $('btn-invite-tg').classList.add('hidden');
    if ($('btn-copy-code-only')) $('btn-copy-code-only').classList.add('hidden');

    window.SFX.golWin();
    if (window.TGApp) window.TGApp.haptic('success');

    if (isHost && !searchAutoStartTimer) {
      searchAutoStartTimer = setTimeout(() => {
        searchAutoStartTimer = null;
        if (room && room.phase === 'LOBBY') {
          if (window.TGApp) window.TGApp.requestLandscapeFullscreen();
          send({ type: 'start_game' });
        }
      }, 1500);
    }
  }

  function renderLobby(me) {
    const teamA = room.players.filter((p) => p.team === 'A');
    const teamB = room.players.filter((p) => p.team === 'B');
    const isHost = me.id === room.hostId;
    const isFullAndBalanced =
      teamA.length === room.settings.teamSize && teamB.length === room.settings.teamSize;
    const opp = room.players.find((p) => p.team !== me.team);

    if ($('search-me-avatar')) $('search-me-avatar').src = avatarSrc(me.avatar);
    if ($('search-me-name')) $('search-me-name').textContent = me.name;
    if ($('lobby-code-pill')) $('lobby-code-pill').textContent = room.code;

    const botBtn = $('btn-lobby-open-bot-diff');
    const inviteBtn = $('btn-invite-tg');
    const codeBadge = $('btn-copy-code-only');
    const cancelBtn = $('btn-search-cancel');

    if (isFullAndBalanced && opp) {
      if (searchMatchedRoomCode !== room.code) {
        searchMatchedRoomCode = room.code;
        if (room.settings.vsBot) {
          if ($('search-status-title')) $('search-status-title').textContent = 'در انتظار پیدا کردن حریف...';
          if ($('search-opp-name')) $('search-opp-name').textContent = '؟';
          if (botBtn) botBtn.classList.add('hidden');
          if (inviteBtn) inviteBtn.classList.add('hidden');
          if (codeBadge) codeBadge.classList.add('hidden');
          if (cancelBtn) cancelBtn.classList.remove('hidden');
          startOpponentAvatarSpin();
          searchLockTimer = setTimeout(() => {
            searchLockTimer = null;
            if (room && room.phase === 'LOBBY') lockMatchedOpponent(opp, isHost);
          }, 1350);
        } else {
          lockMatchedOpponent(opp, isHost);
        }
      }
    } else {
      if ($('search-status-title')) {
        const needed = room.settings.teamSize * 2 - room.players.length;
        $('search-status-title').textContent =
          needed > 1 ? `در انتظار پیدا کردن حریف... (${toFaNum(needed)} نفر دیگر)` : 'در انتظار پیدا کردن حریف...';
      }
      if ($('search-opp-name')) $('search-opp-name').textContent = '؟';
      if (cancelBtn) cancelBtn.classList.remove('hidden');
      if (codeBadge) codeBadge.classList.toggle('hidden', !!room.settings.vsBot);
      if (inviteBtn) inviteBtn.classList.toggle('hidden', !!room.settings.vsBot);
      if (botBtn) botBtn.classList.toggle('hidden', !isHost || !!room.settings.vsBot);
      startOpponentAvatarSpin();
    }
  }

  function renderGame(me) {
    $('me-avatar').src = avatarSrc(me.avatar);
    $('me-name').textContent = me.name;
    const opp = room.players.find((p) => p.team !== me.team);
    if (opp) {
      $('opp-avatar').src = avatarSrc(opp.avatar);
      $('opp-name').textContent = opp.name;
    }

    const myScoreVal = me.team === 'A' ? room.scores.A : room.scores.B;
    const oppScoreVal = me.team === 'A' ? room.scores.B : room.scores.A;
    $('score-a').textContent = toFaNum(oppScoreVal);
    $('score-b').textContent = toFaNum(myScoreVal);
    $('shahgol-pill').classList.toggle('hidden', !room.shahGol.A && !room.shahGol.B);
    $('mult-pill').classList.toggle('hidden', room.roundMultiplier <= 1);

    const iAmHiding = me.team === room.golTeam;
    const iAmGuessing = me.team === room.guessingTeam;
    $('role-pill').innerHTML = iAmHiding ? `${ICO.fist} گل‌دار` : `${ICO.eye} جوینده`;

    let banner = room.lastEvent ? room.lastEvent.text : '';
    if (room.phase === 'HIDING') {
      banner = iAmHiding ? 'گل رو تو یکی از دست‌ها قایم کن!' : `${teamLabel(room.golTeam)} در حال قایم کردن گل است...`;
    } else if (room.phase === 'SWAPPING') {
      banner = iAmHiding ? 'دوباره گل رو قایم کن!' : `${teamLabel(room.golTeam)} کارت فریب زد!`;
    } else if (room.phase === 'GUESSING') {
      banner = iAmGuessing
        ? room.poochCount === 0 && room.settings.enableTakzarb
          ? 'نوبت حدس شماست! (فرصت تک‌گل ۲ امتیازی)'
          : 'روی یکی از مشت‌ها کلیک کن: گُل یا پوچ؟'
        : 'حریف در حال حدس زدن دست‌های شماست...';
    }
    $('status-banner').textContent = banner;

    // Hands rendering (Opponent TOP / Holder BOTTOM)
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

    const activeContainer = iAmHiding ? bottomBox : topBox;
    activeContainer.querySelectorAll('.hand-slot').forEach((btn) => {
      btn.addEventListener('click', () => {
        const playerId = btn.dataset.pid;
        const hand = btn.dataset.hand;
        if ((room.phase === 'HIDING' || room.phase === 'SWAPPING') && iAmHiding) {
          window.SFX.handSelect();
          hideConfirmOpen = true;
          send({ type: 'select_gol', playerId, hand });
        } else if (room.phase === 'GUESSING' && iAmGuessing) {
          window.SFX.handSelect();
          selectedGuessHand = { playerId, hand };
          updateSelectedHandFast(activeContainer);
        }
      });
    });

    // Turn Attention Callout Banner (crystal clear cue so players NEVER miss their turn!)
    const callout = $('turn-callout');
    const gameTableEl = document.querySelector('.game-table');
    const isMyTurn =
      ((room.phase === 'HIDING' || room.phase === 'SWAPPING') && iAmHiding) ||
      (room.phase === 'GUESSING' && iAmGuessing);
    if (gameTableEl) gameTableEl.classList.toggle('your-turn-active', isMyTurn);

    if (callout) {
      if (room.phase === 'HIDING' && iAmHiding) {
        callout.className = 'turn-callout your-turn';
        callout.textContent = room.golHolder
          ? 'عالی! حالا دکمه «قایم کردم» رو بزن'
          : 'نوبت توئه! روی یکی از دست‌های پایین بزن تا گل رو قایم کنی';
      } else if (room.phase === 'SWAPPING' && iAmHiding) {
        callout.className = 'turn-callout your-turn';
        callout.textContent = 'کارت فریب! گل رو جابه‌جا کن و «قایم کردم» رو بزن';
      } else if (room.phase === 'GUESSING' && iAmGuessing) {
        callout.className = 'turn-callout your-turn';
        callout.textContent = selectedGuessHand
          ? 'حالا بگو «گُل» یا «پوچ»!'
          : 'نوبت توئه! روی یکی از مشت‌های بالا بزن تا حدس بزنی';
      } else if (room.phase === 'HIDING' || room.phase === 'SWAPPING') {
        callout.className = 'turn-callout waiting-turn';
        callout.textContent = 'تیم حریف داره گل رو قایم می‌کنه...';
      } else if (room.phase === 'GUESSING') {
        callout.className = 'turn-callout waiting-turn';
        callout.textContent = 'تیم حریف داره حدس می‌زنه — می‌تونی بلوف بزنی!';
      } else {
        callout.className = 'turn-callout hidden';
      }
    }

    // Reactive 5-second Defuser Counter Overlay
    const defuseEl = $('defuse-overlay');
    if (defuseEl) {
      const pc = room.pendingCard;
      const canDefuse = pc && pc.byTeam !== me.team && room.cards[me.team] && room.cards[me.team].defuse > 0;
      if (canDefuse) {
        const rem = Math.max(1, Math.ceil((pc.expiresAt - Date.now()) / 1000));
        $('defuse-msg').textContent = `⚡ ${pc.byName} کارت بازی کرد!`;
        $('defuse-sec').textContent = toFaNum(rem);
        defuseEl.classList.remove('hidden');
      } else {
        defuseEl.classList.add('hidden');
      }
    }

    // Dizzy Swirl animation when Sargije card is played
    if (room.dizzyNonce && room.dizzyNonce !== lastDizzyNonce) {
      lastDizzyNonce = room.dizzyNonce;
      activeContainer.classList.remove('hands-dizzy');
      void activeContainer.offsetWidth;
      activeContainer.classList.add('hands-dizzy');
    }

    // Dimmer & Action Bar
    const showSelectDim = room.phase === 'GUESSING' && iAmGuessing && !!selectedGuessHand;
    const isHidingPrompt = (room.phase === 'HIDING' || room.phase === 'SWAPPING') && iAmHiding;
    const isOppHiding = (room.phase === 'HIDING' || room.phase === 'SWAPPING') && !iAmHiding;
    const showHideConfirm = isHidingPrompt && !!room.golHolder && hideConfirmOpen;
    document.body.classList.toggle('phase-hiding', isHidingPrompt);
    document.body.classList.toggle('phase-opp-hiding', isOppHiding);
    document.body.classList.toggle('phase-hiding-confirm', showHideConfirm);
    $('select-dimmer').classList.toggle('hidden', !showSelectDim && !showHideConfirm);

    const actionBar = $('action-bar');
    const hideTitleEl = $('hide-oval-title');
    const hideSubEl = $('hide-oval-sub');
    const hideStartBtn = $('btn-confirm-hide-inline');
    if (isHidingPrompt && $('table-notice-scroll')) {
      $('table-notice-scroll').classList.add('hidden');
    }
    if (showHideConfirm) {
      if (hideTitleEl) hideTitleEl.textContent = room.phase === 'SWAPPING' ? 'جابه‌جا کردی؟ وقت بازیه!' : 'قایم کردی؟ وقت بازیه!';
      if (hideSubEl) hideSubEl.classList.add('hidden');
      if (hideStartBtn) {
        hideStartBtn.classList.remove('hidden');
        hideStartBtn.onclick = () => {
          window.SFX.hideConfirm();
          hideConfirmOpen = false;
          send({ type: 'confirm_hide' });
        };
      }
      actionBar.innerHTML = '';
    } else if (isHidingPrompt) {
      if (hideTitleEl) hideTitleEl.textContent = room.phase === 'SWAPPING' ? 'گُل رو جابه‌جا کن!' : 'گُل رو قایم کن!';
      if (hideSubEl) {
        hideSubEl.textContent = room.phase === 'SWAPPING'
          ? 'یه دست دیگه رو انتخاب کن تا گل مخفیانه جابه‌جا بشه!'
          : '۱۰ ثانیه وقت داری یه دست رو انتخاب کنی و گل رو قایم کنی، وگرنه شانسی یه جا قایم میشه!';
        hideSubEl.classList.remove('hidden');
      }
      if (hideStartBtn) hideStartBtn.classList.add('hidden');
      actionBar.innerHTML = '';
    } else if (showSelectDim) {
      const holderHandsTotal = room.players.filter((p) => p.team === room.golTeam).length * 2;
      const closedLeft = holderHandsTotal - (room.openedHands ? room.openedHands.length : 0);
      const outOfPooch = closedLeft <= 1 || (room.poochCount || 0) >= Math.max(1, holderHandsTotal - 1);
      actionBar.innerHTML = `
        <div class="guess-pick-stack">
          <div class="guess-pick-row">
            <button type="button" id="btn-guess-gol" class="btn-apk-img"><img src="./assets/apk/btn-gol.png" alt="گُل" /></button>
            <button type="button" id="btn-guess-pooch" class="btn-apk-img ${outOfPooch ? 'btn-pooch-disabled' : ''}" ${outOfPooch ? 'disabled' : ''}><img src="./assets/apk/btn-pooch.png" alt="پوچ" /></button>
            <button type="button" id="btn-cancel-pick" class="btn btn-cream btn-sm">انصراف</button>
          </div>
          ${
            outOfPooch
              ? `<div class="figma-scroll-toast error inline-pooch-toast"><img src="./assets/figma/toast-x.png" alt="" class="toast-ico" /><span>تعداد پوچز هات تموم شده!</span></div>`
              : ''
          }
        </div>
      `;
      $('btn-guess-gol').onclick = () => {
        send({ type: 'guess_gol', ...selectedGuessHand });
        selectedGuessHand = null;
      };
      $('btn-guess-pooch').onclick = () => {
        if (outOfPooch) return;
        send({ type: 'guess_pooch', ...selectedGuessHand });
        selectedGuessHand = null;
      };
      $('btn-cancel-pick').onclick = () => {
        selectedGuessHand = null;
        renderGame(me);
      };
    } else if (room.phase === 'GUESSING' && iAmHiding) {
      // Holder can trigger a cheeky bluff wiggle on a random closed hand!
      actionBar.innerHTML = `
        <button type="button" id="btn-bluff-wiggle" class="btn btn-kraft btn-sm">بلوف بزن (لرزش دست)</button>
      `;
      $('btn-bluff-wiggle').onclick = () => {
        const myClosed = ['right', 'left'].filter((h) => !room.openedHands.includes(`${me.id}:${h}`));
        if (myClosed.length > 0) {
          const pick = myClosed[Math.floor(Math.random() * myClosed.length)];
          send({ type: 'bluff_hand', playerId: me.id, hand: pick });
        }
      };
    } else {
      actionBar.innerHTML = '';
    }

    // Tilted "تعداد پوچز" note (show only during GUESSING so Hiding screen stays clean!)
    const poochNoteEl = $('pooch-note');
    if (poochNoteEl) {
      poochNoteEl.classList.toggle('hidden', room.phase !== 'GUESSING');
    }
    const maxPooch = Math.max(1, hidingPlayers.length * 2 - 1);
    const dotsHtml = [];
    for (let i = 0; i < maxPooch; i++) {
      const used = i < room.poochCount;
      dotsHtml.push(`<span class="pooch-dot ${used ? 'used' : ''}">${used ? '✕' : ''}</span>`);
    }
    $('pooch-dots').innerHTML = dotsHtml.join('');

    // REAL COMIC CARDS DOCKED ON RIGHT EDGE OF TABLE!
    renderDockedCards(me, iAmHiding, iAmGuessing, hidingPlayers.length * 2 - room.openedHands.length);

    syncMicButtons();
    renderResultModal(me);
  }

  function updateSelectedHandFast(container) {
    if (!container) return;
    container.querySelectorAll('.hand-slot').forEach((btn) => {
      const match =
        selectedGuessHand &&
        btn.dataset.pid === selectedGuessHand.playerId &&
        btn.dataset.hand === selectedGuessHand.hand;
      btn.classList.toggle('selected-hand', !!match);
    });
    const showSelectDim = !!selectedGuessHand;
    $('select-dimmer').classList.toggle('hidden', !showSelectDim);
    const actionBar = $('action-bar');
    if (showSelectDim) {
      actionBar.innerHTML = `
        <button type="button" id="btn-guess-gol" class="btn-apk-img"><img src="./assets/apk/btn-gol.png" alt="گُل" /></button>
        <button type="button" id="btn-guess-pooch" class="btn-apk-img"><img src="./assets/apk/btn-pooch.png" alt="پوچ" /></button>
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
        updateSelectedHandFast(container);
      };
    } else {
      actionBar.innerHTML = '';
    }
  }

  function renderDockedCards(me, iAmHiding, iAmGuessing, closedCount) {
    const dock = $('table-cards-dock');
    if (!room.settings.enableCards) {
      dock.innerHTML = '';
      return;
    }

    const myCards = room.cards[me.team] || {
      double: 0,
      burnPooch: 0,
      swapHand: 0,
      timeCut: 0,
      dizzy: 0,
      defuse: 0,
      cutHand: 0,
      eagleEye: 0,
    };
    const shahLocked = !!room.isShahGolRound || !!room.pendingCard;
    const canDouble =
      !shahLocked &&
      myCards.double > 0 &&
      !room.doubleUsedThisRound &&
      room.poochCount === 0 &&
      (room.phase === 'HIDING' || room.phase === 'GUESSING');

    const canBurn = !shahLocked && myCards.burnPooch > 0 && room.phase === 'GUESSING' && iAmGuessing && closedCount > 2;
    const canCut = !shahLocked && myCards.cutHand > 0 && room.phase === 'GUESSING' && iAmGuessing && closedCount > 2;
    const canEagle = !shahLocked && myCards.eagleEye > 0 && room.phase === 'GUESSING' && iAmGuessing && closedCount >= 2;
    const canTime = !shahLocked && myCards.timeCut > 0 && (room.phase === 'HIDING' || room.phase === 'GUESSING');
    const canDizzy = !shahLocked && myCards.dizzy > 0 && room.phase === 'GUESSING' && iAmHiding && closedCount >= 2;
    const canSwap =
      !shahLocked &&
      myCards.swapHand > 0 &&
      !room.swapUsedThisRound &&
      room.phase === 'GUESSING' &&
      iAmHiding &&
      room.poochCount >= 1 &&
      closedCount >= 2;

    const canDefuseNow = !!(room.pendingCard && room.pendingCard.byTeam !== me.team && (myCards.defuse || 0) > 0);

    // Show the EXACT SAME 3 dealt cards that the player received at match start!
    // Playable right now = full vivid color; not playable in this phase = grayscale (exact Figma design!)
    const allOwnedCards = [
      { action: 'burnPooch', infoKey: 'burnPooch', qty: myCards.burnPooch || 0, enabled: canBurn },
      { action: 'cutHand', infoKey: 'cutHand', qty: myCards.cutHand || 0, enabled: canCut },
      { action: 'eagleEye', infoKey: 'eagleEye', qty: myCards.eagleEye || 0, enabled: canEagle },
      { action: 'swapHand', infoKey: 'swapHand', qty: myCards.swapHand || 0, enabled: canSwap },
      { action: 'dizzy', infoKey: 'dizzy', qty: myCards.dizzy || 0, enabled: canDizzy },
      { action: 'timeCut', infoKey: 'timeCut', qty: myCards.timeCut || 0, enabled: canTime },
      { action: 'double', infoKey: iAmHiding ? 'double_holder' : 'double_guesser', qty: myCards.double || 0, enabled: canDouble },
      { action: 'defuse', infoKey: 'defuse', qty: myCards.defuse || 0, enabled: canDefuseNow },
    ].filter((c) => c.qty > 0);

    if (allOwnedCards.length === 0) {
      dock.innerHTML = '';
      return;
    }

    dock.innerHTML = allOwnedCards
      .map((c) => {
        const meta = CARD_CATALOG[c.infoKey];
        return `<button type="button" class="dock-card-btn ${c.enabled ? '' : 'card-wait-phase'}" data-action="${c.action}" data-info="${c.infoKey}" data-enabled="${c.enabled ? '1' : '0'}" title="${meta.title}">
          <img src="${meta.img}" alt="${meta.title}" />
          <span class="dock-card-qty">${c.qty}</span>
        </button>`;
      })
      .join('');

    dock.querySelectorAll('.dock-card-btn').forEach((btn) => {
      const action = btn.dataset.action;
      const info = CARD_CATALOG[btn.dataset.info];
      const isPlayable = btn.dataset.enabled === '1';

      let holdTimer = null;
      let didLongPress = false;

      const openCardInfo = () => {
        inspectedCardKey = action;
        $('inspect-title').textContent = info.title;
        $('inspect-img').src = info.img;
        $('inspect-desc').textContent = info.desc;
        const playBtn = $('btn-play-inspected-card');
        playBtn.disabled = !isPlayable;
        playBtn.textContent = isPlayable ? 'بازی کردن کارت!' : 'الان قابل بازی نیست';
        $('card-inspect-modal').classList.remove('hidden');
        if (window.TGApp) window.TGApp.haptic('medium');
      };

      // Prevent browser save-image context menu on long press
      btn.addEventListener('contextmenu', (e) => e.preventDefault());

      // Press & hold (~380ms) -> show exact APK Card Info guide!
      btn.addEventListener('pointerdown', (e) => {
        if (e.button && e.button !== 0) return;
        didLongPress = false;
        holdTimer = setTimeout(() => {
          didLongPress = true;
          openCardInfo();
        }, 380);
      });

      const cancelHold = () => {
        if (holdTimer) {
          clearTimeout(holdTimer);
          holdTimer = null;
        }
      };

      btn.addEventListener('pointerleave', cancelHold);
      btn.addEventListener('pointercancel', cancelHold);

      btn.addEventListener('pointerup', () => {
        cancelHold();
        if (didLongPress) {
          didLongPress = false;
          return;
        }
        // Short tap: play immediately if playable, otherwise show clear torn-paper notice!
        if (isPlayable) {
          if (window.TGApp) window.TGApp.haptic('light');
          if (action === 'defuse') {
            send({ type: 'defuse_card' });
          } else {
            send({ type: 'use_card', card: action });
          }
        } else {
          if (action === 'defuse') {
            showTableNotice('تا حریف کارتی بازی نکنه، خنثی‌ساز به کار نمیاد!', false, 3000);
          } else {
            openCardInfo();
          }
        }
      });
    });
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
    const isCut = (room.cutHands || []).includes(key);
    const isBluffing = room.bluffHand && room.bluffHand.key === key && Date.now() - room.bluffHand.ts < 2400;
    const isEagleSafe = room.eagleSafePlayerId && room.eagleSafePlayerId === player.id && !iAmHiding;

    const fistMirror = hand === 'left';
    const openMirror = hand === 'right';
    if (isCut) {
      svg = window.HandsArt.choppedBone ? window.HandsArt.choppedBone(sleeveColor) : window.HandsArt.openPooch(sleeveColor, openMirror);
      cls += ' opened-pooch cut-bone-hand';
    } else if (isRevealed) {
      svg = isGol ? window.HandsArt.openGol(sleeveColor, openMirror) : window.HandsArt.openPooch(sleeveColor, openMirror);
      if (!isGol) cls += ' opened-pooch';
    } else if (isOpened) {
      svg = window.HandsArt.openPooch(sleeveColor, openMirror);
      cls += ' opened-pooch';
    } else if ((room.phase === 'HIDING' || room.phase === 'SWAPPING') && iAmHiding) {
      disabled = false;
      svg = isGol ? window.HandsArt.openGol(sleeveColor, openMirror) : window.HandsArt.openPooch(sleeveColor, openMirror);
      cls += isGol ? ' selected-hand' : ' hand-attention-pulse';
    } else {
      const showSecretGol = iAmHiding && isGol;
      svg = window.HandsArt.fist(sleeveColor, showSecretGol, fistMirror);
      if (isBluffing) cls += ' hand-bluff-wiggle';
      if (isEagleSafe) cls += ' eagle-safe-hand';
      if (room.phase === 'GUESSING' && iAmGuessing) {
        disabled = false;
        cls += isSelectedGuess ? ' selected-hand' : ' hand-attention-pulse';
      }
    }

    const sideLabel = hand === 'right' ? 'دست راست' : 'دست چپ';
    return `<button type="button" class="${cls}" data-pid="${player.id}" data-hand="${hand}" title="${escapeHtml(player.name)} - ${sideLabel}" ${
      disabled ? 'disabled' : ''
    }>${svg}</button>`;
  }

  let roundAutoAdvanceTimer = null;

  function renderResultModal(me) {
    const modal = $('result-modal');
    const confettiLayer = $('win-confetti-layer');
    const crowdHands = $('win-crowd-hands');
    if (room.phase !== 'ROUND_RESULT' && room.phase !== 'GAME_OVER') {
      if (roundAutoAdvanceTimer) {
        clearTimeout(roundAutoAdvanceTimer);
        roundAutoAdvanceTimer = null;
      }
      modal.classList.add('hidden');
      modal.classList.remove('round-win-mode', 'round-lose-mode', 'match-over-win', 'match-over-lose');
      if (confettiLayer) confettiLayer.classList.add('hidden');
      if (crowdHands) crowdHands.classList.add('hidden');
      if ($('match-win-scene')) $('match-win-scene').classList.add('hidden');
      if ($('match-lose-scene')) $('match-lose-scene').classList.add('hidden');
      return;
    }

    modal.classList.remove('hidden', 'match-over-win', 'match-over-lose', 'round-win-mode', 'round-lose-mode');
    const res = room.roundResult || {};
    const isOver = room.phase === 'GAME_OVER';
    const didIWin = (isOver ? room.winnerTeam : res.winnerTeam) === me.team;
    const myScore = me.team === 'A' ? room.scores.A : room.scores.B;
    const oppScore = me.team === 'A' ? room.scores.B : room.scores.A;

    const mascot = $('modal-mascot');
    const title = $('modal-title');
    title.className = 'result-headline ' + (didIWin ? 'win' : 'lose');

    if (isOver) {
      modal.classList.add(didIWin ? 'match-over-win' : 'match-over-lose');
      if (crowdHands) crowdHands.classList.add('hidden');
      if ($('match-win-scene')) $('match-win-scene').classList.toggle('hidden', !didIWin);
      if ($('match-lose-scene')) $('match-lose-scene').classList.toggle('hidden', didIWin);
      if (didIWin) {
        spawnWinConfetti();
        if ($('mw-score-text')) {
          $('mw-score-text').innerHTML = `<span class="sc-opp">${toFaNum(oppScore)}</span><span class="sc-dash"> - </span><span class="sc-me">${toFaNum(myScore)}</span>`;
        }
      } else {
        if (confettiLayer) confettiLayer.classList.add('hidden');
        if ($('ml-score-text')) {
          $('ml-score-text').innerHTML = `<span class="sc-me">${toFaNum(oppScore)}</span><span class="sc-dash"> - </span><span class="sc-opp">${toFaNum(myScore)}</span>`;
        }
      }
      mascot.src = didIWin ? './assets/mascot-win.png' : './assets/mascot-lose.png';
      title.textContent = didIWin ? 'بُرد!' : 'باخت';
      $('modal-desc').textContent = `${toFaNum(oppScore)} - ${toFaNum(myScore)} نتیجه`;
      const statsEl = $('modal-stats');
      statsEl.classList.add('hidden');
      $('btn-next-round').classList.add('hidden');
      $('btn-play-again').textContent = 'صفحه اصلی';
      $('btn-play-again').classList.remove('hidden');
    } else {
      if ($('match-win-scene')) $('match-win-scene').classList.add('hidden');
      if ($('match-lose-scene')) $('match-lose-scene').classList.add('hidden');
      modal.classList.add(didIWin ? 'round-win-mode' : 'round-lose-mode');
      if (res.isTakzarb && didIWin) {
        mascot.src = './assets/mascot-takgol.png';
        title.textContent = 'تک گل زدی، ۲ امتیاز تو جیبته!';
      } else if (didIWin) {
        mascot.src = './assets/mascot-win.png';
        title.textContent = 'دست خوش';
      } else {
        mascot.src = './assets/mascot-lose.png';
        title.textContent = 'نشد که بشه';
      }
      $('modal-desc').innerHTML = `<span class="res-my-team">تیم شما &nbsp;${toFaNum(myScore)}</span><span class="res-sep">-</span><span class="res-opp-team">${toFaNum(oppScore)}&nbsp; تیم حریف</span>`;
      $('modal-stats').classList.add('hidden');
      $('btn-next-round').classList.remove('hidden');
      $('btn-play-again').classList.add('hidden');

      if (didIWin) {
        spawnWinConfetti();
        if (crowdHands) crowdHands.classList.remove('hidden');
      } else {
        if (confettiLayer) confettiLayer.classList.add('hidden');
        if (crowdHands) crowdHands.classList.add('hidden');
      }

      // Auto-dismiss Round Win/Lose banner after 2.6s (and allow tapping anywhere on banner to continue!)
      if (!roundAutoAdvanceTimer && (me.id === room.hostId || room.settings.vsBot)) {
        roundAutoAdvanceTimer = setTimeout(() => {
          roundAutoAdvanceTimer = null;
          if (room && room.phase === 'ROUND_RESULT') {
            send({ type: 'next_round' });
          }
        }, 2600);
      }
      modal.onclick = (e) => {
        if (room && room.phase === 'ROUND_RESULT' && e.target !== $('btn-play-again')) {
          if (roundAutoAdvanceTimer) {
            clearTimeout(roundAutoAdvanceTimer);
            roundAutoAdvanceTimer = null;
          }
          window.SFX.click();
          send({ type: 'next_round' });
        }
      };
    }
  }

  function syncMicButtons() {
    const topVoice = $('btn-voice-toggle');
    const topMute = $('btn-mic-mute');
    const tableMic = $('table-mic-btn');

    if (window.P2P.voiceActive) {
      topVoice.innerHTML = `${ICO.micOff} خروج از صوت`;
      topVoice.classList.remove('btn-teal');
      topVoice.classList.add('btn-red');
      topMute.classList.remove('hidden');
      topMute.innerHTML = window.P2P.muted ? `${ICO.micOff} بی‌صدا` : `${ICO.mic} میکروفون`;

      tableMic.classList.add('voice-on');
      tableMic.classList.toggle('voice-muted', window.P2P.muted);
      tableMic.innerHTML = `<img src="${window.P2P.muted ? './assets/figma/ico-mic-off.png' : './assets/figma/ico-mic-on.png'}" alt="میکروفون" class="table-mic-img" />`;
    } else {
      topVoice.innerHTML = `${ICO.mic} چت صوتی`;
      topVoice.classList.remove('btn-red');
      topVoice.classList.add('btn-teal');
      topMute.classList.add('hidden');

      tableMic.classList.remove('voice-on', 'voice-muted');
      tableMic.innerHTML = `<img src="./assets/figma/ico-mic-off.png" alt="میکروفون" class="table-mic-img" />`;
    }
    const sndImg = $('table-sound-img');
    if (sndImg && window.SFX) {
      sndImg.src = window.SFX.isEnabled() ? './assets/figma/ico-sound-on.png' : './assets/figma/ico-sound-off.png';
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

  function syncMainProfile() {
    const name = $('input-name').value.trim() || 'بازیکن';
    $('main-profile-name').textContent = name;
    $('main-profile-avatar').src = avatarSrc(selectedAvatar);
  }

  function initUI() {
    // 1. Login Avatar Picker
    $('avatar-picker').querySelectorAll('.avatar-opt').forEach((btn) => {
      btn.addEventListener('click', () => {
        $('avatar-picker').querySelectorAll('.avatar-opt').forEach((b) => b.classList.remove('selected'));
        btn.classList.add('selected');
        selectedAvatar = btn.dataset.avatar;
        localStorage.setItem('gyp_avatar', selectedAvatar);
      });
    });

    // Login -> Main Screen (or auto-join if invite link!)
    $('btn-login-continue').addEventListener('click', () => {
      const name = $('input-name').value.trim();
      if (!name) {
        showToast('لطفاً ابتدا نام خود را وارد کنید.', true);
        $('input-name').focus();
        return;
      }
      localStorage.setItem('gyp_name', name);
      localStorage.setItem('gyp_avatar', selectedAvatar);
      localStorage.setItem('gyp_onboarded', '1');
      if (window.Social) {
        const handleInput = $('input-handle') ? $('input-handle').value.trim() : '';
        window.Social.updateAccount({
          displayName: name,
          avatar: selectedAvatar,
          handle: handleInput || undefined,
        });
      }
      syncMainProfile();

      if (pendingInviteCode) {
        $('input-code').value = pendingInviteCode;
        showView('view-main');
        $('join-modal').classList.remove('hidden');
        setBusy(true);
        send({ type: 'join_room', name, avatar: selectedAvatar, code: pendingInviteCode });
        pendingInviteCode = null;
      } else {
        showView('view-main');
      }
    });

    // Google & Email Sign-In on Login Screen
    let emailLoginProvider = 'email';
    function openEmailSignIn(provider) {
      emailLoginProvider = provider;
      const box = $('email-login-box');
      if (!box) return;
      box.classList.remove('hidden');
      const input = $('input-login-email');
      if (input) {
        input.placeholder = provider === 'google' ? 'ایمیل جیمیل شما (name@gmail.com)' : 'ایمیل شما (name@example.com)';
        input.focus();
      }
    }

    if ($('btn-login-google')) {
      $('btn-login-google').addEventListener('click', () => {
        window.SFX.click();
        openEmailSignIn('google');
      });
    }
    if ($('btn-login-email-toggle')) {
      $('btn-login-email-toggle').addEventListener('click', () => {
        window.SFX.click();
        openEmailSignIn('email');
      });
    }
    if ($('btn-login-email-submit')) {
      $('btn-login-email-submit').addEventListener('click', () => {
        if (!window.Social) return;
        const email = $('input-login-email').value.trim();
        const typedName = $('input-name').value.trim();
        const res = window.Social.signInWithEmail({
          email,
          displayName: typedName,
          avatar: selectedAvatar,
          provider: emailLoginProvider,
        });
        if (!res.ok) {
          showToast(res.error, true);
          return;
        }
        $('input-name').value = res.account.displayName;
        if ($('input-handle')) $('input-handle').value = res.account.handle;
        syncMainProfile();
        showToast(emailLoginProvider === 'google' ? `✅ با حساب گوگل (${res.account.email}) وارد شدی!` : `✅ با ایمیل (${res.account.email}) وارد شدی!`);
        showView('view-main');
      });
    }

    // 2. Main Screen navigation
    $('btn-edit-profile').addEventListener('click', () => {
      if (window.SFX.paperRustle) window.SFX.paperRustle();
      openProfileModal();
    });
    $('btn-main-start').addEventListener('click', () => showView('view-mode'));
    if ($('btn-open-settings')) {
      $('btn-open-settings').addEventListener('click', () => {
        if (window.SFX.paperRustle) window.SFX.paperRustle();
        if ($('settings-sfx-label')) {
          $('settings-sfx-label').textContent = window.SFX.isEnabled() ? 'صدای بازی: روشن' : 'صدای بازی: خاموش';
        }
        if ($('setting-music-vol') && window.SFX.getMusicVolume) {
          const mv = Math.round(window.SFX.getMusicVolume() * 100);
          $('setting-music-vol').value = String(mv);
          if ($('setting-music-val')) $('setting-music-val').textContent = `${toFaNum(mv)}٪`;
        }
        if ($('setting-sfx-vol') && window.SFX.getSfxVolume) {
          const sv = Math.round(window.SFX.getSfxVolume() * 100);
          $('setting-sfx-vol').value = String(sv);
          if ($('setting-sfx-val')) $('setting-sfx-val').textContent = `${toFaNum(sv)}٪`;
        }
        $('settings-modal').classList.remove('hidden');
      });
    }
    if ($('setting-music-vol')) {
      $('setting-music-vol').addEventListener('input', (e) => {
        const pct = Number(e.target.value || 0);
        if ($('setting-music-val')) $('setting-music-val').textContent = `${toFaNum(pct)}٪`;
        if (window.SFX.setMusicVolume) window.SFX.setMusicVolume(pct / 100);
      });
    }
    if ($('setting-sfx-vol')) {
      $('setting-sfx-vol').addEventListener('input', (e) => {
        const pct = Number(e.target.value || 0);
        if ($('setting-sfx-val')) $('setting-sfx-val').textContent = `${toFaNum(pct)}٪`;
        if (window.SFX.setSfxVolume) window.SFX.setSfxVolume(pct / 100);
      });
      $('setting-sfx-vol').addEventListener('change', () => window.SFX.click());
    }
    if ($('btn-close-settings')) {
      $('btn-close-settings').addEventListener('click', () => {
        window.SFX.back();
        $('settings-modal').classList.add('hidden');
      });
    }
    if ($('btn-settings-sfx')) {
      $('btn-settings-sfx').addEventListener('click', () => {
        const next = !window.SFX.isEnabled();
        window.SFX.setEnabled(next);
        if ($('settings-sfx-label')) {
          $('settings-sfx-label').textContent = next ? 'صدای بازی: روشن' : 'صدای بازی: خاموش';
        }
        if ($('btn-sfx-toggle')) $('btn-sfx-toggle').innerHTML = next ? ICO.bell : ICO.bellOff;
        if (next) window.SFX.click();
      });
    }
    $('btn-open-join-modal').addEventListener('click', () => {
      if (window.SFX.paperRustle) window.SFX.paperRustle();
      if ($('settings-modal')) $('settings-modal').classList.add('hidden');
      $('join-modal').classList.remove('hidden');
      $('input-code').focus();
    });
    $('btn-close-join').addEventListener('click', () => {
      window.SFX.back();
      $('join-modal').classList.add('hidden');
    });
    $('btn-open-help').addEventListener('click', () => {
      if (window.SFX.paperRustle) window.SFX.paperRustle();
      $('help-modal').classList.remove('hidden');
    });
    $('btn-close-help').addEventListener('click', () => {
      window.SFX.back();
      $('help-modal').classList.add('hidden');
    });

    // 3. Choose Mode Screen
    $('btn-mode-back').addEventListener('click', () => showView('view-main'));

    $('score-select').querySelectorAll('.seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        $('score-select').querySelectorAll('.seg-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        selectedTargetScore = Number(btn.dataset.score);
      });
    });

    let activeModeTab = 'online'; // 'online' | 'bot'
    let botDiffModalContext = 'mode'; // 'mode' | 'lobby'

    function buildModeCardMarkup(mode, isBot) {
      const titles = {
        '1v1': 'یک به یک',
        '2v2': 'دو به دو',
        '3v3': 'سه به سه',
      };
      const title = titles[mode] || 'یک به یک';
      const suffix = isBot ? 'bot' : 'online';
      const imgSrc = `./assets/apk/mode-${mode}-${suffix}.png`;
      const needsTitleOverlay = isBot || mode !== '1v1';

      return `
        <div class="flat-mode-card-wrap">
          <img src="${imgSrc}" alt="${title}" class="flat-mode-card-img" />
          ${needsTitleOverlay ? `<span class="flat-mode-card-title">${title}</span>` : ''}
        </div>
      `;
    }

    function renderModeCards(isBot) {
      const row = $('mode-cards-row');
      if (!row) return;
      row.querySelectorAll('[data-create-mode]').forEach((btn) => {
        const mode = btn.dataset.createMode;
        btn.innerHTML = buildModeCardMarkup(mode, isBot);
      });
    }

    renderModeCards(false);

    if ($('mode-tabs-bar')) {
      $('mode-tabs-bar').querySelectorAll('[data-mode-tab]').forEach((btn) => {
        btn.addEventListener('click', () => {
          activeModeTab = btn.dataset.modeTab === 'bot' ? 'bot' : 'online';
          $('mode-tabs-bar').querySelectorAll('[data-mode-tab]').forEach((b) => {
            b.classList.toggle('active', b.dataset.modeTab === activeModeTab);
          });
          const isBot = activeModeTab === 'bot';
          if ($('online-tab-controls')) $('online-tab-controls').classList.toggle('hidden', isBot);
          renderModeCards(isBot);
          window.SFX.click();
        });
      });
    }

    function launchRoomCreation(mode, vsBot, botDifficulty) {
      const name = $('input-name').value.trim() || localStorage.getItem('gyp_name') || 'بازیکن';
      setBusy(true);
      send({
        type: 'create_room',
        name,
        avatar: selectedAvatar,
        settings: {
          mode,
          targetScore: selectedTargetScore,
          enableCards: $('opt-cards').checked,
          enableTakzarb: $('opt-takzarb').checked,
          enableShahGol: $('opt-shahgol').checked,
          blitz: false,
          vsBot,
          botDifficulty,
        },
      });
    }

    document.querySelectorAll('[data-create-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = btn.dataset.createMode;
        const vsBot = mode !== 'tournament' && activeModeTab === 'bot';
        window.SFX.click();
        if (vsBot) {
          // Ask Bot Difficulty via Modal AFTER choosing the Bot Mode!
          botDiffModalContext = 'mode';
          pendingBotMode = mode;
          if ($('bot-difficulty-modal')) {
            $('bot-difficulty-modal').classList.remove('hidden');
          } else {
            launchRoomCreation(mode, true, selectedBotDifficulty);
          }
          return;
        }
        launchRoomCreation(mode, false, 'easy');
      });
    });

    if ($('btn-lobby-open-bot-diff')) {
      $('btn-lobby-open-bot-diff').addEventListener('click', () => {
        window.SFX.click();
        botDiffModalContext = 'lobby';
        if ($('bot-difficulty-modal')) $('bot-difficulty-modal').classList.remove('hidden');
      });
    }

    if ($('btn-close-bot-diff')) {
      $('btn-close-bot-diff').addEventListener('click', () => {
        window.SFX.click();
        pendingBotMode = null;
        $('bot-difficulty-modal').classList.add('hidden');
      });
    }
    if ($('btn-pick-bot-easy')) {
      $('btn-pick-bot-easy').addEventListener('click', () => {
        window.SFX.click();
        selectedBotDifficulty = 'easy';
        $('bot-difficulty-modal').classList.add('hidden');
        if (botDiffModalContext === 'lobby') {
          send({ type: 'add_bot', difficulty: 'easy' });
          return;
        }
        const mode = pendingBotMode || '1v1';
        pendingBotMode = null;
        launchRoomCreation(mode, true, 'easy');
      });
    }
    if ($('btn-pick-bot-hard')) {
      $('btn-pick-bot-hard').addEventListener('click', () => {
        window.SFX.click();
        selectedBotDifficulty = 'hard';
        $('bot-difficulty-modal').classList.add('hidden');
        if (botDiffModalContext === 'lobby') {
          send({ type: 'add_bot', difficulty: 'hard' });
          return;
        }
        const mode = pendingBotMode || '1v1';
        pendingBotMode = null;
        launchRoomCreation(mode, true, 'hard');
      });
    }

    if ($('btn-add-bot-easy')) {
      $('btn-add-bot-easy').addEventListener('click', () => {
        window.SFX.click();
        send({ type: 'add_bot', difficulty: 'easy' });
      });
    }
    if ($('btn-add-bot-hard')) {
      $('btn-add-bot-hard').addEventListener('click', () => {
        window.SFX.click();
        send({ type: 'add_bot', difficulty: 'hard' });
      });
    }
    if ($('btn-remove-bot')) {
      $('btn-remove-bot').addEventListener('click', () => {
        window.SFX.click();
        send({ type: 'remove_bot' });
      });
    }

    if ($('btn-defuse-now')) {
      $('btn-defuse-now').addEventListener('click', () => {
        window.SFX.defuse();
        send({ type: 'defuse_card' });
      });
    }

    // Join Room Modal
    $('btn-join-room').addEventListener('click', () => {
      const name = $('input-name').value.trim() || localStorage.getItem('gyp_name') || 'بازیکن';
      const code = normalizeCode($('input-code').value);
      $('input-code').value = code;
      if (code.length < 4) {
        showToast('کد ۴ حرفی اتاق را وارد کنید.', true);
        $('input-code').focus();
        return;
      }
      setBusy(true);
      send({ type: 'join_room', name, avatar: selectedAvatar, code });
    });

    // Card Inspect Overlay
    $('btn-close-inspect').addEventListener('click', () => $('card-inspect-modal').classList.add('hidden'));
    $('btn-play-inspected-card').addEventListener('click', () => {
      if (inspectedCardKey) {
        send({ type: 'use_card', card: inspectedCardKey });
      }
      $('card-inspect-modal').classList.add('hidden');
    });

    // Lobby & Game controls
    document.querySelectorAll('[data-switch-team]').forEach((btn) => {
      btn.addEventListener('click', () => {
        window.SFX.click();
        send({ type: 'switch_team', team: btn.dataset.switchTeam });
      });
    });

    $('btn-start-game').addEventListener('click', () => {
      window.SFX.click();
      if (window.TGApp) window.TGApp.requestLandscapeFullscreen();
      send({ type: 'start_game' });
    });

    function getInviteUrl(roomCode) {
      if (window.TGApp && window.TGApp.buildPublicInviteUrl) {
        return window.TGApp.buildPublicInviteUrl(roomCode);
      }
      return `${location.origin}${location.pathname}?room=${roomCode}`;
    }

    $('btn-invite-tg').addEventListener('click', () => {
      if (!room) return;
      const inviteUrl = getInviteUrl(room.code);
      if (window.TGApp) {
        window.TGApp.haptic('light');
        window.TGApp.shareInvite(room.code, inviteUrl);
      }
    });

    $('btn-copy-code-only').addEventListener('click', async () => {
      if (!room) return;
      if (window.TGApp) window.TGApp.haptic('light');
      try {
        await navigator.clipboard.writeText(room.code);
        showToast(`کد اتاق ${room.code} کپی شد!`);
      } catch {
        showToast(`کد اتاق: ${room.code}`);
      }
    });

    $('btn-copy-invite').addEventListener('click', async () => {
      if (!room) return;
      const inviteUrl = getInviteUrl(room.code);
      if (window.TGApp && (window.TGApp.isTelegram || window.TGApp.isAndroidApp)) {
        window.TGApp.haptic('light');
        if (window.TGApp.shareInvite(room.code, inviteUrl)) return;
      }
      try {
        await navigator.clipboard.writeText(inviteUrl);
        showToast(`لینک دعوت اتاق ${room.code} کپی شد!`);
      } catch {
        showToast(`کد اتاق: ${room.code}`);
      }
    });

    $('btn-next-round').addEventListener('click', () => {
      window.SFX.click();
      send({ type: 'next_round' });
    });

    // ==================== EXACT 1:1 PROFILE MODAL (All 6 States) ====================
    const AVATAR_PAGES = [
      ['1', '2', '3', '4'],
      ['5'],
    ];
    let profilePageIdx = 0;
    let profileDraftAvatar = selectedAvatar;
    let profileSnackTimer = null;

    function showProfileSnack(text, isError = false) {
      const el = $('profile-snackbar');
      if (!el) return;
      el.className = `profile-snackbar ${isError ? 'err' : 'ok'}`;
      const ico = isError
        ? '<svg class="ui-comic-ico sm" viewBox="0 0 24 24"><path d="M6,6 L18,18 M18,6 L6,18" stroke="#fff6e5" stroke-width="3" stroke-linecap="round"/></svg>'
        : '<svg class="ui-comic-ico sm" viewBox="0 0 24 24"><path d="M5,13 L10,18 L19,7" fill="none" stroke="#fff6e5" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>';
      el.innerHTML = `<span class="snack-icon">${ico}</span><span>${text}</span>`;
      if (profileSnackTimer) clearTimeout(profileSnackTimer);
      profileSnackTimer = setTimeout(() => el.classList.add('hidden'), 2600);
    }

    function renderProfileAvatarPage() {
      const grid = $('profile-avatar-grid');
      if (!grid) return;
      const list = AVATAR_PAGES[profilePageIdx] || AVATAR_PAGES[0];
      grid.innerHTML = list
        .map(
          (id) => `
        <button type="button" class="profile-av-opt ${id === profileDraftAvatar ? 'selected' : ''}" data-prof-av="${id}">
          <img src="${avatarSrc(id)}" alt="آواتار ${id}" />
        </button>`
        )
        .join('');

      grid.querySelectorAll('[data-prof-av]').forEach((btn) => {
        btn.onclick = () => {
          window.SFX.click();
          profileDraftAvatar = btn.dataset.profAv;
          $('profile-preview-avatar').src = avatarSrc(profileDraftAvatar);
          renderProfileAvatarPage();
          validateProfileForm();
        };
      });

      if ($('btn-av-prev')) $('btn-av-prev').disabled = profilePageIdx <= 0;
      if ($('btn-av-next')) $('btn-av-next').disabled = profilePageIdx >= AVATAR_PAGES.length - 1;
    }

    function validateProfileForm() {
      const input = $('profile-name-input');
      const errEl = $('profile-input-error');
      const saveBtn = $('btn-profile-save');
      if (!input || !errEl || !saveBtn) return false;
      const val = input.value.trim();
      const valid = val.length >= 3 && val.length <= 12;
      errEl.classList.toggle('hidden', valid);
      saveBtn.disabled = !valid;
      return valid;
    }

    function openProfileModal() {
      const modal = $('profile-modal');
      if (!modal) return;
      profileDraftAvatar = selectedAvatar;
      profilePageIdx = AVATAR_PAGES.findIndex((pg) => pg.includes(profileDraftAvatar));
      if (profilePageIdx < 0) profilePageIdx = 0;

      const curName = $('input-name').value.trim() || localStorage.getItem('gyp_name') || 'چغک بی‌سر زبون';
      $('profile-name-input').value = curName.slice(0, 12);
      $('profile-preview-avatar').src = avatarSrc(profileDraftAvatar);
      $('profile-snackbar').classList.add('hidden');
      $('profile-save-text').classList.remove('hidden');
      $('profile-save-spinner').classList.add('hidden');
      renderProfileAvatarPage();
      validateProfileForm();
      modal.classList.remove('hidden');
      window.SFX.click();
    }

    if ($('btn-close-profile')) {
      $('btn-close-profile').addEventListener('click', () => {
        window.SFX.click();
        $('profile-modal').classList.add('hidden');
      });
    }
    if ($('btn-av-prev')) {
      $('btn-av-prev').addEventListener('click', () => {
        if (profilePageIdx > 0) {
          profilePageIdx -= 1;
          window.SFX.click();
          renderProfileAvatarPage();
        }
      });
    }
    if ($('btn-av-next')) {
      $('btn-av-next').addEventListener('click', () => {
        if (profilePageIdx < AVATAR_PAGES.length - 1) {
          profilePageIdx += 1;
          window.SFX.click();
          renderProfileAvatarPage();
        }
      });
    }
    if ($('profile-name-input')) {
      $('profile-name-input').addEventListener('input', validateProfileForm);
    }
    if ($('btn-profile-save')) {
      $('btn-profile-save').addEventListener('click', () => {
        if (!validateProfileForm()) {
          showProfileSnack('خطا در ذخیره‌سازی.', true);
          return;
        }
        const saveBtn = $('btn-profile-save');
        saveBtn.disabled = true;
        $('profile-save-text').classList.add('hidden');
        $('profile-save-spinner').classList.remove('hidden');

        setTimeout(() => {
          try {
            const newName = $('profile-name-input').value.trim();
            selectedAvatar = profileDraftAvatar;
            $('input-name').value = newName;
            localStorage.setItem('gyp_name', newName);
            localStorage.setItem('gyp_avatar', selectedAvatar);
            if (window.Social) {
              window.Social.updateAccount({ displayName: newName, avatar: selectedAvatar });
            }
            syncMainProfile();
            $('avatar-picker').querySelectorAll('.avatar-opt').forEach((b) => {
              b.classList.toggle('selected', b.dataset.avatar === selectedAvatar);
            });
            showProfileSnack('ذخیره با موفقیت انجام شد.', false);
            window.SFX.golWin();
          } catch {
            showProfileSnack('خطا در ذخیره‌سازی.', true);
          } finally {
            $('profile-save-spinner').classList.add('hidden');
            $('profile-save-text').classList.remove('hidden');
            saveBtn.disabled = false;
          }
        }, 480);
      });
    }

    // ==================== POST-UPDATE CHANGELOG MODAL (ONLY shows once after an actual version upgrade!) ====================
    const CURRENT_CHANGELOG_VERSION = '1.3.0';
    if ($('btn-close-changelog')) {
      $('btn-close-changelog').addEventListener('click', () => {
        window.SFX.click();
        $('changelog-modal').classList.add('hidden');
        try { localStorage.setItem('gyp_seen_changelog', CURRENT_CHANGELOG_VERSION); } catch {}
      });
    }

    function maybeShowPostUpdateChangelog() {
      try {
        const seen = localStorage.getItem('gyp_seen_changelog');
        if (!seen) {
          // Fresh install or first run: record silently, DO NOT annoy the user on launch!
          localStorage.setItem('gyp_seen_changelog', CURRENT_CHANGELOG_VERSION);
          return;
        }
        const hasName = !!localStorage.getItem('gyp_name');
        if (hasName && seen !== CURRENT_CHANGELOG_VERSION && $('changelog-modal')) {
          localStorage.setItem('gyp_seen_changelog', CURRENT_CHANGELOG_VERSION);
          setTimeout(() => {
            if ($('view-main').classList.contains('active')) {
              $('changelog-modal').classList.remove('hidden');
            }
          }, 2400);
        }
      } catch {}
    }
    maybeShowPostUpdateChangelog();

    // Comic Exit & In-App Update Modals
    let pendingExitMode = 'room'; // 'room' | 'app'
    let activeUpdateApkUrl = 'https://github.com/alireza4064/gol-ya-pooch-online/releases/download/android-latest/gol-ya-pooch.apk';
    let activeUpdateOtaUrl = 'https://github.com/alireza4064/gol-ya-pooch-online/releases/download/android-latest/ota-bundle.zip';
    let activeUpdateVersionCode = 0;
    let activeUpdateNeedsApk = false;

    window.openComicExitModal = (mode = 'room') => {
      pendingExitMode = mode;
      const modal = $('exit-modal');
      if (!modal) return;
      $('exit-modal-text').textContent =
        mode === 'app'
          ? 'می‌خوای بری؟ بی‌خیال! یه دست دیگه بزنیم؟'
          : 'از بازی خارج بشی؟ بی‌خیال! یه دست دیگه بزنیم؟';
      modal.classList.remove('hidden');
      window.SFX.click();
    };

    window.openComicUpdateModal = ({ force = false, apkUrl = '', otaUrl = '', latestVersionCode = 0, requiresNativeApk = false, notes = '', versionName = '' } = {}) => {
      const modal = $('update-modal');
      if (!modal) return;
      if (apkUrl) activeUpdateApkUrl = apkUrl;
      if (otaUrl) activeUpdateOtaUrl = otaUrl;
      activeUpdateVersionCode = Number(latestVersionCode || 0);
      activeUpdateNeedsApk = !!requiresNativeApk;
      $('update-modal-sub').textContent = force
        ? 'برای استفاده از بازی باید نسخه جدید رو دانلود کنی'
        : 'این بروزرسانی از دستت نره';
      const notesEl = $('update-modal-notes');
      if (notesEl) {
        if (notes) {
          notesEl.textContent = versionName ? `نسخه ${versionName}: ${notes}` : notes;
          notesEl.classList.remove('hidden');
        } else {
          notesEl.classList.add('hidden');
        }
      }
      $('btn-update-later').classList.toggle('hidden', !!force);
      $('btn-update-exit').classList.toggle('hidden', !force);
      if ($('update-progress-wrap')) $('update-progress-wrap').classList.add('hidden');
      if ($('update-progress-bar')) $('update-progress-bar').style.width = '0%';
      if ($('btn-update-now')) $('btn-update-now').disabled = false;
      if ($('btn-update-later')) $('btn-update-later').disabled = false;
      modal.classList.remove('hidden');
      window.SFX.yourTurn();
    };

    if ($('btn-exit-stay')) {
      $('btn-exit-stay').addEventListener('click', () => {
        window.SFX.click();
        $('exit-modal').classList.add('hidden');
      });
    }
    if ($('btn-exit-confirm')) {
      $('btn-exit-confirm').addEventListener('click', () => {
        window.SFX.click();
        $('exit-modal').classList.add('hidden');
        if (pendingExitMode === 'app' && window.AppUpdater && window.AppUpdater.exitApp) {
          window.AppUpdater.exitApp();
        } else {
          leaveCurrentRoom(true);
        }
      });
    }

    let isLoadingAutoUpdating = false;

    window.onNativeUpdateProgress = (pct, msg) => {
      const p = Math.max(4, Math.min(100, Number(pct) || 0));
      if (isLoadingAutoUpdating) {
        const barFill = $('loading-bar-fill');
        const tipEl = $('loading-tip-text');
        if (barFill) barFill.style.width = `${p}%`;
        if (tipEl) tipEl.textContent = msg || `در حال دریافت نسخه جدید... ${toFaNum(p)}٪`;
        return;
      }
      const wrap = $('update-progress-wrap');
      const bar = $('update-progress-bar');
      const txt = $('update-progress-text');
      if (wrap) wrap.classList.remove('hidden');
      if (bar) bar.style.width = `${p}%`;
      if (txt) txt.textContent = msg || `در حال دانلود... ${toFaNum(p)}٪`;
    };

    window.onNativeUpdateError = (msg) => {
      if (isLoadingAutoUpdating) {
        isLoadingAutoUpdating = false;
        const tipEl = $('loading-tip-text');
        if (tipEl) tipEl.textContent = msg || 'خطا در دانلود بروزرسانی';
        if ($('loading-skip-btn')) $('loading-skip-btn').classList.remove('hidden');
        return;
      }
      const txt = $('update-progress-text');
      if (txt) txt.textContent = msg || 'خطا در دانلود نسخه جدید';
      if ($('btn-update-now')) $('btn-update-now').disabled = false;
      if ($('btn-update-later')) $('btn-update-later').disabled = false;
      showToast(msg || 'خطا در دانلود بروزرسانی', true);
    };

    if ($('btn-update-now')) {
      $('btn-update-now').addEventListener('click', () => {
        window.SFX.click();
        if (window.AppUpdater && typeof window.AppUpdater.startUpdate === 'function') {
          if ($('update-progress-wrap')) $('update-progress-wrap').classList.remove('hidden');
          if ($('update-progress-bar')) $('update-progress-bar').style.width = '6%';
          if ($('update-progress-text')) $('update-progress-text').textContent = 'در حال دریافت بروزرسانی...';
          $('btn-update-now').disabled = true;
          if ($('btn-update-later')) $('btn-update-later').disabled = true;
          const started = window.AppUpdater.startUpdate({
            requiresNativeApk: activeUpdateNeedsApk,
            otaUrl: activeUpdateOtaUrl,
            apkUrl: activeUpdateApkUrl,
            latestVersionCode: activeUpdateVersionCode,
          });
          if (started) return;
        }
        window.open(activeUpdateApkUrl, '_blank', 'noopener');
      });
    }
    if ($('btn-update-later')) {
      $('btn-update-later').addEventListener('click', () => {
        window.SFX.click();
        $('update-modal').classList.add('hidden');
      });
    }
    if ($('btn-update-exit')) {
      $('btn-update-exit').addEventListener('click', () => {
        window.SFX.click();
        if (window.AppUpdater && window.AppUpdater.exitApp) {
          window.AppUpdater.exitApp();
        } else {
          $('update-modal').classList.add('hidden');
        }
      });
    }

    function triggerManualUpdateCheck() {
      window.SFX.click();
      if ($('settings-modal')) $('settings-modal').classList.add('hidden');
      if (window.AppUpdater && window.AppUpdater.check) {
        window.AppUpdater.check(true);
      } else {
        window.openComicUpdateModal({
          force: false,
          notes: 'نسخه جدید اندروید آماده دانلود و نصب است!',
          versionName: '1.3.1',
        });
      }
    }

    if ($('btn-check-update')) $('btn-check-update').addEventListener('click', triggerManualUpdateCheck);
    if ($('btn-main-update')) $('btn-main-update').addEventListener('click', triggerManualUpdateCheck);

    // Leave / Exit Room cleanly (uses Comic Exit Modal instead of browser confirm!)
    function leaveCurrentRoom(skipConfirm = false) {
      if (!skipConfirm && room && room.phase !== 'LOBBY' && room.phase !== 'GAME_OVER') {
        window.openComicExitModal('room');
        return;
      }
      if (turnTimerInterval) {
        clearInterval(turnTimerInterval);
        turnTimerInterval = null;
      }
      if (window.P2P && window.P2P.leaveRoom) window.P2P.leaveRoom();
      room = null;
      lastPhase = null;
      lastWasMyTurn = false;
      selectedGuessHand = null;
      stopSearchTimers();
      document.body.classList.remove('in-gameplay', 'in-search', 'shahgol-mode', 'vs-bot-mode', 'phase-hiding');
      $('result-modal').classList.add('hidden');
      $('role-intro-banner').classList.add('hidden');
      if ($('defuse-overlay')) $('defuse-overlay').classList.add('hidden');
      if ($('card-deal-overlay')) $('card-deal-overlay').classList.add('hidden');
      if ($('pooch-celebrate-overlay')) $('pooch-celebrate-overlay').classList.add('hidden');
      if ($('table-notice-scroll')) $('table-notice-scroll').classList.add('hidden');
      cardDealShownForRoom = '';
      if (window.TGApp) window.TGApp.setClosingGuard(false);
      showView('view-main');
    }

    if ($('btn-leave-room')) $('btn-leave-room').addEventListener('click', () => leaveCurrentRoom(false));
    if ($('btn-table-exit')) $('btn-table-exit').addEventListener('click', () => leaveCurrentRoom(false));
    if ($('btn-search-cancel')) $('btn-search-cancel').addEventListener('click', () => leaveCurrentRoom(true));

    // ==================== INTERACTIVE TRACKING EYES + JUMPING GRASSHOPPER ON SEARCH SCREEN ====================
    (function initSearchBugAndEyes() {
      const bugBtn = $('search-bug-btn');
      const pupilL = $('eye-pupil-left');
      const pupilR = $('eye-pupil-right');
      if (!bugBtn || !pupilL || !pupilR) return;

      let bugX = 84; // percentage across ledge (8..90)
      let bugDir = -1; // -1 = facing left, 1 = facing right
      let isJumping = false;

      function updatePupils(xPct, yOffset = 0) {
        // Track the grasshopper clearly along the bottom ledge (and look UP when it leaps!)
        const norm = (xPct - 50) / 40;
        const dx = Math.max(-118, Math.min(118, norm * 112));
        const dy = Math.max(-32, Math.min(58, 38 + yOffset));
        const tf = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)`;
        pupilL.style.transform = tf;
        pupilR.style.transform = tf;
      }

      function renderBugPosition() {
        bugBtn.style.left = `${bugX}%`;
        bugBtn.classList.toggle('facing-right', bugDir > 0);
        updatePupils(bugX, isJumping ? -42 : 0);
      }

      // Gentle autonomous pacing along the ledge while waiting
      setInterval(() => {
        if (!document.body.classList.contains('in-search') || isJumping) return;
        bugX += bugDir * 1.4;
        if (bugX <= 10) {
          bugX = 10;
          bugDir = 1;
        } else if (bugX >= 88) {
          bugX = 88;
          bugDir = -1;
        }
        renderBugPosition();
      }, 180);

      // Tap the grasshopper -> flutter wings & leap in an arc to the opposite side!
      bugBtn.addEventListener('click', () => {
        if (isJumping) return;
        isJumping = true;
        window.SFX.bugJump();
        if (window.TGApp) window.TGApp.haptic('light');

        const goLeft = bugX > 50;
        const targetX = goLeft ? 10 + Math.random() * 24 : 64 + Math.random() * 24;
        bugDir = targetX > bugX ? 1 : -1;

        bugBtn.classList.add('bug-jumping');
        bugX = targetX;
        renderBugPosition();

        setTimeout(() => {
          isJumping = false;
          bugBtn.classList.remove('bug-jumping');
          updatePupils(bugX, 0);
        }, 560);
      });

      renderBugPosition();
    })();

    $('btn-play-again').addEventListener('click', () => {
      window.SFX.click();
      leaveCurrentRoom(true);
    });

    // Chat & Reactions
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

    if ($('btn-sfx-toggle')) $('btn-sfx-toggle').innerHTML = window.SFX.isEnabled() ? ICO.bell : ICO.bellOff;
    $('btn-sfx-toggle').addEventListener('click', () => {
      const next = !window.SFX.isEnabled();
      window.SFX.setEnabled(next);
      $('btn-sfx-toggle').innerHTML = next ? ICO.bell : ICO.bellOff;
    });

    $('btn-voice-toggle').addEventListener('click', toggleVoiceFlow);
    $('btn-mic-mute').addEventListener('click', () => {
      window.P2P.toggleMute();
      syncMicButtons();
    });
    $('table-mic-btn').addEventListener('click', () => {
      if (!window.P2P.voiceActive) toggleVoiceFlow();
      else {
        window.P2P.toggleMute();
        syncMicButtons();
      }
    });
    if ($('btn-table-sound')) {
      $('btn-table-sound').addEventListener('click', () => {
        const next = !window.SFX.isEnabled();
        window.SFX.setEnabled(next);
        if ($('table-sound-img')) {
          $('table-sound-img').src = next ? './assets/figma/ico-sound-on.png' : './assets/figma/ico-sound-off.png';
        }
        if ($('btn-sfx-toggle')) $('btn-sfx-toggle').innerHTML = next ? ICO.bell : ICO.bellOff;
        if (next) window.SFX.click();
      });
    }
    if ($('btn-table-more')) {
      $('btn-table-more').addEventListener('click', () => {
        window.SFX.click();
        if ($('btn-report-abuse')) $('btn-report-abuse').classList.toggle('hidden');
      });
    }
    if ($('btn-report-abuse')) {
      $('btn-report-abuse').addEventListener('click', () => {
        window.SFX.click();
        $('btn-report-abuse').classList.add('hidden');
        const me = getMe();
        const opp = room ? room.players.find((p) => !me || p.team !== me.team) : null;
        if (window.P2P && typeof window.P2P.submitReport === 'function') {
          window.P2P.submitReport({
            reporter: me ? me.name : 'بازیکن',
            reported: opp ? opp.name : 'حریف',
            roomCode: room ? room.code : '-',
            mode: room && room.settings ? room.settings.mode : '-',
            reason: 'گزارش تخلف داخل بازی',
          });
        }
        showToast('خیالت تخت، پیگیری می‌شه!', false);
      });
    }

    $('select-dimmer').addEventListener('click', () => {
      selectedGuessHand = null;
      updateSelectedHandFast($('hands-top'));
    });

    $('btn-unlock-audio').addEventListener('click', () => {
      window.P2P.resumeAllAudio();
      $('btn-unlock-audio').classList.add('hidden');
      showToast('پخش صدا فعال شد! 🔊');
    });

    // Unlock AudioContext on any tap/click so listeners hear incoming voice even without turning on their own mic
    document.addEventListener('pointerdown', () => {
      if (window.P2P) {
        window.P2P.resumeAllAudio();
      }
    });

    // Restore saved profile (or Telegram user name) & handle invite param (?room= or Telegram startapp=)
    const tgName = window.TGApp ? window.TGApp.getUserName() : '';
    const savedName = localStorage.getItem('gyp_name') || tgName;
    const savedAv = localStorage.getItem('gyp_avatar');
    if (savedName) $('input-name').value = savedName;
    if (savedAv && ['1', '2', '3', '4', '5'].includes(savedAv)) {
      selectedAvatar = savedAv;
      $('avatar-picker').querySelectorAll('.avatar-opt').forEach((b) => {
        b.classList.toggle('selected', b.dataset.avatar === savedAv);
      });
    }

    const rawStartCode = window.TGApp ? window.TGApp.getStartRoomCode() : new URLSearchParams(location.search).get('room');
    const inviteCode = normalizeCode(rawStartCode);
    if (inviteCode.length === 4) {
      pendingInviteCode = inviteCode;
      $('input-code').value = inviteCode;
      if (savedName) {
        // Instant 1-tap auto-join when arriving from an invite link!
        syncMainProfile();
        showView('view-main');
        showToast(`در حال ورود خودکار به اتاق ${inviteCode}...`);
        setBusy(true);
        send({ type: 'join_room', name: savedName, avatar: selectedAvatar, code: inviteCode });
        pendingInviteCode = null;
      }
    } else if (savedName) {
      // Auto-skip Login Screen on Android, Telegram, AND Web once user has entered their info!
      syncMainProfile();
      showView('view-main');
    }
  }

  window.P2P.init({
    onMessage: handleMessage,
    onStatus: (online, text) => {
      const pill = $('home-conn-status');
      pill.textContent = text;
      pill.classList.toggle('online', online);
    },
    onSpeakingChange: (speakingMap) => {
      if (room) renderVoiceStrip(true);
      if (speakingMap && meId) {
        const meTalking = !!speakingMap.get(meId);
        const oppTalking = Array.from(speakingMap.entries()).some(([id, v]) => id !== meId && !!v);
        if ($('table-mic-btn')) $('table-mic-btn').classList.toggle('is-speaking-now', meTalking);
        if ($('me-badge')) $('me-badge').classList.toggle('speaking-glow', meTalking);
        if ($('opponent-badge')) $('opponent-badge').classList.toggle('speaking-glow', oppTalking);
      }
      if (window.SFX && typeof window.SFX.setVoiceDucking === 'function') {
        const anyoneTalking = speakingMap && Array.from(speakingMap.values()).some(Boolean);
        window.SFX.setVoiceDucking(!!anyoneTalking);
      }
    },
    onAudioBlocked: () => {
      $('btn-unlock-audio').classList.remove('hidden');
      showToast('برای شنیدن صدای بقیه روی «🔊 فعال‌سازی پخش صدا» بزنید.');
    },
  });

  function runLoadingScreen() {
    const screenEl = $('loading-screen');
    const barFill = $('loading-bar-fill');
    const tipEl = $('loading-tip-text');
    const skipBtn = $('loading-skip-btn');
    if (!screenEl || !barFill) return;

    if (tipEl) tipEl.textContent = 'بازی گل یا پوچ بسیار عالی و زیباست.';

    let progress = 8;
    let finished = false;
    let updateCheckDone = !(window.AppUpdater && typeof window.AppUpdater.checkForLoadingUpdate === 'function');
    let pausedForUpdate = false;
    const startTime = Date.now();
    const minDuration = 2200;

    // Start Mehran Modiri "Shah-Gol" traditional Persian loading music!
    if (window.SFX && typeof window.SFX.startLoadingTheme === 'function') {
      window.SFX.startLoadingTheme();
    }

    function finishLoading() {
      if (finished) return;
      finished = true;
      barFill.style.width = '100%';
      setTimeout(() => {
        screenEl.classList.add('fade-out');
        setTimeout(() => screenEl.remove(), 480);
      }, 220);
    }

    if (skipBtn) {
      skipBtn.onclick = () => {
        pausedForUpdate = false;
        finishLoading();
      };
    }

    // Supercell-style: silently download & apply OTA update inside loading screen via official Capacitor plugin!
    if (!updateCheckDone) {
      window.AppUpdater.checkForLoadingUpdate().then((info) => {
        updateCheckDone = true;
        if (!info || !info.hasUpdate || !window.AppUpdater || typeof window.AppUpdater.startUpdate !== 'function') return;

        pausedForUpdate = true;
        barFill.style.width = '8%';
        if (tipEl) tipEl.textContent = `در حال بروزرسانی به نسخه ${info.versionName || 'جدید'}...`;
        if (!info.force && skipBtn) skipBtn.classList.remove('hidden');

        window.onNativeUpdateProgress = (pct, msg) => {
          const p = Math.max(6, Math.min(100, Number(pct) || 0));
          barFill.style.width = `${p}%`;
          if (tipEl) tipEl.textContent = msg || `در حال بروزرسانی... ${toFaNum(p)}٪`;
        };
        window.onNativeUpdateError = (msg) => {
          if (tipEl) tipEl.textContent = msg || 'خطا در دریافت بروزرسانی';
          if (skipBtn) skipBtn.classList.remove('hidden');
        };

        const started = window.AppUpdater.startUpdate(info);
        if (!started) {
          pausedForUpdate = false;
        }
      });
    }

    const tick = setInterval(() => {
      if (pausedForUpdate) return;
      const elapsed = Date.now() - startTime;
      const docReady = document.readyState === 'complete';
      const cap = updateCheckDone && docReady ? 100 : 72;
      const step = cap === 100 ? 7 + Math.random() * 7 : 3 + Math.random() * 4;
      progress = Math.min(cap, progress + step);
      barFill.style.width = `${Math.round(progress)}%`;

      if (updateCheckDone && elapsed >= minDuration && progress >= 99) {
        clearInterval(tick);
        finishLoading();
      }
    }, 95);
  }

  function formatHistoryDate(ts) {
    try {
      return new Intl.DateTimeFormat('fa-IR', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(ts));
    } catch {
      return '';
    }
  }

  function renderSocialHub() {
    if (!window.Social) return;
    const acc = window.Social.getAccount();
    if ($('social-my-handle')) $('social-my-handle').textContent = `@${acc.handle}`;
    if ($('acc-display-name')) $('acc-display-name').value = acc.displayName || '';
    if ($('acc-handle')) $('acc-handle').value = acc.handle || '';
    if ($('acc-email')) $('acc-email').value = acc.email || '';
    if ($('acc-tg-user')) $('acc-tg-user').value = acc.tgUsername || '';
    if ($('account-auth-pill')) {
      if (acc.authProvider === 'google' && acc.email) {
        $('account-auth-pill').textContent = `متصل به گوگل (${acc.email})`;
      } else if (acc.authProvider === 'email' && acc.email) {
        $('account-auth-pill').textContent = `ورود با ایمیل (${acc.email})`;
      } else if (acc.authProvider === 'telegram') {
        $('account-auth-pill').textContent = `متصل به تلگرام (@${acc.tgUsername || acc.handle})`;
      } else {
        $('account-auth-pill').textContent = 'حساب ذخیره شده روی دستگاه';
      }
    }

    const stats = acc.stats || { played: 0, wins: 0, losses: 0 };
    if ($('account-stats-grid')) {
      $('account-stats-grid').innerHTML = `
        <div class="stat-chip"><strong>${toFaNum(stats.played)}</strong><span>کل بازی‌ها</span></div>
        <div class="stat-chip win"><strong>${toFaNum(stats.wins)}</strong><span>بُرد</span></div>
        <div class="stat-chip lose"><strong>${toFaNum(stats.losses)}</strong><span>باخت</span></div>
      `;
    }

    // Friends list
    const friendsListEl = $('friends-list');
    if (friendsListEl) {
      const friends = window.Social.getFriends();
      if (friends.length === 0) {
        friendsListEl.innerHTML = `<div class="social-empty">هنوز دوستی اضافه نکردی! آیدی دوستت رو بالا بزن یا از «تاریخچه بازی‌ها» به لیست دوستانت اضافه‌اش کن.</div>`;
      } else {
        friendsListEl.innerHTML = friends
          .map(
            (f) => `
          <div class="social-item">
            <div class="social-item-user">
              <div class="corner-avatar-wrap sm"><img src="${avatarSrc(f.avatar)}" alt="" /></div>
              <div>
                <div class="social-item-name">${escapeHtml(f.displayName)} <span class="presence-dot ${f.online ? 'on' : ''}">${f.online ? '🟢 آنلاین' : '⚪ آفلاین'}</span></div>
                <div class="social-item-sub" dir="ltr">@${escapeHtml(f.handle)}</div>
              </div>
            </div>
            <div class="social-item-actions">
              <button type="button" class="btn btn-teal btn-sm" data-invite-friend="${escapeHtml(f.handle)}">دعوت</button>
              <button type="button" class="btn btn-kraft btn-sm" data-tg-friend="${escapeHtml(f.handle)}" title="ارسال پیام در تلگرام">${ICO.send}</button>
              <button type="button" class="btn btn-cream btn-sm" data-del-friend="${escapeHtml(f.handle)}" title="حذف">✕</button>
            </div>
          </div>`
          )
          .join('');

        friendsListEl.querySelectorAll('[data-invite-friend]').forEach((btn) => {
          btn.onclick = () => {
            const handle = btn.dataset.inviteFriend;
            const friend = friends.find((x) => x.handle === handle);
            if (!friend) return;
            window.SFX.click();
            $('social-modal').classList.add('hidden');
            if (room && room.code && !room.settings.vsBot) {
              window.Social.sendLiveInvite(friend.handle, { roomCode: room.code, mode: room.settings.mode });
              showToast(`🎮 دعوت زنده برای ${friend.displayName} ارسال شد! (اتاق ${room.code})`);
            } else {
              pendingFriendToInvite = friend;
              const name = $('input-name').value.trim() || acc.displayName || 'بازیکن';
              setBusy(true);
              send({
                type: 'create_room',
                name,
                avatar: selectedAvatar,
                settings: {
                  mode: '1v1',
                  targetScore: selectedTargetScore,
                  enableCards: $('opt-cards').checked,
                  enableTakzarb: $('opt-takzarb').checked,
                  enableShahGol: $('opt-shahgol').checked,
                  blitz: !!($('opt-blitz') && $('opt-blitz').checked),
                },
              });
            }
          };
        });

        friendsListEl.querySelectorAll('[data-tg-friend]').forEach((btn) => {
          btn.onclick = () => {
            const handle = btn.dataset.tgFriend;
            const friend = friends.find((x) => x.handle === handle);
            if (!friend) return;
            const code = room && room.code && !room.settings.vsBot ? room.code : '';
            if (code) {
              window.Social.openTelegramInvite(friend, code);
            } else {
              showToast('اول یک اتاق بساز (یا دکمه 🎮 دعوت رو بزن) بعد روی ✈️ بزن تا لینک اتاق در تلگرام ارسال بشه!');
            }
          };
        });

        friendsListEl.querySelectorAll('[data-del-friend]').forEach((btn) => {
          btn.onclick = () => {
            window.Social.removeFriend(btn.dataset.delFriend);
            renderSocialHub();
          };
        });
      }
    }

    // Match History list
    const histEl = $('history-list');
    if (histEl) {
      const history = window.Social.getHistory();
      if (history.length === 0) {
        histEl.innerHTML = `<div class="social-empty">هنوز هیچ بازی تمام‌شده‌ای ثبت نشده! یک دست بازی کن تا تاریخچه‌ات اینجا ذخیره بشه.</div>`;
      } else {
        histEl.innerHTML = history
          .map((m) => {
            const otherPlayers = (m.players || []).filter((p) => !p.isBot && p.handle && p.handle !== acc.handle);
            const chips = otherPlayers
              .map(
                (p) =>
                  `<button type="button" class="history-player-chip" data-add-hist-handle="${escapeHtml(p.handle)}" data-add-hist-name="${escapeHtml(p.name)}" data-add-hist-avatar="${escapeHtml(p.avatar)}">
                    ➕ ${escapeHtml(p.name)} (@${escapeHtml(p.handle)})
                  </button>`
              )
              .join('');
            return `
            <div class="history-card ${m.won ? 'won' : 'lost'}">
              <div class="history-top">
                <span class="history-badge">${m.won ? `${ICO.trophy} بُرد` : 'باخت'}</span>
                <span class="history-score">${toFaNum(m.myScore)} - ${toFaNum(m.oppScore)}</span>
                <span class="history-meta">${escapeHtml(m.mode)} • اتاق ${escapeHtml(m.roomCode)} • ${formatHistoryDate(m.ts)}</span>
              </div>
              ${chips ? `<div class="history-players">${chips}</div>` : ''}
            </div>`;
          })
          .join('');

        histEl.querySelectorAll('[data-add-hist-handle]').forEach((btn) => {
          btn.onclick = () => {
            const res = window.Social.addFriend({
              handle: btn.dataset.addHistHandle,
              displayName: btn.dataset.addHistName,
              avatar: btn.dataset.addHistAvatar,
            });
            showToast(res.ok ? `✅ ${btn.dataset.addHistName} به لیست دوستان اضافه شد!` : res.error, !res.ok);
            renderSocialHub();
          };
        });
      }
    }
  }

  function initSocialUI() {
    if (!window.Social) return;
    const acc = window.Social.getAccount();
    if ($('input-handle') && acc.handle) $('input-handle').value = acc.handle;
    if ($('input-name') && !($('input-name').value) && acc.displayName) $('input-name').value = acc.displayName;

    window.Social.init({
      onUpdate: () => {
        if ($('social-modal') && !$('social-modal').classList.contains('hidden')) {
          renderSocialHub();
        }
      },
      onIncomingInvite: (inv) => {
        activeIncomingInvite = inv;
        $('inv-from-avatar').src = avatarSrc(inv.fromAvatar);
        $('inv-from-name').textContent = inv.fromName || `@${inv.fromHandle}`;
        $('inv-from-meta').textContent = `دعوتت کرده به بازی ${inv.mode || '۱v۱'} (اتاق ${inv.roomCode})`;
        $('incoming-invite-modal').classList.remove('hidden');
        window.SFX.yourTurn();
        if (window.TGApp) window.TGApp.haptic('success');
      },
    });

    const openSocial = (tab = 'friends') => {
      renderSocialHub();
      $('social-tabs').querySelectorAll('.social-tab').forEach((b) => {
        b.classList.toggle('active', b.dataset.socialTab === tab);
      });
      ['friends', 'history', 'account'].forEach((t) => {
        $(`social-pane-${t}`).classList.toggle('hidden', t !== tab);
      });
      $('social-modal').classList.remove('hidden');
    };

    if ($('btn-open-social')) {
      $('btn-open-social').onclick = () => {
        if ($('settings-modal')) $('settings-modal').classList.add('hidden');
        openSocial('friends');
      };
    }
    if ($('btn-main-support')) $('btn-main-support').onclick = () => openSocial('friends');
    if ($('btn-lobby-invite-friends')) $('btn-lobby-invite-friends').onclick = () => openSocial('friends');
    if ($('btn-close-social')) $('btn-close-social').onclick = () => $('social-modal').classList.add('hidden');

    if ($('social-tabs')) {
      $('social-tabs').querySelectorAll('.social-tab').forEach((btn) => {
        btn.onclick = () => openSocial(btn.dataset.socialTab);
      });
    }

    if ($('btn-copy-my-handle')) {
      $('btn-copy-my-handle').onclick = async () => {
        const h = window.Social.getAccount().handle;
        try {
          await navigator.clipboard.writeText(h);
          showToast(`آیدی @${h} کپی شد! برای دوستت بفرست.`);
        } catch {
          showToast(`آیدی تو: @${h}`);
        }
      };
    }

    if ($('form-add-friend')) {
      $('form-add-friend').onsubmit = (e) => {
        e.preventDefault();
        const raw = $('input-friend-handle').value.trim();
        const res = window.Social.addFriend({ handle: raw });
        if (!res.ok) {
          showToast(res.error, true);
          return;
        }
        $('input-friend-handle').value = '';
        showToast(`✅ @${res.friend.handle} به لیست دوستان اضافه شد!`);
        renderSocialHub();
      };
    }

    if ($('btn-save-account')) {
      $('btn-save-account').onclick = () => {
        const emailVal = $('acc-email') ? $('acc-email').value.trim() : '';
        if (emailVal) {
          window.Social.signInWithEmail({
            email: emailVal,
            displayName: $('acc-display-name').value.trim(),
            avatar: selectedAvatar,
            provider: emailVal.endsWith('@gmail.com') ? 'google' : 'email',
          });
        }
        const updated = window.Social.updateAccount({
          displayName: $('acc-display-name').value.trim(),
          handle: $('acc-handle').value.trim(),
          tgUsername: $('acc-tg-user').value.trim(),
        });
        $('input-name').value = updated.displayName;
        if ($('input-handle')) $('input-handle').value = updated.handle;
        syncMainProfile();
        renderSocialHub();
        showToast('✅ اطلاعات حساب ذخیره شد!');
      };
    }

    if ($('btn-logout-account')) {
      $('btn-logout-account').onclick = () => {
        window.SFX.click();
        window.Social.logout();
        $('social-modal').classList.add('hidden');
        $('input-name').value = '';
        showView('view-home');
        showToast('از حساب خارج شدی؛ می‌تونی با حساب جدید وارد بشی.');
      };
    }

    if ($('btn-accept-invite')) {
      $('btn-accept-invite').onclick = () => {
        if (!activeIncomingInvite) return;
        const code = activeIncomingInvite.roomCode;
        activeIncomingInvite = null;
        $('incoming-invite-modal').classList.add('hidden');
        const currentAcc = window.Social.getAccount();
        const name = $('input-name').value.trim() || currentAcc.displayName || 'بازیکن';
        showView('view-main');
        setBusy(true);
        showToast(`در حال ورود به اتاق ${code}...`);
        send({ type: 'join_room', name, avatar: selectedAvatar, code });
      };
    }

    if ($('btn-decline-invite')) {
      $('btn-decline-invite').onclick = () => {
        activeIncomingInvite = null;
        $('incoming-invite-modal').classList.add('hidden');
      };
    }
  }

  runLoadingScreen();
  initUI();
  initSocialUI();
})();
