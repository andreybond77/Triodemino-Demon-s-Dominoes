// ============================================
// TRIOMINO — звуковой модуль (Web Audio API)
// ============================================
(function () {
  'use strict';

  let audioCtx = null;
  let masterGain = null;
  let muted = false;

  function ensureCtx() {
    if (audioCtx) return audioCtx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    audioCtx = new AC();
    masterGain = audioCtx.createGain();
    masterGain.gain.value = muted ? 0 : 0.5;
    masterGain.connect(audioCtx.destination);
    return audioCtx;
  }

  function unlock() {
    const ctx = ensureCtx();
    if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
  }

  function setMuted(v) {
    muted = !!v;
    if (masterGain && audioCtx) {
      masterGain.gain.setTargetAtTime(muted ? 0 : 0.5, audioCtx.currentTime, 0.01);
    }
  }
  function isMuted() { return muted; }

  function beep({ freq = 440, dur = 0.12, type = 'sine', gain = 0.3, slideTo = null, delay = 0 }) {
    try {
      const ctx = ensureCtx();
      if (!ctx || muted) return;
      const t0 = ctx.currentTime + delay;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, t0);
      if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(gain, t0 + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(g); g.connect(masterGain);
      osc.start(t0); osc.stop(t0 + dur + 0.02);
    } catch (_) { /* ignore */ }
  }

  function tileSelect()  { beep({ freq: 660, dur: 0.08, type: 'triangle', gain: 0.25 }); }
  function permute()     { beep({ freq: 520, dur: 0.1,  type: 'square',   gain: 0.18, slideTo: 780 }); }
  function tileRotate()  { beep({ freq: 380, dur: 0.12, type: 'sawtooth', gain: 0.15, slideTo: 620 }); }
  function sliderTick()  { beep({ freq: 900, dur: 0.03, type: 'sine',     gain: 0.08 }); }
  function invalid()     { beep({ freq: 220, dur: 0.18, type: 'sawtooth', gain: 0.25, slideTo: 110 }); }
  function drawFromDeck(){ beep({ freq: 480, dur: 0.1,  type: 'triangle', gain: 0.2,  slideTo: 720 }); }
  function computerMove(){ beep({ freq: 300, dur: 0.15, type: 'square',   gain: 0.2 }); }

  function placeTile(contacts = 1) {
    beep({ freq: 180, dur: 0.08, type: 'sine', gain: 0.35 });
    const base = 440;
    for (let i = 0; i < Math.min(contacts, 3); i++) {
      beep({ freq: base * Math.pow(2, i / 3), dur: 0.14, type: 'triangle', gain: 0.15, delay: 0.03 * i });
    }
  }

  function win()  { [523, 659, 784, 1047].forEach((f, i) => beep({ freq: f, dur: 0.18, type: 'triangle', gain: 0.25, delay: i * 0.1 })); }
  function lose() { [440, 349, 262].forEach((f, i) => beep({ freq: f, dur: 0.22, type: 'sawtooth', gain: 0.22, delay: i * 0.12 })); }
  function draw() { [440, 494, 440].forEach((f, i) => beep({ freq: f, dur: 0.15, type: 'sine', gain: 0.2, delay: i * 0.1 })); }

  window.TriominoAudio = {
    unlock, setMuted, isMuted,
    tileSelect, permute, tileRotate, sliderTick, invalid,
    drawFromDeck, computerMove, placeTile,
    win, lose, draw
  };
})();