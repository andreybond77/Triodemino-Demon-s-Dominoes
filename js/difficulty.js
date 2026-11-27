(function () {
  'use strict';

  const list = document.getElementById('difficultyList');
  if (!list || !window.TriominoSettings) return;

  const current = window.TriominoSettings.getDifficulty();

  function applySelection(level) {
    list.querySelectorAll('.difficulty-card').forEach((card) => {
      card.classList.toggle('selected', card.dataset.level === level);
    });
  }

  applySelection(current);

  list.addEventListener('click', (e) => {
    const card = e.target.closest('.difficulty-card');
    if (!card) return;
    const level = card.dataset.level;
    if (!level) return;
    window.TriominoSettings.setDifficulty(level);
    applySelection(level);
    if (navigator.vibrate) {
      try { navigator.vibrate(15); } catch (_) {}
    }
  });

  document.getElementById('exitBtn').addEventListener('click', () => {
    window.location.href = 'menu.html';
  });
})();