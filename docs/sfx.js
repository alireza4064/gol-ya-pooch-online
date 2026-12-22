// Studio-Grade Authentic Persian + Indo-Persian Dynamic Audio Engine
// Features:
//  - Karplus-Strong Physical String Modeling for REAL acoustic Persian Tar, Setar & Santur!
//  - Real Iranian Microtonal Koron Intervals (Dastgah-e Homayoun / Esfahan: D, E-koron, F#, G, A, Bb, B-koron, C, D)
//  - 32-Second (8-Section) Evolving Traditional Persian Suite for Loading & Main Menu (NEVER repetitive!)
//  - 28-Second (7-Section) Evolving Indo-Persian Mystery BGM for Gameplay + Smooth Voice Auto-Ducking
//  - Realistic Studio-Audience Crowd Applause + "Hooray!" Cheering on Wins & Sympathetic "Awwww!" Groan on Losses!
(function () {
  let ctx = null;
  let noiseBuf = null;
  let masterComp = null;
  let masterGain = null;
  let reverbIn = null;
  let bgmDuckBus = null;
  let bgmVolBus = null;
  let sfxVolBus = null;
  let enabled = true;

  // Persisted independent Music & SFX volumes (0.0 .. 1.0) — guard against Number(null) === 0!
  const rawMusicVol = localStorage.getItem('gyp_music_vol');
  let musicVol = rawMusicVol !== null && rawMusicVol !== '' ? Number(rawMusicVol) : 0.85;
  if (!Number.isFinite(musicVol)) musicVol = 0.85;
  musicVol = Math.max(0, Math.min(1, musicVol));

  const rawSfxVol = localStorage.getItem('gyp_sfx_vol');
  let sfxVol = rawSfxVol !== null && rawSfxVol !== '' ? Number(rawSfxVol) : 1.0;
  if (!Number.isFinite(sfxVol)) sfxVol = 1.0;
  sfxVol = Math.max(0, Math.min(1, sfxVol));

  // ==================== REAL RECORDED AUDIO ENGINE (HTML5 Audio + Smooth Crossfade & Auto-Ducking!) ====================
  const REAL_BGM_URLS = {
    menu: './assets/audio/persian-santur.ogg',       // Real Master Faramarz Payvar Persian Santur + Orchestra!
    search: './assets/audio/waiting-epic-mix.mp3',   // Epic Showdown Waiting Mix (Carmen Fate + Vivaldi Winter + Swan Lake)
    game: './assets/audio/gameplay-epic-mix.mp3',    // Epic Slow-to-Fast Gameplay Mix (Mountain King + Holst Mars + Vivaldi Storm + Bald Mountain)
  };
  const REAL_SFX_URLS = {
    cheer: './assets/audio/crowd-cheer.ogg',       // Real human clapping & "Hooray / Woohoo!"
    applause: './assets/audio/crowd-applause.ogg', // Real 500-person auditorium applause!
    sadTrombone: './assets/audio/sad-trombone.ogg',// Real famous comic Sad Trombone!
    coinDrop: './assets/audio/coin-drop.ogg',      // Real metal coin drop on wood!
  };

  const canPlayOgg = (() => {
    try {
      const a = document.createElement('audio');
      return !!(a && typeof a.canPlayType === 'function' && a.canPlayType('audio/ogg; codecs="vorbis"'));
    } catch {
      return false;
    }
  })();

  const canPlayMp3 = (() => {
    try {
      const a = document.createElement('audio');
      return !!(a && typeof a.canPlayType === 'function' && a.canPlayType('audio/mpeg'));
    } catch {
      return false;
    }
  })();

  function canPlayAudioUrl(url) {
    if (!url) return false;
    if (/\.mp3(\?|$)/i.test(url)) return canPlayMp3;
    return canPlayOgg;
  }

  function hasRealBgm(mode) {
    return !!(mode && REAL_BGM_URLS[mode] && canPlayAudioUrl(REAL_BGM_URLS[mode]));
  }

  const realBgmTracks = {};
  const activeSfxAudios = new Set();
  let realBgmFadeTimer = null;
  let realDuckMultiplier = 1.0;
  let realDuckTarget = 1.0;
  let bgPaused = false;

  function getRealBgmTrack(mode) {
    if (!hasRealBgm(mode)) return null;
    if (!realBgmTracks[mode]) {
      const a = new Audio(REAL_BGM_URLS[mode]);
      a.loop = true;
      a.preload = 'auto';
      a.volume = 0;
      realBgmTracks[mode] = a;
    }
    return realBgmTracks[mode];
  }

  function startRealBgmFadeLoop() {
    if (realBgmFadeTimer) return;
    realBgmFadeTimer = setInterval(() => {
      // Smoothly glide voice ducking multiplier (fast dip down, smooth slow rise back up!)
      const duckStep = realDuckTarget < realDuckMultiplier ? 0.14 : 0.045;
      realDuckMultiplier += (realDuckTarget - realDuckMultiplier) * duckStep;
      if (Math.abs(realDuckTarget - realDuckMultiplier) < 0.005) realDuckMultiplier = realDuckTarget;

      let anyActive = false;
      Object.keys(realBgmTracks).forEach((mode) => {
        const a = realBgmTracks[mode];
        if (!a) return;
        const isTarget = enabled && !bgPaused && currentBgmMode === mode;
        const modeBase = mode === 'menu' ? 0.58 : mode === 'search' ? 0.48 : 0.42;
        const targetVol = isTarget ? Math.max(0, Math.min(1, modeBase * musicVol * realDuckMultiplier)) : 0;
        const step = isTarget ? 0.08 : 0.12;
        const nextVol = a.volume + (targetVol - a.volume) * step;
        a.volume = Math.max(0, Math.min(1, Math.abs(targetVol - nextVol) < 0.004 ? targetVol : nextVol));

        if (mode === 'game') {
          const desiredRate = gameIntensity === 'tense' ? 1.08 : 1.0;
          if (Math.abs(a.playbackRate - desiredRate) > 0.01) a.playbackRate = desiredRate;
        }

        if (isTarget) {
          anyActive = true;
          if (a.paused && targetVol > 0.005) {
            a.play().catch(() => {});
          }
        } else if (a.volume <= 0.004 && !a.paused) {
          a.pause();
        } else if (!a.paused) {
          anyActive = true;
        }
      });

      if (!anyActive && Math.abs(realDuckTarget - realDuckMultiplier) < 0.005) {
        clearInterval(realBgmFadeTimer);
        realBgmFadeTimer = null;
      }
    }, 50);
  }

  function playRealSfx(key, volScale = 0.85, maxDurSec = 0) {
    if (!enabled || bgPaused || !canPlayOgg || !REAL_SFX_URLS[key] || sfxVol <= 0.01) return false;
    try {
      const a = new Audio(REAL_SFX_URLS[key]);
      a.volume = Math.max(0, Math.min(1, volScale * sfxVol));
      activeSfxAudios.add(a);
      a.addEventListener('ended', () => activeSfxAudios.delete(a), { once: true });
      a.play().catch(() => { activeSfxAudios.delete(a); });
      if (maxDurSec > 0) {
        setTimeout(() => {
          const fade = setInterval(() => {
            if (a.volume > 0.06) {
              a.volume = Math.max(0, a.volume - 0.07);
            } else {
              clearInterval(fade);
              a.pause();
            }
          }, 45);
        }, Math.round(maxDurSec * 1000));
      }
      return true;
    } catch {
      return false;
    }
  }

  // Dynamic BGM state
  let currentBgmMode = 'none'; // 'none' | 'menu' | 'search' | 'game'
  let activeBgmMode = 'none';
  let gameIntensity = 'normal'; // 'normal' | 'tense' (Match Point / Shah-Gol!)
  let bgmLoopTimer = null;
  let activeModeBus = null;
  let bgmSectionIdx = 0;

  // Smooth voice auto-ducking state
  let voiceDuckActive = false;
  let voiceDuckReleaseTimer = null;

  // Cache Karplus-Strong string buffers by key so CPU stays ultra-low on mobile!
  const ksCache = new Map();

  // Authentic Iranian Microtonal Dastgah-e Homayoun / Esfahan frequencies (in D):
  const P = {
    D3: 146.83,
    A3: 220.0,
    C4: 261.63,
    D4: 293.66,
    Eb4: 311.13,
    Ek4: 320.24, // E-Koron (authentic Iranian quarter-tone!)
    F4: 349.23,
    Fs4: 369.99,
    G4: 392.0,
    A4: 440.0,
    Bb4: 466.16,
    Bk4: 479.82, // B-Koron (authentic Iranian quarter-tone!)
    C5: 523.25,
    Cs5: 554.37,
    D5: 587.33,
    Eb5: 622.25,
    Ek5: 640.48,
    Fs5: 739.99,
  };

  function ensureGraph() {
    if (!enabled || bgPaused) return null;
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

      // Dedicated BGM volume + voice ducking chain
      bgmVolBus = ctx.createGain();
      bgmVolBus.gain.setValueAtTime(musicVol, ctx.currentTime);
      bgmDuckBus = ctx.createGain();
      bgmDuckBus.gain.setValueAtTime(1.0, ctx.currentTime);
      bgmDuckBus.connect(bgmVolBus);
      bgmVolBus.connect(masterComp);

      // Dedicated SFX volume bus (so user can control SFX independently of Music!)
      sfxVolBus = ctx.createGain();
      sfxVolBus.gain.setValueAtTime(sfxVol, ctx.currentTime);
      sfxVolBus.connect(masterComp);

      // Clean Feedforward Multi-Tap Hall Reverb (100% NaN-safe, zero feedback runaway risk!)
      reverbIn = ctx.createGain();
      reverbIn.gain.setValueAtTime(0.32, ctx.currentTime);
      const rvFilter = ctx.createBiquadFilter();
      rvFilter.type = 'lowpass';
      rvFilter.frequency.setValueAtTime(2200, ctx.currentTime);
      reverbIn.connect(rvFilter);

      [
        { t: 0.068, g: 0.55 },
        { t: 0.135, g: 0.36 },
        { t: 0.215, g: 0.22 },
      ].forEach((tap) => {
        const d = ctx.createDelay(0.5);
        d.delayTime.setValueAtTime(tap.t, ctx.currentTime);
        const g = ctx.createGain();
        g.gain.setValueAtTime(tap.g, ctx.currentTime);
        rvFilter.connect(d);
        d.connect(g);
        g.connect(masterComp);
      });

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
    const len = c.sampleRate * 1.6;
    const buf = c.createBuffer(1, len, c.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    noiseBuf = buf;
    return buf;
  }

  function routeOut(node, dest, wet = 0.25) {
    const out = dest || sfxVolBus || masterComp;
    node.connect(out);
    if (reverbIn && wet > 0) {
      const send = ctx.createGain();
      const volScale = dest ? musicVol : sfxVol;
      send.gain.setValueAtTime(wet * volScale, ctx.currentTime);
      node.connect(send);
      send.connect(reverbIn);
    }
  }

  function unlockAudio() {
    const c = ensureGraph();
    if (enabled && currentBgmMode !== 'none' && hasRealBgm(currentBgmMode)) {
      const tr = getRealBgmTrack(currentBgmMode);
      if (tr && tr.paused) tr.play().catch(() => {});
      startRealBgmFadeLoop();
    }
    if (!c) return;
    if (c.state === 'suspended') {
      c.resume()
        .then(() => {
          if (!hasRealBgm(currentBgmMode) && currentBgmMode !== 'none' && activeBgmMode !== currentBgmMode) {
            startBgmLoop(currentBgmMode);
          }
        })
        .catch(() => {});
    } else if (!hasRealBgm(currentBgmMode) && currentBgmMode !== 'none' && activeBgmMode !== currentBgmMode) {
      startBgmLoop(currentBgmMode);
    }
  }
  document.addEventListener('pointerdown', unlockAudio, { passive: true });
  document.addEventListener('touchstart', unlockAudio, { passive: true });
  document.addEventListener('touchend', unlockAudio, { passive: true });
  document.addEventListener('click', unlockAudio, { passive: true });

  // ==================== KARPLUS-STRONG PHYSICAL STRING MODEL (REAL TAR / SETAR / SANTUR!) ====================
  function getPluckedStringBuffer(c, freq, dur, decay = 0.9965, brightness = 0.52) {
    const key = `${Math.round(freq * 10)}_${Math.round(dur * 10)}_${Math.round(decay * 10000)}_${Math.round(brightness * 100)}`;
    if (ksCache.has(key)) return ksCache.get(key);
    if (ksCache.size > 90) ksCache.clear();

    const sr = c.sampleRate;
    const totalSamples = Math.max(1024, Math.floor(sr * dur));
    const period = Math.max(8, Math.round(sr / freq));
    const buf = c.createBuffer(1, totalSamples, sr);
    const out = buf.getChannelData(0);

    // Excite string with warm filtered impulse (mezrab / hammer strike)
    let prev = 0;
    for (let i = 0; i < period; i++) {
      const n = Math.random() * 2 - 1;
      prev = prev * (1 - brightness) + n * brightness;
      out[i] = prev;
    }
    // Karplus-Strong waveguide feedback loop (safe index bounds — zero NaN!)
    for (let i = period; i < totalSamples; i++) {
      const a = out[i - period];
      const b = i - period - 1 >= 0 ? out[i - period - 1] : out[0];
      out[i] = decay * 0.5 * (a + b);
    }
    ksCache.set(key, buf);
    return buf;
  }

  // Authentic Acoustic Persian Tar / Setar pluck (real Karplus-Strong string + wooden body formant!)
  function tarPluck(freq, dur = 1.05, delay = 0, vol = 0.22, dest = null) {
    const c = ensureGraph();
    if (!c) return;
    const now = c.currentTime + delay;
    const src = c.createBufferSource();
    src.buffer = getPluckedStringBuffer(c, freq, dur, 0.9955, 0.62);

    // Wooden mulberry-body resonant formant filter (signature Persian Tar nasal warmth!)
    const body = c.createBiquadFilter();
    body.type = 'peaking';
    body.frequency.setValueAtTime(920, now);
    body.Q.setValueAtTime(2.6, now);
    body.gain.setValueAtTime(6.5, now);

    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(3400, now);

    const gain = c.createGain();
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + dur);

    src.connect(body);
    body.connect(lp);
    lp.connect(gain);
    routeOut(gain, dest, 0.38);
    src.start(now);
    src.stop(now + dur + 0.03);
  }

  // Authentic Acoustic Persian Santur (bright metallic hammered double-strings via Karplus-Strong!)
  function santurNote(freq, dur = 1.25, delay = 0, vol = 0.18, dest = null) {
    const c = ensureGraph();
    if (!c) return;
    const now = c.currentTime + delay;
    const src = c.createBufferSource();
    src.buffer = getPluckedStringBuffer(c, freq, dur, 0.9974, 0.85);

    // Bright hammered-dulcimer shimmer EQ
    const shimmer = c.createBiquadFilter();
    shimmer.type = 'peaking';
    shimmer.frequency.setValueAtTime(freq * 2.5, now);
    shimmer.Q.setValueAtTime(1.8, now);
    shimmer.gain.setValueAtTime(5.0, now);

    const gain = c.createGain();
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + dur);

    src.connect(shimmer);
    shimmer.connect(gain);
    routeOut(gain, dest, 0.45);
    src.start(now);
    src.stop(now + dur + 0.03);
  }

  // Classic Iranian "Riz-e Santur" (rapid alternating hammer tremolo)
  function santurTremolo(freq, count = 5, step = 0.062, delay = 0, vol = 0.14, dest = null) {
    for (let i = 0; i < count; i++) {
      const accent = i === 0 || i === count - 1 ? 1.12 : 0.82;
      santurNote(freq, 0.55, delay + i * step, vol * accent, dest);
    }
  }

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

  // ==================== PERCUSSION & WIND INSTRUMENTS ====================
  function tombakTom(delay = 0, vol = 0.34, dest = null) {
    tone(128, 0.25, 'sine', vol, delay, 62, 500, 0.16, dest);
    tone(210, 0.085, 'triangle', vol * 0.35, delay, 115, 860, 0.12, dest);
    noise(0.024, vol * 0.2, delay, 580, 1.4, 'bandpass', null, 0.08, dest);
  }

  function tombakBak(delay = 0, vol = 0.2, dest = null) {
    tone(410, 0.052, 'triangle', vol * 0.65, delay, 250, 2300, 0.15, dest);
    noise(0.038, vol * 0.8, delay, 1900, 2.2, 'bandpass', 1150, 0.18, dest);
  }

  function dafJingle(delay = 0, vol = 0.12, dur = 0.16, dest = null) {
    noise(dur, vol, delay, 6400, 1.8, 'highpass', 8200, 0.3, dest);
  }

  function tablaGe(delay = 0, vol = 0.22, dest = null) {
    const c = ensureGraph();
    if (!c) return;
    const now = c.currentTime + delay;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(96, now);
    osc.frequency.exponentialRampToValueAtTime(140, now + 0.11);
    osc.frequency.exponentialRampToValueAtTime(84, now + 0.34);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(vol, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.36);
    osc.connect(gain);
    routeOut(gain, dest, 0.2);
    osc.start(now);
    osc.stop(now + 0.39);
  }

  function tablaNa(delay = 0, vol = 0.14, freq = 293.66, dest = null) {
    tone(freq, 0.19, 'triangle', vol, delay, freq * 1.01, 2800, 0.24, dest);
    tone(freq * 1.5, 0.11, 'sine', vol * 0.55, delay, null, 3600, 0.2, dest);
    noise(0.022, vol * 0.55, delay, 2400, 2.8, 'bandpass', null, 0.1, dest);
  }

  function tanpuraString(freq, dur = 3.2, delay = 0, vol = 0.055, dest = null) {
    const c = ensureGraph();
    if (!c) return;
    const now = c.currentTime + delay;
    const osc = c.createOscillator();
    const filter = c.createBiquadFilter();
    const gain = c.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, now);
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(freq * 2.1, now);
    filter.frequency.linearRampToValueAtTime(freq * 4.8, now + dur * 0.45);
    filter.frequency.linearRampToValueAtTime(freq * 1.9, now + dur);
    filter.Q.setValueAtTime(3.2, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(vol, now + 0.28);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(filter);
    filter.connect(gain);
    routeOut(gain, dest, 0.45);
    osc.start(now);
    osc.stop(now + dur + 0.05);
  }

  function sitarPluck(freq, dur = 0.85, delay = 0, vol = 0.11, bendFrom = null, dest = null) {
    const c = ensureGraph();
    if (!c) return;
    const now = c.currentTime + delay;
    const osc = c.createOscillator();
    const filter = c.createBiquadFilter();
    const gain = c.createGain();
    osc.type = 'sawtooth';
    if (bendFrom) {
      osc.frequency.setValueAtTime(bendFrom, now);
      osc.frequency.exponentialRampToValueAtTime(freq, now + 0.13);
    } else {
      osc.frequency.setValueAtTime(freq, now);
    }
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(freq * 3.5, now);
    filter.frequency.exponentialRampToValueAtTime(freq * 1.8, now + dur);
    filter.Q.setValueAtTime(3.8, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(vol, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(filter);
    filter.connect(gain);
    routeOut(gain, dest, 0.42);
    osc.start(now);
    osc.stop(now + dur + 0.05);
    tone(freq * 2, dur * 0.5, 'sine', vol * 0.3, delay + 0.01, null, 5000, 0.35, dest);
  }

  // Expressive Breathy Persian Ney (with gentle vibrato + air breath!)
  function neyNote(freq, dur = 1.6, delay = 0, vol = 0.085, glideFrom = null, dest = null) {
    const c = ensureGraph();
    if (!c) return;
    const now = c.currentTime + delay;
    const osc = c.createOscillator();
    const lfo = c.createOscillator();
    const lfoGain = c.createGain();
    const filter = c.createBiquadFilter();
    const gain = c.createGain();

    osc.type = 'triangle';
    if (glideFrom) {
      osc.frequency.setValueAtTime(glideFrom, now);
      osc.frequency.exponentialRampToValueAtTime(freq, now + 0.18);
    } else {
      osc.frequency.setValueAtTime(freq, now);
    }
    lfo.frequency.setValueAtTime(5.2, now);
    lfoGain.gain.setValueAtTime(freq * 0.014, now);
    lfo.connect(lfoGain);
    lfoGain.connect(osc.frequency);

    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(freq * 1.6, now);
    filter.Q.setValueAtTime(2.0, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(vol, now + 0.22);
    gain.gain.setValueAtTime(vol * 0.85, now + Math.max(0.26, dur - 0.3));
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    osc.connect(filter);
    filter.connect(gain);
    routeOut(gain, dest, 0.55);

    // Soft breath air layer for genuine reed-flute realism
    noise(dur * 0.85, vol * 0.28, delay + 0.05, freq * 2.2, 4.0, 'bandpass', null, 0.45, dest);

    osc.start(now);
    lfo.start(now);
    osc.stop(now + dur + 0.05);
    lfo.stop(now + dur + 0.05);
  }

  // ==================== REALISTIC CROWD APPLAUSE + "HOORAY!" CHEER & "AWWWW!" GROAN ====================
  function crowdCheer(intensity = 'medium') {
    const c = ensureGraph();
    if (!c) return;
    const isBig = intensity === 'big';
    const clapCount = isBig ? 48 : 26;
    const span = isBig ? 2.1 : 1.15;

    // 1. Multi-person staggered handclaps (genuine room applause!)
    for (let i = 0; i < clapCount; i++) {
      const t = 0.06 + Math.random() * span;
      const env = t < 0.25 ? t / 0.25 : t > span - 0.35 ? Math.max(0.2, (span + 0.06 - t) / 0.4) : 1;
      const cf = 980 + Math.random() * 1450;
      const v = (0.045 + Math.random() * 0.055) * env;
      noise(0.024 + Math.random() * 0.016, v, t, cf, 2.2 + Math.random() * 1.6, 'bandpass', cf * 0.72, 0.32);
    }

    // 2. Layered Crowd "Wooo / Hooray!" vocal formant cheers
    const voices = isBig ? [0.1, 0.24, 0.42, 0.68, 0.95] : [0.08, 0.22, 0.42];
    voices.forEach((delay, idx) => {
      const dur = isBig ? 0.65 : 0.45;
      const baseF = 240 + (idx % 3) * 75 + Math.random() * 40;
      const now = c.currentTime + delay;

      const osc = c.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(baseF, now);
      osc.frequency.exponentialRampToValueAtTime(baseF * 1.48, now + dur * 0.55);
      osc.frequency.exponentialRampToValueAtTime(baseF * 1.25, now + dur);

      // Vowel formant filter ("Oooo -> Aaaa / Hooray!")
      const formant = c.createBiquadFilter();
      formant.type = 'bandpass';
      formant.frequency.setValueAtTime(680 + idx * 90, now);
      formant.frequency.linearRampToValueAtTime(1450 + idx * 110, now + dur * 0.5);
      formant.Q.setValueAtTime(3.2, now);

      const gain = c.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.065, now + 0.09);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

      osc.connect(formant);
      formant.connect(gain);
      routeOut(gain, null, 0.45);
      osc.start(now);
      osc.stop(now + dur + 0.04);
    });

    // 3. Enthusiastic celebratory crowd whistle on big wins!
    if (isBig) {
      tone(1480, 0.24, 'sine', 0.075, 0.35, 2240, 4200, 0.4);
      tone(1680, 0.22, 'sine', 0.065, 0.85, 2480, 4600, 0.4);
    }
  }

  function crowdGroan(intensity = 'medium') {
    const c = ensureGraph();
    if (!c) return;
    const isBig = intensity === 'big';
    const dur = isBig ? 1.45 : 0.9;
    // Layered studio-audience sympathetic "Awwwwwww..." (downward vocal formants!)
    const pitches = isBig ? [260, 215, 185, 310, 158] : [250, 205, 175];
    pitches.forEach((p, idx) => {
      const delay = 0.08 + idx * 0.045;
      const now = c.currentTime + delay;
      const osc = c.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(p, now);
      osc.frequency.exponentialRampToValueAtTime(p * 0.68, now + dur);

      const formant = c.createBiquadFilter();
      formant.type = 'bandpass';
      formant.frequency.setValueAtTime(780 + idx * 45, now);
      formant.frequency.exponentialRampToValueAtTime(420, now + dur);
      formant.Q.setValueAtTime(3.6, now);

      const gain = c.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.062, now + 0.14);
      gain.gain.setValueAtTime(0.052, now + dur * 0.55);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

      osc.connect(formant);
      formant.connect(gain);
      routeOut(gain, null, 0.42);
      osc.start(now);
      osc.stop(now + dur + 0.05);
    });
    // Soft crowd murmur sigh
    noise(dur * 0.9, 0.055, 0.1, 680, 1.8, 'bandpass', 340, 0.38);
  }

  // ==================== 1. MENU / LOADING: 32-SECOND AUTHENTIC PERSIAN SUITE (8 EVOLVING SECTIONS!) ====================
  function playTombak68(dest, offset, volScale = 1.0) {
    const s = 0.333; // Relaxed, classy 6/8 tempo (6 beats = 2.0s)
    tombakTom(offset + 0 * s, 0.24 * volScale, dest);
    dafJingle(offset + 0 * s, 0.08 * volScale, 0.16, dest);
    tombakBak(offset + 2 * s, 0.13 * volScale, dest);
    tombakTom(offset + 3 * s, 0.19 * volScale, dest);
    tombakBak(offset + 4 * s, 0.12 * volScale, dest);
    tombakBak(offset + 5 * s, 0.14 * volScale, dest);
  }

  function scheduleMenuSection(dest) {
    // 8 sections x 4.0s = 32 FULL SECONDS of authentic evolving Persian music before looping!
    const sec = bgmSectionIdx % 8;
    const s = 0.333; // 12 eighth-notes = 4.0s

    if (sec === 0) {
      // Section 0: Soulful Daramad (Solo Tar + Breathy Ney — pure authentic Persian opening!)
      neyNote(P.D4, 2.2, 0.1, 0.075, P.C4, dest);
      tarPluck(P.D4, 1.1, 0.0, 0.19, dest);
      tarPluck(P.Ek4, 0.9, 0.75, 0.18, dest);
      tarPluck(P.Fs4, 1.0, 1.35, 0.2, dest);
      tarPluck(P.G4, 1.2, 2.1, 0.2, dest);
      tarPluck(P.Fs4, 0.8, 2.95, 0.17, dest);
      tarPluck(P.Ek4, 1.0, 3.4, 0.18, dest);
    } else if (sec === 1) {
      // Section 1: Santur enters with delicate Esfahan/Homayoun melody + soft Tombak heartbeat
      tombakTom(0.0, 0.18, dest);
      tombakTom(2.0, 0.18, dest);
      santurNote(P.D4, 1.2, 0.0, 0.16, dest);
      santurNote(P.Fs4, 1.0, 0.55, 0.15, dest);
      santurNote(P.G4, 1.1, 1.1, 0.17, dest);
      santurTremolo(P.A4, 5, 0.075, 1.75, 0.13, dest);
      santurNote(P.Bb4, 1.0, 2.55, 0.16, dest);
      santurNote(P.A4, 1.1, 3.2, 0.16, dest);
      neyNote(P.A4, 1.6, 2.0, 0.065, P.G4, dest);
    } else if (sec === 2) {
      // Section 2: Theatrical Shah-Gol 6/8 Tombak + Daf groove with Tar & Santur call-and-response!
      playTombak68(dest, 0.0, 0.9);
      playTombak68(dest, 2.0, 0.9);
      tarPluck(P.D4, 0.9, 0 * s, 0.19, dest);
      santurNote(P.Fs4, 0.9, 1 * s, 0.15, dest);
      tarPluck(P.G4, 0.9, 2 * s, 0.19, dest);
      santurNote(P.A4, 1.1, 3 * s, 0.17, dest);
      tarPluck(P.G4, 0.8, 5 * s, 0.16, dest);
      santurNote(P.Fs4, 0.9, 6 * s, 0.16, dest);
      tarPluck(P.Ek4, 0.9, 8 * s, 0.18, dest);
      santurNote(P.D4, 1.3, 9 * s, 0.17, dest);
    } else if (sec === 3) {
      // Section 3: Emotional Bidad high-register peak (D5 -> C5 -> Bb4 -> A4)
      playTombak68(dest, 0.0, 1.0);
      playTombak68(dest, 2.0, 0.95);
      neyNote(P.D5, 1.7, 0.2, 0.065, P.C5, dest);
      santurNote(P.A4, 0.9, 0 * s, 0.16, dest);
      santurNote(P.C5, 0.9, 2 * s, 0.17, dest);
      santurTremolo(P.D5, 5, 0.068, 3 * s, 0.14, dest);
      tarPluck(P.C5, 0.9, 6 * s, 0.18, dest);
      tarPluck(P.Bb4, 0.9, 8 * s, 0.18, dest);
      santurNote(P.A4, 1.2, 9 * s, 0.17, dest);
      tarPluck(P.G4, 0.9, 11 * s, 0.16, dest);
    } else if (sec === 4) {
      // Section 4: Calm breathing interlude (percussion rests so music never feels tiring!)
      neyNote(P.G4, 2.0, 0.15, 0.07, P.A4, dest);
      tarPluck(P.G4, 1.3, 0.0, 0.16, dest);
      santurNote(P.Fs4, 1.3, 1.1, 0.14, dest);
      tarPluck(P.Ek4, 1.3, 2.15, 0.16, dest);
      neyNote(P.D4, 1.6, 2.3, 0.065, P.Ek4, dest);
    } else if (sec === 5) {
      // Section 5: Playful rhythmic Chahar-Mezrab (Santur sparkling steps + soft Tombak)
      playTombak68(dest, 0.0, 0.8);
      playTombak68(dest, 2.0, 0.85);
      const run = [P.D4, P.Fs4, P.G4, P.A4, P.G4, P.Fs4, P.G4, P.A4, P.Bk4, P.A4, P.G4, P.Fs4];
      run.forEach((f, i) => {
        santurNote(f, 0.65, i * s, i % 3 === 0 ? 0.16 : 0.11, dest);
      });
    } else if (sec === 6) {
      // Section 6: Rich Shah-Gol ensemble phrase (Tar + Santur + Daf shimmer)
      playTombak68(dest, 0.0, 1.0);
      playTombak68(dest, 2.0, 0.95);
      dafJingle(1.0, 0.1, 0.22, dest);
      dafJingle(3.0, 0.1, 0.22, dest);
      tarPluck(P.A4, 1.0, 0 * s, 0.2, dest);
      santurNote(P.D5, 1.0, 2 * s, 0.17, dest);
      tarPluck(P.Cs5, 0.9, 4 * s, 0.18, dest);
      santurTremolo(P.Bb4, 4, 0.072, 6 * s, 0.14, dest);
      tarPluck(P.A4, 0.9, 8 * s, 0.18, dest);
      santurNote(P.Fs4, 1.0, 10 * s, 0.16, dest);
    } else {
      // Section 7: Graceful Persian Forud (cadence) + gentle breathing pause before loop
      tombakTom(0.0, 0.22, dest);
      tarPluck(P.G4, 1.0, 0.0, 0.18, dest);
      santurNote(P.Fs4, 1.0, 0.65, 0.16, dest);
      tarPluck(P.Ek4, 1.1, 1.3, 0.17, dest);
      santurNote(P.D4, 1.8, 1.95, 0.18, dest);
      tarPluck(P.D4, 1.6, 2.0, 0.17, dest);
      neyNote(P.D4, 1.6, 2.1, 0.06, P.Ek4, dest);
    }
    bgmSectionIdx++;
  }

  // ==================== 2. SEARCH / WAITING ROOM: SUSPENSEFUL MATCHMAKING AMBIENCE ====================
  function scheduleSearchSection(dest) {
    const sec = bgmSectionIdx % 4;
    tanpuraString(P.D3, 3.8, 0, 0.048, dest);
    tanpuraString(P.A3, 3.2, 0.5, 0.038, dest);

    tombakTom(0.0, 0.15, dest);
    tombakTom(0.32, 0.09, dest);
    tombakTom(2.0, 0.15, dest);
    tombakTom(2.32, 0.09, dest);

    if (sec === 0) {
      sitarPluck(P.A4, 1.0, 0.45, 0.075, P.G4, dest);
      santurNote(P.Bb4, 0.9, 1.6, 0.07, dest);
    } else if (sec === 1) {
      tarPluck(P.Fs4, 1.0, 0.6, 0.1, dest);
      santurNote(P.Ek4, 1.0, 2.3, 0.07, dest);
    } else if (sec === 2) {
      sitarPluck(P.D5, 1.0, 0.5, 0.07, P.Cs5, dest);
      neyNote(P.A4, 1.5, 1.7, 0.045, P.G4, dest);
    } else {
      // Quiet breathing bar
      tarPluck(P.D4, 1.2, 0.8, 0.09, dest);
      dafJingle(2.5, 0.045, 0.2, dest);
    }
    bgmSectionIdx++;
  }

  // ==================== 3. IN-GAME: 28-SECOND EVOLVING INDO-PERSIAN MYSTERY GROOVE ====================
  function scheduleGameSection(dest) {
    // 7 distinct sections: 4.0s normal, 2.9s tense (Match Point / Shah-Gol — like Clash Royale final 60s!)
    const sec = bgmSectionIdx % 7;
    const isTense = gameIntensity === 'tense';
    const s = isTense ? 0.362 : 0.5; // 8 beats = 2.9s (tense) or 4.0s (normal)

    // Warm Tanpura drone
    tanpuraString(P.D3, s * 7.8, 0.0, isTense ? 0.055 : 0.046, dest);
    tanpuraString(P.A3, s * 6.5, s * 1.0, isTense ? 0.044 : 0.036, dest);

    // Subtle Indian Tabla (Ge + Na) + Persian Tombak pulse (rests lightly on section 4 in normal mode)
    if (isTense || sec !== 4) {
      tablaGe(0 * s, isTense ? 0.22 : 0.17, dest);
      tablaNa(1 * s, isTense ? 0.12 : 0.09, P.D4, dest);
      tombakBak(1.5 * s, isTense ? 0.09 : 0.06, dest);
      tablaGe(2 * s, isTense ? 0.17 : 0.13, dest);
      tablaNa(3 * s, isTense ? 0.12 : 0.095, P.D4, dest);
      if (isTense) dafJingle(3 * s, 0.075, 0.14, dest);
      tablaGe(4 * s, isTense ? 0.21 : 0.16, dest);
      tombakBak(4.5 * s, isTense ? 0.09 : 0.06, dest);
      tablaNa(5 * s, isTense ? 0.12 : 0.09, P.D4, dest);
      tablaGe(6 * s, isTense ? 0.19 : 0.14, dest);
      tablaNa(7 * s, isTense ? 0.11 : 0.08, P.Eb4, dest);
      if (isTense) tombakBak(7.5 * s, 0.1, dest);
    } else {
      tombakTom(0.0, 0.14, dest);
      tombakTom(2.0, 0.12, dest);
    }

    if (sec === 0) {
      sitarPluck(P.D4, 0.85, 0.6 * s, 0.085, null, dest);
      sitarPluck(P.Fs4, 0.85, 2.8 * s, 0.09, P.Eb4, dest);
      tarPluck(P.G4, 0.85, 5.0 * s, 0.11, dest);
    } else if (sec === 1) {
      neyNote(P.A4, s * 3.8, 0.5 * s, 0.05, P.G4, dest);
      sitarPluck(P.Bb4, 0.9, 3.2 * s, 0.085, P.A4, dest);
      tarPluck(P.Fs4, 0.85, 5.8 * s, 0.11, dest);
    } else if (sec === 2) {
      santurNote(P.Ek4, 0.95, 2.2 * s, 0.075, dest);
      santurNote(P.D4, 1.0, 5.5 * s, 0.075, dest);
    } else if (sec === 3) {
      sitarPluck(P.D5, 0.95, 0.8 * s, 0.085, P.Cs5, dest);
      tarPluck(P.Bb4, 0.85, 3.2 * s, 0.11, dest);
      sitarPluck(P.A4, 0.95, 5.2 * s, 0.085, P.Bb4, dest);
    } else if (sec === 4) {
      neyNote(P.Eb4, s * 3.6, 0.4 * s, 0.052, P.Fs4, dest);
      tarPluck(P.D4, 1.1, 3.4 * s, 0.11, dest);
      santurNote(P.A4, 1.0, 5.8 * s, 0.075, dest);
    } else if (sec === 5) {
      tarPluck(P.G4, 0.8, 0.6 * s, 0.11, dest);
      sitarPluck(P.Fs4, 0.9, 2.8 * s, 0.085, P.G4, dest);
      sitarPluck(P.Eb4, 0.9, 5.2 * s, 0.085, P.Fs4, dest);
    } else {
      santurNote(P.Ek4, 0.95, 0.8 * s, 0.08, dest);
      tarPluck(P.D4, 1.2, 3.2 * s, 0.12, dest);
      dafJingle(6.2 * s, 0.055, 0.16, dest);
    }
    bgmSectionIdx++;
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
    bgmSectionIdx = 0;

    const bus = c.createGain();
    const targetGain = mode === 'menu' ? 0.85 : mode === 'search' ? 0.76 : 0.66;
    bus.gain.setValueAtTime(0.001, c.currentTime);
    bus.gain.linearRampToValueAtTime(targetGain, c.currentTime + 0.55);
    bus.connect(bgmDuckBus);
    activeModeBus = bus;

    if (mode === 'menu') {
      scheduleMenuSection(bus);
      bgmLoopTimer = setInterval(() => {
        if (activeBgmMode !== 'menu' || !enabled || !activeModeBus) return;
        scheduleMenuSection(activeModeBus);
      }, 4000);
    } else if (mode === 'search') {
      scheduleSearchSection(bus);
      bgmLoopTimer = setInterval(() => {
        if (activeBgmMode !== 'search' || !enabled || !activeModeBus) return;
        scheduleSearchSection(activeModeBus);
      }, 4000);
    } else if (mode === 'game') {
      const intervalMs = gameIntensity === 'tense' ? 2900 : 4000;
      scheduleGameSection(bus);
      bgmLoopTimer = setInterval(() => {
        if (activeBgmMode !== 'game' || !enabled || !activeModeBus) return;
        scheduleGameSection(activeModeBus);
      }, intervalMs);
    }
  }

  function applyVoiceDuck(duck) {
    realDuckTarget = duck ? 0.14 : 1.0;
    if (canPlayMp3 || canPlayOgg) startRealBgmFadeLoop();
    if (!ctx || !bgmDuckBus) return;
    const now = ctx.currentTime;
    try {
      bgmDuckBus.gain.cancelScheduledValues(now);
      bgmDuckBus.gain.setValueAtTime(Math.max(0.01, bgmDuckBus.gain.value), now);
      if (duck) {
        bgmDuckBus.gain.linearRampToValueAtTime(0.16, now + 0.35);
      } else {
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
      } else if (!hasRealBgm(currentBgmMode) && currentBgmMode !== 'none') {
        startBgmLoop(currentBgmMode);
      }
      if (canPlayMp3 || canPlayOgg) {
        if (enabled && hasRealBgm(currentBgmMode)) getRealBgmTrack(currentBgmMode);
        startRealBgmFadeLoop();
      }
    },
    isEnabled() {
      return enabled;
    },

    // True mobile background pause: immediately silences ALL BGM + SFX + Web Audio, resumes cleanly on return!
    setBackgroundPaused(paused) {
      const next = !!paused;
      if (next === bgPaused) return;
      bgPaused = next;
      if (bgPaused) {
        if (realBgmFadeTimer) {
          clearInterval(realBgmFadeTimer);
          realBgmFadeTimer = null;
        }
        Object.values(realBgmTracks).forEach((a) => {
          try { if (a && !a.paused) a.pause(); } catch {}
        });
        activeSfxAudios.forEach((a) => {
          try { a.pause(); } catch {}
        });
        activeSfxAudios.clear();
        stopActiveBgm(0.05);
        if (ctx && ctx.state === 'running') {
          ctx.suspend().catch(() => {});
        }
      } else {
        if (ctx && ctx.state === 'suspended') {
          ctx.resume().catch(() => {});
        }
        if (enabled && currentBgmMode !== 'none') {
          if (canPlayOgg) {
            const tr = getRealBgmTrack(currentBgmMode);
            if (tr && tr.paused) tr.play().catch(() => {});
            startRealBgmFadeLoop();
          } else {
            startBgmLoop(currentBgmMode);
          }
        }
      }
    },

    setMusicVolume(v) {
      musicVol = Math.max(0, Math.min(1, Number(v) || 0));
      try { localStorage.setItem('gyp_music_vol', String(musicVol)); } catch {}
      if (bgmVolBus && ctx) {
        bgmVolBus.gain.setTargetAtTime(musicVol, ctx.currentTime, 0.04);
      }
      if (canPlayMp3 || canPlayOgg) startRealBgmFadeLoop();
    },
    getMusicVolume() {
      return musicVol;
    },
    setSfxVolume(v) {
      sfxVol = Math.max(0, Math.min(1, Number(v) || 0));
      try { localStorage.setItem('gyp_sfx_vol', String(sfxVol)); } catch {}
      if (sfxVolBus && ctx) {
        sfxVolBus.gain.setTargetAtTime(sfxVol, ctx.currentTime, 0.04);
      }
    },
    getSfxVolume() {
      return sfxVol;
    },

    // Shift gameplay BGM tempo between 'normal' and 'tense' (Match Point / Shah-Gol!)
    setGameIntensity(level) {
      const next = level === 'tense' ? 'tense' : 'normal';
      if (next === gameIntensity) return;
      gameIntensity = next;
      if (hasRealBgm('game')) startRealBgmFadeLoop();
      if (!hasRealBgm('game') && activeBgmMode === 'game' && enabled) {
        stopActiveBgm(0.35);
        startBgmLoop('game');
      }
    },

    setBgmMode(mode, fadeSec = 0.75) {
      currentBgmMode = mode || 'none';
      if (hasRealBgm(currentBgmMode)) {
        stopActiveBgm(0.2);
        if (enabled && currentBgmMode !== 'none') {
          const tr = getRealBgmTrack(currentBgmMode);
          if (tr && tr.paused) tr.play().catch(() => {});
        }
        startRealBgmFadeLoop();
        return;
      }
      if (canPlayMp3 || canPlayOgg) startRealBgmFadeLoop();
      if (!enabled || currentBgmMode === 'none') {
        stopActiveBgm(fadeSec);
        return;
      }
      const c = ensureGraph();
      if (c && c.state === 'running') {
        startBgmLoop(currentBgmMode);
      }
    },

    startLoadingTheme() {
      this.setBgmMode('menu');
    },
    stopLoadingTheme(fadeSec = 0.8) {
      this.setBgmMode('none', fadeSec);
    },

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
        voiceDuckReleaseTimer = setTimeout(() => {
          voiceDuckReleaseTimer = null;
          voiceDuckActive = false;
          applyVoiceDuck(false);
        }, 950);
      }
    },

    avatarSpinTick(idx = 0) {
      const pitches = [660, 740, 820, 700, 780];
      const f = pitches[idx % pitches.length];
      tone(f, 0.032, 'sine', 0.048, 0, f * 0.78, 2200, 0.08);
      noise(0.018, 0.025, 0, 2200, 2.4, 'bandpass', null, 0.05);
    },

    opponentLocked() {
      tombakTom(0, 0.3);
      santurNote(P.D5, 0.55, 0.02, 0.16);
      santurNote(P.Fs5, 0.65, 0.09, 0.17);
    },

    shahGol() {
      tombakTom(0, 0.42);
      tombakBak(0.08, 0.22);
      tombakBak(0.15, 0.24);
      tombakTom(0.22, 0.45);
      dafJingle(0.22, 0.18, 0.28);
      tarPluck(P.D4, 0.6, 0.04, 0.2);
      santurNote(P.Fs4, 0.6, 0.12, 0.17);
      santurNote(P.A4, 0.7, 0.2, 0.18);
      santurTremolo(P.D5, 6, 0.055, 0.28, 0.15);
      neyNote(P.D4, 1.1, 0.22, 0.1);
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
      santurNote(P.A4, 0.55, 0.04, 0.16);
      santurNote(P.Cs5, 0.6, 0.11, 0.16);
      santurNote(P.D5, 0.75, 0.18, 0.18);
    },

    matchFound() {
      tombakTom(0, 0.4);
      tombakBak(0.11, 0.22);
      tombakTom(0.22, 0.44);
      dafJingle(0.22, 0.18, 0.3);
      tone(196, 0.34, 'sawtooth', 0.12, 0, 220, 1400, 0.3);
      santurNote(P.A4, 0.6, 0.12, 0.17);
      santurNote(P.Cs5, 0.6, 0.22, 0.17);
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
        santurNote(440 + i * 110, 0.42, d + 0.02, 0.12);
      });
    },

    card() {
      tombakTom(0, 0.3);
      noise(0.1, 0.18, 0, 1900, 1.2, 'bandpass', 3800, 0.24);
      santurNote(P.D5, 0.55, 0.04, 0.16);
      santurNote(880.0, 0.65, 0.11, 0.17);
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
      santurNote(1046.5, 0.5, 0, 0.16);
      santurNote(1318.5, 0.55, 0.08, 0.16);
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
      tarPluck(P.A4, 0.45, 0.02, 0.18);
      tone(440, 0.14, 'sine', 0.14, 0.02, 740, 3400, 0.24);
      tarPluck(P.D5, 0.5, 0.14, 0.18);
    },

    defuse() {
      noise(0.18, 0.22, 0, 3200, 1.5, 'bandpass', 500, 0.28);
      tone(920, 0.13, 'sawtooth', 0.15, 0, 320, 2800, 0.26);
      tone(520, 0.18, 'sawtooth', 0.15, 0.09, 160, 2200, 0.26);
      tombakTom(0.18, 0.34);
    },

    // Crisp airy "poof!" + bright Santur bell on successful Pooch!
    pooch() {
      noise(0.11, 0.17, 0, 1400, 1.1, 'bandpass', 520, 0.16);
      tombakBak(0.02, 0.16);
      tone(380, 0.08, 'sine', 0.18, 0.02, 660, 3800, 0.2);
      santurNote(783.99, 0.45, 0.06, 0.16);
      santurNote(1046.5, 0.5, 0.13, 0.15);
    },

    // Real recorded metal coin drop on wood (+ golden shimmer fallback!)
    coinDrop() {
      if (playRealSfx('coinDrop', 0.9)) return;
      const hits = [0, 0.11, 0.19, 0.25];
      hits.forEach((d, idx) => {
        const vol = 0.15 * Math.pow(0.74, idx);
        tone(2637.02, 0.22 - idx * 0.03, 'sine', vol, d, null, 7200, 0.38);
        tone(3951.07, 0.16 - idx * 0.02, 'sine', vol * 0.65, d + 0.004, null, 8200, 0.35);
        noise(0.014, vol * 0.5, d, 5800, 3.0, 'bandpass', null, 0.12);
      });
    },

    // Crisp parchment paper-flip rustle for opening/closing modals & scrolls!
    paperRustle() {
      noise(0.085, 0.13, 0, 1600, 1.3, 'bandpass', 3400, 0.15);
      noise(0.065, 0.09, 0.045, 2800, 1.8, 'bandpass', 1400, 0.12);
    },

    // Short theatrical studio-audience "OOOOH!" gasp (on timeout or dramatic defuse!)
    audienceGasp() {
      const c = ensureGraph();
      if (!c) return;
      [290, 240, 345].forEach((p, i) => {
        const now = c.currentTime + i * 0.03;
        const osc = c.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(p * 0.9, now);
        osc.frequency.exponentialRampToValueAtTime(p * 1.18, now + 0.18);
        osc.frequency.exponentialRampToValueAtTime(p * 0.82, now + 0.55);
        const f = c.createBiquadFilter();
        f.type = 'bandpass';
        f.frequency.setValueAtTime(620 + i * 60, now);
        f.frequency.linearRampToValueAtTime(980, now + 0.2);
        f.frequency.linearRampToValueAtTime(520, now + 0.55);
        f.Q.setValueAtTime(3.2, now);
        const g = c.createGain();
        g.gain.setValueAtTime(0.0001, now);
        g.gain.linearRampToValueAtTime(0.06, now + 0.08);
        g.gain.exponentialRampToValueAtTime(0.0001, now + 0.58);
        osc.connect(f);
        f.connect(g);
        routeOut(g, null, 0.4);
        osc.start(now);
        osc.stop(now + 0.62);
      });
      noise(0.24, 0.065, 0.02, 1100, 1.8, 'bandpass', 620, 0.3);
    },

    // Round Win + REAL Human Crowd Clapping & "Hooray!"
    golWin() {
      tombakTom(0, 0.34);
      santurNote(523.25, 0.5, 0.02, 0.15);
      santurNote(659.25, 0.5, 0.1, 0.16);
      santurNote(783.99, 0.6, 0.18, 0.17);
      if (!playRealSfx('cheer', 0.85, 2.3)) crowdCheer('medium');
    },

    // EPIC Tak-Gol + REAL Human Cheering & Applause!
    takzarb() {
      tone(110, 0.32, 'sine', 0.32, 0, 52, 500, 0.2);
      tombakTom(0, 0.42);
      dafJingle(0.14, 0.2, 0.35);
      [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((n, idx) => {
        santurNote(n, 0.55, idx * 0.06, 0.15);
      });
      if (!playRealSfx('cheer', 0.95, 2.8)) crowdCheer('big');
    },

    // Round Lose + REAL Famous Comic Sad Trombone + Sympathetic Groan!
    lose() {
      tombakTom(0, 0.24);
      if (!playRealSfx('sadTrombone', 0.82, 2.3)) {
        tone(349.23, 0.2, 'sawtooth', 0.1, 0, 325, 1450, 0.28);
        tone(311.13, 0.2, 'sawtooth', 0.1, 0.18, 290, 1350, 0.28);
        tone(277.18, 0.44, 'sawtooth', 0.11, 0.36, 232, 1150, 0.32);
      }
      crowdGroan('medium');
    },

    // GRAND Final Match WIN + REAL 500-Person Standing-Ovation Applause & Cheering!
    matchWin() {
      tombakTom(0, 0.4);
      dafJingle(0, 0.18, 0.28);
      santurTremolo(1046.5, 6, 0.055, 0.25, 0.14);
      chord([523.25, 659.25, 783.99, 1046.5], 0.85, 'triangle', 0.1, 0.25, 5200, 0.5);
      const played1 = playRealSfx('cheer', 0.92, 5.2);
      const played2 = playRealSfx('applause', 0.8, 5.5);
      if (!played1 && !played2) crowdCheer('big');
    },

    // DRAMATIC Final Match LOSE + REAL Famous Sad Trombone + Disappointed Crowd "Awwww..."!
    matchLose() {
      tombakTom(0, 0.34);
      if (!playRealSfx('sadTrombone', 0.95)) {
        neyNote(P.Ek4, 0.7, 0.04, 0.1, P.Fs4);
        neyNote(P.D4, 1.2, 0.62, 0.1, P.Ek4);
      }
      crowdGroan('big');
    },

    tick(urgent = false) {
      tombakBak(0, urgent ? 0.2 : 0.13);
      tone(urgent ? 1080 : 840, 0.04, 'triangle', urgent ? 0.13 : 0.08, 0, 540, 3200, 0.14);
      if (urgent) {
        tone(1320, 0.045, 'triangle', 0.12, 0.09, 760, 3600, 0.16);
      }
    },

    yourTurn() {
      santurNote(P.D5, 0.48, 0, 0.16);
      santurNote(880.0, 0.58, 0.09, 0.18);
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
      santurNote(1046.5, 0.35, 0.05, 0.12);
    },
  };
})();
