/** Onglet « Anniversaires » : annonce, dates des membres et reprise de la liste DraftBot. */
document.addEventListener('DOMContentLoaded', () => {
  const $ = id => document.getElementById(id);
  const form = $('form-birthdays');
  if (!form) return;
  const guildId = () => $('guild-select')?.value || '';
  const toast = (text, isError) => window.showToast?.(text, isError);
  const months = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];

  const api = async (path, body) => {
    const res = await fetch(`/api/birthdays${path}${body ? '' : `?guildId=${guildId()}`}`, body
      ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ guildId: guildId(), ...body }) } : undefined);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Action impossible');
    return data;
  };
  const fillSelect = (select, items, empty) => { select.replaceChildren(new Option(empty, ''), ...items.map(i => new Option(i.name, i.id))); select.syncCustomSelect?.(); };
  const setValue = (id, value) => {
    const select = $(id);
    if (value && ![...select.options].some(o => o.value === value)) select.add(new Option(`Inconnu (${value})`, value));
    select.value = value || '';
    select.syncCustomSelect?.();
  };

  for (let h = 0; h < 24; h++) $('birthday-hour').add(new Option(`${h} h`, h));
  for (let d = 1; d <= 31; d++) $('birthday-add-day').add(new Option(d, d));
  months.forEach((m, i) => $('birthday-add-month').add(new Option(m, i + 1)));

  let members = [];
  function renderList(rows) {
    const names = new Map(members.map(m => [m.id, m.displayName || m.name]));
    const box = $('birthday-list');
    $('birthday-count').textContent = rows.length;
    if (!rows.length) { box.textContent = 'Aucune date enregistrée.'; return; }
    box.replaceChildren(...rows.map(b => {
      const row = document.createElement('div');
      row.style.cssText = 'display:flex;align-items:center;gap:10px;justify-content:space-between;padding:10px 0;border-bottom:1px solid rgba(255,255,255,.08)';
      const text = document.createElement('span');
      const strong = document.createElement('b');
      strong.textContent = names.get(b.user_id) || `Membre parti (${b.user_id})`;
      const age = b.turning ? ` · ${b.turning} ans` : '';
      text.append(strong, document.createElement('br'), `${b.day} ${months[b.month - 1]}${b.year ? ' ' + b.year : ''} · ${b.inDays === 0 ? "aujourd'hui" : `dans ${b.inDays} j`}${age}${b.source === 'draftbot' ? ' · DraftBot' : ''}`);
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'btn btn-danger';
      remove.style.width = 'auto';
      remove.setAttribute('aria-label', `Supprimer la date de ${strong.textContent}`);
      remove.innerHTML = '<i class="fa-solid fa-trash" aria-hidden="true"></i>';
      remove.addEventListener('click', async () => {
        if (!confirm(`Supprimer la date de ${strong.textContent} ?`)) return;
        try { await api('/remove', { userId: b.user_id }); await loadList(); } catch (e) { toast(e.message, true); }
      });
      row.append(text, remove);
      return row;
    }));
  }
  const loadList = async () => renderList((await api('')).birthdays);

  async function load() {
    if (!guildId()) return;
    try {
      const query = `guildId=${guildId()}`;
      const [data, channels, roles, people] = await Promise.all([
        api(''), ...['channels', 'roles', 'members'].map(x => fetch(`/api/${x}?${query}`).then(r => r.json()).then(v => (Array.isArray(v) ? v : [])))
      ]);
      members = people;
      fillSelect($('birthday-channel'), channels.filter(c => c.type === undefined || [0, 5].includes(c.type)), 'Aucun (annonces coupées)');
      fillSelect($('birthday-role'), roles.filter(r => r.name !== '@everyone'), 'Aucun rôle');
      fillSelect($('birthday-notify-role'), roles.filter(r => r.name !== '@everyone'), 'Aucun rôle');
      fillSelect($('birthday-add-member'), people.map(m => ({ id: m.id, name: m.displayName || m.name })).sort((a, b) => a.name.localeCompare(b.name)), 'Choisir un membre');
      const c = data.config;
      setValue('birthday-channel', c.channel_id);
      setValue('birthday-role', c.role_id);
      setValue('birthday-notify-role', c.notify_role_id);
      $('birthday-hour').value = c.hour; $('birthday-hour').syncCustomSelect?.();
      $('birthday-title').value = c.title;
      $('birthday-message').value = c.message;
      $('birthday-color').value = c.color;
      $('birthday-ping').checked = Boolean(c.ping);
      renderList(data.birthdays);
    } catch (error) { toast(error.message, true); }
  }

  form.addEventListener('submit', async event => {
    event.preventDefault();
    try {
      await api('/config', { channel_id: $('birthday-channel').value, role_id: $('birthday-role').value, notify_role_id: $('birthday-notify-role').value, hour: $('birthday-hour').value,
        title: $('birthday-title').value, message: $('birthday-message').value, color: $('birthday-color').value, ping: $('birthday-ping').checked });
      toast('Anniversaires enregistrés.');
    } catch (error) { toast(error.message, true); }
  });

  $('birthday-add').addEventListener('click', async () => {
    try {
      await api('/set', { userId: $('birthday-add-member').value, day: $('birthday-add-day').value, month: $('birthday-add-month').value, year: $('birthday-add-year').value });
      $('birthday-add-year').value = '';
      await loadList();
      toast('Date enregistrée.');
    } catch (error) { toast(error.message, true); }
  });

  $('birthday-import').addEventListener('click', async () => {
    const text = $('birthday-import-text').value.trim();
    if (!text) return toast('Collez d\'abord la liste.', true);
    try {
      const r = await api('/import', { text });
      $('birthday-import-result').textContent = `${r.added} date(s) ajoutée(s), ${r.kept} déjà connue(s).` + (r.unknown.length ? `\nMembre non reconnu :\n${r.unknown.join('\n')}` : '');
      await loadList();
    } catch (error) { toast(error.message, true); }
  });

  document.querySelector('.tab-btn[data-tab="tab-birthdays"]').addEventListener('click', load);
  $('guild-select')?.addEventListener('change', () => { if ($('tab-birthdays').classList.contains('active')) load(); });
});
