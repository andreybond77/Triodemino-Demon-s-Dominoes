document.querySelectorAll('.menu-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    window.location.href = btn.dataset.page;
  });
});

document.getElementById('exitBtn').addEventListener('click', () => {
  window.location.href = '../index.html';
});

// Показать текущую сложность
(function showDifficulty() {
  const hint = document.getElementById('difficultyHint');
  if (!hint || !window.TriominoSettings) return;
  hint.textContent = window.TriominoSettings.difficultyLabel(
    window.TriominoSettings.getDifficulty()
  );
})();