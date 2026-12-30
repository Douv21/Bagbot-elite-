/** Rôle « pas de ping dans les actions », dans l'onglet Actions et GIFs. */
document.addEventListener('DOMContentLoaded', () => {
  const select = document.getElementById('action-no-ping-role');
  if (!select) return;
  const guildId = () => document.getElementById('guild-select')?.value || '';
  async function load() {
    if (!guildId()) return;
    try {
      const query = `guildId=${guildId()}`;
      const [config, roles] = await Promise.all(['/api/config/action-no-ping', '/api/roles'].map(u => fetch(`${u}?${query}`).then(r => r.json())));
      select.replaceChildren(new Option('Aucun (tout le monde est notifié)', ''), ...(Array.isArray(roles) ? roles : []).filter(r => r.name !== '@everyone').map(r => new Option(r.name, r.id)));
      if (config.roleId && ![...select.options].some(o => o.value === config.roleId)) select.add(new Option(`Rôle supprimé (${config.roleId})`, config.roleId));
      select.value = config.roleId || '';
      select.syncCustomSelect?.();
    } catch (error) { window.showToast?.(error.message, true); }
  }
  document.getElementById('action-no-ping-save').addEventListener('click', async () => {
    const res = await fetch('/api/config/action-no-ping', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ guildId: guildId(), roleId: select.value }) }).catch(() => null);
    const data = await res?.json().catch(() => ({}));
    window.showToast?.(res?.ok ? 'Rôle enregistré.' : (data?.error || 'Enregistrement impossible'), !res?.ok);
  });
  document.querySelector('.tab-btn[data-tab="tab-gifs"]')?.addEventListener('click', load);
  document.getElementById('guild-select')?.addEventListener('change', () => { if (document.getElementById('tab-gifs').classList.contains('active')) load(); });
});
