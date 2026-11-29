// Цели Яндекс.Метрики для кнопок покупки: заявка и самостоятельное подключение.
(function () {
  document.addEventListener('click', function (e) {
    var el = e.target.closest ? e.target.closest('[data-goal]') : null;
    if (!el || typeof window.ym !== 'function') return;
    var params = el.getAttribute('data-pack') ? { pack: el.getAttribute('data-pack') } : undefined;
    window.ym(113576256, 'reachGoal', el.getAttribute('data-goal'), params);
  });
})();
