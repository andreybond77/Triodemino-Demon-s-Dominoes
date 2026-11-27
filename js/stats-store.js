// ============================================
// Хранилище статистики Triomino (localStorage)
// ============================================
(function (global) {
  'use strict';
  const KEY = 'triomino_stats_v1';
  const HISTORY_LIMIT = 10;

  const EMPTY = {
    totalGames: 0,
    wins: 0,
    losses: 0,
    draws: 0,
    totalScore: 0,
    currentStreak: 0,
    bestStreak: 0,
    history: []
  };

  function safeGet() { try { return localStorage.getItem(KEY); } catch (_) { return null; } }
  function safeSet(v) { try { localStorage.setItem(KEY, v); } catch (_) { /* ignore */ } }

  function load() {
    try {
      const raw = safeGet();
      if (!raw) return { ...EMPTY, history: [] };
      const parsed = JSON.parse(raw);
      return {
        ...EMPTY,
        ...parsed,
        history: Array.isArray(parsed.history) ? parsed.history : []
      };
    } catch (_) {
      return { ...EMPTY, history: [] };
    }
  }

  function save(stats) { safeSet(JSON.stringify(stats)); }

  function recordGame(result, playerScore) {
    const stats = load();
    stats.totalGames += 1;
    if (result === 'win') {
      stats.wins += 1;
      stats.currentStreak += 1;
      if (stats.currentStreak > stats.bestStreak) stats.bestStreak = stats.currentStreak;
    } else if (result === 'lose') {
      stats.losses += 1;
      stats.currentStreak = 0;
    } else if (result === 'draw') {
      stats.draws += 1;
      stats.currentStreak = 0;
    }
    if (typeof playerScore === 'number' && !isNaN(playerScore)) {
      stats.totalScore += playerScore;
    }
    stats.history.unshift({
      date: Date.now(),
      result,
      score: typeof playerScore === 'number' ? playerScore : 0
    });
    if (stats.history.length > HISTORY_LIMIT) {
      stats.history.length = HISTORY_LIMIT;
    }
    save(stats);
    return stats;
  }

  function reset() {
    save({ ...EMPTY, history: [] });
    return { ...EMPTY, history: [] };
  }

  function averageScore() {
    const s = load();
    if (!s.totalGames) return 0;
    return Math.round((s.totalScore / s.totalGames) * 10) / 10;
  }

  global.TriominoStats = { load, recordGame, reset, averageScore };
})(window);