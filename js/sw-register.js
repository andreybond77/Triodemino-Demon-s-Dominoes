// ============================================
// Triomino — регистрация Service Worker
// Работает и из корня, и из /pages/
// ============================================
(function () {
  if (!('serviceWorker' in navigator)) return;

  // Определяем корень по location: если мы в /pages/ — SW в корне на уровень выше.
  const inPages = /\/pages\//.test(location.pathname);
  const swUrl = inPages ? '../sw.js' : './sw.js';
  const scope = inPages ? '../' : './';

  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register(swUrl, { scope })
      .then((reg) => {
        console.info('[SW] registered:', reg.scope);

        // Если ждёт активации — активируем сразу.
        if (reg.waiting) reg.waiting.postMessage('SKIP_WAITING');

        reg.addEventListener('updatefound', () => {
          const nw = reg.installing;
          if (!nw) return;
          nw.addEventListener('statechange', () => {
            if (nw.state === 'installed' && navigator.serviceWorker.controller) {
              console.info('[SW] Новая версия готова к активации');
            }
          });
        });
      })
      .catch((e) => {
        // Не глотаем молча — иначе причина невидна.
        console.error('[SW] register failed', e);
      });
  });

  // Когда новый SW берёт контроль — можно перезагрузить страницу,
  // чтобы все ресурсы шли уже через него. Делаем это один раз.
  let refreshing = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (refreshing) return;
    refreshing = true;
    // Мягкая перезагрузка — без потери состояния игры не получится,
    // поэтому просто информируем; при желании можно location.reload().
    console.info('[SW] controller changed — новая версия активна');
  });

  navigator.serviceWorker.ready.then(() => {
    window.dispatchEvent(new Event('sw-ready'));
  });
})();