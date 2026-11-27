(function () {
  const stats = TriominoStats.load();

  document.getElementById('totalGames').textContent = stats.totalGames;
  document.getElementById('wins').textContent       = stats.wins;
  document.getElementById('losses').textContent     = stats.losses;
  document.getElementById('draws').textContent      = stats.draws;
  document.getElementById('avgScore').textContent   = TriominoStats.averageScore();
  document.getElementById('bestStreak').textContent = stats.bestStreak;

  const list = document.getElementById('historyList');
  if (list) {
    if (!stats.history.length) {
      list.innerHTML = '<div class="stats-history-row"><span>Пока нет сыгранных партий</span></div>';
    } else {
      const labels = { win: 'Победа', lose: 'Поражение', draw: 'Ничья' };
      list.innerHTML = stats.history.map((h) => {
        const d = new Date(h.date);
        const dateStr = d.toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit' })
          + ' ' + d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
        return `<div class="stats-history-row">
          <span>${dateStr}</span>
          <span class="h-result ${h.result}">${labels[h.result] || h.result} (${h.score})</span>
        </div>`;
      }).join('');
    }
  }

  document.getElementById('resetBtn').addEventListener('click', () => {
    if (confirm('Сбросить всю статистику? Это действие необратимо.')) {
      TriominoStats.reset();
      location.reload();
    }
  });

  document.getElementById('exitBtn').addEventListener('click', () => {
    window.location.href = 'menu.html';
  });
})();