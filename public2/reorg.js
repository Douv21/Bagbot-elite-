/** Onglet « Réorganiser avec l'IA » : demande d'un plan, choix des changements, suivi, sauvegardes. */
document.addEventListener('DOMContentLoaded', () => {
  const $ = id => document.getElementById(id);
  const tab = $('tab-reorg');
  if (!tab) return;

  const form = $('reorg-form');
  const submit = $('reorg-submit');
  const result = $('reorg-result');
  const progress = $('reorg-progress');
  const toast = (message, isError) => window.showToast?.(message, isError);
  let plan = null;
  let tree = 'after';
  let polling = null;

  const guildId = () => document.getElementById('guild-select')?.value || '';
  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };

  async function call(path, body) {
    const query = new URLSearchParams({ guildId: guildId() });
    const res = await fetch(body ? path : `${path}?${query}`, body ? {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...body, guildId: guildId() })
    } : {});
    const data = await res.json().catch(() => ({ error: 'Réponse illisible du dashboard.' }));
    if (!res.ok) throw new Error(data.error || 'Erreur inconnue');
    return data;
  }

  // ─── Demande ──────────────────────────────────────────────────────────────
  tab.querySelectorAll('[data-idea]').forEach(button => button.addEventListener('click', () => {
    $('reorg-instructions').value = button.dataset.idea;
    $('reorg-instructions').focus();
  }));

  form.addEventListener('submit', async event => {
    event.preventDefault();
    submit.disabled = true;
    submit.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> L\'IA réfléchit… (jusqu\'à une minute)';
    try {
      plan = await call('/api/reorg/plan', {
        instructions: $('reorg-instructions').value,
        provider: $('reorg-provider').value,
        withPermissions: $('reorg-with-permissions').checked
      });
      showPlan();
    } catch (error) {
      toast(error.message, true);
    } finally {
      submit.disabled = false;
      submit.innerHTML = '<i class="fa-solid fa-wand-magic-sparkles"></i> Proposer un nouveau plan';
    }
  });

  // ─── Plan ─────────────────────────────────────────────────────────────────
  const KIND = {
    create: { icon: 'fa-folder-plus', title: c => `Créer la catégorie « ${c.to} »` },
    rename: { icon: 'fa-pen', title: c => `Renommer ${c.category ? 'la catégorie' : ''} « ${c.from} » en « ${c.to} »`.replace('  ', ' ') },
    move: { icon: 'fa-right-left', title: c => `Déplacer « ${c.name} » vers ${c.to ? `« ${c.to} »` : 'hors catégorie'}` },
    order: { icon: 'fa-arrow-down-short-wide', title: () => 'Remettre les salons dans l\'ordre proposé' },
    permission: { icon: 'fa-key', title: c => `${c.roleName} sur « ${c.name} »` }
  };
  const GROUPS = [['create', 'Catégories'], ['move', 'Déplacements'], ['rename', 'Noms'], ['order', 'Ordre'], ['permission', 'Permissions']];

  function describe(change) {
    if (change.kind === 'move') return change.from ? `Actuellement dans « ${change.from} »` : 'Actuellement hors catégorie';
    if (change.kind === 'permission') {
      const parts = [];
      if (change.labels.allow.length) parts.push(`autoriser : ${change.labels.allow.join(', ')}`);
      if (change.labels.deny.length) parts.push(`refuser : ${change.labels.deny.join(', ')}`);
      if (change.alsoOn) parts.push(`aussi sur ${change.alsoOn} salon${change.alsoOn > 1 ? 's' : ''} synchronisé${change.alsoOn > 1 ? 's' : ''}`);
      if (change.reason) parts.push(change.reason);
      return parts.join(' · ');
    }
    return '';
  }

  function showPlan() {
    result.hidden = false;
    $('reorg-summary-text').textContent = plan.summary || 'Voici le plan proposé.';
    const locked = plan.lockedCount ? ` · ${plan.lockedCount} salon${plan.lockedCount > 1 ? 's' : ''} géré${plan.lockedCount > 1 ? 's' : ''} par le bot (tickets, suites, procès) laissé${plan.lockedCount > 1 ? 's' : ''} intact${plan.lockedCount > 1 ? 's' : ''}` : '';
    $('reorg-meta').textContent = `Proposé par ${plan.provider === 'groq' ? 'Groq' : 'Gemini'} · ${plan.changes.length} changement${plan.changes.length > 1 ? 's' : ''}${locked}`;

    const list = $('reorg-changes');
    list.replaceChildren();
    if (!plan.changes.length) list.append(el('p', 'reorg-meta', 'L\'IA trouve le serveur déjà bien rangé. Précisez votre demande pour obtenir d\'autres idées.'));
    for (const [kind, title] of GROUPS) {
      const items = plan.changes.filter(c => c.kind === kind);
      if (!items.length) continue;
      list.append(el('h4', 'reorg-group', title));
      for (const change of items) {
        const label = el('label', `reorg-change${change.sensitive ? ' sensitive' : ''}`);
        const box = el('input');
        box.type = 'checkbox';
        box.value = change.id;
        box.checked = !change.sensitive;
        const icon = el('i', `fa-solid ${KIND[kind].icon}`);
        icon.setAttribute('aria-hidden', 'true');
        const text = el('span');
        text.append(el('b', '', KIND[kind].title(change)));
        const detail = describe(change);
        if (detail) text.append(el('small', '', detail));
        if (change.sensitive) text.append(el('small', 'reorg-warning', '⚠️ Rend visible un salon aujourd\'hui caché. Vérifiez avant de cocher.'));
        if (change.nsfw && change.kind === 'move') text.append(el('small', 'reorg-warning', 'Salon +18 : il reste +18 après le déplacement.'));
        label.append(box, icon, text);
        list.append(label);
      }
    }
    renderTree();
    refreshApply();
    result.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function renderTree() {
    // L'aperçu « après » suit les cases cochées pour les noms
    const chosen = new Set(checked());
    const newName = new Map(tree === 'after' ? plan.changes.filter(c => c.kind === 'rename' && chosen.has(c.id)).map(c => [c.target, c.to]) : []);
    const groups = plan[tree].map(group => ({ ...group, name: (group.key && newName.get(group.key)) || group.name, channels: group.channels.map(c => ({ ...c, name: newName.get(c.id) || c.name })) }));
    const box = $('reorg-tree');
    box.replaceChildren(...groups.map(group => {
      const section = el('div', `reorg-category${group.isNew ? ' is-new' : ''}`);
      section.append(el('p', 'reorg-category-name', group.name ? group.name.toUpperCase() : 'Sans catégorie'));
      if (group.isNew) section.firstChild.append(el('span', 'reorg-badge', 'nouvelle'));
      const ul = el('ul');
      for (const channel of group.channels) {
        const li = el('li', '', channel.name);
        li.prepend(el('i', `fa-solid ${channel.type === 'vocal' || channel.type === 'conférence' ? 'fa-volume-high' : channel.type === 'forum' ? 'fa-comments' : 'fa-hashtag'}`));
        if (channel.nsfw) li.append(el('span', 'reorg-badge adult', '+18'));
        ul.append(li);
      }
      if (!group.channels.length) ul.append(el('li', 'reorg-empty', 'vide'));
      section.append(ul);
      return section;
    }));
  }

  tab.querySelectorAll('[data-tree]').forEach(button => button.addEventListener('click', () => {
    tree = button.dataset.tree;
    tab.querySelectorAll('[data-tree]').forEach(b => b.setAttribute('aria-selected', b === button));
    renderTree();
  }));

  const checked = () => [...$('reorg-changes').querySelectorAll('input:checked')].map(box => box.value);
  function refreshApply() {
    const count = checked().length;
    $('reorg-apply').disabled = !count;
    $('reorg-apply').querySelector('span').textContent = count ? `Appliquer ${count} changement${count > 1 ? 's' : ''}` : 'Rien de sélectionné';
  }
  $('reorg-changes').addEventListener('change', () => { refreshApply(); renderTree(); });
  tab.querySelectorAll('[data-select]').forEach(button => button.addEventListener('click', () => {
    $('reorg-changes').querySelectorAll('input').forEach(box => { box.checked = button.dataset.select === 'all'; });
    refreshApply();
    renderTree();
  }));

  $('reorg-cancel').addEventListener('click', () => { plan = null; result.hidden = true; });

  $('reorg-apply').addEventListener('click', async () => {
    const accepted = checked();
    if (!accepted.length || !confirm(`Appliquer ${accepted.length} changement${accepted.length > 1 ? 's' : ''} sur Discord ?\nLa structure actuelle est sauvegardée d'abord, vous pourrez revenir en arrière.`)) return;
    try {
      await call('/api/reorg/apply', { planId: plan.planId, accepted });
      plan = null;
      result.hidden = true;
      watch();
    } catch (error) {
      toast(error.message, true);
    }
  });

  // ─── Suivi et sauvegardes ─────────────────────────────────────────────────
  function showJob(job) {
    progress.hidden = !job;
    if (!job) return;
    const percent = job.total ? Math.round((job.done / job.total) * 100) : 100;
    $('reorg-progress-title').textContent = job.running ? `${job.label} en cours…` : `${job.label} terminé${job.label.endsWith('n') ? 'e' : ''}`;
    $('reorg-bar-fill').style.width = `${percent}%`;
    $('reorg-progress-text').textContent = job.running
      ? `${job.done} / ${job.total} · ${job.current}. Discord limite le rythme des changements : cela peut prendre quelques minutes.`
      : `${job.total - job.errors.length} / ${job.total} étape${job.total > 1 ? 's' : ''} réussie${job.total > 1 ? 's' : ''}.`;
    $('reorg-errors').replaceChildren(...job.errors.map(text => el('li', '', text)));
  }

  function showBackups(backups) {
    const list = $('reorg-backups');
    if (!backups.length) { list.replaceChildren(el('li', 'reorg-meta', 'Aucune sauvegarde pour l\'instant.')); return; }
    list.replaceChildren(...backups.map(backup => {
      const li = el('li');
      const text = el('span');
      text.append(el('b', '', backup.label), el('small', '', new Date(backup.created_at).toLocaleString('fr-FR', { dateStyle: 'medium', timeStyle: 'short' })));
      const button = el('button', 'btn', 'Revenir à cet état');
      button.type = 'button';
      button.addEventListener('click', async () => {
        if (!confirm('Remettre le serveur dans cet état ? L\'état actuel est sauvegardé d\'abord.')) return;
        try { await call('/api/reorg/restore', { backupId: backup.id }); watch(); } catch (error) { toast(error.message, true); }
      });
      li.append(text, button);
      return li;
    }));
  }

  async function refresh() {
    try {
      const { job, backups } = await call('/api/reorg/status');
      showJob(job);
      showBackups(backups);
      tab.querySelectorAll('#reorg-apply, [data-select], #reorg-backups button').forEach(b => { if (job?.running) b.disabled = true; });
      if (!job?.running) {
        clearInterval(polling);
        polling = null;
        if (plan) refreshApply();
      }
      return job;
    } catch (_) { return null; }
  }
  function watch() {
    clearInterval(polling);
    polling = setInterval(refresh, 1500);
    refresh();
  }

  document.querySelector('.tab-btn[data-tab="tab-reorg"]').addEventListener('click', () => {
    if (!polling) refresh();
  });
  document.getElementById('servers-grid').addEventListener('click', () => {
    plan = null;
    result.hidden = true;
    progress.hidden = true;
  });
});
