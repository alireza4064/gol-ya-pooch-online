// Studio-Grade Persian + Indo-Persian Dynamic Audio Engine
// Features:
//  - Master Compressor + Theatrical Stage Reverb Bus
//  - Dynamic 3-Mode BGM:
//      1) 'menu'   -> Mehran Modiri "Shah-Gol" Traditional Persian 6/8 Show Theme (Tombak, Daf, Santur, Tar, Ney)
//      2) 'search' -> Suspenseful Matchmaking Pulse (Heartbeat Tombak + Tanpura shimmer + Avatar Spin Tick)
//      3) 'game'   -> Mysterious Indo-Persian Gameplay Groove (Tanpura Drone, Tabla Ge/Na, Sitar Meend, Bansuri/Ney)
//  - Broadcast-Grade Smooth Voice Auto-Ducking (smoothly lowers BGM when anyone talks, glides back up on silence!)
//  - Punchy Iconic Game SFX (Clash Royale / Brawl Stars / Hearthstone / Mario / Chess.com + Persian accents)
(function () {
  let ctx = null;
  let noiseBuf = null;
  let masterComp = null;
  let masterGain = null;
  let reverbIn = null;
  let bgmDuckBus = null;
  let enabled = true;

  // Dynamic BGM state
  let currentBgmMode = 'none'; // 'none' | 'menu' | 'search' | 'game'
  let activeBgmMode = 'none';
  let bgmLoopTimer = null;
  let activeModeBus = null;
  let bgmBarIndex = 0;

  // Smooth voice auto-ducking state
  let voiceDuckActive = false;
  let voiceDuckReleaseTimer = null;

  function ensureGraph() {
    if (!enabled) return null;
    if (!ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      ctx = new AudioCtx();

      masterComp = ctx.createDynamicsCompressor();
      masterComp.threshold.setValueAtTime(-14, ctx.currentTime);
      masterComp.knee.setValueAtTime(18, ctx.currentTime);
      masterComp.ratio.setValueAtTime(6, ctx.currentTime);
      masterComp.attack.setValueAtTime(0.004, ctx.currentTime);
      masterComp.release.setValueAtTime(0.16, ctx.currentTime);

      masterGain = ctx.createGain();
      masterGain.gain.setValueAtTime(0.95, ctx.currentTime);

      // Dedicated BGM ducking bus (smoothly ducks when voice chat is active!)
      bgmDuckBus = ctx.createGain();
      bgmDuckBus.gain.setValueAtTime(1.0, ctx.currentTime);
      bgmDuckBus.connect(masterComp);

      // Theatrical Stage Reverb Bus
      reverbIn = ctx.createGain();
      reverbIn.gain.setValueAtTime(0.28, ctx.currentTime);
      const d1 = ctx.createDelay(0.5);
      const d2 = ctx.createDelay(0.5);
      d1.delayTime.setValueAtTime(0.082, ctx.currentTime);
      d2.delayTime.setValueAtTime(0.148, ctx.currentTime);
      const fb1 = ctx.createGain();
      const fb2 = ctx.createGain();
      fb1.gain.setValueAtTime(0.32, ctx.currentTime);
      fb2.gain.setValueAtTime(0.28, ctx.currentTime);
      const rvFilter = ctx.createBiquadFilter();
      rvFilter.type = 'lowpass';
      rvFilter.frequency.setValueAtTime(2400, ctx.currentTime);

      reverbIn.connect(d1);
      reverbIn.connect(d2);
      d1.connect(rvFilter);
      d2.connect(rvFilter);
      rvFilter.connect(fb1);
      rvFilter.connect(fb2);
      fb1.connect(d2);
      fb2.connect(d1);
      rvFilter.connect(masterComp);

      masterComp.connect(masterGain);
      masterGain.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function getNoiseBuffer(c) {
    if (noiseBuf && noiseBuf.sampleRate === c.sampleRate) return noiseBuf;
    const len = c.sampleRate * 1.5;
    const buf = c.createBuffer(1, len, c.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    noiseBuf = buf;
    return buf;
  }

  function routeOut(node, dest, wet = 0.25) {
    const out = dest || masterComp;
    node.connect(out);
    if (reverbIn && wet > 0 && !dest) {
      const send = ctx.createGain();
      send.gain.setValueAtTime(wet, ctx.currentTime);
      node.connect(send);
      send.connect(reverbIn);
    }
  }

  function unlockAudio() {
    const c = ensureGraph();
    if (!c) return;
    if (c.state === 'suspended') {
      c.resume()
        .then(() => {
          if (currentBgmMode !== 'none' && activeBgmMode !== currentBgmMode) {
            startBgmLoop(currentBgmMode);
          }
        })
        .catch(() => {});
    } else if (currentBgmMode !== 'none' && activeBgmMode !== currentBgmMode) {
      startBgmLoop(currentBgmMode);
    }
  }
  document.addEventListener('pointerdown', unlockAudio, { passive: true });
  document.addEventListener('touchstart', unlockAudio, { passive: true });

  // ==================== PRIMITIVE SYNTHS ====================
  function tone(freq, dur = 0.14, type = 'triangle', gainVal = 0.18, delay = 0, endFreq = null, cutoff = 4600, wet = 0.22, dest = null) {
    const c = ensureGraph();
    if (!c) return;
    const now = c.currentTime + delay;
    const osc = c.createOscillator();
    const filter = c.createBiquadFilter();
    const gain = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(28, freq), now);
    if (endFreq && endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(28, endFreq), now + dur);
    }
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(cutoff, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(gainVal, now + Math.min(0.012, dur * 0.2));
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(filter);
    filter.connect(gain);
    routeOut(gain, dest, wet);
    osc.start(now);
    osc.stop(now + dur + 0.04);
  }

  function noise(dur = 0.08, gainVal = 0.14, delay = 0, freq = 1800, q = 1.2, filterType = 'bandpass', endFreq = null, wet = 0.18, dest = null) {
    const c = ensureGraph();
    if (!c) return;
    const now = c.currentTime + delay;
    const src = c.createBufferSource();
    src.buffer = getNoiseBuffer(c);
    const filter = c.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(freq, now);
    if (endFreq) filter.frequency.exponentialRampToValueAtTime(Math.max(80, endFreq), now + dur);
    filter.Q.setValueAtTime(q, now);
    const gain = c.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(gainVal, now + Math.min(0.01, dur * 0.22));
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    src.connect(filter);
    filter.connect(gain);
    routeOut(gain, dest, wet);
    src.start(now);
    src.stop(now + dur + 0.04);
  }

  function chord(freqs, dur = 0.4, type = 'triangle', gainEach = 0.1, delay = 0, cutoff = 3800, wet = 0.35, dest = null) {
    freqs.forEach((f) => tone(f, dur, type, gainEach, delay, null, cutoff, wet, dest));
  }

  // ==================== AUTHENTIC PERSIAN & INDIAN INSTRUMENTS ====================
  function tombakTom(delay = 0, vol = 0.36, dest = null) {
    tone(132, 0.24, 'sine', vol, delay, 64, 520, 0.18, dest);
    tone(215, 0.09, 'triangle', vol * 0.38, delay, 118, 900, 0.12, dest);
    noise(0.025, vol * 0.22, delay, 620, 1.4, 'bandpass', null, 0.08, dest);
  }

  function tombakBak(delay = 0, vol = 0.22, dest = null) {
    tone(420, 0.055, 'triangle', vol * 0.7, delay, 260, 2400, 0.16, dest);
    noise(0.042, vol * 0.85, delay, 1950, 2.2, 'bandpass', 1200, 0.2, dest);
  }

  function dafJingle(delay = 0, vol = 0.14, dur = 0.16, dest = null) {
    noise(dur, vol, delay, 6400, 1.8, 'highpass', 8200, 0.32, dest);
  }

  // Indian Tabla "Ge" (resonant bass Bayan with iconic upward palm pitch-bend!)
  function tablaGe(delay = 0, vol = 0.24, dest = null) {
    const c = ensureGraph();
    if (!c) return;
    const now = c.currentTime + delay;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(98, now);
    osc.frequency.exponentialRampToValueAtTime(142, now + 0.11);
    osc.frequency.exponentialRampToValueAtTime(86, now + 0.34);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(vol, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.36);
    osc.connect(gain);
    routeOut(gain, dest, 0.2);
    osc.start(now);
    osc.stop(now + 0.39);
  }

  // Indian Tabla "Na" / "Tin" (crisp tuned harmonic rim ring in D!)
  function tablaNa(delay = 0, vol = 0.15, freq = 293.66, dest = null) {
    tone(freq, 0.19, 'triangle', vol, delay, freq * 1.01, 2800, 0.24, dest);
    tone(freq * 1.5, 0.11, 'sine', vol * 0.55, delay, null, 3600, 0.2, dest);
    noise(0.022, vol * 0.6, delay, 2400, 2.8, 'bandpass', null, 0.1, dest);
  }

  // Indian Tanpura hypnotic shimmering drone string
  function tanpuraString(freq, dur = 2.6, delay = 0, vol = 0.065, dest = null) {
    const c = ensureGraph();
    if (!c) return;
    const now = c.currentTime + delay;
    const osc = c.createOscillator();
    const filter = c.createBiquadFilter();
    const gain = c.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, now);
    // Jawari resonant sweep gives Tanpura its hypnotic shimmering overtone bloom
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(freq * 2.2, now);
    filter.frequency.linearRampToValueAtTime(freq * 5.2, now + dur * 0.45);
    filter.frequency.linearRampToValueAtTime(freq * 2.0, now + dur);
    filter.Q.setValueAtTime(3.2, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(vol, now + 0.24);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    osc.connect(filter);
    filter.connect(gain);
    routeOut(gain, dest, 0.45);
    osc.start(now);
    osc.stop(now + dur + 0.05);
  }

  // Sitar plucked string with subtle authentic Indian "Meend" (glide) + sympathetic buzz
  function sitarPluck(freq, dur = 0.72, delay = 0, vol = 0.12, bendFrom = null, dest = null) {
    const c = ensureGraph();
    if (!c) return;
    const now = c.currentTime + delay;
    const osc = c.createOscillator();
    const filter = c.createBiquadFilter();
    const gain = c.createGain();
    osc.type = 'sawtooth';
    if (bendFrom) {
      osc.frequency.setValueAtTime(bendFrom, now);
      osc.frequency.exponentialRampToValueAtTime(freq, now + 0.12);
    } else {
      osc.frequency.setValueAtTime(freq, now);
    }
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(freq * 3.6, now);
    filter.frequency.exponentialRampToValueAtTime(freq * 1.9, now + dur);
    filter.Q.setValueAtTime(3.8, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(vol, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    osc.connect(filter);
    filter.connect(gain);
    routeOut(gain, dest, 0.42);
    osc.start(now);
    osc.stop(now + dur + 0.05);
    // Bright sympathetic string overtone
    tone(freq * 2, dur * 0.55, 'sine', vol * 0.34, delay + 0.01, null, 5200, 0.35, dest);
  }

  function santurNote(freq, dur = 0.48, delay = 0, vol = 0.16, dest = null) {
    tone(freq, dur, 'triangle', vol, delay, null, 5200, 0.45, dest);
    tone(freq * 1.0028, dur * 0.92, 'sine', vol * 0.65, delay + 0.004, null, 5600, 0.45, dest);
    tone(freq * 2, 0.09, 'sine', vol * 0.42, delay, null, 6800, 0.3, dest);
    tone(freq * 3, 0.045, 'sine', vol * 0.2, delay, null, 7600, 0.2, dest);
  }

  function santurTremolo(freq, count = 5, step = 0.058, delay = 0, vol = 0.13, dest = null) {
    for (let i = 0; i < count; i++) {
      const accent = i === 0 || i === count - 1 ? 1.12 : 0.85;
      santurNote(freq, 0.28, delay + i * step, vol * accent, dest);
    }
  }

  function tarPluck(freq, dur = 0.36, delay = 0, vol = 0.15, dest = null) {
    tone(freq, dur, 'sawtooth', vol * 0.72, delay, null, 1850, 0.34, dest);
    tone(freq * 2, dur * 0.35, 'triangle', vol * 0.35, delay, null, 3200, 0.25, dest);
    noise(0.018, vol * 0.45, delay, 2800, 2.4, 'bandpass', null, 0.12, dest);
  }

  function neyPad(freq, dur = 2.0, delay = 0, vol = 0.09, dest = null) {
    const c = ensureGraph();
    if (!c) return;
    const now = c.currentTime + delay;
    const osc = c.createOscillator();
    const lfo = c.createOscillator();
    const lfoGain = c.createGain();
    const filter = c.createBiquadFilter();
    const gain = c.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, now);
    lfo.frequency.setValueAtTime(5.4, now);
    lfoGain.gain.setValueAtTime(freq * 0.012, now);
    lfo.connect(lfoGain);
    lfoGain.connect(osc.frequency);

    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(freq * 2.1, now);
    filter.Q.setValueAtTime(2.4, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(vol, now + 0.28);
    gain.gain.setValueAtTime(vol * 0.9, now + Math.max(0.32, dur - 0.35));
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    osc.connect(filter);
    filter.connect(gain);
    routeOut(gain, dest, 0.52);

    osc.start(now);
    lfo.start(now);
    osc.stop(now + dur + 0.05);
    lfo.stop(now + dur + 0.05);
  }

  // ==================== 1. MENU / LOADING: MEHRAN MODIRI "SHAH-GOL" PERSIAN 6/8 THEME ====================
  function scheduleMenuBar(dest) {
    const s = 0.275;
    neyPad(146.83, s * 12.2, 0, 0.075, dest);
    neyPad(220.0, s * 6.0, s * 6, 0.055, dest);

    [0, 6].forEach((bar) => {
      tombakTom((bar + 0) * s, 0.3, dest);
      dafJingle((bar + 0) * s, 0.1, 0.16, dest);
      tombakBak((bar + 1.5) * s, 0.16, dest);
      tombakBak((bar + 2) * s, 0.19, dest);
      tombakTom((bar + 3) * s, 0.26, dest);
      dafJingle((bar + 3) * s, 0.12, 0.18, dest);
      tombakBak((bar + 4) * s, 0.17, dest);
      tombakBak((bar + 5) * s, 0.2, dest);
      tombakBak((bar + 5.5) * s, 0.14, dest);
    });

    santurNote(293.66, 0.55, 0 * s, 0.14, dest);
    tarPluck(293.66, 0.4, 0 * s, 0.1, dest);
    santurNote(369.99, 0.45, 1 * s, 0.13, dest);
    santurNote(392.0, 0.48, 2 * s, 0.15, dest);
    santurTremolo(440.0, 4, 0.062, 3 * s, 0.12, dest);
    santurNote(466.16, 0.4, 4.5 * s, 0.14, dest);
    tarPluck(440.0, 0.38, 5 * s, 0.12, dest);

    santurNote(587.33, 0.52, 6 * s, 0.15, dest);
    tarPluck(440.0, 0.42, 6 * s, 0.1, dest);
    santurNote(554.37, 0.42, 7 * s, 0.14, dest);
    santurNote(466.16, 0.42, 8 * s, 0.14, dest);
    santurTremolo(440.0, 4, 0.062, 9 * s, 0.12, dest);
    santurNote(369.99, 0.42, 10.5 * s, 0.13, dest);
    santurNote(311.13, 0.45, 11 * s, 0.14, dest);
    tarPluck(293.66, 0.55, 11.5 * s, 0.12, dest);
  }

  // ==================== 2. SEARCH / WAITING ROOM: SUSPENSEFUL MATCHMAKING AMBIENCE ====================
  function scheduleSearchBar(dest) {
    // 3.2s hypnotic suspense loop: soft heartbeat Tombak + Tanpura shimmer + mysterious echoing Santur
    tanpuraString(146.83, 3.1, 0, 0.055, dest);
    tanpuraString(220.0, 2.8, 0.4, 0.045, dest);

    // Subtle double-heartbeat pulse
    tombakTom(0.0, 0.17, dest);
    tombakTom(0.28, 0.11, dest);
    tombakBak(0.8, 0.08, dest);
    tombakTom(1.6, 0.17, dest);
    tombakTom(1.88, 0.11, dest);
    dafJingle(2.4, 0.055, 0.18, dest);

    // Alternating sparse mystery plucks
    if (bgmBarIndex % 2 === 0) {
      sitarPluck(440.0, 0.85, 0.35, 0.08, 392.0, dest);
      santurNote(466.16, 0.65, 1.2, 0.075, dest);
      santurNote(369.99, 0.75, 2.15, 0.075, dest);
    } else {
      sitarPluck(587.33, 0.85, 0.4, 0.075, 554.37, dest);
      santurNote(440.0, 0.7, 1.35, 0.075, dest);
      tarPluck(311.13, 0.6, 2.25, 0.075, dest);
    }
    bgmBarIndex++;
  }

  // ==================== 3. IN-GAME: MYSTERIOUS INDO-PERSIAN (BHAIRAV / HOMAYOUN) GROOVE ====================
  function scheduleGameBar(dest) {
    // 3.6s hypnotic Indo-Persian bluffing & mystery atmosphere (low-profile so SFX & Voice shine!)
    const s = 0.45; // 8 beats per 3.6s cycle

    // Hypnotic Tanpura 4-string drone (D2 + A2 + D3)
    tanpuraString(146.83, 3.5, 0.0, 0.052, dest);
    tanpuraString(220.0, 3.0, 0.45, 0.042, dest);
    tanpuraString(293.66, 2.4, 1.35, 0.032, dest);

    // Subtle Indian Tabla (Ge + Na) fused with Persian Tombak pulse
    tablaGe(0 * s, 0.19, dest);
    tablaNa(1 * s, 0.1, 293.66, dest);
    tombakBak(1.5 * s, 0.07, dest);
    tablaGe(2 * s, 0.15, dest);
    tablaNa(3 * s, 0.11, 293.66, dest);
    dafJingle(3.5 * s, 0.05, 0.14, dest);

    tablaGe(4 * s, 0.18, dest);
    tombakBak(4.5 * s, 0.07, dest);
    tablaNa(5 * s, 0.1, 293.66, dest);
    tablaGe(6 * s, 0.16, dest);
    tablaNa(7 * s, 0.09, 311.13, dest);
    tombakBak(7.5 * s, 0.08, dest);

    // 4-bar rotating mysterious Sitar / Tar / Bansuri phrases (Bhairav / Homayoun: D Eb F# G A Bb C# D)
    const phrase = bgmBarIndex % 4;
    if (phrase === 0) {
      sitarPluck(293.66, 0.8, 0.2 * s, 0.085, null, dest);
      sitarPluck(369.99, 0.75, 2.0 * s, 0.09, 311.13, dest); // Eb -> F# exotic Indian/Persian meend!
      tarPluck(392.0, 0.5, 4.0 * s, 0.075, dest);
      sitarPluck(440.0, 0.9, 5.5 * s, 0.09, 392.0, dest);
    } else if (phrase === 1) {
      neyPad(440.0, 1.8, 0.3 * s, 0.048, dest); // Floating Bansuri/Ney whisper
      sitarPluck(466.16, 0.8, 1.5 * s, 0.085, 440.0, dest);
      tarPluck(369.99, 0.55, 3.8 * s, 0.075, dest);
      sitarPluck(311.13, 0.85, 5.2 * s, 0.085, 369.99, dest);
      santurNote(293.66, 0.7, 6.8 * s, 0.07, dest);
    } else if (phrase === 2) {
      sitarPluck(587.33, 0.85, 0.5 * s, 0.085, 554.37, dest);
      santurNote(466.16, 0.55, 2.2 * s, 0.072, dest);
      santurNote(440.0, 0.65, 3.4 * s, 0.072, dest);
      sitarPluck(369.99, 0.9, 5.0 * s, 0.085, 440.0, dest);
    } else {
      neyPad(311.13, 1.6, 0.2 * s, 0.045, dest);
      tarPluck(311.13, 0.5, 2.0 * s, 0.075, dest);
      sitarPluck(293.66, 0.95, 4.0 * s, 0.09, 311.13, dest);
      santurTremolo(293.66, 3, 0.08, 6.2 * s, 0.065, dest);
    }
    bgmBarIndex++;
  }

  // ==================== DYNAMIC BGM CONTROLLER + SMOOTH CROSSFADE ====================
  function stopActiveBgm(fadeSec = 0.75) {
    activeBgmMode = 'none';
    if (bgmLoopTimer) {
      clearInterval(bgmLoopTimer);
      bgmLoopTimer = null;
    }
    if (activeModeBus && ctx) {
      const bus = activeModeBus;
      activeModeBus = null;
      const now = ctx.currentTime;
      try {
        bus.gain.cancelScheduledValues(now);
        bus.gain.setValueAtTime(Math.max(0.001, bus.gain.value), now);
        bus.gain.exponentialRampToValueAtTime(0.0001, now + fadeSec);
        setTimeout(() => {
          try { bus.disconnect(); } catch {}
        }, Math.round((fadeSec + 0.15) * 1000));
      } catch {}
    }
  }

  function startBgmLoop(mode) {
    const c = ensureGraph();
    if (!c || !enabled || mode === 'none') return;
    if (activeBgmMode === mode && activeModeBus) return;

    stopActiveBgm(0.55);
    activeBgmMode = mode;
    bgmBarIndex = 0;

    const bus = c.createGain();
    const targetGain = mode === 'menu' ? 0.85 : mode === 'search' ? 0.78 : 0.68;
    bus.gain.setValueAtTime(0.001, c.currentTime);
    bus.gain.linearRampToValueAtTime(targetGain, c.currentTime + 0.55);
    bus.connect(bgmDuckBus);
    activeModeBus = bus;

    if (mode === 'menu') {
      scheduleMenuBar(bus);
      bgmLoopTimer = setInterval(() => {
        if (activeBgmMode !== 'menu' || !enabled || !activeModeBus) return;
        scheduleMenuBar(activeModeBus);
      }, 3300);
    } else if (mode === 'search') {
      scheduleSearchBar(bus);
      bgmLoopTimer = setInterval(() => {
        if (activeBgmMode !== 'search' || !enabled || !activeModeBus) return;
        scheduleSearchBar(activeModeBus);
      }, 3200);
    } else if (mode === 'game') {
      scheduleGameBar(bus);
      bgmLoopTimer = setInterval(() => {
        if (activeBgmMode !== 'game' || !enabled || !activeModeBus) return;
        scheduleGameBar(activeModeBus);
      }, 3600);
    }
  }

  function applyVoiceDuck(duck) {
    if (!ctx || !bgmDuckBus) return;
    const now = ctx.currentTime;
    try {
      bgmDuckBus.gain.cancelScheduledValues(now);
      bgmDuckBus.gain.setValueAtTime(Math.max(0.01, bgmDuckBus.gain.value), now);
      if (duck) {
        // Ultra-smooth 0.35s dip down to 16% volume so voices are crystal clear!
        bgmDuckBus.gain.linearRampToValueAtTime(0.16, now + 0.35);
      } else {
        // Ultra-smooth 1.15s glide back up to 100% after silence!
        bgmDuckBus.gain.linearRampToValueAtTime(1.0, now + 1.15);
      }
    } catch {}
  }

  // ==================== PUBLIC SFX API ====================
  window.SFX = {
    setEnabled(val) {
      enabled = !!val;
      if (!enabled) {
        stopActiveBgm(0.2);
      } else if (currentBgmMode !== 'none') {
        startBgmLoop(currentBgmMode);
      }
    },
    isEnabled() {
      return enabled;
    },

    // Unified BGM mode switcher: 'menu' | 'search' | 'game' | 'none'
    setBgmMode(mode, fadeSec = 0.75) {
      currentBgmMode = mode || 'none';
      if (!enabled || currentBgmMode === 'none') {
        stopActiveBgm(fadeSec);
        return;
      }
      const c = ensureGraph();
      if (c && c.state === 'running') {
        startBgmLoop(currentBgmMode);
      }
    },

    // Backwards-compatible aliases
    startLoadingTheme() {
      this.setBgmMode('menu');
    },
    stopLoadingTheme(fadeSec = 0.8) {
      this.setBgmMode('none', fadeSec);
    },

    // Smooth broadcast-grade voice auto-ducking!
    setVoiceDucking(isTalking) {
      if (isTalking) {
        if (voiceDuckReleaseTimer) {
          clearTimeout(voiceDuckReleaseTimer);
          voiceDuckReleaseTimer = null;
        }
        if (!voiceDuckActive) {
          voiceDuckActive = true;
          applyVoiceDuck(true);
        }
      } else if (voiceDuckActive && !voiceDuckReleaseTimer) {
        // Wait 950ms of silence before smoothly bringing music back up (avoids pumping between words!)
        voiceDuckReleaseTimer = setTimeout(() => {
          voiceDuckReleaseTimer = null;
          voiceDuckActive = false;
          applyVoiceDuck(false);
        }, 950);
      }
    },

    // Subtle, pleasant low-volume tick as opponent avatars spin past during matchmaking!
    avatarSpinTick(idx = 0) {
      const pitches = [660, 740, 820, 700, 780];
      const f = pitches[idx % pitches.length];
      tone(f, 0.032, 'sine', 0.048, 0, f * 0.78, 2200, 0.08);
      noise(0.018, 0.025, 0, 2200, 2.4, 'bandpass', null, 0.05);
    },

    // Satisfying lock-in chime when opponent avatar stops spinning & locks!
    opponentLocked() {
      tombakTom(0, 0.3);
      santurNote(587.33, 0.32, 0.02, 0.14);
      santurNote(880.0, 0.42, 0.09, 0.16);
    },

    // Dramatic "SHAH-GOL!" round entrance stinger
    shahGol() {
      tombakTom(0, 0.42);
      tombakBak(0.08, 0.22);
      tombakBak(0.15, 0.24);
      tombakTom(0.22, 0.45);
      dafJingle(0.22, 0.18, 0.28);
      santurNote(293.66, 0.4, 0.05, 0.16);
      santurNote(369.99, 0.4, 0.13, 0.17);
      santurNote(440.0, 0.45, 0.21, 0.18);
      santurTremolo(587.33, 6, 0.052, 0.3, 0.15);
      neyPad(293.66, 0.95, 0.22, 0.11);
    },

    click() {
      tone(620, 0.055, 'triangle', 0.17, 0, 310, 3600, 0.15);
      noise(0.026, 0.09, 0, 2600, 2.2, 'bandpass', null, 0.12);
    },

    back() {
      tone(440, 0.08, 'triangle', 0.15, 0, 220, 2400, 0.16);
      noise(0.025, 0.06, 0, 1400, 1.6, 'bandpass', null, 0.1);
    },

    handSelect() {
      tombakTom(0, 0.26);
      tone(580, 0.065, 'triangle', 0.14, 0.01, 780, 3800, 0.18);
      noise(0.035, 0.08, 0, 1400, 1.5, 'bandpass', null, 0.12);
    },

    hideConfirm() {
      tombakTom(0, 0.34);
      dafJingle(0.02, 0.12, 0.16);
      santurNote(440.0, 0.3, 0.04, 0.16);
      santurNote(554.37, 0.32, 0.11, 0.16);
      santurNote(659.25, 0.45, 0.18, 0.18);
    },

    matchFound() {
      tombakTom(0, 0.4);
      tombakBak(0.11, 0.22);
      tombakTom(0.22, 0.44);
      dafJingle(0.22, 0.18, 0.3);
      tone(196, 0.34, 'sawtooth', 0.12, 0, 220, 1400, 0.3);
      santurNote(440.0, 0.36, 0.12, 0.16);
      santurNote(554.37, 0.36, 0.22, 0.17);
      chord([440.0, 554.37, 659.25, 880.0], 0.58, 'triangle', 0.11, 0.32, 4600, 0.45);
    },

    bugJump() {
      tone(250, 0.2, 'sine', 0.22, 0, 820, 4200, 0.22);
      tone(380, 0.15, 'triangle', 0.13, 0.03, 1080, 4800, 0.22);
      noise(0.06, 0.07, 0.02, 3400, 2.2, 'bandpass', 5600, 0.18);
    },

    cardDeal() {
      [0, 0.11, 0.22].forEach((d, i) => {
        noise(0.09, 0.18, d, 1700 + i * 320, 1.5, 'bandpass', 3800, 0.2);
        santurNote(440 + i * 110, 0.24, d + 0.02, 0.11);
      });
    },

    card() {
      tombakTom(0, 0.3);
      noise(0.1, 0.18, 0, 1900, 1.2, 'bandpass', 3800, 0.24);
      santurNote(587.33, 0.32, 0.04, 0.16);
      santurNote(880.0, 0.44, 0.11, 0.17);
    },

    cardCut() {
      noise(0.16, 0.28, 0, 4800, 1.4, 'highpass', 1100, 0.28);
      tone(980, 0.12, 'sawtooth', 0.15, 0, 190, 3800, 0.24);
      tone(120, 0.26, 'sine', 0.36, 0.07, 46, 600, 0.2);
      tombakTom(0.08, 0.38);
    },

    cardDizzy() {
      tone(320, 0.16, 'sine', 0.18, 0, 880, 3800, 0.28);
      tone(880, 0.16, 'sine', 0.18, 0.14, 280, 3800, 0.28);
      tone(280, 0.2, 'sine', 0.17, 0.28, 960, 4200, 0.3);
      noise(0.36, 0.12, 0.04, 1300, 2.0, 'bandpass', 3200, 0.24);
    },

    cardTime() {
      santurNote(1046.5, 0.3, 0, 0.16);
      santurNote(1318.5, 0.36, 0.08, 0.16);
      tombakBak(0.18, 0.18);
      tombakBak(0.26, 0.22);
      tombakBak(0.34, 0.24);
    },

    cardShield() {
      tone(290, 0.28, 'sawtooth', 0.14, 0, 260, 2400, 0.3);
      tone(580, 0.32, 'triangle', 0.17, 0.02, null, 4200, 0.35);
      chord([783.99, 1046.5, 1318.5], 0.42, 'sine', 0.1, 0.08, 5200, 0.42);
      noise(0.08, 0.16, 0, 4200, 2.4, 'bandpass', null, 0.28);
    },

    cardSwap() {
      noise(0.12, 0.16, 0, 2400, 1.4, 'bandpass', 850, 0.2);
      tarPluck(440, 0.24, 0.02, 0.16);
      tone(440, 0.14, 'sine', 0.14, 0.02, 740, 3400, 0.24);
      tarPluck(587.33, 0.28, 0.14, 0.16);
    },

    defuse() {
      noise(0.18, 0.22, 0, 3200, 1.5, 'bandpass', 500, 0.28);
      tone(920, 0.13, 'sawtooth', 0.15, 0, 320, 2800, 0.26);
      tone(520, 0.18, 'sawtooth', 0.15, 0.09, 160, 2200, 0.26);
      tombakTom(0.18, 0.34);
    },

    pooch() {
      tombakBak(0, 0.2);
      tone(380, 0.08, 'sine', 0.2, 0, 660, 3800, 0.2);
      santurNote(783.99, 0.28, 0.05, 0.16);
      santurNote(1046.5, 0.32, 0.12, 0.15);
    },

    golWin() {
      tombakTom(0, 0.36);
      dafJingle(0.02, 0.16, 0.24);
      santurNote(523.25, 0.3, 0.02, 0.16);
      santurNote(659.25, 0.3, 0.1, 0.17);
      santurNote(783.99, 0.36, 0.18, 0.18);
      chord([523.25, 659.25, 783.99, 1046.5], 0.52, 'triangle', 0.12, 0.26, 4800, 0.45);
      dafJingle(0.26, 0.18, 0.32);
    },

    takzarb() {
      tone(110, 0.32, 'sine', 0.34, 0, 52, 500, 0.2);
      tombakTom(0, 0.44);
      tombakBak(0.08, 0.24);
      tombakTom(0.16, 0.44);
      dafJingle(0.16, 0.22, 0.38);
      const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
      notes.forEach((n, idx) => {
        santurNote(n, 0.38, idx * 0.06, 0.16);
        tone(n, 0.2, 'sawtooth', 0.08, idx * 0.06, null, 3400, 0.3);
      });
      chord([523.25, 783.99, 1046.5, 1567.98], 0.72, 'triangle', 0.12, 0.32, 5200, 0.5);
      noise(0.42, 0.14, 0.32, 5200, 1.0, 'highpass', null, 0.35);
    },

    lose() {
      tombakTom(0, 0.28);
      tone(349.23, 0.2, 'sawtooth', 0.11, 0, 325, 1450, 0.28);
      tone(311.13, 0.2, 'sawtooth', 0.11, 0.18, 290, 1350, 0.28);
      tone(277.18, 0.44, 'sawtooth', 0.12, 0.36, 232, 1150, 0.32);
      tone(146.83, 0.44, 'triangle', 0.16, 0.36, 118, 850, 0.25);
    },

    matchWin() {
      tombakTom(0, 0.42);
      dafJingle(0, 0.18, 0.24);
      tombakBak(0.16, 0.24);
      tombakBak(0.32, 0.24);
      tombakTom(0.48, 0.45);
      dafJingle(0.48, 0.22, 0.36);
      tombakTom(0.72, 0.48);
      dafJingle(0.72, 0.24, 0.48);

      const melody = [
        { f: 523.25, d: 0.22, t: 0.0 },
        { f: 659.25, d: 0.22, t: 0.12 },
        { f: 783.99, d: 0.22, t: 0.24 },
        { f: 1046.5, d: 0.32, t: 0.36 },
        { f: 880.0, d: 0.22, t: 0.56 },
        { f: 1046.5, d: 0.72, t: 0.70 },
      ];
      melody.forEach((m) => {
        santurNote(m.f, m.d + 0.25, m.t, 0.16);
        tone(m.f, m.d, 'triangle', 0.15, m.t, null, 4600, 0.38);
        tone(m.f * 0.5, m.d, 'sawtooth', 0.08, m.t, null, 1800, 0.3);
      });
      santurTremolo(1046.5, 6, 0.055, 0.72, 0.14);
      chord([523.25, 659.25, 783.99, 1046.5, 1318.5], 0.9, 'triangle', 0.11, 0.70, 5200, 0.52);
      noise(0.65, 0.14, 0.70, 3200, 0.8, 'bandpass', 5600, 0.4);
    },

    matchLose() {
      tombakTom(0, 0.38);
      neyPad(311.13, 0.55, 0.04, 0.11);
      neyPad(293.66, 0.95, 0.52, 0.11);
      tarPluck(369.99, 0.36, 0.0, 0.15);
      tarPluck(311.13, 0.36, 0.24, 0.15);
      tarPluck(293.66, 0.52, 0.48, 0.16);
      chord([146.83, 174.61, 220.0, 293.66], 0.9, 'sawtooth', 0.08, 0.64, 1150, 0.45);
      tone(110.0, 0.9, 'sine', 0.24, 0.64, 82, 650, 0.3);
    },

    tick(urgent = false) {
      tombakBak(0, urgent ? 0.2 : 0.13);
      tone(urgent ? 1080 : 840, 0.04, 'triangle', urgent ? 0.13 : 0.08, 0, 540, 3200, 0.14);
      if (urgent) {
        tone(1320, 0.045, 'triangle', 0.12, 0.09, 760, 3600, 0.16);
      }
    },

    yourTurn() {
      santurNote(587.33, 0.28, 0, 0.16);
      santurNote(880.0, 0.38, 0.09, 0.18);
      tone(1174.66, 0.2, 'sine', 0.1, 0.13, null, 4800, 0.3);
    },

    bluff() {
      tone(360, 0.065, 'sine', 0.14, 0, 540, 2800, 0.18);
      tone(540, 0.075, 'sine', 0.14, 0.065, 340, 2800, 0.18);
      dafJingle(0.02, 0.08, 0.09);
    },

    error() {
      tone(220, 0.12, 'sawtooth', 0.12, 0, 175, 1300, 0.2);
      tone(165, 0.2, 'sawtooth', 0.13, 0.11, 125, 1050, 0.22);
    },

    chatMsg() {
      tone(660, 0.065, 'sine', 0.13, 0, 920, 3600, 0.18);
    },

    reaction() {
      tone(520, 0.065, 'sine', 0.15, 0, 980, 4200, 0.22);
      santurNote(1046.5, 0.22, 0.05, 0.12);
    },
  };
})();
