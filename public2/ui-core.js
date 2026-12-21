/**
 * Chargé avant script.js : suit les appels à l'API pour animer le bandeau,
 * remonter les erreurs d'accès et alimenter les chiffres de l'accueil.
 */
(() => {
  const nativeFetch = window.fetch.bind(window);
  const COUNTERS = { '/api/members': 'members', '/api/channels': 'channels', '/api/roles': 'roles' };
  let pending = 0;
  let lastAccessError = 0;

  const setPending = delta => {
    pending = Math.max(0, pending + delta);
    document.documentElement.classList.toggle('is-loading', pending > 0);
  };

  window.fetch = async (input, options) => {
    const url = new URL(typeof input === 'string' ? input : input.url || input, location.href);
    const isApi = url.origin === location.origin && url.pathname.startsWith('/api/');
    if (!isApi) return nativeFetch(input, options);

    setPending(1);
    try {
      const response = await nativeFetch(input, options);

      if (response.status === 401) {
        document.dispatchEvent(new CustomEvent('dashboard:logged-out'));
      } else if ((response.status === 403 || response.status === 503) && Date.now() - lastAccessError > 3000) {
        lastAccessError = Date.now();
        response.clone().json().then(data => window.showToast?.(data.error || 'Accès refusé', true)).catch(() => {});
      }

      const counter = COUNTERS[url.pathname];
      if (counter && response.ok) {
        response.clone().json().then(list => {
          if (Array.isArray(list)) {
            document.dispatchEvent(new CustomEvent('dashboard:count', {
              detail: { counter, value: counter === 'channels' ? list.filter(c => c.type !== 4).length : list.length }
            }));
          }
        }).catch(() => {});
      }
      return response;
    } finally {
      setPending(-1);
    }
  };
})();
