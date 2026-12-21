// Studio-grade procedural Web Audio SFX engine inspired by Clash Royale, Brawl Stars, Hearthstone, Mario & Chess.com
// Zero external audio files, 0ms latency, 100% offline & Android WebView safe!
(function () {
  let ctx = null;
  let noiseBuf = null;
  let enabled = true;

  function getCtx() {
    if (!enabled) return null;
    if (!ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      ctx = new AudioCtx();
    }
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  // Unlock AudioContext on first user gesture (essential for Android WebView & iOS/Chrome autoplay rules)
  function unlock() {
    const c = getCtx();
    if (c && c.state === 'suspended') c.resume().catch(() => {});
  }
  document.addEventListener('pointerdown', unlock, { passive: true, once: true });
  document.addEventListener('touchstart', unlock, { passive: true, once: true });

  function getNoiseBuffer(c) {
    if (noiseBuf && noiseBuf.sampleRate === c.sampleRate) return noiseBuf;
    const len = c.sampleRate * 1.2;
    const buf = c.createBuffer(1, len, c.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    noiseBuf = buf;
    return buf;
  }

  // Pitched oscillator with optional pitch slide & lowpass warmth
  function tone(freq, dur = 0.14, type = 'triangle', gainVal = 0.16, delay = 0, endFreq = null, cutoff = 4200) {
    const c = getCtx();
    if (!c) return;
    const now = c.currentTime + delay;
    const osc = c.createOscillator();
    const filter = c.createBiquadFilter();
    const gain = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(30, freq), now);
    if (endFreq && endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(30, endFreq), now + dur);
    }
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(cutoff, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(gainVal, now + Math.min(0.014, dur * 0.2));
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(c.destination);
    osc.start(now);
    osc.stop(now + dur + 0.03);
  }

  // Filtered noise burst (paper swish, wood snap, cymbal shimmer, axe whoosh, crowd cheer)
  function noise(dur = 0.08, gainVal = 0.12, delay = 0, freq = 1800, q = 1.2, filterType = 'bandpass', endFreq = null) {
    const c = getCtx();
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
    gain.gain.linearRampToValueAtTime(gainVal, now + Math.min(0.012, dur * 0.25));
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(c.destination);
    src.start(now);
    src.stop(now + dur + 0.03);
  }

  // Play a chord (array of frequencies)
  function chord(freqs, dur = 0.35, type = 'triangle', gainEach = 0.09, delay = 0, cutoff = 3200) {
    freqs.forEach((f) => tone(f, dur, type, gainEach, delay, null, cutoff));
  }

  window.SFX = {
    setEnabled(val) {
      enabled = !!val;
    },
    isEnabled() {
      return enabled;
    },

    // Clash Royale tactile wooden pop button tap
    click() {
      tone(580, 0.055, 'triangle', 0.14, 0, 320, 3200);
      noise(0.028, 0.07, 0, 2400, 2.0);
    },

    // Soft downward wood pop for cancel / back / close
    back() {
      tone(420, 0.075, 'triangle', 0.12, 0, 230, 2400);
      noise(0.025, 0.05, 0, 1500, 1.5);
    },

    // Tactile glove/leather thump when tapping a hand
    handSelect() {
      tone(220, 0.09, 'sine', 0.22, 0, 110, 1400);
      tone(540, 0.06, 'triangle', 0.12, 0.01, 720, 3200);
      noise(0.04, 0.08, 0, 1200, 1.4);
    },

    // Secret Gol lock-in chime + warm drum thud
    hideConfirm() {
      tone(160, 0.12, 'sine', 0.22, 0, 90, 900);
      tone(523.25, 0.11, 'triangle', 0.15, 0.03, null, 3800);
      tone(783.99, 0.18, 'triangle', 0.17, 0.11, null, 4200);
      tone(1046.5, 0.22, 'sine', 0.11, 0.18, null, 4800);
    },

    // Supercell / Brawl Stars "Match Found!" war-horn + chime stinger
    matchFound() {
      tone(196, 0.26, 'sawtooth', 0.1, 0, 220, 1200);
      tone(392, 0.26, 'triangle', 0.14, 0, null, 2400);
      tone(523.25, 0.18, 'triangle', 0.16, 0.16, null, 3600);
      tone(659.25, 0.18, 'triangle', 0.16, 0.26, null, 4000);
      chord([523.25, 659.25, 783.99, 1046.5], 0.45, 'triangle', 0.09, 0.36, 4400);
    },

    // Mario-style springy boing when tapping the grasshopper!
    bugJump() {
      tone(260, 0.18, 'sine', 0.18, 0, 740, 3600);
      tone(390, 0.14, 'triangle', 0.11, 0.03, 980, 4200);
      noise(0.06, 0.05, 0.02, 3200, 2.2, 'bandpass', 5200);
    },

    // Crisp 3-card paper riffle swish at match start (Hearthstone / UNO style)
    cardDeal() {
      [0, 0.11, 0.22].forEach((d, i) => {
        noise(0.085, 0.14, d, 1600 + i * 280, 1.5, 'bandpass', 3600);
        tone(420 + i * 90, 0.07, 'triangle', 0.09, d + 0.02, 540 + i * 110, 2800);
      });
    },

    // Hearthstone card slam + magic shimmer
    card() {
      noise(0.09, 0.15, 0, 1800, 1.2, 'bandpass', 3400);
      tone(190, 0.1, 'sine', 0.2, 0, 95, 900);
      tone(659.25, 0.13, 'triangle', 0.14, 0.04, null, 4000);
      tone(987.77, 0.22, 'sine', 0.14, 0.11, null, 4800);
    },

    // Metallic axe slice + thud (کارت قطع دست / تبر)
    cardCut() {
      noise(0.14, 0.22, 0, 4600, 1.6, 'highpass', 1200);
      tone(880, 0.11, 'sawtooth', 0.12, 0, 220, 3200);
      tone(130, 0.18, 'sine', 0.26, 0.08, 55, 700);
    },

    // Cartoon spiral whoosh (کارت سرگیجه)
    cardDizzy() {
      tone(340, 0.16, 'sine', 0.15, 0, 820, 3400);
      tone(820, 0.16, 'sine', 0.15, 0.14, 300, 3400);
      tone(300, 0.18, 'sine', 0.14, 0.28, 920, 3800);
      noise(0.32, 0.1, 0.04, 1200, 2.0, 'bandpass', 2800);
    },

    // Stopwatch chime + speed-up double tick (کارت زمان)
    cardTime() {
      tone(1046.5, 0.12, 'triangle', 0.16, 0, null, 4500);
      tone(1318.5, 0.16, 'triangle', 0.15, 0.08, null, 4800);
      tone(920, 0.04, 'square', 0.07, 0.2, null, 2400);
      tone(1180, 0.04, 'square', 0.07, 0.28, null, 2600);
    },

    // Metallic shield clang + golden shimmer (کارت سپر بلا / دوبل)
    cardShield() {
      tone(320, 0.22, 'sawtooth', 0.11, 0, 290, 2200);
      tone(640, 0.25, 'triangle', 0.14, 0.02, null, 3800);
      chord([783.99, 1046.5, 1318.5], 0.3, 'sine', 0.08, 0.09, 5000);
      noise(0.06, 0.12, 0, 3800, 2.5);
    },

    // Sneaky sleight-of-hand slide (کارت فریب)
    cardSwap() {
      noise(0.11, 0.14, 0, 2200, 1.4, 'bandpass', 900);
      tone(440, 0.12, 'sine', 0.14, 0.02, 740, 3200);
      tone(740, 0.12, 'sine', 0.13, 0.13, 520, 3200);
    },

    // Dramatic counter-spell power-down zap (کارت خنثی‌ساز)
    defuse() {
      noise(0.16, 0.16, 0, 2800, 1.5, 'bandpass', 600);
      tone(860, 0.12, 'sawtooth', 0.12, 0, 340, 2600);
      tone(520, 0.16, 'sawtooth', 0.12, 0.09, 180, 2000);
      tone(220, 0.22, 'triangle', 0.14, 0.18, 95, 1400);
    },

    // Mario / Brawl Stars satisfying pop + mini-bell on successful Pooch!
    pooch() {
      tone(380, 0.07, 'sine', 0.18, 0, 620, 3400);
      tone(783.99, 0.15, 'triangle', 0.16, 0.06, null, 4400);
      tone(1046.5, 0.16, 'sine', 0.11, 0.12, null, 4800);
    },

    // Round Win fanfare (Brawl Stars / Mario coin-sparkle + cheerful triad)
    golWin() {
      tone(523.25, 0.14, 'triangle', 0.16, 0, null, 3800);
      tone(659.25, 0.14, 'triangle', 0.16, 0.09, null, 4000);
      tone(783.99, 0.16, 'triangle', 0.18, 0.18, null, 4400);
      chord([523.25, 659.25, 783.99, 1046.5], 0.42, 'triangle', 0.1, 0.27, 4800);
      noise(0.24, 0.08, 0.27, 4800, 1.0, 'highpass');
    },

    // EPIC Tak-Gol / Takzarb legendary critical fanfare!
    takzarb() {
      tone(130.8, 0.24, 'sine', 0.24, 0, 65, 600);
      const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
      notes.forEach((n, idx) => {
        tone(n, 0.16, 'sawtooth', 0.08, idx * 0.065, null, 3200);
        tone(n, 0.2, 'triangle', 0.14, idx * 0.065, null, 4800);
      });
      chord([523.25, 783.99, 1046.5, 1567.98], 0.6, 'triangle', 0.1, 0.34, 5200);
      noise(0.35, 0.12, 0.34, 5200, 1.0, 'highpass');
    },

    // Classic cartoon "wah-wah-waaah" trombone descent for round loss
    lose() {
      tone(349.23, 0.18, 'sawtooth', 0.09, 0, 330, 1400);
      tone(311.13, 0.18, 'sawtooth', 0.09, 0.17, 293.66, 1300);
      tone(277.18, 0.38, 'sawtooth', 0.1, 0.34, 240, 1100);
      tone(146.83, 0.38, 'triangle', 0.12, 0.34, 120, 900);
    },

    // GRAND Supercell / Mario Stage-Clear victory fanfare for Final Match WIN!
    matchWin() {
      const melody = [
        { f: 523.25, d: 0.13, t: 0.0 },
        { f: 659.25, d: 0.13, t: 0.11 },
        { f: 783.99, d: 0.13, t: 0.22 },
        { f: 1046.5, d: 0.22, t: 0.33 },
        { f: 880.0, d: 0.13, t: 0.52 },
        { f: 1046.5, d: 0.55, t: 0.64 },
      ];
      melody.forEach((m) => {
        tone(m.f, m.d, 'triangle', 0.17, m.t, null, 4600);
        tone(m.f * 0.5, m.d, 'sawtooth', 0.07, m.t, null, 1800);
      });
      chord([523.25, 659.25, 783.99, 1046.5, 1318.5], 0.72, 'triangle', 0.09, 0.64, 5000);
      noise(0.55, 0.11, 0.64, 3200, 0.8, 'bandpass', 5400);
    },

    // Dramatic dark game-over chord + spooky bell for Final Match LOSE!
    matchLose() {
      tone(392.0, 0.24, 'triangle', 0.14, 0, null, 2000);
      tone(369.99, 0.24, 'triangle', 0.14, 0.22, null, 1900);
      tone(349.23, 0.24, 'triangle', 0.14, 0.44, null, 1800);
      chord([196.0, 233.08, 293.66, 329.63], 0.75, 'sawtooth', 0.07, 0.66, 1200);
      tone(130.81, 0.75, 'sine', 0.2, 0.66, 98, 700);
    },

    // Crisp Chess.com / Hearthstone wooden clock tick (double-heartbeat when urgent <= 5s!)
    tick(urgent = false) {
      tone(urgent ? 1020 : 820, 0.04, 'triangle', urgent ? 0.12 : 0.08, 0, 520, 2800);
      noise(0.02, urgent ? 0.08 : 0.05, 0, 2600, 2.2);
      if (urgent) {
        tone(1240, 0.04, 'triangle', 0.1, 0.09, 720, 3200);
      }
    },

    // Iconic Chess.com warm 2-note marimba turn alert!
    yourTurn() {
      tone(587.33, 0.12, 'triangle', 0.16, 0, null, 3400);
      tone(880.0, 0.2, 'triangle', 0.18, 0.09, null, 4200);
      tone(1174.66, 0.16, 'sine', 0.09, 0.12, null, 4800);
    },

    // Comic hand wiggle / bluff rattle
    bluff() {
      tone(360, 0.06, 'sine', 0.12, 0, 520, 2600);
      tone(520, 0.07, 'sine', 0.12, 0.06, 340, 2600);
      noise(0.05, 0.06, 0.02, 1900, 1.8);
    },

    // Soft game error buzzer ("uh-oh")
    error() {
      tone(220, 0.11, 'sawtooth', 0.1, 0, 180, 1200);
      tone(165, 0.18, 'sawtooth', 0.11, 0.1, 130, 1000);
    },

    // Warm chat bubble pop (Telegram/Discord style)
    chatMsg() {
      tone(640, 0.06, 'sine', 0.11, 0, 880, 3400);
    },

    // Playful Clash Royale emote pop-chime
    reaction() {
      tone(520, 0.06, 'sine', 0.13, 0, 960, 4000);
      tone(980, 0.1, 'triangle', 0.11, 0.05, 1180, 4400);
    },
  };
})();
