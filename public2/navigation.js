/**
 * Navigation du dashboard : choix du serveur, accueil, menu, recherche, barre d'enregistrement.
 * script.js garde le contenu des onglets et réagit aux clics sur .tab-btn.
 */
document.addEventListener('DOMContentLoaded', () => {
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

  const tabs = $$('.tab-btn').map(button => ({
    id: button.dataset.tab,
    button,
    group: button.closest('.nav-group'),
    label: button.textContent.trim(),
    description: button.dataset.desc || '',
    icon: $('i', button).className
  }));
  const byId = new Map(tabs.map(tab => [tab.id, tab]));
  // Des balises mal fermées dans index.html font sortir certains onglets de leur conteneur.
  const settings = $('#config-forms');
  settings.append(...$$('.tab-content').filter(tab => tab.parentElement !== settings));

  const calmMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const phone = matchMedia('(max-width: 1024px)');

  // Le stockage du navigateur peut être indisponible (navigation privée) : ce n'est qu'un confort.
  const store = {
    get(key, fallback) { try { return JSON.parse(localStorage.getItem(`bagbot.${key}`)) ?? fallback; } catch (_) { return fallback; } },
    set(key, value) { try { localStorage.setItem(`bagbot.${key}`, JSON.stringify(value)); } catch (_) {} }
  };

  // ─── Vues : servers → home → config ───────────────────────────────────────
  let guildId = null;
  let currentTab = null;

  function setView(view) {
    const change = () => {
      document.body.dataset.view = view;
      $$('.bottom-nav [data-action="home"], .nav-home').forEach(b => b.classList.toggle('current', view === 'home'));
      $('.bottom-nav [data-open-tab]').classList.toggle('current', view === 'config' && currentTab === 'tab-assistant');
      window.scrollTo({ top: 0, behavior: 'instant' });
    };
    if (document.startViewTransition && !calmMotion.matches && document.body.dataset.view !== view) {
      // Une navigation très rapide interrompt l'animation précédente : c'est sans conséquence.
      const transition = document.startViewTransition(change);
      transition.ready.catch(() => {});
      transition.finished.catch(() => {});
    } else change();
    refreshSaveBar();
  }

  // Ajuste l'adresse pour que « Retour » et l'actualisation retrouvent le même écran.
  function remember(hash, replace) {
    if (location.hash === hash) return;
    history[replace ? 'replaceState' : 'pushState'](null, '', hash || location.pathname);
  }

  function goHome({ replace = false } = {}) {
    if (!guildId) return;
    closeMenu();
    currentTab = null;
    renderRecent();
    setView('home');
    remember('#accueil', replace);
  }

  function openTab(id) {
    if (guildId && byId.has(id)) byId.get(id).button.click();
  }

  tabs.forEach(tab => tab.button.addEventListener('click', event => {
    if (!guildId) return;
    currentTab = tab.id;
    tabs.forEach(t => t.button.removeAttribute('aria-current'));
    tab.button.setAttribute('aria-current', 'page');
    $('#tab-context').textContent = `${$('.nav-group-title span', tab.group).textContent} · ${tab.description}`;
    openGroup(tab.group);
    closeMenu();
    store.set('recent', [tab.id, ...store.get('recent', []).filter(id => id !== tab.id)].slice(0, 5));
    setView('config');
    remember(`#${tab.id}`, !event.isTrusted && !location.hash);
  }));

  function followHash() {
    if (!guildId) return;
    const id = location.hash.slice(1);
    if (byId.has(id)) { if (id !== currentTab || document.body.dataset.view !== 'config') openTab(id); }
    else goHome({ replace: true });
  }
  window.addEventListener('popstate', followHash);

  // ─── Serveurs ─────────────────────────────────────────────────────────────
  $('#servers-grid').addEventListener('click', event => {
    const card = event.target.closest('.server-card');
    if (!card) return;
    guildId = card.dataset.guildId;
    store.set('guild', guildId);
    clearUnsaved();
    $$('[data-stat]').forEach(el => { el.textContent = '–'; });
    $('#hero-name').textContent = $('.server-card-name', card).textContent;
    followHash();
  });

  document.addEventListener('dashboard:guilds-ready', () => {
    setView('servers');
    const cards = $$('.server-card');
    (cards.length === 1 ? cards[0] : cards.find(c => c.dataset.guildId === store.get('guild', null)))?.click();
  });

  $('#active-guild-trigger').addEventListener('click', () => {
    guildId = null;
    store.set('guild', null);
    clearUnsaved();
    closeMenu();
    setView('servers');
  });

  document.addEventListener('dashboard:logged-out', () => {
    $('#dashboard-container').style.display = 'none';
    $('#login-container').style.display = '';
    document.body.dataset.view = 'login';
  });

  const LOGIN_ERRORS = { no_code: 'Discord n\'a pas confirmé la connexion.', oauth_failed: 'La connexion Discord a échoué. Utilisez le lien donné par /dashboard.', session_error: 'La session n\'a pas pu être enregistrée.' };
  const loginError = LOGIN_ERRORS[new URLSearchParams(location.search).get('error')];
  if (loginError) {
    $('#login-error').textContent = loginError;
    $('#login-error').hidden = false;
  }

  // ─── Accueil ──────────────────────────────────────────────────────────────
  document.addEventListener('dashboard:count', ({ detail }) => {
    const el = $(`[data-stat="${detail.counter}"]`);
    if (calmMotion.matches) { el.textContent = detail.value.toLocaleString('fr-FR'); return; }
    const start = performance.now();
    const step = now => {
      const progress = Math.min(1, (now - start) / 700);
      el.textContent = Math.round(detail.value * (1 - (1 - progress) ** 3)).toLocaleString('fr-FR');
      if (progress < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });

  function renderRecent() {
    const recent = store.get('recent', []).filter(id => byId.has(id));
    $('#recent-tabs').hidden = !recent.length;
    $('.recent-list').replaceChildren(...recent.map(id => {
      const tab = byId.get(id);
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.openTab = id;
      button.style.setProperty('--accent', tab.group.style.getPropertyValue('--accent'));
      const icon = document.createElement('i');
      icon.className = tab.icon;
      button.append(icon, tab.label);
      return button;
    }));
  }

  // ─── Menu ─────────────────────────────────────────────────────────────────
  const groups = $$('.nav-group');
  function openGroup(target) {
    groups.forEach(group => {
      const open = group === target;
      group.classList.toggle('open', open);
      $('.nav-group-title', group).setAttribute('aria-expanded', open);
    });
  }
  groups.forEach(group => $('.nav-group-title', group).addEventListener('click', () => {
    openGroup(group.classList.contains('open') ? null : group);
  }));

  const menuButton = $('.bottom-nav [data-action="menu"]');
  function closeMenu() {
    $('#sidebar').classList.remove('open');
    $('#sidebar-overlay').classList.remove('open');
    menuButton.setAttribute('aria-expanded', 'false');
  }
  function toggleMenu() {
    if (!guildId) return;
    const open = $('#sidebar').classList.toggle('open');
    $('#sidebar-overlay').classList.toggle('open', open);
    menuButton.setAttribute('aria-expanded', open);
    if (open && !$('.nav-group.open')) openGroup(groups[0]);
  }

  // ─── Recherche (Ctrl K) ───────────────────────────────────────────────────
  const palette = $('#palette');
  const input = $('#palette-input');
  const results = $('#palette-results');
  const plain = text => text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  let selected = 0;

  function select(index) {
    const items = $$('button', results);
    if (!items.length) return;
    selected = (index + items.length) % items.length;
    items.forEach((item, i) => item.classList.toggle('selected', i === selected));
    items[selected].scrollIntoView({ block: 'nearest' });
  }

  // Un mot qui commence par la recherche compte plus qu'une suite de lettres au milieu d'un mot.
  function score(tab, terms) {
    const fields = [[tab.label, 4], [tab.button.dataset.keywords, 3], [tab.description, 2], [$('.nav-group-title span', tab.group).textContent, 1]];
    let total = 1;
    for (const term of terms) {
      const best = Math.max(...fields.map(([text, weight]) => {
        const words = plain(text).split(/[^a-z0-9]+/);
        if (words.some(word => word.startsWith(term))) return weight * 2;
        return plain(text).includes(term) ? weight / 4 : 0;
      }));
      if (!best) return 0;
      total += best;
    }
    return total;
  }

  function search() {
    const terms = plain(input.value).split(/\s+/).filter(Boolean);
    const found = tabs.map(tab => ({ tab, score: score(tab, terms) }))
      .filter(entry => entry.score > 0)
      .sort((a, b) => b.score - a.score)
      .map(entry => entry.tab);

    if (!found.length) {
      results.innerHTML = '<p class="empty">Aucune fonction ne correspond. Essayez un mot plus court.</p>';
      return;
    }
    results.replaceChildren(...found.map(tab => {
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.openTab = tab.id;
      button.style.setProperty('--accent', tab.group.style.getPropertyValue('--accent'));
      const icon = document.createElement('i');
      icon.className = tab.icon;
      const text = document.createElement('span');
      const name = document.createElement('b');
      name.textContent = tab.label;
      const detail = document.createElement('small');
      detail.textContent = tab.description;
      text.append(name, detail);
      button.append(icon, text);
      return button;
    }));
    select(0);
  }

  function openSearch() {
    if (!guildId || palette.open) return;
    closeMenu();
    input.value = '';
    palette.showModal();
    search();
    input.focus();
  }
  input.addEventListener('input', search);
  palette.addEventListener('click', event => { if (event.target === palette) palette.close(); });
  palette.addEventListener('keydown', event => {
    if (event.key === 'ArrowDown') { event.preventDefault(); select(selected + 1); }
    if (event.key === 'ArrowUp') { event.preventDefault(); select(selected - 1); }
    if (event.key === 'Enter') { event.preventDefault(); $$('button', results)[selected]?.click(); }
  });
  document.addEventListener('keydown', event => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') { event.preventDefault(); openSearch(); }
    if (event.key === 'Escape') closeMenu();
  });

  // ─── Actions communes ─────────────────────────────────────────────────────
  document.addEventListener('click', event => {
    const shortcut = event.target.closest('[data-open-tab]');
    if (shortcut) {
      if (palette.open) palette.close();
      openTab(shortcut.dataset.openTab);
      return;
    }
    const action = event.target.closest('[data-action]')?.dataset.action;
    if (action === 'home') goHome();
    if (action === 'search') openSearch();
    if (action === 'menu') toggleMenu();
  });

  // ─── Modifications non enregistrées ───────────────────────────────────────
  const saveBar = $('#save-bar');
  const unsaved = new Set();
  let lastGesture = { time: 0, form: null };
  const saveButtonOf = form => $('button[type="submit"].btn-save', form);

  function refreshSaveBar() {
    const visible = [...unsaved].find(form => form.closest('.tab-content')?.id === currentTab);
    saveBar.hidden = !visible || document.body.dataset.view !== 'config';
    tabs.forEach(tab => tab.button.classList.toggle('unsaved', [...unsaved].some(f => f.closest('.tab-content')?.id === tab.id)));
  }
  function clearUnsaved() { unsaved.clear(); refreshSaveBar(); }

  settings.addEventListener('pointerdown', event => {
    lastGesture = { time: Date.now(), form: event.target.closest('form') };
  }, true);

  // Les listes personnalisées émettent des événements synthétiques : on ne les compte que
  // juste après un geste dans le même formulaire, pour ignorer les remplissages automatiques.
  const noteChange = event => {
    const form = event.target.closest?.('form');
    if (!form || !saveButtonOf(form) || event.target.type === 'search' || event.target.classList.contains('select-search-input')) return;
    const byHand = event.isTrusted || (lastGesture.form === form && Date.now() - lastGesture.time < 800);
    if (byHand) { unsaved.add(form); refreshSaveBar(); }
  };
  settings.addEventListener('input', noteChange);
  settings.addEventListener('change', noteChange);
  settings.addEventListener('submit', event => { unsaved.delete(event.target); refreshSaveBar(); });

  $('button', saveBar).addEventListener('click', () => {
    [...unsaved].filter(form => form.closest('.tab-content')?.id === currentTab).forEach(form => form.requestSubmit(saveButtonOf(form)));
  });
  window.addEventListener('beforeunload', event => { if (unsaved.size) event.preventDefault(); });

  phone.addEventListener('change', closeMenu);
});
