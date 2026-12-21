// Studio-Grade Persian + Iconic Game Web Audio Engine
// Features: Master Compressor + Theatrical Stage Reverb Bus, Authentic Persian Instruments
// (Tombak, Daf, Santur, Tar, Ney — Mehran Modiri "Shah-Gol" show vibe!) + Clash Royale / Brawl Stars / Hearthstone / Mario punchy SFX!
(function () {
  let ctx = null;
  let noiseBuf = null;
  let masterComp = null;
  let masterGain = null;
  let reverbIn = null;
  let enabled = true;

  // Loading theme state
  let loadingLoopTimer = null;
  let loadingBus = null;
  let loadingWanted = false;
  let loadingPlaying = false;

  function ensureGraph() {
    if (!enabled) return null;
    if (!ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      ctx = new AudioCtx();

      // Master compressor for loud, punchy, studio-polished sound on mobile speakers
      masterComp = ctx.createDynamicsCompressor();
      masterComp.threshold.setValueAtTime(-14, ctx.currentTime);
      masterComp.knee.setValueAtTime(18, ctx.currentTime);
      masterComp.ratio.setValueAtTime(6, ctx.currentTime);
      masterComp.attack.setValueAtTime(0.004, ctx.currentTime);
      masterComp.release.setValueAtTime(0.16, ctx.currentTime);

      masterGain = ctx.createGain();
      masterGain.gain.setValueAtTime(0.95, ctx.currentTime);

      // Lightweight theatrical stage slapback/room reverb bus (2 feedback delays + warm LP filter)
      reverbIn = ctx.createGain();
      reverbIn.gain.setValueAtTime(0.28, ctx.currentTime);
      const d1 = ctx.createDelay(0.5);
      const d2 = ctx.createDelay(0.5);
      d1.delayTime.setValueAtTime(0.078, ctx.currentTime);
      d2.delayTime.setValueAtTime(0.142, ctx.currentTime);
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
    if (reverbIn && wet > 0) {
      const send = ctx.createGain();
      send.gain.setValueAtTime(wet, ctx.currentTime);
      node.connect(send);
      send.connect(reverbIn);
    }
  }

  // Unlock AudioContext on first user gesture & start pending loading theme if still on splash
  function unlockAudio() {
    const c = ensureGraph();
    if (!c) return;
    if (c.state === 'suspended') {
      c.resume()
        .then(() => {
          if (loadingWanted && !loadingPlaying) beginLoadingLoop();
        })
        .catch(() => {});
    } else if (loadingWanted && !loadingPlaying) {
      beginLoadingLoop();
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

  // ==================== AUTHENTIC PERSIAN INSTRUMENTS ====================
  // Tombak "Tom" (deep goblet-drum bass hit)
  function tombakTom(delay = 0, vol = 0.36, dest = null) {
    tone(132, 0.24, 'sine', vol, delay, 64, 520, 0.18, dest);
    tone(215, 0.09, 'triangle', vol * 0.38, delay, 118, 900, 0.12, dest);
    noise(0.025, vol * 0.22, delay, 620, 1.4, 'bandpass', null, 0.08, dest);
  }

  // Tombak "Bak" (crisp finger rim snap)
  function tombakBak(delay = 0, vol = 0.22, dest = null) {
    tone(420, 0.055, 'triangle', vol * 0.7, delay, 260, 2400, 0.16, dest);
    noise(0.042, vol * 0.85, delay, 1950, 2.2, 'bandpass', 1200, 0.2, dest);
  }

  // Daf metallic chain-ring shimmer
  function dafJingle(delay = 0, vol = 0.14, dur = 0.16, dest = null) {
    noise(dur, vol, delay, 6400, 1.8, 'highpass', 8200, 0.32, dest);
  }

  // Santur hammered-dulcimer double-string metallic pluck
  function santurNote(freq, dur = 0.48, delay = 0, vol = 0.16, dest = null) {
    const c = ensureGraph();
    if (!c) return;
    // Slightly detuned pair of strings for real Santur chorus shimmer
    tone(freq, dur, 'triangle', vol, delay, null, 5200, 0.45, dest);
    tone(freq * 1.0028, dur * 0.92, 'sine', vol * 0.65, delay + 0.004, null, 5600, 0.45, dest);
    // Bright wooden hammer metallic attack ping (2x & 3x harmonic)
    tone(freq * 2, 0.09, 'sine', vol * 0.42, delay, null, 6800, 0.3, dest);
    tone(freq * 3, 0.045, 'sine', vol * 0.2, delay, null, 7600, 0.2, dest);
  }

  // Classic Iranian "Riz-e Santur" (rapid alternating hammer tremolo)
  function santurTremolo(freq, count = 5, step = 0.058, delay = 0, vol = 0.13, dest = null) {
    for (let i = 0; i < count; i++) {
      const accent = i === 0 || i === count - 1 ? 1.12 : 0.85;
      santurNote(freq, 0.28, delay + i * step, vol * accent, dest);
    }
  }

  // Persian Tar / Setar mezrab pluck (warm nasal-woody resonance)
  function tarPluck(freq, dur = 0.36, delay = 0, vol = 0.15, dest = null) {
    tone(freq, dur, 'sawtooth', vol * 0.72, delay, null, 1850, 0.34, dest);
    tone(freq * 2, dur * 0.35, 'triangle', vol * 0.35, delay, null, 3200, 0.25, dest);
    noise(0.018, vol * 0.45, delay, 2800, 2.4, 'bandpass', null, 0.12, dest);
  }

  // Breathy Persian Ney / Kamancheh drone pad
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

  // ==================== PERSIAN "SHAH-GOL" (MEHRAN MODIRI SHOW STYLE) LOADING THEME ====================
  // Dastgah-e Homayoun / Esfahan dramatic theatrical 6/8 motif in D:
  // D4=293.66, Eb4=311.13, F#4=369.99, G4=392.00, A4=440.00, Bb4=466.16, C#5=554.37, D5=587.33
  function schedulePersianBar(dest) {
    // 12 eighth-note steps (two 6/8 bars = ~3.6 seconds per cycle, step = 0.28s)
    const s = 0.275;

    // Warm Ney/Kamancheh theatrical stage drone (D3 & A3)
    neyPad(146.83, s * 12.2, 0, 0.085, dest);
    neyPad(220.0, s * 6.0, s * 6, 0.06, dest);

    // Driving 6/8 Tombak + Daf Shah-Gol rhythm (two 6/8 bars)
    [0, 6].forEach((bar) => {
      tombakTom((bar + 0) * s, 0.34, dest);
      dafJingle((bar + 0) * s, 0.11, 0.16, dest);
      tombakBak((bar + 1.5) * s, 0.18, dest);
      tombakBak((bar + 2) * s, 0.21, dest);
      tombakTom((bar + 3) * s, 0.29, dest);
      dafJingle((bar + 3) * s, 0.13, 0.18, dest);
      tombakBak((bar + 4) * s, 0.19, dest);
      tombakBak((bar + 5) * s, 0.22, dest);
      tombakBak((bar + 5.5) * s, 0.15, dest);
    });

    // Dramatic Santur + Tar Shah-Gol theatrical melody (Dastgah-e Homayoun)
    // Bar 1: Mysterious ascending call
    santurNote(293.66, 0.55, 0 * s, 0.15, dest); // D4
    tarPluck(293.66, 0.4, 0 * s, 0.11, dest);
    santurNote(369.99, 0.45, 1 * s, 0.14, dest); // F#4
    santurNote(392.0, 0.48, 2 * s, 0.16, dest);  // G4
    santurTremolo(440.0, 4, 0.062, 3 * s, 0.13, dest); // A4 Riz!
    santurNote(466.16, 0.4, 4.5 * s, 0.15, dest); // Bb4
    tarPluck(440.0, 0.38, 5 * s, 0.13, dest); // A4

    // Bar 2: Theatrical climax + resolving Persian cadence
    santurNote(587.33, 0.52, 6 * s, 0.16, dest); // D5
    tarPluck(440.0, 0.42, 6 * s, 0.11, dest);
    santurNote(554.37, 0.42, 7 * s, 0.15, dest); // C#5
    santurNote(466.16, 0.42, 8 * s, 0.15, dest); // Bb4
    santurTremolo(440.0, 4, 0.062, 9 * s, 0.13, dest); // A4 Riz!
    santurNote(369.99, 0.42, 10.5 * s, 0.14, dest); // F#4
    santurNote(311.13, 0.45, 11 * s, 0.15, dest); // Eb4 (Homayoun tension!)
    tarPluck(293.66, 0.55, 11.5 * s, 0.13, dest); // D4 resolve
  }

  function beginLoadingLoop() {
    const c = ensureGraph();
    if (!c || !enabled || loadingPlaying) return;
    loadingPlaying = true;
    loadingBus = c.createGain();
    loadingBus.gain.setValueAtTime(0.001, c.currentTime);
    loadingBus.gain.linearRampToValueAtTime(0.88, c.currentTime + 0.35);
    loadingBus.connect(masterComp);

    schedulePersianBar(loadingBus);
    if (loadingLoopTimer) clearInterval(loadingLoopTimer);
    loadingLoopTimer = setInterval(() => {
      if (!loadingWanted || !enabled || !loadingBus) {
        stopLoadingTheme(0.4);
        return;
      }
      schedulePersianBar(loadingBus);
    }, 3300);
  }

  function stopLoadingTheme(fadeSec = 0.85) {
    loadingWanted = false;
    loadingPlaying = false;
    if (loadingLoopTimer) {
      clearInterval(loadingLoopTimer);
      loadingLoopTimer = null;
    }
    if (loadingBus && ctx) {
      const bus = loadingBus;
      loadingBus = null;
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

  // ==================== PUBLIC SFX API ====================
  window.SFX = {
    setEnabled(val) {
      enabled = !!val;
      if (!enabled) stopLoadingTheme(0.2);
    },
    isEnabled() {
      return enabled;
    },

    // Start Mehran Modiri "Shah-Gol" traditional Persian loading music!
    startLoadingTheme() {
      if (!enabled) return;
      loadingWanted = true;
      const c = ensureGraph();
      if (c && c.state === 'running') {
        beginLoadingLoop();
      }
    },

    stopLoadingTheme(fadeSec = 0.9) {
      stopLoadingTheme(fadeSec);
    },

    // Dramatic "SHAH-GOL!" round entrance stinger (Tombak roll + Santur flourish + theatrical hit!)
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

    // Punchy Clash Royale wooden-pop button click
    click() {
      tone(620, 0.055, 'triangle', 0.17, 0, 310, 3600, 0.15);
      noise(0.026, 0.09, 0, 2600, 2.2, 'bandpass', null, 0.12);
    },

    // Soft downward woody pop for back / cancel
    back() {
      tone(440, 0.08, 'triangle', 0.15, 0, 220, 2400, 0.16);
      noise(0.025, 0.06, 0, 1400, 1.6, 'bandpass', null, 0.1);
    },

    // Deep leather + Tombak tap when selecting a hand
    handSelect() {
      tombakTom(0, 0.26);
      tone(580, 0.065, 'triangle', 0.14, 0.01, 780, 3800, 0.18);
      noise(0.035, 0.08, 0, 1400, 1.5, 'bandpass', null, 0.12);
    },

    // Theatrical secret Gol lock-in (Tombak + Santur 3-note mystery chime!)
    hideConfirm() {
      tombakTom(0, 0.34);
      dafJingle(0.02, 0.12, 0.16);
      santurNote(440.0, 0.3, 0.04, 0.16);
      santurNote(554.37, 0.32, 0.11, 0.16);
      santurNote(659.25, 0.45, 0.18, 0.18);
    },

    // EPIC Supercell + Persian "Match Found!" war-horn & Santur stinger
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

    // Mario springy comic boing for jumping grasshopper!
    bugJump() {
      tone(250, 0.2, 'sine', 0.22, 0, 820, 4200, 0.22);
      tone(380, 0.15, 'triangle', 0.13, 0.03, 1080, 4800, 0.22);
      noise(0.06, 0.07, 0.02, 3400, 2.2, 'bandpass', 5600, 0.18);
    },

    // Crisp Hearthstone 3-card riffle deal + Santur sparkle
    cardDeal() {
      [0, 0.11, 0.22].forEach((d, i) => {
        noise(0.09, 0.18, d, 1700 + i * 320, 1.5, 'bandpass', 3800, 0.2);
        santurNote(440 + i * 110, 0.24, d + 0.02, 0.11);
      });
    },

    // Epic Hearthstone card slam + magic shimmer
    card() {
      tombakTom(0, 0.3);
      noise(0.1, 0.18, 0, 1900, 1.2, 'bandpass', 3800, 0.24);
      santurNote(587.33, 0.32, 0.04, 0.16);
      santurNote(880.0, 0.44, 0.11, 0.17);
    },

    // Heavy metallic axe slice + sub-bass impact (کارت قطع دست / تبر)
    cardCut() {
      noise(0.16, 0.28, 0, 4800, 1.4, 'highpass', 1100, 0.28);
      tone(980, 0.12, 'sawtooth', 0.15, 0, 190, 3800, 0.24);
      tone(120, 0.26, 'sine', 0.36, 0.07, 46, 600, 0.2);
      tombakTom(0.08, 0.38);
    },

    // Playful cartoon spiral whoosh (کارت سرگیجه)
    cardDizzy() {
      tone(320, 0.16, 'sine', 0.18, 0, 880, 3800, 0.28);
      tone(880, 0.16, 'sine', 0.18, 0.14, 280, 3800, 0.28);
      tone(280, 0.2, 'sine', 0.17, 0.28, 960, 4200, 0.3);
      noise(0.36, 0.12, 0.04, 1300, 2.0, 'bandpass', 3200, 0.24);
    },

    // Dramatic stopwatch double-chime + rapid ticks (کارت زمان)
    cardTime() {
      santurNote(1046.5, 0.3, 0, 0.16);
      santurNote(1318.5, 0.36, 0.08, 0.16);
      tombakBak(0.18, 0.18);
      tombakBak(0.26, 0.22);
      tombakBak(0.34, 0.24);
    },

    // Metallic golden shield clang + shimmer (کارت سپر بلا / دوبل)
    cardShield() {
      tone(290, 0.28, 'sawtooth', 0.14, 0, 260, 2400, 0.3);
      tone(580, 0.32, 'triangle', 0.17, 0.02, null, 4200, 0.35);
      chord([783.99, 1046.5, 1318.5], 0.42, 'sine', 0.1, 0.08, 5200, 0.42);
      noise(0.08, 0.16, 0, 4200, 2.4, 'bandpass', null, 0.28);
    },

    // Sneaky sleight-of-hand Tar slide (کارت فریب)
    cardSwap() {
      noise(0.12, 0.16, 0, 2400, 1.4, 'bandpass', 850, 0.2);
      tarPluck(440, 0.24, 0.02, 0.16);
      tone(440, 0.14, 'sine', 0.14, 0.02, 740, 3400, 0.24);
      tarPluck(587.33, 0.28, 0.14, 0.16);
    },

    // Dramatic counter-spell power-down zap (کارت خنثی‌ساز)
    defuse() {
      noise(0.18, 0.22, 0, 3200, 1.5, 'bandpass', 500, 0.28);
      tone(920, 0.13, 'sawtooth', 0.15, 0, 320, 2800, 0.26);
      tone(520, 0.18, 'sawtooth', 0.15, 0.09, 160, 2200, 0.26);
      tombakTom(0.18, 0.34);
    },

    // Crisp satisfying Pooch pop + bright Santur bell!
    pooch() {
      tombakBak(0, 0.2);
      tone(380, 0.08, 'sine', 0.2, 0, 660, 3800, 0.2);
      santurNote(783.99, 0.28, 0.05, 0.16);
      santurNote(1046.5, 0.32, 0.12, 0.15);
    },

    // Round Win: Joyful Brawl Stars + Persian Daf/Santur victory burst!
    golWin() {
      tombakTom(0, 0.36);
      dafJingle(0.02, 0.16, 0.24);
      santurNote(523.25, 0.3, 0.02, 0.16);
      santurNote(659.25, 0.3, 0.1, 0.17);
      santurNote(783.99, 0.36, 0.18, 0.18);
      chord([523.25, 659.25, 783.99, 1046.5], 0.52, 'triangle', 0.12, 0.26, 4800, 0.45);
      dafJingle(0.26, 0.18, 0.32);
    },

    // EPIC Tak-Gol / Takzarb legendary critical hit fanfare!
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

    // Classic theatrical "wah-wah-waaah" descent for round loss
    lose() {
      tombakTom(0, 0.28);
      tone(349.23, 0.2, 'sawtooth', 0.11, 0, 325, 1450, 0.28);
      tone(311.13, 0.2, 'sawtooth', 0.11, 0.18, 290, 1350, 0.28);
      tone(277.18, 0.44, 'sawtooth', 0.12, 0.36, 232, 1150, 0.32);
      tone(146.83, 0.44, 'triangle', 0.16, 0.36, 118, 850, 0.25);
    },

    // GRAND Final Match WIN: Celebratory 6/8 Persian Daf/Tombak + Santur/Brass Supercell Fanfare!
    matchWin() {
      // Celebratory 6/8 Persian percussion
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

    // DRAMATIC Final Match LOSE: Sad Persian Homayoun Ney + Tombak thud + dark game-over chord!
    matchLose() {
      tombakTom(0, 0.38);
      neyPad(311.13, 0.55, 0.04, 0.11); // Eb4 mournful sigh
      neyPad(293.66, 0.95, 0.52, 0.11); // D4 resolve
      tarPluck(369.99, 0.36, 0.0, 0.15);
      tarPluck(311.13, 0.36, 0.24, 0.15);
      tarPluck(293.66, 0.52, 0.48, 0.16);
      chord([146.83, 174.61, 220.0, 293.66], 0.9, 'sawtooth', 0.08, 0.64, 1150, 0.45);
      tone(110.0, 0.9, 'sine', 0.24, 0.64, 82, 650, 0.3);
    },

    // Crisp wooden Tombak-rim clock tick (double-heartbeat when urgent <= 5s!)
    tick(urgent = false) {
      tombakBak(0, urgent ? 0.2 : 0.13);
      tone(urgent ? 1080 : 840, 0.04, 'triangle', urgent ? 0.13 : 0.08, 0, 540, 3200, 0.14);
      if (urgent) {
        tone(1320, 0.045, 'triangle', 0.12, 0.09, 760, 3600, 0.16);
      }
    },

    // Iconic Chess.com + Santur warm turn alert!
    yourTurn() {
      santurNote(587.33, 0.28, 0, 0.16);
      santurNote(880.0, 0.38, 0.09, 0.18);
      tone(1174.66, 0.2, 'sine', 0.1, 0.13, null, 4800, 0.3);
    },

    // Playful comic hand wiggle / bluff rattle
    bluff() {
      tone(360, 0.065, 'sine', 0.14, 0, 540, 2800, 0.18);
      tone(540, 0.075, 'sine', 0.14, 0.065, 340, 2800, 0.18);
      dafJingle(0.02, 0.08, 0.09);
    },

    // Soft game error buzzer
    error() {
      tone(220, 0.12, 'sawtooth', 0.12, 0, 175, 1300, 0.2);
      tone(165, 0.2, 'sawtooth', 0.13, 0.11, 125, 1050, 0.22);
    },

    // Warm chat bubble pop
    chatMsg() {
      tone(660, 0.065, 'sine', 0.13, 0, 920, 3600, 0.18);
    },

    // Playful Clash Royale emote pop-chime
    reaction() {
      tone(520, 0.065, 'sine', 0.15, 0, 980, 4200, 0.22);
      santurNote(1046.5, 0.22, 0.05, 0.12);
    },
  };
})();
