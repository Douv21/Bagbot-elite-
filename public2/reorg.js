/**
 * Onglet « Réorganiser avec l'IA ».
 * L'IA propose ; l'écran présente quatre blocs à cocher (organisation, noms, descriptions, permissions),
 * un aperçu qui suit la sélection, puis suit l'application et les sauvegardes.
 */
document.addEventListener('DOMContentLoaded', () => {
  const $ = id => document.getElementById(id);
  const tab = $('tab-reorg');
  if (!tab) return;

  const form = $('reorg-form');
  const result = $('reorg-result');
  const toast = (message, isError) => window.showToast?.(message, isError);
  const guildId = () => $('guild-select')?.value || '';
  let plan = null;
  let styleId = null;
  let selected = new Set();
  let tree = 'after';
  let jobTimer = null;
  let planTimer = null;

  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = text;
    return node;
  };
  const plural = (n, word, words = `${word}s`) => `${n} ${n > 1 ? words : word}`;

  async function call(path, body) {
    const res = await fetch(body ? path : `${path}?${new URLSearchParams({ guildId: guildId() })}`, body ? {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...body, guildId: guildId() })
    } : {});
    const data = await res.json().catch(() => ({ error: 'Réponse illisible du dashboard.' }));
    if (!res.ok) throw new Error(data.error || 'Erreur inconnue');
    return data;
  }

  // ─── Demande ──────────────────────────────────────────────────────────────
  tab.querySelectorAll('[data-idea]').forEach(button => button.addEventListener('click', () => {
    const box = $('reorg-instructions');
    box.value = box.value ? `${box.value.trim()} ${button.dataset.idea}` : button.dataset.idea;
  }));

  form.addEventListener('submit', async event => {
    event.preventDefault();
    try {
      await call('/api/reorg/plan', {
        instructions: $('reorg-instructions').value,
        provider: $('reorg-provider').value,
        withPermissions: $('reorg-with-permissions').checked
      });
      plan = null;
      result.hidden = true;
      waitForPlan();
    } catch (error) {
      toast(error.message, true);
    }
  });

  function setThinking(on, seconds) {
    $('reorg-thinking').hidden = !on;
    $('reorg-submit').disabled = on;
    if (on && seconds !== undefined) {
      $('reorg-thinking-text').textContent = `${seconds} s écoulées. Cela prend en général 1 à 2 minutes. Vous pouvez quitter cet onglet, le résultat vous attendra.`;
    }
  }

  async function checkPlan() {
    try {
      const status = await call('/api/reorg/plan-status');
      if (status.state === 'thinking') { setThinking(true, status.seconds); return; }
      clearInterval(planTimer);
      planTimer = null;
      setThinking(false);
      if (status.state === 'error') toast(status.error, true);
      if (status.state === 'ready' && status.plan && status.plan.planId !== plan?.planId) showPlan(status.plan);
    } catch (error) {
      clearInterval(planTimer);
      planTimer = null;
      setThinking(false);
    }
  }
  function waitForPlan() {
    clearInterval(planTimer);
    setThinking(true, 0);
    planTimer = setInterval(checkPlan, 2000);
  }

  // ─── Plan ─────────────────────────────────────────────────────────────────
  const channelById = id => plan.channels.find(c => c.id === id);
  const categoryName = key => plan.categories.find(c => c.id === key)?.name;
  const style = () => plan.styles.find(s => s.id === styleId);
  const nameChanges = () => (style() ? style().names : []);

  function checkbox(ids, onChange) {
    const box = el('input', 'reorg-check');
    box.type = 'checkbox';
    const sync = () => {
      const on = ids.filter(id => selected.has(id)).length;
      box.checked = on === ids.length && on > 0;
      box.indeterminate = on > 0 && on < ids.length;
    };
    box.addEventListener('change', () => {
      ids.forEach(id => (box.checked ? selected.add(id) : selected.delete(id)));
      onChange?.();
      refresh();
    });
    box.sync = sync;
    sync();
    return box;
  }

  function line(box, title, detail, extra) {
    const label = el('label', 'reorg-line');
    const text = el('span');
    text.append(el('b', '', title));
    if (detail) text.append(el('small', '', detail));
    if (extra) text.append(extra);
    label.append(box, text);
    return label;
  }

  function step(number, title, intro) {
    const card = el('section', 'card reorg-step');
    const h = el('h3');
    h.append(el('span', 'reorg-num', number), title);
    card.append(h);
    if (intro) card.append(el('p', '', intro));
    return card;
  }

  function details(summary, content) {
    const box = el('details', 'reorg-details');
    box.append(el('summary', '', summary), ...content);
    return box;
  }

  function organisationStep() {
    const moves = plan.changes.filter(c => c.kind === 'move');
    const creates = plan.changes.filter(c => c.kind === 'create');
    const order = plan.changes.find(c => c.kind === 'order');
    if (!moves.length && !creates.length && !order) return null;
    const card = step(1, 'Organisation', 'Chaque bloc se coche en entier, ou salon par salon en l\'ouvrant.');

    const groups = [...new Set(moves.map(m => m.group))];
    for (const group of groups) {
      const items = moves.filter(m => m.group === group);
      const create = creates.find(c => c.key === group);
      const ids = [...(create ? [create.id] : []), ...items.map(m => m.id)];
      const target = create ? (style()?.newCategories?.[create.key] || create.to) : group === 'none' ? null : (rename(group) || categoryName(group));
      const title = create ? `Créer « ${target} » avec ${plural(items.length, 'salon')}`
        : target ? `Ranger ${plural(items.length, 'salon')} dans « ${target} »` : `Sortir ${plural(items.length, 'salon')} des catégories`;
      const idle = items.filter(m => (m.idle ?? 0) > 60).length;
      const bundle = el('div', 'reorg-bundle');
      const boxes = [];
      const head = checkbox(ids, () => boxes.forEach(b => b.sync()));
      boxes.push(head);
      const children = items.map(m => {
        const box = checkbox([m.id], () => head.sync());
        boxes.push(box);
        const detail = [m.from ? `vient de « ${m.from} »` : 'était hors catégorie', m.functions?.length ? `fonction : ${m.functions.join(', ')}` : (m.idle ?? 0) > 60 ? `sans message depuis ${m.idle} j` : '', m.nsfw ? 'reste +18' : ''].filter(Boolean).join(' · ');
        return line(box, finalName(m.target), detail);
      });
      bundle.append(line(head, title, idle ? `${plural(idle, 'salon inactif', 'salons inactifs')}` : items.slice(0, 3).map(m => finalName(m.target)).join(', ') + (items.length > 3 ? '…' : '')), details('Voir les salons', children));
      card.append(bundle);
    }
    if (order) {
      const bundle = el('div', 'reorg-bundle');
      bundle.append(line(checkbox([order.id]), 'Remettre les salons dans l\'ordre conseillé', 'Accueil en haut, vocaux et équipe en bas.'));
      card.append(bundle);
    }
    return card;
  }

  function examples(s) {
    const channels = s.names.filter(n => !n.category);
    const picks = [...channels.filter(n => n.broken).slice(0, 1), ...channels.filter(n => !n.broken).slice(0, 2), ...s.names.filter(n => n.category).slice(0, 1)];
    return [...new Set([...picks, ...channels])].slice(0, 4);
  }

  function namesStep() {
    if (!plan.styles.length) return null;
    const card = step(2, 'Style des noms', 'Choisissez un style : l\'IA corrige les fautes, les lettres illisibles et choisit un émoji par salon.');
    const grid = el('div', 'reorg-styles');
    const choices = [...plan.styles, { id: 'none', label: 'Garder les noms actuels', names: [] }];
    for (const s of choices) {
      const option = el('label', 'reorg-style');
      const radio = el('input');
      radio.type = 'radio';
      radio.name = 'reorg-style';
      radio.checked = (styleId || 'none') === s.id;
      radio.addEventListener('change', () => {
        nameChanges().forEach(n => selected.delete(n.id));
        styleId = s.id === 'none' ? null : s.id;
        nameChanges().forEach(n => selected.add(n.id));
        render();
      });
      const title = el('b', '', s.label);
      if (s.names.length) title.append(el('span', '', plural(s.names.length, 'nom')));
      const list = el('ul');
      if (!s.names.length) list.append(el('li', 'reorg-empty', 'Aucun nom ne change'));
      for (const n of examples(s)) list.append(el('li', n.category ? 'cat' : '', n.to));
      option.append(radio, title, list);
      grid.append(option);
    }
    card.append(grid);
    if (style()) {
      const all = checkbox(nameChanges().map(n => n.id), () => rows.forEach(b => b.sync()));
      const rows = [all];
      const items = nameChanges().map(n => {
        const box = checkbox([n.id], () => all.sync());
        rows.push(box);
        const before = el('span', 'reorg-from', n.from);
        const extra = el('small');
        extra.append('avant : ', before);
        if (n.broken) extra.append(' ', el('span', 'reorg-broken', '⚠ illisible'));
        return line(box, n.to, null, extra);
      });
      card.append(details(`Voir et choisir les ${plural(nameChanges().length, 'nom')}`, [line(all, 'Tous les noms', null), ...items]));
      card.append(el('p', 'reorg-note', style().fancy
        ? 'Les lettres stylisées gardent les majuscules sur Discord. Les lettres accentuées restent normales, pour rester lisibles.'
        : 'Discord écrit les salons textuels en minuscules ; seuls les vocaux et les catégories gardent les majuscules.'));
    }
    return card;
  }

  function listStep(number, title, intro, changes, render) {
    if (!changes.length) return null;
    const card = step(number, title, intro);
    const all = checkbox(changes.map(c => c.id), () => rows.forEach(b => b.sync()));
    const rows = [all];
    const items = changes.map(change => {
      const box = checkbox([change.id], () => all.sync());
      rows.push(box);
      return render(box, change);
    });
    card.append(line(all, `Tout (${changes.length})`, null), details('Voir le détail', items));
    return card;
  }

  function permissionText(change) {
    const parts = [];
    if (change.labels.allow.length) parts.push(`autoriser : ${change.labels.allow.join(', ')}`);
    if (change.labels.deny.length) parts.push(`refuser : ${change.labels.deny.join(', ')}`);
    if (change.alsoOn) parts.push(`aussi sur ${plural(change.alsoOn, 'salon synchronisé', 'salons synchronisés')}`);
    if (change.reason) parts.push(change.reason);
    return parts.join(' · ');
  }

  function render() {
    result.replaceChildren();
    const findings = el('section', 'card reorg-findings');
    findings.append(el('h3', '', 'Ce que l\'IA a remarqué'));
    const list = el('ul');
    plan.findings.forEach(text => list.append(el('li', '', text)));
    if (!plan.findings.length) list.append(el('li', '', 'Rien de particulier : le serveur est déjà bien rangé.'));
    findings.append(list, el('p', 'reorg-meta', [
      `Analyse par ${plan.provider === 'groq' ? 'Groq' : 'Gemini'}`,
      plan.lockedCount ? `${plural(plan.lockedCount, 'salon')} du bot (tickets, suites, procès) non ${plan.lockedCount > 1 ? 'touchés' : 'touché'}` : ''
    ].filter(Boolean).join(' · ')));
    result.append(findings);

    let number = 1;
    const blocks = [organisationStep(), namesStep(),
      listStep(0, 'Descriptions des salons', 'Une phrase sous le nom du salon, qui dit quoi y poster.', plan.changes.filter(c => c.kind === 'topic'),
        (box, c) => line(box, finalName(c.target), c.to, c.from ? Object.assign(el('small', 'reorg-from', c.from)) : null)),
      listStep(0, 'Permissions', 'Les changements qui rendent visible un salon caché sont décochés : vérifiez-les avant.', plan.changes.filter(c => c.kind === 'permission'),
        (box, c) => line(box, `${c.roleName} sur « ${finalName(c.target)} »`, permissionText(c), c.sensitive ? el('small', 'reorg-warning', '⚠ Rend visible un salon aujourd\'hui caché.') : null))
    ].filter(Boolean);
    for (const block of blocks) { block.querySelector('.reorg-num').textContent = number++; result.append(block); }
    if (!blocks.length) result.append(el('p', 'card reorg-meta', 'L\'IA ne propose aucun changement. Précisez votre demande pour obtenir d\'autres idées.'));

    const preview = el('section', 'card');
    const head = el('div', 'reorg-head');
    const toggle = el('div', 'reorg-toggle');
    toggle.setAttribute('role', 'tablist');
    for (const [key, label] of [['after', 'Après'], ['before', 'Avant']]) {
      const button = el('button', '', label);
      button.type = 'button';
      button.setAttribute('role', 'tab');
      button.setAttribute('aria-selected', tree === key);
      button.addEventListener('click', () => { tree = key; render(); });
      toggle.append(button);
    }
    head.append(el('h3', '', 'Aperçu de votre sélection'), toggle);
    const box = el('div', 'reorg-tree');
    box.id = 'reorg-tree';
    preview.append(head, box);
    result.append(preview);

    const bar = el('div', 'reorg-applybar');
    const count = el('span', '', '');
    count.id = 'reorg-count';
    const actions = el('div');
    const apply = el('button', 'btn btn-save', 'Appliquer');
    apply.type = 'button';
    apply.id = 'reorg-apply';
    apply.addEventListener('click', applySelection);
    const cancel = el('button', 'btn reorg-cancel', 'Abandonner');
    cancel.type = 'button';
    cancel.addEventListener('click', () => { plan = null; result.hidden = true; });
    actions.append(cancel, apply);
    bar.append(count, actions);
    result.append(bar);
    refresh();
  }

  function rename(id) {
    if (!style()) return null;
    const change = style().names.find(n => n.target === id && selected.has(n.id));
    return change ? change.to : null;
  }
  const finalName = id => rename(id) || channelById(id)?.name || categoryName(id) || id;

  function renderTree() {
    const box = $('reorg-tree');
    if (!box) return;
    const groups = [];
    if (tree === 'before') {
      groups.push({ name: null, channels: plan.channels.filter(c => !c.parentId).map(c => c.id) });
      for (const cat of plan.categories) groups.push({ key: cat.id, name: cat.name, broken: cat.broken, channels: plan.channels.filter(c => c.parentId === cat.id).map(c => c.id) });
    } else {
      const moves = plan.changes.filter(c => c.kind === 'move');
      const created = new Set(plan.changes.filter(c => c.kind === 'create' && selected.has(c.id)).map(c => c.key));
      const finalKey = channel => {
        const move = moves.find(m => m.target === channel.id);
        if (move && selected.has(move.id) && (!move.needsNew || created.has(move.toKey))) return move.toKey;
        return channel.parentId;
      };
      const layout = plan.layout.filter(g => !g.isNew || created.has(g.key));
      for (const g of layout) {
        const inOrder = g.channels.filter(id => finalKey(channelById(id)) === g.key);
        const stayed = plan.channels.filter(c => finalKey(c) === g.key && !inOrder.includes(c.id)).map(c => c.id);
        const name = g.isNew ? (style()?.newCategories?.[g.key] || g.name) : g.key ? finalName(g.key) : null;
        groups.push({ key: g.key, name, isNew: g.isNew, channels: [...inOrder, ...stayed] });
      }
    }
    box.replaceChildren(...groups.filter(g => g.name || g.channels.length).map(group => {
      const section = el('div', `reorg-category${group.isNew ? ' is-new' : ''}`);
      const title = el('p', 'reorg-category-name', group.name || 'Sans catégorie');
      if (group.isNew) title.append(el('span', 'reorg-badge', 'nouvelle'));
      if (tree === 'before' && group.broken) title.append(el('span', 'reorg-broken', '⚠ illisible'));
      const ul = el('ul');
      for (const id of group.channels) {
        const channel = channelById(id);
        const name = tree === 'after' ? finalName(id) : channel.name;
        const li = el('li', tree === 'after' && name !== channel.name ? 'changed' : '', name);
        li.prepend(el('i', `fa-solid ${['vocal', 'conférence'].includes(channel.type) ? 'fa-volume-high' : channel.type === 'forum' ? 'fa-comments' : 'fa-hashtag'}`));
        if (tree === 'before' && channel.broken) li.append(el('span', 'reorg-broken', '⚠ illisible'));
        if (channel.functions?.length) { const tag = el('span', 'reorg-badge useful', 'utile'); tag.title = channel.functions.join(', '); li.append(tag); }
        if (channel.nsfw) li.append(el('span', 'reorg-badge adult', '+18'));
        ul.append(li);
      }
      if (!group.channels.length) ul.append(el('li', 'reorg-empty', 'vide'));
      section.append(title, ul);
      return section;
    }));
  }

  function refresh() {
    const count = selected.size;
    const apply = $('reorg-apply');
    if (apply) {
      apply.disabled = !count;
      apply.textContent = count ? `Appliquer ${plural(count, 'changement')}` : 'Rien de sélectionné';
      $('reorg-count').textContent = count ? 'Sauvegarde automatique avant application.' : 'Cochez ce que vous voulez garder.';
    }
    renderTree();
  }

  function showPlan(next) {
    plan = next;
    styleId = plan.styles[0]?.id || null;
    selected = new Set([...plan.changes.filter(c => !c.sensitive).map(c => c.id), ...nameChanges().map(n => n.id)]);
    tree = 'after';
    result.hidden = false;
    render();
    result.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  async function applySelection() {
    const accepted = [...selected];
    if (!accepted.length || !confirm(`Appliquer ${plural(accepted.length, 'changement')} sur Discord ?\nLa structure actuelle est sauvegardée d'abord : vous pourrez tout annuler.`)) return;
    try {
      await call('/api/reorg/apply', { planId: plan.planId, accepted });
      plan = null;
      result.hidden = true;
      watchJob();
    } catch (error) {
      toast(error.message, true);
    }
  }

  // ─── Suivi et sauvegardes ─────────────────────────────────────────────────
  function showJob(job) {
    $('reorg-progress').hidden = !job;
    if (!job) return;
    const percent = job.total ? Math.round((job.done / job.total) * 100) : 100;
    $('reorg-progress-title').textContent = job.running ? `${job.label} en cours…` : `${job.label} : terminé`;
    $('reorg-bar-fill').style.width = `${percent}%`;
    $('reorg-progress-text').textContent = job.running
      ? `${job.done} / ${job.total} · ${job.current}. Discord limite le rythme des changements : cela peut prendre quelques minutes.`
      : `${job.total - job.errors.length} / ${plural(job.total, 'étape réussie', 'étapes réussies')}.`;
    $('reorg-errors').replaceChildren(...job.errors.map(text => el('li', '', text)));
  }

  function showBackups(backups, running) {
    const list = $('reorg-backups');
    if (!backups.length) { list.replaceChildren(el('li', 'reorg-meta', 'Aucune sauvegarde pour l\'instant.')); return; }
    list.replaceChildren(...backups.map(backup => {
      const li = el('li');
      const text = el('span');
      text.append(el('b', '', backup.label), el('small', '', new Date(backup.created_at).toLocaleString('fr-FR', { dateStyle: 'medium', timeStyle: 'short' })));
      const button = el('button', 'btn', 'Revenir à cet état');
      button.type = 'button';
      button.disabled = running;
      button.addEventListener('click', async () => {
        if (!confirm('Remettre le serveur dans cet état ? L\'état actuel est sauvegardé d\'abord.')) return;
        try { await call('/api/reorg/restore', { backupId: backup.id }); watchJob(); } catch (error) { toast(error.message, true); }
      });
      li.append(text, button);
      return li;
    }));
  }

  async function refreshJob() {
    try {
      const { job, backups } = await call('/api/reorg/status');
      showJob(job);
      showBackups(backups, job?.running);
      if (!job?.running) { clearInterval(jobTimer); jobTimer = null; }
    } catch (_) { /* hors ligne : on réessaiera */ }
  }
  function watchJob() {
    clearInterval(jobTimer);
    jobTimer = setInterval(refreshJob, 1500);
    refreshJob();
  }

  document.querySelector('.tab-btn[data-tab="tab-reorg"]').addEventListener('click', () => {
    if (!jobTimer) refreshJob();
    if (!planTimer) checkPlan();
  });
  $('servers-grid').addEventListener('click', () => {
    plan = null;
    result.hidden = true;
    $('reorg-progress').hidden = true;
    clearInterval(planTimer);
    planTimer = null;
    setThinking(false);
  });
});
