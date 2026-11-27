document.getElementById('menuBtn').addEventListener('click', () => {
  window.location.href = 'pages/menu.html';
});

// ============ Service Worker registration ============
const badge = document.getElementById('offlineBadge');

function hideBadgeSoon() {
  if (!badge) return;
  setTimeout(() => { badge.style.opacity = '0'; }, 2500);
}

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js')
      .then((reg) => {
        if (badge) {
          if (reg.active) {
            badge.textContent = 'готово к оффлайн-игре';
          } else {
            badge.textContent = 'кэширование для оффлайна…';
          }
        }
        hideBadgeSoon();
      })
      .catch(() => {
        if (badge) {
          badge.textContent = 'оффлайн недоступен';
          hideBadgeSoon();
        }
      });
  });
} else if (badge) {
  badge.style.display = 'none';
}