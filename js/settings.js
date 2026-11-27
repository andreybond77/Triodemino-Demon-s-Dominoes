// ============================================
// Triomino — настройки (localStorage)
// Экспорт: window.TriominoSettings
// ============================================
(function (global) {
  'use strict';

  const KEY = 'triomino_settings_v1';
  const DEFAULTS = { difficulty: 'normal' };
  const VALID = ['easy', 'normal', 'hard'];

  function safeGet() {
    try { return localStorage.getItem(KEY); } catch (_) { return null; }
  }
  function safeSet(v) {
    try { localStorage.setItem(KEY, v); } catch (_) { /* ignore */ }
  }

  function load() {
    try {
      const raw = safeGet();
      if (!raw) return { ...DEFAULTS };
      const parsed = JSON.parse(raw);
      const difficulty = VALID.includes(parsed.difficulty) ? parsed.difficulty : DEFAULTS.difficulty;
      return { ...DEFAULTS, difficulty };
    } catch (_) {
      return { ...DEFAULTS };
    }
  }

  function save(patch) {
    const next = { ...load(), ...patch };
    if (!VALID.includes(next.difficulty)) next.difficulty = DEFAULTS.difficulty;
    safeSet(JSON.stringify(next));
    return next;
  }

  function getDifficulty() { return load().difficulty; }
  function setDifficulty(d) {
    if (!VALID.includes(d)) return getDifficulty();
    save({ difficulty: d });
    return d;
  }

  const LABELS = {
    easy:   'Easy',
    normal: 'Normal',
    hard:   'Hard'
  };
  function difficultyLabel(d) { return LABELS[d] || LABELS.normal; }

  global.TriominoSettings = {
    load, save, getDifficulty, setDifficulty, difficultyLabel,
    DIFFICULTIES: VALID.slice()
  };
})(window);