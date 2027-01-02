/** Onglets Pépites, Question du jour, Concours, Sondages, Vocal à la demande et Sauvegarde : formulaires construits depuis le schéma du bot. */
document.addEventListener('DOMContentLoaded', () => {
  const $ = id => document.getElementById(id);
  const guildId = () => $('guild-select')?.value || '';
  const toast = (text, isError) => window.showToast?.(text, isError);
  const el = (tag, props = {}, ...children) => { const node = Object.assign(document.createElement(tag), props); node.append(...children.filter(c => c !== null && c !== undefined)); return node; };
  const icon = name => el('i', { className: `fa-solid ${name}` });
  const date = ms => new Date(ms).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' });
  const AI = { staff: 'staff', gemini: 'Gemini', groq: 'Groq', 'nvidia-super': 'Nemotron Super', 'nvidia-ultra': 'Nemotron Ultra', secours: 'question de secours' };

  async function api(path, body) {
    const res = await fetch(`/api/${path}${body ? '' : `?guildId=${guildId()}`}`, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ guildId: guildId(), ...body }) } : undefined);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Action impossible');
    return data;
  }

  let lists = { guild: null, channels: [], roles: [] };
  async function loadLists() {
    if (lists.guild === guildId()) return;
    const get = x => fetch(`/api/${x}?guildId=${guildId()}`).then(r => r.json()).then(v => (Array.isArray(v) ? v : [])).catch(() => []);
    const [channels, roles] = await Promise.all([get('channels'), get('roles')]);
    lists = { guild: channels.length ? guildId() : null, channels, roles: roles.filter(r => r.name !== '@everyone') };
  }
  const textChannels = () => lists.channels.filter(c => [0, 5].includes(c.type));
  const nameOf = (items, id) => items.find(i => i.id === id)?.name || `Inconnu (${id})`;

  function select(id, items, value, empty) {
    const node = el('select', { id });
    if (empty) node.add(new Option(empty, ''));
    items.forEach(i => node.add(new Option(i.name, i.id)));
    if (value && !items.some(i => i.id === value)) node.add(new Option(`Inconnu (${value})`, value));
    node.value = value ?? '';
    return node;
  }
  /** Liste à cocher : plus simple au doigt qu'une liste à choix multiple. */
  function checklist(id, items, values) {
    const box = el('div', { id, className: 'feature-checklist' });
    box.setAttribute('role', 'group');
    const known = new Set(items.map(i => i.id));
    [...items, ...values.filter(v => !known.has(v)).map(v => ({ id: v, name: `Inconnu (${v})` }))].forEach(i => {
      const input = el('input', { type: 'checkbox', value: i.id, checked: values.includes(i.id) });
      box.append(el('label', {}, input, el('span', { textContent: i.name })));
    });
    if (!box.children.length) box.textContent = 'Aucun élément disponible.';
    return box;
  }

  /** Une case par action ; vide : délai général. */
  function delays(id, f, values) {
    const box = el('div', { id, className: 'feature-delays' });
    const all = [...new Set([...(lists.actions || []), ...Object.keys(values)])];
    const inputs = all.map(name => {
      const input = el('input', { type: 'number', min: 0, max: f.max, value: values[name] ?? '', placeholder: 'général' });
      input.dataset.action = name;
      box.append(el('label', {}, el('span', { textContent: `/${name}` }), input));
      return input;
    });
    return { box, read: () => Object.fromEntries(inputs.filter(i => i.value !== '').map(i => [i.dataset.action, i.value])) };
  }
  /** Lignes « niveau ou rôle → réduction », à ajouter ou retirer. */
  function reductions(id, values) {
    const box = el('div', { id }), rows = el('div'), readers = new Map();
    const add = (r = { type: 'level', level: 10, percent: 25 }) => {
      const type = select('', [{ id: 'level', name: 'À partir du niveau' }, { id: 'role', name: 'Avec le rôle' }], r.type);
      const level = el('input', { type: 'number', min: 1, max: 1000, value: r.level ?? 10 }), role = select('', lists.roles, r.role_id, 'Choisir un rôle'), percent = el('input', { type: 'number', min: 1, max: 100, value: r.percent });
      type.ariaLabel = 'Condition'; level.ariaLabel = 'Niveau'; role.ariaLabel = 'Rôle'; percent.ariaLabel = 'Réduction en pourcentage';
      const sync = () => { level.hidden = type.value !== 'level'; role.hidden = type.value !== 'role'; };
      const remove = el('button', { type: 'button', className: 'btn btn-danger feature-button', ariaLabel: 'Retirer cette réduction' }, icon('fa-trash'));
      const line = el('div', { className: 'feature-reduction' }, type, level, role, el('span', { textContent: '−' }), percent, el('span', { textContent: '%' }), remove);
      remove.addEventListener('click', () => { readers.delete(line); line.remove(); });
      type.addEventListener('change', sync); sync();
      readers.set(line, () => (type.value === 'role' ? { type: 'role', role_id: role.value, percent: percent.value } : { type: 'level', level: level.value, percent: percent.value }));
      rows.append(line);
    };
    values.forEach(add);
    const plus = el('button', { type: 'button', className: 'btn btn-secondary feature-button' }, icon('fa-plus'), ' Ajouter une réduction');
    plus.addEventListener('click', () => add());
    box.append(rows, plus);
    return { box, read: () => [...readers.values()].map(r => r()) };
  }

  /** Renvoie { node, read } pour un champ du schéma. */
  function control(prefix, f, value) {
    if (f.type === 'heading') return { node: el('div', { className: 'feature-heading' }, el('h4', { textContent: f.label }), f.help ? el('p', { className: 'description-text', textContent: f.help }) : null), read: () => undefined };
    const id = `${prefix}-${f.key}`;
    if (f.type === 'delays' || f.type === 'reductions') {
      const { box, read } = f.type === 'delays' ? delays(id, f, value || {}) : reductions(id, value || []);
      box.setAttribute('role', 'group'); box.ariaLabel = f.label;
      return { node: el('div', { className: 'form-group' }, box), read };
    }
    let input, read;
    if (f.type === 'bool') { input = el('input', { type: 'checkbox', id, checked: Boolean(value) }); read = () => input.checked; }
    else if (f.type === 'channel') { input = select(id, textChannels(), value, 'Aucun'); read = () => input.value; }
    else if (f.type === 'category') { input = select(id, lists.channels.filter(c => c.type === 4), value, f.empty || 'Aucune'); read = () => input.value; }
    else if (f.type === 'voice') { input = select(id, lists.channels.filter(c => c.type === 2), value, 'Choisir un salon'); read = () => input.value; }
    else if (f.type === 'role') { input = select(id, lists.roles, value, 'Aucun'); read = () => input.value; }
    else if (f.type === 'select') { input = select(id, f.options.map(([k, name]) => ({ id: k, name })), value); read = () => input.value; }
    else if (['roles', 'channels', 'voices'].includes(f.type)) {
      input = checklist(id, f.type === 'roles' ? lists.roles : f.type === 'voices' ? lists.channels.filter(c => c.type === 2) : lists.channels.filter(c => c.type !== 4), value || []);
      read = () => [...input.querySelectorAll('input:checked')].map(i => i.value);
    } else if (f.type === 'int') { input = el('input', { type: 'number', id, min: f.min, max: f.max, value }); read = () => input.value; }
    else if (f.type === 'color') { input = el('input', { type: 'color', id, value }); read = () => input.value; }
    else { input = el('input', { type: 'text', id, maxLength: f.max || 60, value: value || '', placeholder: f.placeholder || '' }); read = () => input.value; }
    const help = f.help ? el('p', { className: 'description-text', textContent: f.help }) : null;
    const label = ['roles', 'channels', 'voices'].includes(f.type) ? el('span', { className: 'feature-label', textContent: `${f.label} :` }) : el('label', { htmlFor: id, textContent: f.type === 'bool' ? f.label : `${f.label} :` });
    const node = f.type === 'bool' ? el('div', { className: 'form-group feature-switch' }, input, label, help) : el('div', { className: 'form-group' }, label, input, help);
    return { node, read };
  }

  const card = (title, ...children) => el('div', { className: 'card glass' }, el('h3', { textContent: title }), ...children);
  function button(label, iconName, run, { kind = 'btn-save', ask } = {}) {
    const node = el('button', { type: 'button', className: `btn ${kind} feature-button` }, icon(iconName), ` ${label}`);
    node.addEventListener('click', async () => {
      if (ask && !confirm(ask)) return;
      node.disabled = true;
      try { await run(); } catch (e) { toast(e.message, true); } finally { node.disabled = false; }
    });
    return node;
  }
  const act = (feature, action, data) => api(`features/${feature}/action`, { action, data }).then(r => { toast(r.message); return show(feature); });
  const row = (title, detail, ...actions) => el('div', { className: 'feature-row' }, el('div', {}, el('b', { textContent: title }), el('small', { textContent: detail })), el('div', { className: 'feature-actions' }, ...actions));
  const fields = (prefix, list) => { const made = list.map(f => [f.key, control(prefix, f, f.default)]); return { nodes: made.map(([, c]) => c.node), read: () => Object.fromEntries(made.map(([k, c]) => [k, c.read()])) }; };

  let failureAction = 'echec'; // action affichée, gardée après un enregistrement
  const extras = {
    qotd({ details }) {
      const text = el('textarea', { id: 'qotd-new', rows: 4, placeholder: 'Une question par ligne' });
      const out = [card('Ajouter des questions', el('label', { htmlFor: 'qotd-new', textContent: 'Vos questions :' }), text,
        el('div', { className: 'feature-actions' },
          button('Ajouter', 'fa-plus', async () => { toast((await api('features/qotd/add', { text: text.value })).message); await show('qotd'); }),
          button('Écrire une question avec l\'IA', 'fa-wand-magic-sparkles', () => act('qotd', 'qotd-generate')),
          button('Publier maintenant', 'fa-paper-plane', () => act('qotd', 'qotd-publish'), { kind: 'btn-secondary', ask: 'Publier la question du jour maintenant ?' })))];
      if (details.state.last_error) out[0].append(el('p', { className: 'description-text feature-warning', textContent: `⚠️ ${details.state.last_error}` }));
      out.push(card(`En attente (${details.waiting.length})`, ...(details.waiting.length ? details.waiting.map(q => row(q.text, `Ajoutée par ${AI[q.source] || q.source}`,
        button('Retirer', 'fa-trash', async () => { await api('features/qotd/remove', { id: q.id }); await show('qotd'); }, { kind: 'btn-danger' }))) : [el('p', { textContent: 'Aucune question en attente.' })])));
      if (details.used.length) out.push(card('Dernières questions publiées', ...details.used.map(q => row(q.text, `${q.used_on.split('-').reverse().join('/')} · ${AI[q.source] || q.source}`))));
      return out;
    },
    giveaways({ details }) {
      const form = fields('gw-new', [
        { key: 'prize', type: 'text', label: 'Lot à gagner', max: 200 }, { key: 'duration', type: 'text', label: 'Durée', max: 20, placeholder: '30m, 2h, 3j, 1j12h' },
        { key: 'winners', type: 'int', label: 'Nombre de gagnants', min: 1, max: 20, default: 1 }, { key: 'channelId', type: 'channel', label: 'Salon' }, { key: 'requiredRoleId', type: 'role', label: 'Réservé au rôle (facultatif)' }
      ]);
      const STATUS = { open: 'En cours', ended: 'Terminé', cancelled: 'Annulé' };
      return [card('Lancer un concours', el('p', { className: 'description-text', textContent: 'Aussi possible sur Discord avec /concours.' }), ...form.nodes, button('Publier le concours', 'fa-gift', () => act('giveaways', 'giveaway-create', form.read()))),
        card('Concours', ...(details.length ? details.map(g => row(`n° ${g.id} · ${g.prize}`, `${STATUS[g.status]} · ${g.entries} participant(s) · #${nameOf(lists.channels, g.channel_id)} · fin ${date(g.ends_at)}`,
          ...(g.status === 'open' ? [button('Tirer au sort', 'fa-flag-checkered', () => act('giveaways', 'giveaway-end', { id: g.id }), { ask: 'Terminer ce concours et tirer les gagnants ?' }), button('Annuler', 'fa-ban', () => act('giveaways', 'giveaway-cancel', { id: g.id }), { kind: 'btn-danger', ask: 'Annuler ce concours ?' })]
            : g.status === 'ended' ? [button('Autre gagnant', 'fa-rotate', () => act('giveaways', 'giveaway-reroll', { id: g.id }), { kind: 'btn-secondary', ask: 'Tirer un gagnant de plus ?' })] : []))) : [el('p', { textContent: 'Aucun concours pour le moment.' })]))];
    },
    polls({ details }) {
      const form = fields('poll-new', [{ key: 'question', type: 'text', label: 'Question', max: 200 }, { key: 'channelId', type: 'channel', label: 'Salon' }, { key: 'duration', type: 'text', label: 'Durée (facultatif)', max: 20, placeholder: '30m, 2h, 3j' }, { key: 'multiple', type: 'bool', label: 'Plusieurs réponses par personne' }, { key: 'visible', type: 'bool', label: 'Montrer qui a voté quoi' }]);
      const options = el('textarea', { id: 'poll-new-options', rows: 5, placeholder: 'Une réponse par ligne (2 à 10)' });
      return [card('Créer un sondage', el('p', { className: 'description-text', textContent: 'Aussi possible sur Discord avec /sondage.' }), form.nodes[0], el('div', { className: 'form-group' }, el('label', { htmlFor: options.id, textContent: 'Réponses :' }), options), ...form.nodes.slice(1),
        button('Publier le sondage', 'fa-square-poll-vertical', () => { const d = form.read(); return act('polls', 'poll-create', { question: d.question, channelId: d.channelId, duration: d.duration || null, multiple: d.multiple, anonymous: !d.visible, options: options.value.split('\n') }); })),
      card('Sondages', ...(details.length ? details.map(p => row(`n° ${p.id} · ${p.question}`, `${p.status === 'open' ? 'En cours' : 'Terminé'} · ${p.voters} votant(s) · ${p.options.map((o, i) => `${o} : ${p.counts[i]}`).join(', ')}`,
        ...(p.status === 'open' ? [button('Terminer', 'fa-flag-checkered', () => act('polls', 'poll-end', { id: p.id }), { ask: 'Terminer ce sondage ?' })] : []))) : [el('p', { textContent: 'Aucun sondage pour le moment.' })]))];
    },
    voice: () => {
      const form = fields('voice-new', [
        { key: 'name', type: 'text', label: 'Nom du salon', max: 90, default: '➕┆Créer un vocal' },
        { key: 'likeChannelId', type: 'voice', label: 'Mêmes accès que', help: 'Les vocaux créés auront aussi ces accès.' },
        { key: 'parentId', type: 'category', label: 'Catégorie', empty: 'Celle du salon copié' }
      ]);
      return [card('Créer un salon qui ouvre des vocaux', el('p', { className: 'description-text', textContent: 'Un membre rejoint ce salon : le bot lui ouvre son propre vocal et l\'y déplace. Le vocal disparaît quand il est vide.' }), ...form.nodes,
        button('Créer le salon', 'fa-plus', async () => { await api('features/voice/action', { action: 'voice-create', data: form.read() }).then(r => toast(r.message)); lists.guild = null; await show('voice'); })),
      card('Commandes pour les membres', el('p', { className: 'description-text', textContent: 'Dans son vocal, la personne qui l\'a ouvert tape /vocal pour changer le nom, les places et la qualité du son, le verrouiller, le cacher, inviter, exclure, changer de responsable ou le fermer. Le staff peut régler n\'importe quel vocal avec /vocal salon.' }))];
    },
    moderation({ details }) {
      const help = [['/dossier', 'Le staff voit les sanctions d\'un membre. Chaque membre peut voir les siennes, sans le nom du modérateur.'], ['/calme', 'Met le salon en mode lent avec un rappel au respect, puis le remet comme avant.'], ['Signaler ce message, Signaler ce membre', 'Clic droit ou appui long, puis Applications. Le staff reçoit une fiche avec des boutons pour agir.'], ['/warn, /timeout, /kick, /ban, /quarantaine', 'S\'inscrivent tout seuls dans le dossier, comme les sanctions faites à la main dans Discord.']];
      const rule = 'Modération : les sanctions reçues sur ce serveur (avertissement, exclusion, expulsion, bannissement) sont notées avec leur motif, visibles par le staff seulement, puis effacées après le délai prévu. Tu peux voir les tiennes avec /dossier et contester une décision.';
      return [card('À suivre', el('p', { textContent: `${details.reports} signalement(s) et ${details.appeals} contestation(s) à traiter, dans le salon du staff.` })),
        card('Dernières sanctions', ...(details.cases.length ? details.cases.map(c => row(`${c.type}${c.status === 'active' ? '' : ' · levée'}`, `${details.names?.[c.user_id] || `Membre ${c.user_id}`} · ${date(c.at)} · ${c.reason || 'Sans motif'}`,
          button('Retirer', 'fa-trash', async () => { toast((await api('features/moderation/remove', { ref: c.ref })).message); await show('moderation'); }, { kind: 'btn-danger', ask: 'Retirer cette ligne du dossier ? La sanction elle-même ne change pas sur Discord.' }))) : [el('p', { textContent: 'Aucune sanction enregistrée.' })])),
        card('Comment s\'en servir', ...help.map(([name, text]) => row(name, text))),
        card('Texte conseillé pour le règlement', el('p', { className: 'description-text', textContent: 'Prévenir les membres est plus clair pour tout le monde :' }), el('p', { textContent: rule }), button('Copier', 'fa-copy', async () => { await navigator.clipboard.writeText(rule); toast('Texte copié.'); }, { kind: 'btn-secondary' }))];
    },
    cooldowns: () => [card('Attentes en cours', el('p', { className: 'description-text', textContent: 'Un changement de délai, de niveau ou de rôle compte tout de suite. Ce bouton permet à tout le monde de rejouer immédiatement.' }),
      button('Effacer les attentes en cours', 'fa-rotate-left', async () => toast((await api('features/cooldowns/reset', {})).message), { kind: 'btn-secondary', ask: 'Effacer les attentes de tous les membres ?' }))],
    failures({ details }) {
      const ALL = 'echec', choice = select('failure-gif-action', [{ id: ALL, name: 'Toutes les actions' }, ...details.actions.map(a => ({ id: `${ALL}-${a}`, name: `/${a}` }))], failureAction);
      const url = el('input', { type: 'url', id: 'failure-gif-url', placeholder: 'https://media.giphy.com/…' });
      const files = el('input', { type: 'file', id: 'failure-gif-files', accept: 'image/gif,image/jpeg,image/png,image/webp', multiple: true });
      const grid = el('div', { className: 'feature-gifs' }), state = el('p', { className: 'description-text' });
      state.setAttribute('role', 'status');
      const list = async () => {
        const wanted = failureAction = choice.value, gifs = await api('config/action-gifs');
        if (wanted !== choice.value) return;
        const own = gifs.filter(g => g.action_name === wanted), common = gifs.filter(g => g.action_name === ALL).length, name = choice.selectedOptions[0].text;
        const tile = (src, alt, ...more) => el('div', {}, el('img', { src, alt, loading: 'lazy' }), ...more);
        grid.replaceChildren(...own.map((g, n) => tile(g.gif_url, `GIF d'échec ${n + 1}, ${name}`, button('Supprimer', 'fa-trash', async () => { await api('config/action-gifs/delete', { id: g.id }); toast('GIF supprimé.'); await list(); }, { kind: 'btn-danger', ask: 'Supprimer ce GIF ?' }))));
        if (own.length) state.textContent = `${own.length} GIF${own.length > 1 ? 's' : ''} à vous : le bot en choisit un au hasard à chaque échec.`;
        else if (wanted === ALL) state.textContent = 'Aucun GIF commun. S\'il y en a, ils servent pour toutes les actions qui n\'ont pas les leurs.';
        else if (common) state.textContent = 'Aucun GIF à cette action : le bot utilise ceux de « Toutes les actions ».';
        else { state.textContent = 'Aucun GIF à vous pour cette action : le bot utilise celui-ci.'; grid.append(tile(`/echecs/${wanted.slice(ALL.length + 1)}.gif`, `GIF d'échec fourni, ${name}`)); }
      };
      const refresh = () => list().catch(e => toast(e.message, true));
      choice.addEventListener('change', refresh);
      files.addEventListener('change', async () => {
        const target = choice.value, chosen = [...files.files];
        if (!chosen.length) return;
        files.disabled = choice.disabled = true;
        let done = 0;
        for (const file of chosen) {
          state.textContent = `Envoi de ${file.name}…`;
          try {
            const body = new FormData(); body.append('file', file);
            const res = await fetch('/api/upload', { method: 'POST', body }), data = await res.json().catch(() => ({}));
            if (!res.ok || !data.url) throw new Error(data.error || 'envoi impossible');
            await api('config/action-gifs/add', { action_name: target, gif_url: data.url }); done++;
          } catch (e) { toast(`${file.name} : ${e.message}`, true); }
        }
        files.value = ''; files.disabled = choice.disabled = false;
        if (done) toast(`${done} GIF ajouté${done > 1 ? 's' : ''}.`);
        refresh();
      });
      refresh();
      return [card('Vos GIFs d\'échec', el('p', { className: 'description-text', textContent: 'Ajoutez autant de GIFs que vous voulez à chaque action. Ils remplacent celui du bot.' }),
        el('div', { className: 'form-group' }, el('label', { htmlFor: choice.id, textContent: 'Action :' }), choice), state, grid,
        el('div', { className: 'form-group' }, el('label', { htmlFor: files.id, textContent: 'Depuis votre appareil (plusieurs à la fois possibles) :' }), files),
        el('div', { className: 'form-group' }, el('label', { htmlFor: url.id, textContent: 'Ou par un lien Tenor, Giphy ou direct :' }), url),
        button('Ajouter ce lien', 'fa-plus', async () => { if (!url.value.trim()) throw new Error('Collez d\'abord un lien.'); await api('config/action-gifs/add', { action_name: choice.value, gif_url: url.value.trim() }); url.value = ''; toast('GIF ajouté.'); await list(); })),
      card('Vos phrases d\'échec', el('p', { className: 'description-text', textContent: 'Chaque action a déjà trois phrases. Pour mettre les vôtres : « Actions et GIFs », puis une action du groupe « Échecs ».' }),
        button('Ouvrir Actions et GIFs', 'fa-heart', async () => document.querySelector('.tab-btn[data-tab="tab-gifs"]')?.click(), { kind: 'btn-secondary' }))];
    },
    backup({ details }) {
      const mb = size => `${(size / 1048576).toFixed(1).replace('.', ',')} Mo`;
      return [card('Sauvegardes', el('p', { className: 'description-text', textContent: details.last_ok ? `Dernière sauvegarde réussie : ${date(details.last_ok)}` : 'Aucune sauvegarde pour le moment.' }),
        details.last_error ? el('p', { className: 'description-text feature-warning', textContent: `⚠️ ${details.last_error}` }) : null,
        button('Sauvegarder maintenant', 'fa-floppy-disk', async () => { const r = await api('backup/run', {}); toast(`Sauvegarde faite : ${r.name}`); await show('backup'); }),
        ...details.files.map(f => row(f.name, mb(f.size))),
        el('p', { className: 'description-text', textContent: `Dossier : ${details.dir}. Pour en rétablir une, arrêtez le bot et le dashboard, puis lancez : node scripts/restaurer-sauvegarde.js. Ces fichiers contiennent vos clés d'API : ne les partagez pas.` }))];
    }
  };

  async function show(feature) {
    const box = $(`feature-${feature}`), base = feature === 'backup' ? 'backup' : `features/${feature}`;
    if (!box || (!guildId() && feature !== 'backup')) return;
    const asked = guildId();
    try {
      if (feature !== 'backup') await loadLists();
      const data = await api(base);
      if (asked !== guildId()) return;
      lists.actions = data.details?.actions || [];
      const made = data.schema.fields.map(f => [f.key, control(feature, f, data.config[f.key])]);
      const form = el('form', { className: 'glass-form' }, el('div', { className: 'card glass' }, el('h3', { textContent: 'Réglages' }), ...made.map(([, c]) => c.node), el('button', { type: 'submit', className: 'btn btn-save' }, icon('fa-floppy-disk'), ' Enregistrer')));
      form.addEventListener('submit', async event => {
        event.preventDefault();
        try { await api(base, { config: Object.fromEntries(made.filter(([k]) => k).map(([k, c]) => [k, c.read()])) }); toast('Réglages enregistrés.'); await show(feature); } catch (e) { toast(e.message, true); }
      });
      box.replaceChildren(form, ...(extras[feature]?.(data) || []));
    } catch (error) { toast(error.message, true); }
  }

  ['starboard', 'qotd', 'giveaways', 'polls', 'voice', 'moderation', 'photos', 'cooldowns', 'failures'].forEach(feature => document.querySelector(`.tab-btn[data-tab="tab-${feature}"]`)?.addEventListener('click', () => show(feature)));
  $('guild-select')?.addEventListener('change', () => ['starboard', 'qotd', 'giveaways', 'polls', 'voice', 'moderation', 'photos', 'cooldowns', 'failures'].forEach(f => { if ($(`tab-${f}`)?.classList.contains('active')) show(f); }));
  ['.tab-btn[data-tab="tab-owner-admin"]', '#btn-open-owner-admin'].forEach(s => document.querySelector(s)?.addEventListener('click', () => show('backup')));
});
