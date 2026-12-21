/** Onglet « Accès au dashboard » : rôles et membres autorisés. */
document.addEventListener('DOMContentLoaded', () => {
  const $ = id => document.getElementById(id);
  const form = $('form-dashboard-access');
  if (!form) return;

  const plain = text => String(text || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const state = { roles: [], users: [], allRoles: [], allMembers: [], canEdit: false };
  const guildId = () => $('guild-select')?.value || '';
  const el = (tag, className, text) => { const n = document.createElement(tag); if (className) n.className = className; if (text !== undefined) n.textContent = text; return n; };

  const lists = {
    roles: { all: () => state.allRoles, label: r => r.name, sub: () => '' },
    users: { all: () => state.allMembers, label: m => m.displayName || m.name, sub: m => (m.name && m.name !== m.displayName ? m.name : '') }
  };

  function renderChips(kind) {
    const box = $(`access-${kind}-chips`);
    const items = state[kind].map(id => lists[kind].all().find(x => x.id === id) || { id, name: `Inconnu (${id})`, displayName: `Inconnu (${id})` });
    if (!items.length) { box.replaceChildren(el('span', 'access-empty', kind === 'roles' ? 'Aucun rôle ajouté.' : 'Aucun membre ajouté.')); return; }
    box.replaceChildren(...items.map(item => {
      const chip = el('span', 'access-chip', lists[kind].label(item));
      if (state.canEdit) {
        const remove = el('button');
        remove.type = 'button';
        remove.setAttribute('aria-label', `Retirer ${lists[kind].label(item)}`);
        remove.innerHTML = '<i class="fa-solid fa-xmark" aria-hidden="true"></i>';
        remove.addEventListener('click', () => { state[kind] = state[kind].filter(id => id !== item.id); renderChips(kind); markDirty(); });
        chip.append(remove);
      }
      return chip;
    }));
  }

  function renderResults(kind) {
    const input = $(`access-${kind}-search`);
    const box = $(`access-${kind}-results`);
    const query = plain(input.value.trim());
    if (!query) { box.replaceChildren(); return; }
    const found = lists[kind].all()
      .filter(item => !state[kind].includes(item.id) && plain(`${lists[kind].label(item)} ${lists[kind].sub(item)}`).includes(query))
      .slice(0, 8);
    if (!found.length) { box.replaceChildren(el('p', 'access-empty', 'Aucun résultat.')); return; }
    box.replaceChildren(...found.map(item => {
      const button = el('button');
      button.type = 'button';
      button.append(el('b', '', lists[kind].label(item)));
      if (lists[kind].sub(item)) button.append(el('small', '', lists[kind].sub(item)));
      button.addEventListener('click', () => {
        state[kind].push(item.id);
        input.value = '';
        renderResults(kind);
        renderChips(kind);
        markDirty();
        input.focus();
      });
      return button;
    }));
  }

  // Les ajouts passent par des boutons : on signale nous-mêmes la modification à la barre d'enregistrement
  const markDirty = () => form.dispatchEvent(new Event('change', { bubbles: true }));

  ['roles', 'users'].forEach(kind => {
    $(`access-${kind}-search`).addEventListener('input', () => renderResults(kind));
    $(`access-${kind}-search`).addEventListener('keydown', event => {
      if (event.key === 'Enter') { event.preventDefault(); $(`access-${kind}-results`).querySelector('button')?.click(); }
    });
  });

  async function load() {
    const query = `guildId=${guildId()}`;
    try {
      const [access, roles, members] = await Promise.all([
        fetch(`/api/access?${query}`).then(r => r.json()),
        fetch(`/api/roles?${query}`).then(r => r.json()),
        fetch(`/api/members?${query}`).then(r => r.json())
      ]);
      if (access.error) throw new Error(access.error);
      state.roles = access.roles || [];
      state.users = access.users || [];
      state.canEdit = Boolean(access.canEdit);
      state.allRoles = (Array.isArray(roles) ? roles : []).filter(r => r.name !== '@everyone');
      state.allMembers = Array.isArray(members) ? members : [];
      $('access-readonly').hidden = state.canEdit;
      form.querySelectorAll('input, button[type="submit"]').forEach(control => { control.disabled = !state.canEdit; });
      renderChips('roles');
      renderChips('users');
    } catch (error) {
      window.showToast?.(error.message || 'Chargement des accès impossible', true);
    }
  }

  form.addEventListener('submit', async event => {
    event.preventDefault();
    const res = await fetch('/api/access', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ guildId: guildId(), roles: state.roles, users: state.users })
    });
    const data = await res.json().catch(() => ({}));
    window.showToast?.(res.ok ? 'Accès enregistrés.' : (data.error || 'Enregistrement impossible'), !res.ok);
  });

  document.querySelector('.tab-btn[data-tab="tab-access"]').addEventListener('click', load);
});
