// Lightweight procedural Web Audio API sound effects (zero external assets)
(function () {
  let ctx = null;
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

  function tone(freq, duration = 0.12, type = 'sine', gainVal = 0.14, delay = 0) {
    const c = getCtx();
    if (!c) return;
    const now = c.currentTime + delay;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(gainVal, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(c.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  window.SFX = {
    setEnabled(val) {
      enabled = !!val;
    },
    isEnabled() {
      return enabled;
    },
    click() {
      tone(520, 0.06, 'triangle', 0.09);
    },
    pooch() {
      tone(320, 0.12, 'sine', 0.12, 0);
      tone(240, 0.14, 'sine', 0.1, 0.08);
    },
    golWin() {
      tone(523.25, 0.14, 'triangle', 0.15, 0);
      tone(659.25, 0.14, 'triangle', 0.15, 0.1);
      tone(783.99, 0.24, 'triangle', 0.18, 0.2);
    },
    takzarb() {
      tone(523.25, 0.12, 'sawtooth', 0.1, 0);
      tone(659.25, 0.12, 'sawtooth', 0.1, 0.08);
      tone(783.99, 0.14, 'sawtooth', 0.12, 0.16);
      tone(1046.5, 0.34, 'triangle', 0.18, 0.24);
    },
    lose() {
      tone(310, 0.16, 'sawtooth', 0.09, 0);
      tone(220, 0.26, 'sawtooth', 0.09, 0.14);
    },
    card() {
      tone(680, 0.09, 'sine', 0.12, 0);
      tone(920, 0.15, 'sine', 0.14, 0.07);
    },
    tick() {
      tone(880, 0.045, 'square', 0.06, 0);
    },
    yourTurn() {
      tone(587.33, 0.09, 'triangle', 0.13, 0);
      tone(880, 0.14, 'triangle', 0.15, 0.09);
    },
    defuse() {
      tone(780, 0.08, 'sawtooth', 0.11, 0);
      tone(420, 0.14, 'sawtooth', 0.12, 0.08);
      tone(290, 0.18, 'triangle', 0.11, 0.17);
    },
    bluff() {
      tone(440, 0.06, 'sine', 0.08, 0);
      tone(510, 0.07, 'sine', 0.08, 0.06);
    },
  };
})();
