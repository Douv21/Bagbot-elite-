// script.js
window.showToast = function(message, isError = false) {
  let tEl = document.getElementById('toast');
  if (!tEl) {
    tEl = document.createElement('div');
    tEl.id = 'toast';
    tEl.className = 'toast glass';
    document.body.appendChild(tEl);
  }
  tEl.textContent = message;
  tEl.style.display = 'block';
  tEl.style.position = 'fixed';
  tEl.style.bottom = '25px';
  tEl.style.right = '25px';
  tEl.style.zIndex = '99999';
  tEl.style.padding = '14px 24px';
  tEl.style.borderRadius = '10px';
  tEl.style.fontWeight = '600';
  tEl.style.fontSize = '0.95rem';
  tEl.style.background = isError ? 'rgba(231, 76, 60, 0.95)' : 'rgba(46, 204, 113, 0.95)';
  tEl.style.color = '#ffffff';
  tEl.style.boxShadow = '0 8px 32px rgba(0, 0, 0, 0.4)';
  tEl.style.transition = 'all 0.3s ease';

  tEl.classList.add('show');
  setTimeout(() => {
    tEl.classList.remove('show');
  }, 4000);
};

window.safeSetVal = function(id, val) {
  const el = document.getElementById(id);
  if (el) {
    el.value = (val !== undefined && val !== null) ? val : '';
    if (typeof el.syncCustomSelect === 'function') el.syncCustomSelect();
  }
};

window.safeSetCheck = function(id, bool) {
  const el = document.getElementById(id);
  if (el) el.checked = !!bool;
};

const safeSetVal = window.safeSetVal;
const safeSetCheck = window.safeSetCheck;

document.addEventListener('DOMContentLoaded', () => {
  // Elements
  const loginContainer = document.getElementById('login-container');
  const dashboardContainer = document.getElementById('dashboard-container');
  const userAvatar = document.getElementById('user-avatar');
  const userName = document.getElementById('user-name');
  const guildSelect = document.getElementById('guild-select');
  const noGuildSelected = document.getElementById('no-guild-selected');
  const configForms = document.getElementById('config-forms');
  const toast = document.getElementById('toast');

  // Forms
  const formWelcomeLeave = document.getElementById('form-welcome-leave');
  const formConfessions = document.getElementById('form-confessions');
  const formQuarantine = document.getElementById('form-quarantine');
  const formLogs = document.getElementById('form-logs');
  const logCategories = () => Array.from(document.querySelectorAll('.log-enable-checkbox'), cb => cb.dataset.category);
  const LOG_FALLBACK = {"boosts": "members", "automod": "moderation", "server_roles": "structure", "commands": "bots"};
  const formAddShopItem = document.getElementById('form-add-shop-item');
  const formAddLevelReward = document.getElementById('form-add-level-reward');
  const formLevelingSettings = document.getElementById('form-leveling-settings');
  const formGame = document.getElementById('form-game');
  const formAutomod = document.getElementById('form-automod');
  const formKarma = document.getElementById('form-karma');
  const formForums = document.getElementById('form-forums');
  const formAddActionVerite = document.getElementById('form-add-action-verite');
  const actionVeriteList = document.getElementById('action-verite-list');
  const formActionVeriteChannels = document.getElementById('form-action-verite-channels');
  const formTicketPanel = document.getElementById('form-ticket-panel');
  const formTicketOption = document.getElementById('form-ticket-option');
  const ticketOptionsList = document.getElementById('ticket-options-list');
  const formBump = document.getElementById('form-bump');
  const formPermissions = document.getElementById('form-permissions');
  const formActionRewards = document.getElementById('form-action-rewards');

  // Lists
  const shopItemsList = document.getElementById('shop-items-list');
  const levelRewardsList = document.getElementById('level-rewards-list');
  const confessionsList = document.getElementById('confessions-list');

  // State
  let confessionsListState = [];
  let guildsList = [];
  let actionRewardsState = [];
  let currentUser = null;
  let currentActionVeriteItems = [];
  let channelsList = [];
  let rolesList = [];
  let membersList = [];

  // Interactive Welcome / Leave State
  let welcomeData = {
    channel_id: '',
    title: '👋 Bienvenue',
    desc: 'Bienvenue {user} sur le serveur !',
    color: '#00ff00',
    thumbnail: true,
    image_url: '',
    author_name: '',
    author_icon: '',
    footer: '',
    role_filter: ''
  };
  let leaveData = {
    channel_id: '',
    title: '👋 Au revoir',
    desc: 'Au revoir {user} !',
    color: '#ff0000',
    thumbnail: true,
    image_url: '',
    author_name: '',
    author_icon: '',
    footer: ''
  };

  // Mobile Sidebar Toggle elements
  const mobileHamburger = document.getElementById('mobile-hamburger');
  const mobileSidebarClose = document.getElementById('mobile-sidebar-close');
  const sidebar = document.querySelector('.sidebar');
  const sidebarOverlay = document.getElementById('sidebar-overlay');

  if (mobileHamburger && sidebar && sidebarOverlay) {
    mobileHamburger.addEventListener('click', () => {
      sidebar.classList.add('open');
      sidebarOverlay.classList.add('open');
    });
  }

  if (mobileSidebarClose && sidebar && sidebarOverlay) {
    mobileSidebarClose.addEventListener('click', () => {
      sidebar.classList.remove('open');
      sidebarOverlay.classList.remove('open');
    });
  }

  if (sidebarOverlay && sidebar) {
    sidebarOverlay.addEventListener('click', () => {
      sidebar.classList.remove('open');
      sidebarOverlay.classList.remove('open');
    });
  }

  // Tab switching logic
  const tabBtns = document.querySelectorAll('.tab-btn');
  const tabContents = document.querySelectorAll('.tab-content');

  tabBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      const tabId = btn.getAttribute('data-tab');
      tabBtns.forEach(b => b.classList.remove('active'));
      tabContents.forEach(c => c.classList.remove('active'));
      btn.classList.add('active');
      const targetTab = document.getElementById(tabId);
      if (targetTab) {
        targetTab.classList.add('active');
      } else {
        console.warn('Tab not found:', tabId);
      }
      
      // Fermer le menu mobile lors du clic sur un onglet
      if (sidebar && sidebar.classList.contains('open')) {
        sidebar.classList.remove('open');
        sidebarOverlay.classList.remove('open');
      }

      if (tabId !== 'tab-owner-admin') {
        const ownerPanel = document.getElementById('tab-owner-admin');
        if (ownerPanel) {
          ownerPanel.style.display = 'none';
          ownerPanel.classList.remove('active');
        }
        if (guildSelect && guildSelect.value) configForms.style.display = 'block';
      }

      if (tabId === 'tab-owner-admin') {
        showOwnerAdmin();
        loadOwnerAiKeys();
        loadGlobalLogoPreview();
      } else if (tabId === 'tab-gifs') {
        fetchAndRenderGifs();
      } else if (tabId === 'tab-casino') {
        loadCasinoConfig();
      } else if (tabId === 'tab-modules') {
        loadGuildModules();
      } else if (tabId === 'tab-sondage') {
        loadSondagesSavedList();
      } else if (tabId === 'tab-event-drops') {
        loadEventDropConfig();
      } else if (tabId === 'tab-map') {
        const guildId = guildSelect ? guildSelect.value : '';
        const mapIframe = document.getElementById('map-iframe');
        if (mapIframe) mapIframe.src = `map.html?guild=${guildId}`;
      }
    });
  });

  // Verify auth state
  fetch('/api/user', { cache: 'no-store' })
    .then(res => res.json())
    .then(data => {
      if (data.authenticated) {
        currentUser = data.user;
        window.currentUser = data.user;
        document.querySelectorAll('[data-owner-only]').forEach(el => { el.hidden = !data.user.isBotOwner; });
        showDashboard();
      } else {
        showLogin();
      }
    })
    .catch(err => {
      console.error('Error verifying auth:', err);
      showLogin();
    });

  function showLogin() {
    loginContainer.style.display = 'block';
    dashboardContainer.style.display = 'none';
  }

  function showDashboard() {
    loginContainer.style.display = 'none';
    dashboardContainer.style.display = 'block';
    
    // User profile
    userName.textContent = currentUser.username;
    if (currentUser.avatar) {
      userAvatar.src = `https://cdn.discordapp.com/avatars/${currentUser.id}/${currentUser.avatar}.png`;
    } else {
      userAvatar.src = 'https://cdn.discordapp.com/embed/avatars/0.png'; // default avatar
    }

    fetch('/api/guilds', { cache: 'no-store' })
      .then(res => res.json())
      .then(guilds => {
        guildsList = guilds;
        window.guildsList = guilds;
        guildSelect.innerHTML = '<option value="">Sélectionnez un serveur...</option>';
        guilds.forEach(guild => {
          const option = document.createElement('option');
          option.value = guild.id;
          option.textContent = guild.name;
          option.dataset.icon = guild.icon || '';
          guildSelect.appendChild(option);
        });

        renderServersGrid(guilds);
        if (currentUser && currentUser.isBotOwner) {
          const ownerPanel = document.getElementById('tab-owner-admin');
          const contentArea = document.querySelector('.content-area');
          const categoryHub = document.getElementById('category-hub');
          if (ownerPanel && contentArea && ownerPanel.parentElement !== contentArea) {
            contentArea.insertBefore(ownerPanel, categoryHub || null);
          }
          if (ownerPanel) ownerPanel.style.display = 'none';
        }

        return fetch('/api/selected-guild', { cache: 'no-store' });
      })
      .then(res => res.json())
      .then(data => {
        guildSelect.value = '';
        updateActiveGuildIcon('');
        document.dispatchEvent(new CustomEvent('dashboard:guilds-ready'));
      })
      .catch(console.error);
  }

  function showOwnerAdmin() {
    if (!currentUser || !currentUser.isBotOwner) return;
    const ownerPanel = document.getElementById('tab-owner-admin');
    if (!ownerPanel) return;
    noGuildSelected.style.display = 'none';
    const categoryHub = document.getElementById('category-hub');
    if (categoryHub) categoryHub.style.display = 'none';
    configForms.style.display = 'none';
    ownerPanel.style.display = 'block';
    ownerPanel.classList.add('active');
  }

  function hideOwnerAdmin() {
    const ownerPanel = document.getElementById('tab-owner-admin');
    if (ownerPanel) {
      ownerPanel.style.display = 'none';
      ownerPanel.classList.remove('active');
    }
    if (guildSelect && guildSelect.value) {
      noGuildSelected.style.display = 'none';
      configForms.style.display = 'block';
      tabBtns.forEach(btn => btn.classList.remove('active'));
      tabContents.forEach(tab => tab.classList.remove('active'));
      const welcomeBtn = document.querySelector('.tab-btn[data-tab="tab-welcome"]');
      const welcomeTab = document.getElementById('tab-welcome');
      if (welcomeBtn) welcomeBtn.classList.add('active');
      if (welcomeTab) welcomeTab.classList.add('active');
    } else {
      noGuildSelected.style.display = 'block';
      configForms.style.display = 'none';
    }
    const categoryHub = document.getElementById('category-hub');
    if (categoryHub) categoryHub.style.display = 'none';
  }

  document.getElementById('btn-open-owner-admin')?.addEventListener('click', () => {
    showOwnerAdmin();
    loadOwnerAiKeys();
    loadGlobalLogoPreview();
  });
  document.getElementById('btn-owner-admin-back')?.addEventListener('click', hideOwnerAdmin);

  function renderServersGrid(guilds) {
    const grid = document.getElementById('servers-grid');
    if (!grid) return;
    grid.innerHTML = '';

    if (guilds.length === 0) {
      grid.innerHTML = '<p class="empty">Aucun serveur à régler ici. Il faut être propriétaire, administrateur, ou avoir un rôle autorisé sur un serveur où le bot est présent.</p>';
      return;
    }

    guilds.forEach(guild => {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'server-card';
      card.dataset.guildId = guild.id;

      const iconContainer = document.createElement('div');
      iconContainer.className = 'server-icon-container';

      if (guild.icon) {
        const iconImg = document.createElement('img');
        iconImg.className = 'server-icon-img';
        iconImg.src = `https://cdn.discordapp.com/icons/${guild.id}/${guild.icon}.png`;
        iconImg.alt = guild.name;
        iconContainer.appendChild(iconImg);
      } else {
        // Initials if no icon
        const initials = guild.name.split(' ').map(w => w[0]).join('').slice(0, 3).toUpperCase();
        iconContainer.textContent = initials;
      }

      const name = document.createElement('div');
      name.className = 'server-card-name';
      name.textContent = guild.name;

      card.appendChild(iconContainer);
      card.appendChild(name);

      card.addEventListener('click', () => {
        guildSelect.value = guild.id;
        handleGuildSelection(guild.id);
        fetch('/api/select-guild', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ guildId: guild.id })
        }).catch(console.error);
      });

      grid.appendChild(card);
    });
  }

  // Guild selection
  guildSelect.addEventListener('change', () => {
    const guildId = guildSelect.value;
    if (!guildId) {
      noGuildSelected.style.display = 'block';
      configForms.style.display = 'none';
      updateActiveGuildIcon('');
      return;
    }

    handleGuildSelection(guildId);
    fetch('/api/select-guild', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ guildId })
    }).catch(console.error);
  });

  const activeGuildTrigger = document.getElementById('active-guild-trigger');
  const btnChangeGuildBanner = document.getElementById('btn-change-guild-banner');
  
  const resetToGuildSelection = () => {
    guildSelect.value = '';
    noGuildSelected.style.display = 'block';
    configForms.style.display = 'none';
    updateActiveGuildIcon('');
    fetch('/api/select-guild', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ guildId: '' })
    }).catch(console.error);
  };

  if (activeGuildTrigger) {
    activeGuildTrigger.addEventListener('click', resetToGuildSelection);
  }
  if (btnChangeGuildBanner) {
    btnChangeGuildBanner.addEventListener('click', resetToGuildSelection);
  }

  function updateActiveGuildIcon(guildId) {
    const activeTrigger = document.getElementById('active-guild-trigger');
    const activeIcon = document.getElementById('active-guild-icon');
    const activeInitials = document.getElementById('active-guild-initials');
    if (!activeTrigger) return;

    if (!guildId) {
      activeTrigger.style.display = 'none';
      return;
    }

    const guild = guildsList.find(g => g.id === guildId);
    if (!guild) {
      activeTrigger.style.display = 'none';
      return;
    }

    if (guild.icon) {
      activeIcon.src = `https://cdn.discordapp.com/icons/${guild.id}/${guild.icon}.png`;
      activeIcon.style.display = 'block';
      activeInitials.style.display = 'none';
    } else {
      const initials = guild.name.split(' ').map(w => w[0]).join('').slice(0, 3).toUpperCase();
      activeInitials.textContent = initials;
      activeInitials.style.display = 'flex';
      activeIcon.style.display = 'none';
    }

    activeTrigger.style.display = 'flex';
  }

  async function handleGuildSelection(guildId) {
    if (!guildId) return;
    const ownerPanel = document.getElementById('tab-owner-admin');
    if (ownerPanel) { ownerPanel.style.display = 'none'; ownerPanel.classList.remove('active'); }
    noGuildSelected.style.display = 'none';
    configForms.style.display = 'block';
    
    // S'assurer qu'au moins un onglet est actif pour afficher les formulaires
    const activeBtn = document.querySelector('.tab-btn.active');
    const activeTabContent = document.querySelector('.tab-content.active');
    if (!activeBtn || !activeTabContent) {
      const welcomeBtn = document.querySelector('.tab-btn[data-tab="tab-welcome"]');
      const welcomeTab = document.getElementById('tab-welcome');
      if (welcomeBtn) welcomeBtn.classList.add('active');
      if (welcomeTab) welcomeTab.classList.add('active');
    }

    updateActiveGuildIcon(guildId);

    const guildObj = guildsList.find(g => g.id === guildId);
    const bannerName = document.getElementById('active-guild-name-banner');
    if (bannerName && guildObj) {
      bannerName.textContent = guildObj.name;
    }

    // 1. Fetch channels, roles & members de façon sécurisée
    try {
      await Promise.all([
        fetch(`/api/channels?guildId=${guildId}`).then(res => res.json()).then(data => { channelsList = Array.isArray(data) ? data : []; }),
        fetch(`/api/roles?guildId=${guildId}`).then(res => res.json()).then(data => { rolesList = Array.isArray(data) ? data : []; }),
        fetch(`/api/members?guildId=${guildId}`).then(res => res.json()).then(data => { membersList = Array.isArray(data) ? data : []; })
      ]);
    } catch (err) {
      console.error('Erreur chargement ressources guilde:', err);
      channelsList = [];
      rolesList = [];
      membersList = [];
    }

    // 2. Remplir les dropdowns
    try {
      populateDropdowns();
    } catch (e) {
      console.error('Erreur remplissage dropdowns:', e);
    }
    document.dispatchEvent(new CustomEvent('dashboard:channels-ready', { detail: channelsList }));

    // 3. Charger la configuration
    try {
      loadGuildConfiguration(guildId);
    } catch (e) {
      console.error('Erreur chargement config guilde:', e);
    }

    try {
      loadStarConfigAndLeaderboard(guildId);
    } catch (e) {
      console.error('Erreur chargement star config:', e);
    }

    try {
      loadEventDropConfig(guildId);
    } catch (e) {
      console.error('Erreur chargement event drop config:', e);
    }
  }

  function populateDropdowns() {
    // Réinitialiser les champs de recherche
    document.querySelectorAll('.select-search-input').forEach(input => {
      input.value = '';
    });

    // Populate Channels
    const channelSelects = document.querySelectorAll('.channel-select');
    channelSelects.forEach(select => {
      if (select.id === 'game_announce_channel') {
        select.innerHTML = '<option value="">Salon d\'origine de la discussion</option>';
      } else if (select.id === 'autothread-channel-select') {
        select.innerHTML = '<option value="">Sélectionner un salon...</option>';
      } else {
        select.innerHTML = '<option value="">Désactivé</option>';
      }
      channelsList.forEach(ch => {
        // Option text channels only (0: GuildText, 5: GuildAnnouncement)
        if (ch.type === 0 || ch.type === 5) {
          const option = document.createElement('option');
          option.value = ch.id;
          option.textContent = `# ${ch.name}`;
          select.appendChild(option);
        }
      });
    });

    // Populate Announce Channels
    const announceSelects = document.querySelectorAll('.announce-channel-select');
    announceSelects.forEach(select => {
      select.innerHTML = `
        <option value="current">Salon actuel (où le membre parle)</option>
        <option value="disabled">Désactiver les annonces</option>
      `;
      channelsList.forEach(ch => {
        if (ch.type === 0 || ch.type === 5) {
          const option = document.createElement('option');
          option.value = ch.id;
          option.textContent = `# ${ch.name}`;
          select.appendChild(option);
        }
      });
    });

    // Populate Categories (type 4 is GuildCategory)
    const categorySelects = document.querySelectorAll('.category-select');
    categorySelects.forEach(select => {
      select.innerHTML = '<option value="">-- Créer automatiquement une catégorie --</option>';
      channelsList.forEach(ch => {
        if (ch.type === 4) {
          const option = document.createElement('option');
          option.value = ch.id;
          option.textContent = `📁 ${ch.name}`;
          select.appendChild(option);
        }
      });
    });

    // Populate Multi-Select Channels (Selfie / Nude)
    const multiChannelSelects = document.querySelectorAll('.channel-select-multi');
    multiChannelSelects.forEach(select => {
      select.innerHTML = '';
      channelsList.forEach(ch => {
        // Option text channels (0: GuildText, 5: GuildAnnouncement) et salons Forum (15: GuildForum)
        // Salons sans XP : aussi les vocaux et les catégories entières
        const extra = select.id === 'xp_ignored_channels' && [2, 4, 13].includes(ch.type);
        if (ch.type === 0 || ch.type === 5 || ch.type === 15 || extra) {
          const option = document.createElement('option');
          option.value = ch.id;
          const prefix = ch.type === 15 ? '💬 [Forum] ' : ch.type === 4 ? '📁 [Catégorie] ' : (ch.type === 2 || ch.type === 13) ? '🔊 ' : '# ';
          option.textContent = `${prefix}${ch.name}`;
          select.appendChild(option);
        }
      });
    });

    // Populate Roles
    const roleSelects = document.querySelectorAll('.role-select');
    roleSelects.forEach(select => {
      select.innerHTML = '<option value="">Sélectionner un rôle</option>';
      rolesList.forEach(role => {
        // Exclude @everyone role which has the same ID as the guild
        if (role.name !== '@everyone') {
          const option = document.createElement('option');
          option.value = role.id;
          option.textContent = role.name;
          select.appendChild(option);
        }
      });
    });

    // Populate Forums Checkboxes
    const forumContainer = document.getElementById('unlimited_forum_checkboxes_container');
    if (forumContainer) {
      forumContainer.innerHTML = '';
      const forums = channelsList.filter(ch => ch.type === 15);
      if (forums.length === 0) {
        forumContainer.innerHTML = '<p style="color: #8e9297; margin: 0; font-size: 0.9rem;">Aucun salon Forum trouvé sur ce serveur.</p>';
      } else {
        forums.forEach(ch => {
          const itemDiv = document.createElement('div');
          itemDiv.style.display = 'flex';
          itemDiv.style.alignItems = 'center';
          itemDiv.style.gap = '10px';
          
          const checkbox = document.createElement('input');
          checkbox.type = 'checkbox';
          checkbox.value = ch.id;
          checkbox.className = 'forum-checkbox';
          checkbox.id = `forum_cb_${ch.id}`;
          checkbox.style.cursor = 'pointer';
          
          const label = document.createElement('label');
          label.htmlFor = `forum_cb_${ch.id}`;
          label.textContent = `📢 ${ch.name}`;
          label.style.margin = '0';
          label.style.cursor = 'pointer';
          label.style.color = '#fff';
          
          itemDiv.appendChild(checkbox);
          itemDiv.appendChild(label);
          forumContainer.appendChild(itemDiv);
        });
      }
    }

    // Populate Game Allowed Channels Checkboxes
    renderGameAllowedChannels();

    // Populate Ticket Category Select (type 4 is GuildCategory)
    const ticketCatSelect = document.getElementById('ticket_opt_category');
    if (ticketCatSelect) {
      ticketCatSelect.innerHTML = '<option value="">-- Aucune catégorie (Racine) --</option>';
      channelsList.forEach(ch => {
        if (ch.type === 4) {
          const option = document.createElement('option');
          option.value = ch.id;
          option.textContent = `📁 ${ch.name}`;
          ticketCatSelect.appendChild(option);
        }
      });
    }

    // Populate Ticket Roles Ping Select
    const ticketPingSelect = document.getElementById('ticket_opt_ping_users');
    const ticketMemberAddSelect = document.getElementById('ticket_opt_member_roles_add');
    const ticketMemberRemoveSelect = document.getElementById('ticket_opt_member_roles_remove');
    const ticketCertifyAddSelect = document.getElementById('ticket_opt_certify_roles_add');
    const ticketCertifyRemoveSelect = document.getElementById('ticket_opt_certify_roles_remove');

    const permDashSelect = document.getElementById('perm_dashboard_roles');
    const permAdminCmdsSelect = document.getElementById('perm_admin_cmds_roles');
    const permModoCmdsSelect = document.getElementById('perm_modo_cmds_roles');

    const selectToPopulate = [
      ticketPingSelect,
      ticketMemberAddSelect,
      ticketMemberRemoveSelect,
      ticketCertifyAddSelect,
      ticketCertifyRemoveSelect,
      permDashSelect,
      permAdminCmdsSelect,
      permModoCmdsSelect
    ];

    selectToPopulate.forEach(selectEl => {
      if (selectEl) {
        selectEl.innerHTML = '';
        rolesList.forEach(r => {
          const option = document.createElement('option');
          option.value = r.id;
          option.textContent = r.name;
          selectEl.appendChild(option);
        });
      }
    });

    // Synchroniser tous les sélecteurs de recherche personnalisés
    document.querySelectorAll('.channel-select, .announce-channel-select, .role-select, .custom-select').forEach(select => {
      if (select.syncCustomSelect) {
        select.syncCustomSelect();
      }
    });

    if (typeof updatePermissionsRoleBadges === 'function') {
      updatePermissionsRoleBadges();
    }
  }

  let currentAllowedGameChannels = [];

  function renderGameAllowedChannels(allowedArray = null) {
    if (allowedArray !== null) {
      if (Array.isArray(allowedArray)) {
        currentAllowedGameChannels = allowedArray;
      } else if (typeof allowedArray === 'string') {
        try {
          currentAllowedGameChannels = JSON.parse(allowedArray);
        } catch (e) {
          currentAllowedGameChannels = allowedArray.split(',').map(s => s.trim()).filter(Boolean);
        }
      }
    }

    const container = document.getElementById('game_allowed_channels_checkboxes_container');
    if (!container) return;

    if (!channelsList || channelsList.length === 0) {
      container.innerHTML = '<p style="font-size: 0.85rem; color: #72767d; margin: 0;">Aucun salon trouvé ou chargement des salons...</p>';
      return;
    }

    const textChannels = channelsList.filter(ch => ch.type === 0 || ch.type === 5 || ch.type === undefined);
    if (textChannels.length === 0) {
      container.innerHTML = '<p style="font-size: 0.85rem; color: #72767d; margin: 0;">Aucun salon textuel disponible.</p>';
      return;
    }

    container.innerHTML = textChannels.map(ch => {
      const isChecked = currentAllowedGameChannels.length === 0 || currentAllowedGameChannels.includes(ch.id) || currentAllowedGameChannels.includes(String(ch.id));
      return `
        <label style="display: flex; align-items: center; gap: 8px; font-size: 0.88rem; color: #e0e0e0; cursor: pointer; padding: 5px 8px; border-radius: 4px; background: rgba(255,255,255,0.05); transition: background 0.2s;" onmouseover="this.style.background='rgba(255,255,255,0.1)'" onmouseout="this.style.background='rgba(255,255,255,0.05)'">
          <input type="checkbox" class="game-allowed-channel-cb" value="${ch.id}" ${isChecked ? 'checked' : ''} style="cursor: pointer; width: 16px; height: 16px; accent-color: #5865F2;">
          <span># ${ch.name}</span>
        </label>
      `;
    }).join('');
  }

  function toggleAllGameChannels(checked) {
    document.querySelectorAll('.game-allowed-channel-cb').forEach(cb => cb.checked = checked);
  }

  function safeSetVal(id, val) {
    const el = document.getElementById(id);
    if (el) {
      el.value = (val !== undefined && val !== null) ? val : '';
      if (el.syncCustomSelect) el.syncCustomSelect();
    }
  }

  function safeSetCheck(id, bool) {
    const el = document.getElementById(id);
    if (el) el.checked = !!bool;
  }

  function loadGuildConfiguration(guildId) {
    const targetGuildId = guildId || (guildSelect ? guildSelect.value : '');
    const url = targetGuildId ? `/api/config?guildId=${targetGuildId}` : '/api/config';
    fetch(url)
      .then(res => res.json())
      .then(config => {
        // Welcome / Leave
        const wl = config.welcome_leave || {};
        fetchBotInfo(wl.custom_bot_avatar || null);
        welcomeData = {
          channel_id: wl.welcome_channel || '',
          title: wl.welcome_title || '👋 Bienvenue',
          desc: wl.welcome_desc || 'Bienvenue {user} sur le serveur !',
          color: wl.welcome_color || '#00ff00',
          thumbnail: wl.welcome_thumbnail !== undefined ? !!wl.welcome_thumbnail : true,
          image_url: wl.welcome_image || '',
          author_name: wl.welcome_author_name || '',
          author_icon: wl.welcome_author_icon || '',
          footer: wl.welcome_footer || '',
          role_filter: wl.welcome_role_filter || ''
        };
        leaveData = {
          channel_id: wl.leave_channel || '',
          title: wl.leave_title || '👋 Au revoir',
          desc: wl.leave_desc || 'Au revoir {user} !',
          color: wl.leave_color || '#ff0000',
          thumbnail: wl.leave_thumbnail !== undefined ? !!wl.leave_thumbnail : true,
          image_url: wl.leave_image || '',
          author_name: wl.leave_author_name || '',
          author_icon: wl.leave_author_icon || '',
          footer: wl.leave_footer || '',
          role_filter: wl.leave_role_filter || ''
        };
        try { updateInteractiveEditor(); } catch (e) {}

        // Confessions (salons multiples)
        confessionsListState = config.confessions || [];
        try { renderConfessions(confessionsListState); } catch (e) {}

        // Jeu Mot Caché
        const game = config.game_config || {};
        safeSetCheck('game_is_active', game.is_active);
        safeSetVal('game_secret_phrase', game.secret_phrase);
        safeSetVal('game_reward_money', game.reward_money ?? 0);
        safeSetVal('game_reward_xp', game.reward_xp ?? 0);
        safeSetVal('game_reward_chance', game.reward_chance ?? 0);
        safeSetVal('game_reward_role_id', game.reward_role_id);
        safeSetVal('game_appearance_chance', game.appearance_chance ?? 15);
        safeSetVal('game_letter_emoji', game.letter_emoji || '🔍');
        const announceChanSel = document.getElementById('game_announce_channel');
        if (announceChanSel) {
          announceChanSel.value = (game.announce_channel === 'dm') ? '' : (game.announce_channel || '');
          if (announceChanSel.syncCustomSelect) announceChanSel.syncCustomSelect();
        }
        safeSetCheck('game_ephemeral_letters', (game.ephemeral_letters === undefined || game.ephemeral_letters === null) ? true : !!game.ephemeral_letters);
        safeSetCheck('game_reset_progress', false);
        try { renderGameAllowedChannels(game.allowed_channels); } catch (e) { console.error('Erreur render game channels:', e); }

        // Quarantaine
        const quar = config.quarantine || {};
        safeSetVal('quarantine_role', quar.role_id);
        safeSetVal('quarantine_channel', quar.channel_id);

        // Logs
        const logs = config.logs || {};
        let channelMap = {};
        try {
          if (logs.channel_id && logs.channel_id.startsWith('{')) {
            channelMap = JSON.parse(logs.channel_id);
          } else if (logs.channel_id) {
            const legId = logs.channel_id;
            channelMap = {
              messages: legId, members: legId, voice: legId, moderation: legId, structure: legId, bots: legId, confessions: legId
            };
          }
        } catch (e) {}

        const activeCategories = logs.events ? logs.events.split(',') : [];
        const isLegacyAll = !logs.events || logs.events === 'all';
        const categories = logCategories();
        
        categories.forEach(cat => {
          // Type ajouté depuis le dernier enregistrement : il suit encore son ancien type
          const key = cat in channelMap ? cat : LOG_FALLBACK[cat] || cat;
          safeSetCheck(`log_enable_${cat}`, activeCategories.includes(key) || (isLegacyAll && Boolean(channelMap[key])));
          safeSetVal(`log_channel_${cat}`, channelMap[key]);
        });

        // Shop Items & Level Rewards
        try { renderShopItems(config.shop || []); } catch (e) {}
        try { renderLevelRewards(config.level_rewards || []); } catch (e) {}

        // Leveling Config
        const lvl = config.leveling_config || {};
        safeSetVal('xp_min', lvl.xp_min ?? 15);
        safeSetVal('xp_max', lvl.xp_max ?? 25);
        safeSetVal('xp_base', lvl.xp_base ?? 120);
        safeSetVal('xp_factor', lvl.xp_factor ?? 1.35);
        safeSetVal('curve_base', lvl.curve_base ?? 600);
        safeSetVal('curve_step', lvl.curve_step ?? 80);
        safeSetVal('curve_power', lvl.curve_power ?? 1.5);
        safeSetVal('xp_cooldown', lvl.xp_cooldown ?? 3);
        safeSetVal('xp_length_mode', String(lvl.xp_length_mode ?? 1));
        safeSetVal('xp_length_full', lvl.xp_length_full ?? 150);
        safeSetVal('voice_xp_per_min', lvl.voice_xp_per_min ?? 10);
        const ignoredSel = document.getElementById('xp_ignored_channels');
        if (ignoredSel) {
          const ign = String(lvl.xp_ignored_channels || '').split(',');
          Array.from(ignoredSel.options).forEach(o => { o.selected = ign.includes(o.value); });
        }
        if (typeof updateXpCurvePreview === 'function') updateXpCurvePreview();
        safeSetVal('karma_min', lvl.karma_min ?? 1);
        safeSetVal('karma_max', lvl.karma_max ?? 3);
        safeSetVal('money_min', lvl.money_min ?? 2);
        safeSetVal('money_max', lvl.money_max ?? 5);
        safeSetVal('nsfw_xp_reward', lvl.nsfw_xp_reward ?? 0);
        safeSetVal('nsfw_money_reward', lvl.nsfw_money_reward ?? 0);
        safeSetVal('announce_channel', lvl.announce_channel || 'current');
        safeSetVal('announce_msg', lvl.announce_msg || 'Bravo {user} ! Tu passes au niveau {level} !');
        
        // Tribunal Category & Roles & Prefix
        const trib = config.tribunal_config || {};
        safeSetVal('tribunal_category', trib.categoryId);
        safeSetVal('tribunal_channel_prefix', trib.channelPrefix || '⚖️┆procès-');
        safeSetVal('tribunal_auto_delete_minutes', trib.autoDeleteMinutes ?? 5);

        const tribAccessRolesEl = document.getElementById('tribunal_access_roles');
        if (tribAccessRolesEl) {
          const selectedAccess = trib.accessRoles || [];
          Array.from(tribAccessRolesEl.options).forEach(opt => {
            opt.selected = selectedAccess.includes(opt.value);
          });
          if (tribAccessRolesEl.syncCustomSelect) tribAccessRolesEl.syncCustomSelect();
        }

        safeSetVal('tribunal_judge_role', trib.judgeRoleId);
        safeSetVal('tribunal_lawyer_role', trib.lawyerRoleId);
        safeSetVal('tribunal_accused_role', trib.accusedRoleId);
        safeSetVal('tribunal_plaintiff_role', trib.plaintiffRoleId);

        // Shop Config
        const shopCfg = config.shop_config || {};
        safeSetVal('private_suite_category_id', shopCfg.privateSuiteCategoryId);
        safeSetVal('suite_channel_prefix', shopCfg.suiteChannelPrefix || '👑┆suite-');
        safeSetVal('shop_channel_id', shopCfg.shopChannelId || '');
        
        if (typeof updateXpCurvePreview === 'function') {
          try { updateXpCurvePreview(); } catch (e) {}
        }

        // Automod Config
        const am = config.automod_config || {};
        safeSetCheck('automod_anti_link', am.anti_link === 1);
        safeSetCheck('automod_anti_spam', am.anti_spam === 1);
        safeSetCheck('automod_anti_massmention', am.anti_massmention === 1);
        safeSetCheck('automod_anti_badwords', am.anti_badwords === 1);
        safeSetVal('automod_spam_max_msgs', am.spam_max_msgs ?? 5);
        safeSetVal('automod_massmention_limit', am.massmention_limit ?? 5);
        safeSetVal('automod_badwords_list', am.badwords_list || '');
        safeSetVal('automod_bypass_roles', am.bypass_roles || '');

        // Boost Config
        const bst = config.boost_config || {};
        safeSetCheck('boost_enabled', bst.enabled !== 0);
        safeSetVal('boost_channel', bst.channel_id || '');
        safeSetVal('boost_color', bst.color || '#F47FFF');
        safeSetVal('boost_title', bst.title || '🚀 Nouveau Boost de Serveur !');
        safeSetVal('boost_message', bst.message || '🎉 Un grand MERCI à {user.mention} d\'avoir boosté **{server}** ! Grâce à toi, le serveur gagne en puissance ! 💖');
        safeSetVal('boost_reward_money', bst.reward_money ?? 5000);
        safeSetVal('boost_reward_karma', bst.reward_karma ?? 50);
        safeSetVal('boost_image_url', bst.image_url || '');

        // Auto-rôles & Counting renders
        try { renderAutoroleJoin(config.autoroles_on_join || []); } catch (e) {}
        try { renderAutoroleRole(config.autoroles_on_role || []); } catch (e) {}
        try { renderActiveAutoroles(config.autorole_embeds || [], config.recurring_embeds || []); } catch (e) {}
        try { renderSimpleEmbedsSavedList(config.autorole_embeds || [], config.recurring_embeds || []); } catch (e) {}
        try { loadAllServerEmbeds(); } catch (e) {}
        try { renderCountingChannels(config.counting_channels || []); } catch (e) {}
        if (typeof updateAutorolePreview === 'function') try { updateAutorolePreview(); } catch (e) {}

        // Permissions Configuration
        const perms = config.permissions_config || {};
        safeSetVal('perm_admin_role_id', perms.admin_role_id);
        safeSetVal('perm_modo_role_id', perms.modo_role_id);

        let dashRoles = [];
        let adminCmdsRoles = [];
        let modoCmdsRoles = [];
        try { dashRoles = typeof perms.dashboard_roles === 'string' ? JSON.parse(perms.dashboard_roles || '[]') : (perms.dashboard_roles || []); } catch (_) {}
        try { adminCmdsRoles = typeof perms.admin_cmds_roles === 'string' ? JSON.parse(perms.admin_cmds_roles || '[]') : (perms.admin_cmds_roles || []); } catch (_) {}
        try { modoCmdsRoles = typeof perms.modo_cmds_roles === 'string' ? JSON.parse(perms.modo_cmds_roles || '[]') : (perms.modo_cmds_roles || []); } catch (_) {}

        const setMultiSelectValues = (selectId, valuesArr) => {
          const sel = document.getElementById(selectId);
          if (!sel) return;
          Array.from(sel.options).forEach(opt => {
            opt.selected = valuesArr.includes(opt.value);
          });
          if (sel.syncCustomSelect) sel.syncCustomSelect();
          sel.dispatchEvent(new Event('change'));
        };

        setMultiSelectValues('perm_dashboard_roles', dashRoles);
        setMultiSelectValues('perm_admin_cmds_roles', adminCmdsRoles);
        setMultiSelectValues('perm_modo_cmds_roles', modoCmdsRoles);

        if (typeof updatePermissionsRoleBadges === 'function') {
          try { updatePermissionsRoleBadges(); } catch (e) {}
        }

        // Charger Karma, Forums, Auto-Thread, Action-Verite, Tickets, AI, etc.
        fetch('/api/config/karma')
          .then(res => res.json())
          .then(karma => {
            safeSetCheck('karma_is_active', karma.is_active);
            safeSetCheck('karma_announce_rewards', karma.announce_rewards);
            safeSetVal('karma_threshold_1', karma.threshold_1 ?? 20);
            safeSetVal('karma_xp_mult_1', karma.xp_mult_1 ?? 1.2);
            safeSetVal('karma_discount_1', karma.discount_1 ?? 5);
            safeSetVal('karma_threshold_2', karma.threshold_2 ?? 50);
            safeSetVal('karma_xp_mult_2', karma.xp_mult_2 ?? 1.5);
            safeSetVal('karma_discount_2', karma.discount_2 ?? 10);
            safeSetVal('karma_threshold_3', karma.threshold_3 ?? 100);
            safeSetVal('karma_xp_mult_3', karma.xp_mult_3 ?? 2.0);
            safeSetVal('karma_discount_3', karma.discount_3 ?? 20);

            safeSetCheck('karma_auto_reset_enabled', karma.auto_reset_enabled);
            safeSetVal('karma_reset_day', karma.reset_day ?? 1);
            safeSetVal('karma_reset_hour', karma.reset_hour ?? 0);
          })
          .catch(console.error);

        fetch('/api/config/unlimited-forums')
          .then(res => res.json())
          .then(data => {
            const checkboxes = document.querySelectorAll('.forum-checkbox');
            checkboxes.forEach(cb => {
              cb.checked = data.channels && data.channels.includes(cb.value);
            });
          })
          .catch(console.error);

        fetch('/api/config/autothread')
          .then(res => res.json())
          .then(data => {
            try { renderAutoThreadChannels(data.channels || []); } catch (e) {}
          })
          .catch(console.error);

        fetch('/api/config/action-verite/channels')
          .then(res => res.json())
          .then(config => {
            safeSetVal('av_sfw_channel', config.sfw_channel_id);
            safeSetVal('av_nsfw_channel', config.nsfw_channel_id);
          })
          .catch(console.error);

        fetch('/api/config/action-verite')
          .then(res => res.json())
          .then(items => {
            try { renderActionVerite(items); } catch (e) {}
          })
          .catch(console.error);

        fetch('/api/config/tickets')
          .then(res => res.json())
          .then(data => {
            currentTicketPanels = data.panels || [];
            currentTicketOptions = data.options || [];

            try {
              renderTicketPanelsList(currentTicketPanels, currentTicketOptions);
              renderTicketOptions(currentTicketOptions);
            } catch (e) {}

            const panelIdInput = document.getElementById('ticket_panel_id');
            if (panelIdInput && panelIdInput.value) {
              const currentEditing = currentTicketPanels.find(p => p.id == panelIdInput.value);
              if (currentEditing) {
                try { loadPanelIntoForm(currentEditing, currentTicketOptions); } catch (e) {}
              } else if (currentTicketPanels.length > 0) {
                try { loadPanelIntoForm(currentTicketPanels[0], currentTicketOptions); } catch (e) {}
              } else {
                try { resetPanelForm(currentTicketOptions); } catch (e) {}
              }
            } else if (currentTicketPanels.length > 0) {
              try { loadPanelIntoForm(currentTicketPanels[0], currentTicketOptions); } catch (e) {}
            } else {
              try { resetPanelForm(currentTicketOptions); } catch (e) {}
            }
          })
          .catch(console.error);

        fetch('/api/config/action-rewards')
          .then(res => res.json())
          .then(rewards => {
            actionRewardsState = rewards;
            try { renderActionRewards(actionRewardsState); } catch (e) {}
          })
          .catch(console.error);

        // Charger la configuration des Bumps
        const bump = config.bump_config || {};
        const reminderChanSelect = document.getElementById('bump_reminder_channel');
        const reminderRoleSelect = document.getElementById('bump_reminder_role');
        if (reminderChanSelect) {
          reminderChanSelect.value = bump.reminder_channel || '';
          if (reminderChanSelect.syncCustomSelect) reminderChanSelect.syncCustomSelect();
        }
        if (reminderRoleSelect) {
          reminderRoleSelect.value = bump.reminder_role || '';
          if (reminderRoleSelect.syncCustomSelect) reminderRoleSelect.syncCustomSelect();
        }

        // Charger les thèmes de cartes par rôle
        loadRoleThemes();
        loadRoleBoosters();
        loadInviteTracker();

        // Charger les fonctionnalités avancées
        try { loadCustomCommands(targetGuildId); } catch(e) {}
        try { loadWordReactions(targetGuildId); } catch(e) {}
        try { loadServerBotProfile(targetGuildId); } catch(e) {}
      })
      .catch(console.error);
  }

  // --- INTERACTIVE EMBED EDITOR BINDINGS ---

  function updateInteractiveEditor() {
    const editModeEl = document.getElementById('edit-mode-select');
    if (!editModeEl) return;
    const mode = editModeEl.value;
    const data = mode === 'welcome' ? (welcomeData || {}) : (leaveData || {});

    safeSetVal('target-channel-select', data.channel_id || '');
    safeSetVal('embed-color-picker', data.color || (mode === 'welcome' ? '#00ff00' : '#ff0000'));
    safeSetVal('embed-title-input', data.title || (mode === 'welcome' ? '👋 Bienvenue' : '👋 Au revoir'));
    safeSetVal('embed-desc-field', data.desc || (mode === 'welcome' ? 'Bienvenue {user} sur le serveur !' : 'Au revoir {user} !'));

    const leftBar = document.getElementById('discord-left-bar');
    if (leftBar) leftBar.style.borderColor = data.color || (mode === 'welcome' ? '#00ff00' : '#ff0000');

    safeSetCheck('embed-thumbnail-checkbox', data.thumbnail !== undefined ? data.thumbnail : true);
    safeSetVal('embed-author-name-input', data.author_name || '');
    safeSetVal('embed-author-icon-input', data.author_icon || '');

    const authorImg = document.getElementById('embed-author-icon-img');
    const authorIconWrapper = document.getElementById('author-icon-wrapper');
    if (authorImg && authorIconWrapper) {
      if (data.author_icon) {
        authorImg.src = data.author_icon;
        authorImg.style.display = 'block';
        authorIconWrapper.style.display = 'flex';
      } else {
        authorImg.style.display = 'none';
        authorIconWrapper.style.display = 'none';
      }
    }

    safeSetVal('embed-footer-input', data.footer || '');

    const filterGroup = document.getElementById('welcome-role-filter-group');
    if (filterGroup) {
      const label = document.getElementById('welcome-role-filter-text');
      if (label) label.textContent = mode === 'welcome' ? 'Annoncer sur rôle (Optionnel) :' : 'Seulement si le membre avait ce rôle :';
      const none = filterGroup.querySelector('option[value=""]');
      if (none) none.textContent = mode === 'welcome' ? 'Immédiat (Tous les membres)' : 'Tous les départs';
      safeSetVal('welcome-role-filter-select', data.role_filter || '');
    }

    const thumbImg = document.getElementById('discord-thumbnail-img');
    const thumbToggleText = document.getElementById('thumbnail-toggle-text');
    const thumbBox = document.getElementById('discord-thumbnail-box');
    if (data.thumbnail !== false) {
      if (thumbImg) thumbImg.style.display = 'block';
      if (thumbToggleText) thumbToggleText.textContent = 'Photo Active';
      if (thumbBox) thumbBox.style.opacity = '1';
    } else {
      if (thumbImg) thumbImg.style.display = 'none';
      if (thumbToggleText) thumbToggleText.textContent = 'Masquée';
      if (thumbBox) thumbBox.style.opacity = '0.6';
    }

    const mainImg = document.getElementById('discord-image-img');
    const overlayImg = document.getElementById('discord-image-overlay');
    const wrapperImg = document.getElementById('image-url-wrapper');
    if (data.image_url) {
      if (mainImg) {
        mainImg.src = data.image_url;
        mainImg.style.display = 'block';
      }
      if (overlayImg) overlayImg.style.display = 'none';
      safeSetVal('embed-image-input', data.image_url);
      if (wrapperImg) wrapperImg.style.display = 'flex';
    } else {
      if (mainImg) mainImg.style.display = 'none';
      if (overlayImg) overlayImg.style.display = 'flex';
      safeSetVal('embed-image-input', '');
      if (wrapperImg) wrapperImg.style.display = 'none';
    }

    const titleInput = document.getElementById('embed-title-input');
    if (titleInput) titleInput.dispatchEvent(new Event('input'));
    const descField = document.getElementById('embed-desc-field');
    if (descField) descField.dispatchEvent(new Event('input'));
  }

  function fetchBotInfo(customAvatar = null) {
    const currentGuildId = document.getElementById('guild-select')?.value || (typeof guildSelect !== 'undefined' ? guildSelect?.value : null);
    const url = currentGuildId ? `/api/bot/info?guildId=${currentGuildId}` : '/api/bot/info';
    fetch(url)
      .then(res => res.json())
      .then(info => {
        const avatarUrl = customAvatar || info.avatarURL || 'https://cdn.discordapp.com/embed/avatars/0.png';
        const botAvatars = document.querySelectorAll('#bot-avatar-preview, #autorole-bot-avatar-preview, #sondage-bot-avatar, #simple-embed-preview-bot-avatar, #ticket-preview-bot-avatar, #sbp-preview-img');
        botAvatars.forEach(img => {
          if (img) img.src = avatarUrl;
        });
        document.querySelectorAll('.discord-bot-name, #simple-embed-preview-bot-name, #ticket-preview-bot-name').forEach(el => {
          if (el) el.textContent = info.username || 'Bagbot Elite';
        });
      })
      .catch(console.error);
  }

  document.getElementById('edit-mode-select')?.addEventListener('change', updateInteractiveEditor);

  document.getElementById('target-channel-select')?.addEventListener('change', (e) => {
    const mode = document.getElementById('edit-mode-select')?.value;
    if (mode === 'welcome') {
      welcomeData.channel_id = e.target.value;
    } else {
      leaveData.channel_id = e.target.value;
    }
  });

  document.getElementById('embed-color-picker')?.addEventListener('input', (e) => {
    const mode = document.getElementById('edit-mode-select')?.value;
    const color = e.target.value;
    if (mode === 'welcome') {
      welcomeData.color = color;
    } else {
      leaveData.color = color;
    }
    const bar = document.getElementById('discord-left-bar');
    if (bar) bar.style.borderColor = color;
  });

  document.getElementById('embed-title-input')?.addEventListener('input', (e) => {
    const mode = document.getElementById('edit-mode-select')?.value;
    if (mode === 'welcome') {
      welcomeData.title = e.target.value;
    } else {
      leaveData.title = e.target.value;
    }
  });

  document.getElementById('embed-desc-field')?.addEventListener('input', (e) => {
    const mode = document.getElementById('edit-mode-select')?.value;
    if (mode === 'welcome') {
      welcomeData.desc = e.target.value;
    } else {
      leaveData.desc = e.target.value;
    }
  });

  document.getElementById('embed-author-name-input')?.addEventListener('input', (e) => {
    const mode = document.getElementById('edit-mode-select')?.value;
    if (mode === 'welcome') {
      welcomeData.author_name = e.target.value;
    } else {
      leaveData.author_name = e.target.value;
    }
  });

  document.getElementById('discord-author-box')?.addEventListener('click', (e) => {
    if (e.target.closest('#author-icon-wrapper') || e.target.id === 'embed-author-name-input') return;
    const wrapper = document.getElementById('author-icon-wrapper');
    const input = document.getElementById('embed-author-icon-input');
    if (!wrapper || !input) return;
    if (wrapper.style.display === 'none') {
      wrapper.style.display = 'flex';
      input.focus();
    } else {
      if (!input.value) {
        wrapper.style.display = 'none';
      }
    }
  });

  document.getElementById('embed-author-icon-input')?.addEventListener('input', (e) => {
    const mode = document.getElementById('edit-mode-select')?.value;
    const url = e.target.value;
    if (mode === 'welcome') {
      welcomeData.author_icon = url;
    } else {
      leaveData.author_icon = url;
    }
    
    const img = document.getElementById('embed-author-icon-img');
    if (img) {
      if (url) {
        img.src = url;
        img.style.display = 'block';
      } else {
        img.style.display = 'none';
      }
    }
  });

  document.getElementById('embed-footer-input')?.addEventListener('input', (e) => {
    const mode = document.getElementById('edit-mode-select')?.value;
    if (mode === 'welcome') {
      welcomeData.footer = e.target.value;
    } else {
      leaveData.footer = e.target.value;
    }
  });

  document.getElementById('welcome-role-filter-select')?.addEventListener('change', (e) => {
    const mode = document.getElementById('edit-mode-select')?.value;
    (mode === 'welcome' ? welcomeData : leaveData).role_filter = e.target.value;
  });

  document.getElementById('discord-thumbnail-box')?.addEventListener('click', () => {
    const mode = document.getElementById('edit-mode-select')?.value;
    const data = mode === 'welcome' ? welcomeData : leaveData;
    data.thumbnail = !data.thumbnail;
    updateInteractiveEditor();
  });

  document.getElementById('discord-image-box')?.addEventListener('click', (e) => {
    if (e.target.closest('#image-url-wrapper')) return;
    const wrapper = document.getElementById('image-url-wrapper');
    const input = document.getElementById('embed-image-input');
    if (!wrapper || !input) return;
    if (wrapper.style.display === 'none') {
      wrapper.style.display = 'flex';
      input.focus();
    } else {
      if (!input.value) {
        wrapper.style.display = 'none';
      }
    }
  });

  document.getElementById('embed-image-input')?.addEventListener('input', (e) => {
    const mode = document.getElementById('edit-mode-select')?.value;
    const url = e.target.value;
    if (mode === 'welcome') {
      welcomeData.image_url = url;
    } else {
      leaveData.image_url = url;
    }
    
    const img = document.getElementById('discord-image-img');
    const overlay = document.getElementById('discord-image-overlay');
    if (img) {
      if (url) {
        img.src = url;
        img.style.display = 'block';
        if (overlay) overlay.style.display = 'none';
      } else {
        img.style.display = 'none';
        if (overlay) overlay.style.display = 'flex';
      }
    }
  });

  document.getElementById('btn-change-bot-avatar')?.addEventListener('click', (e) => {
    if (e && e.target && e.target.closest('#bot-avatar-wrapper')) return;
    const wrapper = document.getElementById('bot-avatar-wrapper');
    const input = document.getElementById('bot-avatar-url-input');
    if (wrapper.style.display === 'none') {
      wrapper.style.display = 'flex';
      input.focus();
    } else {
      if (!input.value) {
        wrapper.style.display = 'none';
      }
    }
  });

  document.getElementById('bot-avatar-url-input').addEventListener('keypress', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      const avatar_url = e.target.value;
      if (!avatar_url) return;
      
      showToast('Mise à jour de l\'avatar du bot...');
      fetch('/api/bot/avatar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ avatar_url })
      })
      .then(res => res.json())
      .then(resData => {
        if (resData.success) {
          showToast('Image d\'avatar de l\'embed mise à jour avec succès !');
          e.target.value = '';
          document.getElementById('bot-avatar-wrapper').style.display = 'none';
          fetchBotInfo(resData.avatarURL);
        } else {
          showToast('Erreur: ' + (resData.error || 'inconnue'), true);
        }
      })
      .catch(err => showToast('Erreur: ' + err.message, true));
    }
  });

  // --- SUBMISSIONS ---

  // 1. Welcome / Leave
  formWelcomeLeave.addEventListener('submit', (e) => {
    e.preventDefault();
    const data = {
      welcome_channel: welcomeData.channel_id,
      welcome_title: welcomeData.title,
      welcome_desc: welcomeData.desc,
      welcome_color: welcomeData.color,
      welcome_thumbnail: welcomeData.thumbnail,
      welcome_image: welcomeData.image_url,
      welcome_author_name: welcomeData.author_name,
      welcome_author_icon: welcomeData.author_icon,
      welcome_footer: welcomeData.footer,
      welcome_role_filter: welcomeData.role_filter,

      leave_channel: leaveData.channel_id,
      leave_title: leaveData.title,
      leave_desc: leaveData.desc,
      leave_color: leaveData.color,
      leave_thumbnail: leaveData.thumbnail,
      leave_image: leaveData.image_url,
      leave_author_name: leaveData.author_name,
      leave_author_icon: leaveData.author_icon,
      leave_footer: leaveData.footer,
      leave_role_filter: leaveData.role_filter || ''
    };

    saveConfig('/api/config/welcome-leave', data);
  });

  // 2. Confessions
  formConfessions.addEventListener('submit', (e) => {
    e.preventDefault();
    const validConfessions = confessionsListState.filter(c => c.channel_id);
    saveConfig('/api/config/confessions', { channels: validConfessions });
  });

  // Ajouter une ligne de confession
  document.getElementById('btn-add-confession-row').addEventListener('click', () => {
    confessionsListState.push({
      channel_id: '',
      confession_name: '💬 Confession Anonyme',
      use_thread: 0,
      require_validation: 0,
      validation_channel_id: '',
      ping_role_id: ''
    });
    renderConfessions(confessionsListState);
  });

  function renderConfessions(channels) {
    confessionsList.innerHTML = '';
    
    if (channels.length === 0) {
      confessionsList.innerHTML = `
        <tr>
          <td colspan="7" class="text-center" style="color: #8e9297; padding: 20px;">Aucun salon de confession configuré. Cliquez sur le bouton ci-dessous pour en ajouter un.</td>
        </tr>
      `;
      return;
    }
    
    channels.forEach((ch, idx) => {
      const row = document.createElement('tr');
      
      // 1. Target channel select
      const tdChannel = document.createElement('td');
      const select = document.createElement('select');
      select.className = 'inner-select channel-select';
      select.required = true;
      select.innerHTML = '<option value="">Sélectionner un salon</option>';
      channelsList.forEach(c => {
        if (c.type === 0 || c.type === 5) {
          const option = document.createElement('option');
          option.value = c.id;
          option.textContent = `# ${c.name}`;
          if (c.id === ch.channel_id) option.selected = true;
          select.appendChild(option);
        }
      });
      select.addEventListener('change', (e) => {
        ch.channel_id = e.target.value;
      });
      tdChannel.appendChild(select);
      
      // 2. Custom title input
      const tdTitle = document.createElement('td');
      const inputTitle = document.createElement('input');
      inputTitle.type = 'text';
      inputTitle.className = 'inner-input';
      inputTitle.placeholder = 'ex: 💬 Confession Anonyme';
      inputTitle.value = ch.confession_name || '💬 Confession Anonyme';
      inputTitle.addEventListener('input', (e) => {
        ch.confession_name = e.target.value;
      });
      tdTitle.appendChild(inputTitle);
      
      // 3. Thread checkbox
      const tdThread = document.createElement('td');
      tdThread.style.textAlign = 'center';
      const labelSwitch = document.createElement('label');
      labelSwitch.className = 'switch-label';
      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.checked = ch.use_thread === 1;
      checkbox.addEventListener('change', (e) => {
        ch.use_thread = e.target.checked ? 1 : 0;
      });
      const spanSlider = document.createElement('span');
      spanSlider.className = 'slider';
      labelSwitch.appendChild(checkbox);
      labelSwitch.appendChild(spanSlider);
      tdThread.appendChild(labelSwitch);

      // 4. Require Validation checkbox
      const tdValCheck = document.createElement('td');
      tdValCheck.style.textAlign = 'center';
      const labelValSwitch = document.createElement('label');
      labelValSwitch.className = 'switch-label';
      const cbVal = document.createElement('input');
      cbVal.type = 'checkbox';
      cbVal.checked = ch.require_validation === 1;
      const spanValSlider = document.createElement('span');
      spanValSlider.className = 'slider';
      labelValSwitch.appendChild(cbVal);
      labelValSwitch.appendChild(spanValSlider);
      tdValCheck.appendChild(labelValSwitch);

      // 5. Validation Channel Select
      const tdValChan = document.createElement('td');
      const selectValChan = document.createElement('select');
      selectValChan.className = 'inner-select channel-select';
      selectValChan.disabled = ch.require_validation !== 1;
      selectValChan.innerHTML = '<option value="">Salon par défaut (ou public)</option>';
      channelsList.forEach(c => {
        if (c.type === 0 || c.type === 5) {
          const option = document.createElement('option');
          option.value = c.id;
          option.textContent = `# ${c.name}`;
          if (c.id === ch.validation_channel_id) option.selected = true;
          selectValChan.appendChild(option);
        }
      });
      selectValChan.addEventListener('change', (e) => {
        ch.validation_channel_id = e.target.value;
      });
      tdValChan.appendChild(selectValChan);

      // 6. Ping Staff Role Select
      const tdPingRole = document.createElement('td');
      const selectPingRole = document.createElement('select');
      selectPingRole.className = 'inner-select role-select';
      selectPingRole.disabled = ch.require_validation !== 1;
      selectPingRole.innerHTML = '<option value="">Aucun ping rôle</option>';
      rolesList.forEach(r => {
        if (r.name !== '@everyone') {
          const option = document.createElement('option');
          option.value = r.id;
          option.textContent = `@ ${r.name}`;
          if (r.id === ch.ping_role_id) option.selected = true;
          selectPingRole.appendChild(option);
        }
      });
      selectPingRole.addEventListener('change', (e) => {
        ch.ping_role_id = e.target.value;
      });
      tdPingRole.appendChild(selectPingRole);

      cbVal.addEventListener('change', (e) => {
        ch.require_validation = e.target.checked ? 1 : 0;
        selectValChan.disabled = !e.target.checked;
        selectPingRole.disabled = !e.target.checked;
      });
      
      // 7. Actions delete button
      const tdActions = document.createElement('td');
      tdActions.style.textAlign = 'center';
      const btnDel = document.createElement('button');
      btnDel.type = 'button';
      btnDel.className = 'btn-delete-gif';
      btnDel.innerHTML = '<i class="fa-solid fa-trash"></i>';
      btnDel.addEventListener('click', () => {
        confessionsListState.splice(idx, 1);
        renderConfessions(confessionsListState);
      });
      tdActions.appendChild(btnDel);
      
      row.appendChild(tdChannel);
      row.appendChild(tdTitle);
      row.appendChild(tdThread);
      row.appendChild(tdValCheck);
      row.appendChild(tdValChan);
      row.appendChild(tdPingRole);
      row.appendChild(tdActions);
      
      confessionsList.appendChild(row);
    });
  }

  function renderActionVerite(items) {
    currentActionVeriteItems = items || [];
    const filterVal = document.getElementById('filter-action-verite')?.value || 'all';
    let filtered = [...currentActionVeriteItems];
    if (filterVal === 'action_sfw') {
      filtered = filtered.filter(item => item.type === 'action' && item.category === 'sfw');
    } else if (filterVal === 'verite_sfw') {
      filtered = filtered.filter(item => item.type === 'verite' && item.category === 'sfw');
    } else if (filterVal === 'action_nsfw') {
      filtered = filtered.filter(item => item.type === 'action' && item.category === 'nsfw');
    } else if (filterVal === 'verite_nsfw') {
      filtered = filtered.filter(item => item.type === 'verite' && item.category === 'nsfw');
    }
    renderActionVeriteTableOnly(filtered);
  }

  function renderActionVeriteTableOnly(items) {
    actionVeriteList.innerHTML = '';
    if (items.length === 0) {
      actionVeriteList.innerHTML = `
        <tr>
          <td colspan="4" class="text-center" style="color: #8e9297;">Aucune question ou défi correspondant à ce filtre.</td>
        </tr>
      `;
      return;
    }

    items.forEach(item => {
      const row = document.createElement('tr');

      const tdType = document.createElement('td');
      tdType.innerHTML = item.type === 'action' ? '🎬 <span style="color:#e74c3c;font-weight:bold;">Action</span>' : '💬 <span style="color:#3498db;font-weight:bold;">Vérité</span>';

      const tdCat = document.createElement('td');
      tdCat.innerHTML = item.category === 'sfw' ? '🟢 <span style="color:#2ecc71;">SFW (Standard)</span>' : '🔞 <span style="color:#e74c3c;">NSFW (Adulte)</span>';

      const tdContent = document.createElement('td');
      tdContent.textContent = item.content;

      const tdActions = document.createElement('td');
      tdActions.style.textAlign = 'center';
      const btnDel = document.createElement('button');
      btnDel.type = 'button';
      btnDel.className = 'btn-delete-gif';
      btnDel.innerHTML = '<i class="fa-solid fa-trash"></i>';
      btnDel.addEventListener('click', () => {
        if (!confirm(`Supprimer cet élément ?\n"${item.content.substring(0, 30)}..."`)) return;
        fetch('/api/config/action-verite/delete', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: item.id })
        })
        .then(res => res.json())
        .then(resData => {
          if (resData.success) {
            showToast('Élément supprimé !');
            loadGuildConfiguration();
          } else {
            showToast('Erreur: ' + resData.error, true);
          }
        })
        .catch(err => showToast('Erreur: ' + err.message, true));
      });
      tdActions.appendChild(btnDel);

      row.appendChild(tdType);
      row.appendChild(tdCat);
      row.appendChild(tdContent);
      row.appendChild(tdActions);

      actionVeriteList.appendChild(row);
    });
  }

  function renderTicketOptions(options) {
    ticketOptionsList.innerHTML = '';
    if (options.length === 0) {
      ticketOptionsList.innerHTML = `
        <tr>
          <td colspan="6" class="text-center" style="color: #8e9297;">Aucune catégorie de ticket configurée. Créez-en une ci-dessus.</td>
        </tr>
      `;
      return;
    }

    options.forEach(opt => {
      const row = document.createElement('tr');

      // Option label + value
      const tdLabel = document.createElement('td');
      tdLabel.innerHTML = `<strong>${opt.label}</strong><br><small style="color: #b9bbbe;">value: ${opt.value}</small>`;

      // Emoji / Button color
      const tdStyle = document.createElement('td');
      let styleText = 'N/A (Select menu)';
      const btnStyle = opt.button_style || 'Primary';
      let colorDot = '#5865F2';
      if (btnStyle === 'Secondary') colorDot = '#4f545c';
      if (btnStyle === 'Success') colorDot = '#43b581';
      if (btnStyle === 'Danger') colorDot = '#f04747';

      const emojiText = opt.emoji ? `${opt.emoji} ` : '';
      tdStyle.innerHTML = `${emojiText}<span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:${colorDot};margin-right:5px;"></span>${btnStyle}`;

      // Parent category
      const tdCategory = document.createElement('td');
      tdCategory.textContent = opt.category_id ? (getChannelName(opt.category_id) || opt.category_id) : 'Racine';

      // Required role
      const tdReqRole = document.createElement('td');
      tdReqRole.innerHTML = opt.required_role_id ? `<span style="background: rgba(88,101,242,0.2); padding: 2px 6px; border-radius: 4px; color: #7289da;">@${getRoleName(opt.required_role_id)}</span>` : '<span style="color:#8e9297;">Tout le monde</span>';

      // Support roles & pings
      const tdSupport = document.createElement('td');
      let rolesArr = [];
      try { rolesArr = JSON.parse(opt.support_roles || '[]'); } catch (e) {}
      let pingsArr = [];
      try { pingsArr = JSON.parse(opt.ping_users || '[]'); } catch (e) {}

      let rolesText = rolesArr.map(rid => `@${getRoleName(rid)}`).join(', ') || 'Aucun rôle';
      let pingsText = pingsArr.map(uid => {
        const u = membersList.find(m => m.id === uid);
        return u ? u.displayName : uid;
      }).join(', ') || 'Aucun membre';

      tdSupport.innerHTML = `<strong>Staff:</strong> ${rolesText}<br><small style="color: #b9bbbe;"><strong>Pings:</strong> ${pingsText}</small>`;

      // Actions
      const tdActions = document.createElement('td');
      tdActions.style.textAlign = 'center';
      tdActions.style.display = 'flex';
      tdActions.style.gap = '5px';
      tdActions.style.justifyContent = 'center';

      // Edit Button
      const btnEdit = document.createElement('button');
      btnEdit.type = 'button';
      btnEdit.className = 'btn-delete-gif';
      btnEdit.style.background = '#3498db';
      btnEdit.innerHTML = '<i class="fa-solid fa-pen-to-square"></i>';
      btnEdit.title = 'Modifier cette catégorie';
      btnEdit.addEventListener('click', () => {
        // Remplir le formulaire avec les valeurs existantes
        document.getElementById('ticket_opt_id').value = opt.id || '';
        document.getElementById('ticket_opt_label').value = opt.label || '';
        document.getElementById('ticket_opt_value').value = opt.value || '';
        document.getElementById('ticket_opt_emoji').value = opt.emoji || '';
        document.getElementById('ticket_opt_style').value = opt.button_style || 'Primary';
        document.getElementById('ticket_opt_category').value = opt.category_id || '';
        document.getElementById('ticket_opt_view_role').value = opt.required_role_id || '';
        document.getElementById('ticket_opt_description').value = opt.description || '';
        document.getElementById('ticket_opt_menu_description').value = opt.menu_description || opt.description || '';
        document.getElementById('ticket_opt_image_url').value = opt.image_url || '';
        document.getElementById('ticket_opt_show_member').checked = opt.show_member_button !== 0;
        document.getElementById('ticket_opt_show_certify').checked = opt.show_certify_button !== 0;
        document.getElementById('ticket_opt_require_age_verification').checked = opt.require_age_verification === 1;
        document.getElementById('ticket_opt_min_age_required').value = opt.min_age_required || 18;
        document.getElementById('ticket_opt_age_verified_role_id').value = opt.age_verified_role_id || '';
        document.getElementById('ticket_opt_age_verification_log_channel').value = opt.age_verification_log_channel || '';

        // Rôles support
        let sRoles = [];
        try { sRoles = JSON.parse(opt.support_roles || '[]'); } catch (e) {}
        const supportSelect = document.getElementById('ticket_opt_support_roles');
        Array.from(supportSelect.options).forEach(option => {
          option.selected = sRoles.includes(option.value);
        });

        // Membres à ping
        let pUsers = [];
        try { pUsers = JSON.parse(opt.ping_users || '[]'); } catch (e) {}
        const pingSelect = document.getElementById('ticket_opt_ping_users');
        Array.from(pingSelect.options).forEach(option => {
          option.selected = pUsers.includes(option.value);
        });

        // Bouton Membre Roles à ajouter
        let mRolesAdd = [];
        try { mRolesAdd = JSON.parse(opt.member_roles_add || '[]'); } catch (e) {}
        const memberAddSelect = document.getElementById('ticket_opt_member_roles_add');
        if (memberAddSelect) {
          Array.from(memberAddSelect.options).forEach(option => {
            option.selected = mRolesAdd.includes(option.value);
          });
        }

        // Bouton Membre Roles à retirer
        let mRolesRemove = [];
        try { mRolesRemove = JSON.parse(opt.member_roles_remove || '[]'); } catch (e) {}
        const memberRemoveSelect = document.getElementById('ticket_opt_member_roles_remove');
        if (memberRemoveSelect) {
          Array.from(memberRemoveSelect.options).forEach(option => {
            option.selected = mRolesRemove.includes(option.value);
          });
        }

        // Bouton Certifier Roles à ajouter
        let cRolesAdd = [];
        try { cRolesAdd = JSON.parse(opt.certify_roles_add || '[]'); } catch (e) {}
        const certifyAddSelect = document.getElementById('ticket_opt_certify_roles_add');
        if (certifyAddSelect) {
          Array.from(certifyAddSelect.options).forEach(option => {
            option.selected = cRolesAdd.includes(option.value);
          });
        }

        // Bouton Certifier Roles à retirer
        let cRolesRemove = [];
        try { cRolesRemove = JSON.parse(opt.certify_roles_remove || '[]'); } catch (e) {}
        const certifyRemoveSelect = document.getElementById('ticket_opt_certify_roles_remove');
        if (certifyRemoveSelect) {
          Array.from(certifyRemoveSelect.options).forEach(option => {
            option.selected = cRolesRemove.includes(option.value);
          });
        }

        // Synchroniser les custom selects du formulaire
        ['ticket_opt_style', 'ticket_opt_category', 'ticket_opt_view_role', 'ticket_opt_support_roles', 'ticket_opt_ping_users', 'ticket_opt_member_roles_add', 'ticket_opt_member_roles_remove', 'ticket_opt_certify_roles_add', 'ticket_opt_certify_roles_remove', 'ticket_opt_age_verified_role_id', 'ticket_opt_age_verification_log_channel'].forEach(id => {
          const selectEl = document.getElementById(id);
          if (selectEl && selectEl.syncCustomSelect) {
            selectEl.syncCustomSelect();
          }
        });

        // Changer le titre et le bouton pour indiquer la modification
        document.getElementById('ticket-opt-form-title').textContent = '📝 Modifier la catégorie de ticket';
        document.getElementById('btn-ticket-submit').innerHTML = '<i class="fa-solid fa-floppy-disk"></i> Enregistrer les modifications';
        document.getElementById('btn-ticket-cancel-edit').style.display = 'block';

        // Scroll vers le formulaire
        document.getElementById('ticket-opt-form-title').scrollIntoView({ behavior: 'smooth' });
      });
      tdActions.appendChild(btnEdit);

      const btnDel = document.createElement('button');
      btnDel.type = 'button';
      btnDel.className = 'btn-delete-gif';
      btnDel.innerHTML = '<i class="fa-solid fa-trash"></i>';
      btnDel.addEventListener('click', () => {
        if (!confirm(`Supprimer cette catégorie de ticket "${opt.label}" ?`)) return;
        fetch('/api/config/tickets/options/delete', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: opt.id })
        })
        .then(res => res.json())
        .then(resData => {
          if (resData.success) {
            showToast('Catégorie de ticket supprimée !');
            loadGuildConfiguration();
          } else {
            showToast('Erreur: ' + resData.error, true);
          }
        })
        .catch(err => showToast('Erreur: ' + err.message, true));
      });
      tdActions.appendChild(btnDel);

      row.appendChild(tdLabel);
      row.appendChild(tdStyle);
      row.appendChild(tdCategory);
      row.appendChild(tdReqRole);
      row.appendChild(tdSupport);
      row.appendChild(tdActions);

      ticketOptionsList.appendChild(row);
    });
  }

  function updateTicketPreview(panel, options) {
    const titleEl = document.getElementById('ticket-preview-title');
    const descEl = document.getElementById('ticket-preview-desc');
    const embedEl = document.getElementById('ticket-preview-embed');
    const thumbImgEl = document.getElementById('ticket-preview-thumb-img');
    const compsEl = document.getElementById('ticket-preview-components');

    titleEl.textContent = panel.title || '🎫 Support / Tickets';
    descEl.textContent = panel.description || 'Sélectionnez ou cliquez sur le bouton correspondant pour ouvrir un ticket d\'assistance.';
    embedEl.style.borderLeftColor = panel.color || '#5865F2';

    // Thumbnail
    if (panel.thumbnail && guildSelect.value) {
      const selectedOpt = guildSelect.options[guildSelect.selectedIndex];
      const iconHash = selectedOpt?.dataset?.icon;
      const guildId = guildSelect.value;
      if (iconHash && iconHash !== 'null') {
        thumbImgEl.src = `https://cdn.discordapp.com/icons/${guildId}/${iconHash}.png`;
        thumbImgEl.style.display = 'block';
      } else {
        thumbImgEl.src = 'https://assets-global.website-files.com/6257adef93867e50d84d30e2/636e0a6a49cf127bf92de1e2_icon_clyde_blurple_RGB.png';
        thumbImgEl.style.display = 'block';
      }
    } else {
      thumbImgEl.style.display = 'none';
    }

    // Image / GIF Preview
    const previewImageEl = document.getElementById('ticket-preview-image');
    if (panel.image_url) {
      previewImageEl.src = panel.image_url;
      previewImageEl.style.display = 'block';
    } else {
      previewImageEl.style.display = 'none';
    }

    // Components Preview
    compsEl.innerHTML = '';
    if (options.length === 0) {
      compsEl.innerHTML = '<div style="color:#72767d;font-style:italic;font-size:0.9rem;">Aucun bouton ou sélecteur (créez d\'abord des options)</div>';
      return;
    }

    if (panel.selector_type === 'buttons') {
      const flexContainer = document.createElement('div');
      flexContainer.style.display = 'flex';
      flexContainer.style.flexWrap = 'wrap';
      flexContainer.style.gap = '8px';

      options.forEach(opt => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.style.padding = '6px 16px';
        btn.style.borderRadius = '4px';
        btn.style.border = 'none';
        btn.style.color = '#fff';
        btn.style.fontWeight = '500';
        btn.style.fontSize = '0.9rem';
        btn.style.cursor = 'default';
        btn.style.display = 'flex';
        btn.style.alignItems = 'center';
        btn.style.gap = '6px';

        let bg = '#5865F2';
        if (opt.button_style === 'Secondary') bg = '#4f545c';
        if (opt.button_style === 'Success') bg = '#43b581';
        if (opt.button_style === 'Danger') bg = '#f04747';

        btn.style.backgroundColor = bg;
        
        const emojiSpan = document.createElement('span');
        emojiSpan.textContent = opt.emoji || '';
        const labelSpan = document.createElement('span');
        labelSpan.textContent = opt.label;

        if (opt.emoji) btn.appendChild(emojiSpan);
        btn.appendChild(labelSpan);

        flexContainer.appendChild(btn);
      });
      compsEl.appendChild(flexContainer);
    } else if (panel.selector_type === 'single_button') {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.style.padding = '8px 20px';
      btn.style.borderRadius = '4px';
      btn.style.border = 'none';
      btn.style.color = '#fff';
      btn.style.fontWeight = '500';
      btn.style.fontSize = '0.95rem';
      btn.style.cursor = 'default';
      btn.style.display = 'flex';
      btn.style.alignItems = 'center';
      btn.style.gap = '6px';
      btn.style.backgroundColor = '#5865F2';
      
      const labelSpan = document.createElement('span');
      labelSpan.textContent = '🎫 Ouvrir un ticket';
      btn.appendChild(labelSpan);
      compsEl.appendChild(btn);
    } else {
      const selectMenu = document.createElement('div');
      selectMenu.style.width = '100%';
      selectMenu.style.padding = '10px 12px';
      selectMenu.style.borderRadius = '4px';
      selectMenu.style.background = '#2f3136';
      selectMenu.style.border = '1px solid rgba(255,255,255,0.08)';
      selectMenu.style.color = '#dcddde';
      selectMenu.style.fontSize = '0.9rem';
      selectMenu.style.display = 'flex';
      selectMenu.style.justifyContent = 'space-between';
      selectMenu.style.alignItems = 'center';
      
      selectMenu.innerHTML = `
        <span>Sélectionnez une catégorie pour ouvrir un ticket...</span>
        <i class="fa-solid fa-chevron-down" style="font-size:0.8rem;color:#72767d;"></i>
      `;
      compsEl.appendChild(selectMenu);
    }
  }

  // 7. Jeu du Mot Caché
  formGame.addEventListener('submit', (e) => {
    e.preventDefault();
    const selectedChannels = Array.from(document.querySelectorAll('.game-allowed-channel-cb:checked')).map(cb => cb.value);
    const data = {
      is_active: document.getElementById('game_is_active').checked,
      secret_phrase: document.getElementById('game_secret_phrase').value,
      reward_money: parseInt(document.getElementById('game_reward_money').value) || 0,
      reward_xp: parseInt(document.getElementById('game_reward_xp').value) || 0,
      reward_chance: parseInt(document.getElementById('game_reward_chance')?.value || '0') || 0,
      reward_role_id: document.getElementById('game_reward_role_id').value || null,
      appearance_chance: parseFloat(document.getElementById('game_appearance_chance').value) ?? 15,
      letter_emoji: document.getElementById('game_letter_emoji').value || '🔍',
      announce_channel: document.getElementById('game_announce_channel').value || '',
      ephemeral_letters: document.getElementById('game_ephemeral_letters').checked,
      reset_progress: document.getElementById('game_reset_progress').checked,
      allowed_channels: selectedChannels
    };

    fetch('/api/config/game', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    })
    .then(res => res.json())
    .then(resData => {
      if (resData.success) {
        showToast('Configuration du jeu enregistrée !');
        document.getElementById('game_reset_progress').checked = false;
        loadGuildConfiguration();
      } else {
        showToast('Erreur: ' + resData.error, true);
      }
    })
    .catch(err => showToast('Erreur: ' + err.message, true));
  });

  // Karma & Récompenses
  formKarma.addEventListener('submit', (e) => {
    e.preventDefault();
    const data = {
      is_active: document.getElementById('karma_is_active').checked,
      announce_rewards: document.getElementById('karma_announce_rewards').checked,
      threshold_1: parseInt(document.getElementById('karma_threshold_1').value) || 20,
      xp_mult_1: parseFloat(document.getElementById('karma_xp_mult_1').value) || 1.2,
      discount_1: parseFloat(document.getElementById('karma_discount_1').value) || 5,
      threshold_2: parseInt(document.getElementById('karma_threshold_2').value) || 50,
      xp_mult_2: parseFloat(document.getElementById('karma_xp_mult_2').value) || 1.5,
      discount_2: parseFloat(document.getElementById('karma_discount_2').value) || 10,
      threshold_3: parseInt(document.getElementById('karma_threshold_3').value) || 100,
      xp_mult_3: parseFloat(document.getElementById('karma_xp_mult_3').value) || 2.0,
      discount_3: parseFloat(document.getElementById('karma_discount_3').value) || 20,
      auto_reset_enabled: document.getElementById('karma_auto_reset_enabled') ? document.getElementById('karma_auto_reset_enabled').checked : false,
      reset_day: parseInt(document.getElementById('karma_reset_day')?.value) ?? 1,
      reset_hour: parseInt(document.getElementById('karma_reset_hour')?.value) ?? 0
    };

    fetch('/api/config/karma', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    })
    .then(res => res.json())
    .then(resData => {
      if (resData.success) {
        showToast('Configuration du Karma enregistrée !');
        loadGuildConfiguration();
      } else {
        showToast('Erreur: ' + resData.error, true);
      }
    })
    .catch(err => showToast('Erreur: ' + err.message, true));
  });

  // Formulaire Remise à zéro hebdomadaire du Karma
  const formKarmaReset = document.getElementById('form-karma-reset');
  if (formKarmaReset) {
    formKarmaReset.addEventListener('submit', (e) => {
      e.preventDefault();
      const data = {
        is_active: document.getElementById('karma_is_active') ? document.getElementById('karma_is_active').checked : true,
        announce_rewards: document.getElementById('karma_announce_rewards') ? document.getElementById('karma_announce_rewards').checked : true,
        threshold_1: parseInt(document.getElementById('karma_threshold_1')?.value) || 20,
        xp_mult_1: parseFloat(document.getElementById('karma_xp_mult_1')?.value) || 1.2,
        discount_1: parseFloat(document.getElementById('karma_discount_1')?.value) || 5,
        threshold_2: parseInt(document.getElementById('karma_threshold_2')?.value) || 50,
        xp_mult_2: parseFloat(document.getElementById('karma_xp_mult_2')?.value) || 1.5,
        discount_2: parseFloat(document.getElementById('karma_discount_2')?.value) || 10,
        threshold_3: parseInt(document.getElementById('karma_threshold_3')?.value) || 100,
        xp_mult_3: parseFloat(document.getElementById('karma_xp_mult_3')?.value) || 2.0,
        discount_3: parseFloat(document.getElementById('karma_discount_3')?.value) || 20,
        auto_reset_enabled: document.getElementById('karma_auto_reset_enabled') ? document.getElementById('karma_auto_reset_enabled').checked : false,
        reset_day: parseInt(document.getElementById('karma_reset_day')?.value) ?? 1,
        reset_hour: parseInt(document.getElementById('karma_reset_hour')?.value) ?? 0
      };

      fetch('/api/config/karma', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data)
      })
      .then(res => res.json())
      .then(resData => {
        if (resData.success) {
          showToast('Planning de remise à zéro du Karma enregistré !');
          loadGuildConfiguration();
        } else {
          showToast('Erreur: ' + resData.error, true);
        }
      })
      .catch(err => showToast('Erreur: ' + err.message, true));
    });
  }

  const btnKarmaResetNow = document.getElementById('btn-karma-reset-now');
  if (btnKarmaResetNow) {
    btnKarmaResetNow.addEventListener('click', async () => {
      if (!confirm('⚠️ Êtes-vous sûr de vouloir réinitialiser le Karma de TOUS les membres du serveur à 0 immédiatement ? Cette action est irréversible !')) {
        return;
      }
      try {
        const res = await fetch('/api/config/karma/reset-now', { method: 'POST' });
        const resData = await res.json();
        if (resData.success) {
          showToast(resData.message || '✅ Karma réinitialisé pour tous les membres !');
        } else {
          showToast('❌ Erreur: ' + resData.error, true);
        }
      } catch (err) {
        showToast('❌ Erreur de connexion.', true);
      }
    });
  }

  // Rappel de Bumps
  if (formBump) {
    formBump.addEventListener('submit', (e) => {
      e.preventDefault();
      const reminder_channel = document.getElementById('bump_reminder_channel').value || null;
      const reminder_role = document.getElementById('bump_reminder_role').value || null;

      fetch('/api/config/bump', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reminder_channel, reminder_role })
      })
      .then(res => res.json())
      .then(resData => {
        if (resData.success) {
          showToast('Configuration des rappels de bump enregistrée !');
          loadGuildConfiguration();
        } else {
          showToast('Erreur: ' + resData.error, true);
        }
      })
      .catch(err => showToast('Erreur: ' + err.message, true));
    });
  }

  // Formulaire Boost Config
  const formBoostConfig = document.getElementById('form-boost-config');
  if (formBoostConfig) {
    formBoostConfig.addEventListener('submit', (e) => {
      e.preventDefault();
      const payload = {
        enabled: document.getElementById('boost_enabled').checked ? 1 : 0,
        channel_id: document.getElementById('boost_channel').value,
        color: document.getElementById('boost_color').value,
        title: document.getElementById('boost_title').value,
        message: document.getElementById('boost_message').value,
        reward_money: parseInt(document.getElementById('boost_reward_money').value) || 0,
        reward_karma: parseInt(document.getElementById('boost_reward_karma').value) || 0,
        image_url: document.getElementById('boost_image_url').value
      };
      fetch('/api/config/boost', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      })
      .then(res => res.json())
      .then(resData => {
        if (resData.success) {
          showToast('Configuration des remerciements de Boost enregistrée avec succès !');
          loadGuildConfiguration();
        } else {
          showToast('Erreur: ' + resData.error, true);
        }
      })
      .catch(err => showToast('Erreur: ' + err.message, true));
    });
  }

  // Formulaire Tribunal
  const formTribunal = document.getElementById('form-tribunal');
  if (formTribunal) {
    formTribunal.addEventListener('submit', (e) => {
      e.preventDefault();
      const category_id = document.getElementById('tribunal_category').value;
      const channel_prefix = document.getElementById('tribunal_channel_prefix').value || '⚖️┆procès-';
      const auto_delete_minutes = parseInt(document.getElementById('tribunal_auto_delete_minutes').value) || 5;

      const accessSelect = document.getElementById('tribunal_access_roles');
      const access_roles = accessSelect ? Array.from(accessSelect.selectedOptions).map(o => o.value) : [];

      const judge_role_id = document.getElementById('tribunal_judge_role').value;
      const lawyer_role_id = document.getElementById('tribunal_lawyer_role').value;
      const accused_role_id = document.getElementById('tribunal_accused_role').value;
      const plaintiff_role_id = document.getElementById('tribunal_plaintiff_role').value;

      fetch('/api/config/tribunal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          category_id,
          channel_prefix,
          auto_delete_minutes,
          access_roles,
          judge_role_id,
          lawyer_role_id,
          accused_role_id,
          plaintiff_role_id
        })
      })
      .then(res => res.json())
      .then(resData => {
        if (resData.success) {
          showToast('Configuration du Tribunal enregistrée !');
          loadGuildConfiguration();
        } else {
          showToast('Erreur: ' + resData.error, true);
        }
      })
      .catch(err => showToast('Erreur: ' + err.message, true));
    });
  }

  // Formulaire Ajout / Modification de salon de Comptage
  const formAddCountingChannel = document.getElementById('form-add-counting-channel');
  if (formAddCountingChannel) {
    formAddCountingChannel.addEventListener('submit', (e) => {
      e.preventDefault();
      const channel_id = document.getElementById('counting-channel-select').value;
      const mode = document.getElementById('counting-mode-select').value;
      const start_number = parseFloat(document.getElementById('counting-start-number').value) || 0;
      const emoji_success = document.getElementById('counting-emoji-success').value || '✅';
      const emoji_error = document.getElementById('counting-emoji-error').value || '❌';
      const emoji_highscore = document.getElementById('counting-emoji-highscore').value || '🏆';
      const emoji_chance = document.getElementById('counting-emoji-chance').value || '🍀';

      fetch('/api/config/counting/add', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          channel_id,
          mode,
          start_number,
          emoji_success,
          emoji_error,
          emoji_highscore,
          emoji_chance
        })
      })
      .then(res => res.json())
      .then(resData => {
        if (resData.success) {
          showToast('Salon de comptage enregistré avec ses émojis !');
          loadGuildConfiguration();
        } else {
          showToast('Erreur: ' + resData.error, true);
        }
      })
      .catch(err => showToast('Erreur: ' + err.message, true));
    });
  }

  // Vérification des forums : état de chacun, puis réouverture de ce qui est fermé
  document.getElementById('btn-forums-check')?.addEventListener('click', async (e) => {
    const button = e.currentTarget, list = document.getElementById('forums-check-result');
    button.disabled = true;
    list.textContent = 'Vérification en cours…';
    try {
      const res = await fetch('/api/features/forums/action', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'forums-check' }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Vérification impossible.');
      list.replaceChildren(...data.message.map(text => Object.assign(document.createElement('li'), { textContent: text })));
    } catch (error) { list.textContent = `❌ ${error.message}`; }
    button.disabled = false;
  });

  // Forums Illimités
  formForums.addEventListener('submit', (e) => {
    e.preventDefault();
    const checkedCheckboxes = document.querySelectorAll('.forum-checkbox:checked');
    const selectedOptions = Array.from(checkedCheckboxes).map(cb => cb.value);

    fetch('/api/config/unlimited-forums', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ channels: selectedOptions })
    })
    .then(res => res.json())
    .then(resData => {
      if (resData.success) {
        showToast('Configuration des Forums enregistrée !');
        loadGuildConfiguration();
      } else {
        showToast('Erreur: ' + resData.error, true);
      }
    })
    .catch(err => showToast('Erreur: ' + err.message, true));
  });

  // 15. Formulaire des Permissions & Dérogations de Rôles
  if (formPermissions) {
    formPermissions.addEventListener('submit', (e) => {
      e.preventDefault();
      const getMultiValues = (id) => {
        const select = document.getElementById(id);
        if (!select) return [];
        return Array.from(select.selectedOptions).map(opt => opt.value);
      };

      const data = {
        admin_role_id: document.getElementById('perm_admin_role_id').value || null,
        modo_role_id: document.getElementById('perm_modo_role_id').value || null,
        dashboard_roles: getMultiValues('perm_dashboard_roles'),
        admin_cmds_roles: getMultiValues('perm_admin_cmds_roles'),
        modo_cmds_roles: getMultiValues('perm_modo_cmds_roles')
      };

      saveConfig('/api/config/permissions', data);
    });
  }

  // Filtrage de la liste d'Action ou Vérité
  const filterActionVerite = document.getElementById('filter-action-verite');
  if (filterActionVerite) {
    filterActionVerite.addEventListener('change', (e) => {
      const val = e.target.value;
      let filtered = [...currentActionVeriteItems];
      if (val === 'action_sfw') {
        filtered = filtered.filter(item => item.type === 'action' && item.category === 'sfw');
      } else if (val === 'verite_sfw') {
        filtered = filtered.filter(item => item.type === 'verite' && item.category === 'sfw');
      } else if (val === 'action_nsfw') {
        filtered = filtered.filter(item => item.type === 'action' && item.category === 'nsfw');
      } else if (val === 'verite_nsfw') {
        filtered = filtered.filter(item => item.type === 'verite' && item.category === 'nsfw');
      }
      renderActionVeriteTableOnly(filtered);
    });
  }

  // Salons Action ou Vérité
  formActionVeriteChannels.addEventListener('submit', (e) => {
    e.preventDefault();
    const sfw_channel_id = document.getElementById('av_sfw_channel').value;
    const nsfw_channel_id = document.getElementById('av_nsfw_channel').value;

    fetch('/api/config/action-verite/channels', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sfw_channel_id, nsfw_channel_id })
    })
    .then(res => res.json())
    .then(resData => {
      if (resData.success) {
        showToast('Configuration des salons enregistrée !');
        loadGuildConfiguration();
      } else {
        showToast('Erreur: ' + resData.error, true);
      }
    })
    .catch(err => showToast('Erreur: ' + err.message, true));
  });

  // Action ou Vérité
  formAddActionVerite.addEventListener('submit', (e) => {
    e.preventDefault();
    const type = document.getElementById('av_type').value;
    const category = document.getElementById('av_category').value;
    const content = document.getElementById('av_content').value;

    fetch('/api/config/action-verite/add', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type, category, content })
    })
    .then(res => res.json())
    .then(resData => {
      if (resData.success) {
        showToast('Ajouté avec succès !');
        document.getElementById('av_content').value = '';
        loadGuildConfiguration();
      } else {
        showToast('Erreur: ' + resData.error, true);
      }
    })
    .catch(err => showToast('Erreur: ' + err.message, true));
  });

  // --- SYSTÈME DE TICKETS MULTI-PANNEAUX ---
  let currentTicketPanels = [];
  let currentTicketOptions = [];

  function renderTicketPanelsList(panels, options) {
    const tbody = document.getElementById('ticket-panels-list-tbody');
    if (!tbody) return;
    tbody.innerHTML = '';

    if (panels.length === 0) {
      tbody.innerHTML = '<tr><td colspan="5" class="text-center" style="color:#8e9297; padding: 15px; font-style: italic;">Aucun panneau configuré. Créez-en un avec le formulaire ci-dessous.</td></tr>';
      return;
    }

    panels.forEach(p => {
      const tr = document.createElement('tr');

      const tdTitle = document.createElement('td');
      tdTitle.innerHTML = `<strong>${p.title || '🎫 Support'}</strong>`;

      const tdChannel = document.createElement('td');
      const chanName = p.channel_id ? (getChannelName(p.channel_id) || `<#${p.channel_id}>`) : 'Non configuré';
      tdChannel.innerHTML = `<span style="color:#7289da;"><i class="fa-solid fa-hashtag"></i> ${chanName}</span>`;

      const tdType = document.createElement('td');
      let typeText = 'Menu déroulant 💬';
      if (p.selector_type === 'buttons') typeText = 'Boutons 🔘';
      if (p.selector_type === 'single_button') typeText = 'Bouton Unique 🎫';
      tdType.textContent = typeText;

      const tdCats = document.createElement('td');
      let allowedArr = [];
      try { allowedArr = JSON.parse(p.allowed_options || '[]'); } catch (e) {}
      if (!allowedArr || allowedArr.length === 0) {
        tdCats.innerHTML = '<span style="color:#2ecc71;">Toutes (Par défaut)</span>';
      } else {
        const labels = allowedArr.map(val => {
          const o = options.find(opt => opt.value === val);
          return o ? o.label : val;
        }).join(', ');
        tdCats.textContent = labels;
      }

      const tdActions = document.createElement('td');
      tdActions.style.textAlign = 'center';
      tdActions.style.display = 'flex';
      tdActions.style.gap = '5px';
      tdActions.style.justifyContent = 'center';

      const btnEdit = document.createElement('button');
      btnEdit.type = 'button';
      btnEdit.className = 'btn-delete-gif';
      btnEdit.style.background = '#3498db';
      btnEdit.innerHTML = '<i class="fa-solid fa-pen-to-square"></i>';
      btnEdit.title = 'Modifier ce panneau';
      btnEdit.addEventListener('click', () => {
        loadPanelIntoForm(p, options);
      });

      const btnDel = document.createElement('button');
      btnDel.type = 'button';
      btnDel.className = 'btn-delete-gif';
      btnDel.innerHTML = '<i class="fa-solid fa-trash"></i>';
      btnDel.title = 'Supprimer ce panneau';
      btnDel.addEventListener('click', () => {
        if (!confirm(`Supprimer le panneau "${p.title}" ?\nLe message sur Discord sera également supprimé si présent.`)) return;
        fetch('/api/config/tickets/panel/delete', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: p.id })
        })
        .then(res => res.json())
        .then(resData => {
          if (resData.success) {
            showToast('Panneau supprimé !');
            loadGuildConfiguration();
          } else {
            showToast('Erreur: ' + resData.error, true);
          }
        })
        .catch(err => showToast('Erreur: ' + err.message, true));
      });

      tdActions.appendChild(btnEdit);
      tdActions.appendChild(btnDel);

      tr.appendChild(tdTitle);
      tr.appendChild(tdChannel);
      tr.appendChild(tdType);
      tr.appendChild(tdCats);
      tr.appendChild(tdActions);

      tbody.appendChild(tr);
    });
  }

  function renderAllowedOptionsCheckboxes(options, selectedAllowed = []) {
    const container = document.getElementById('ticket_panel_allowed_options_container');
    if (!container) return;
    container.innerHTML = '';
    if (options.length === 0) {
      container.innerHTML = '<span style="color:#8e9297;font-style:italic;">Aucune catégorie de ticket configurée sur le serveur.</span>';
      return;
    }
    options.forEach(opt => {
      const label = document.createElement('label');
      label.style.display = 'inline-flex';
      label.style.alignItems = 'center';
      label.style.gap = '6px';
      label.style.background = 'rgba(255,255,255,0.05)';
      label.style.padding = '4px 10px';
      label.style.borderRadius = '4px';
      label.style.cursor = 'pointer';
      label.style.fontSize = '0.85rem';

      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.className = 'panel-allowed-option-cb';
      cb.value = opt.value;
      cb.checked = selectedAllowed.length === 0 || selectedAllowed.includes(opt.value);

      cb.addEventListener('change', () => {
        updateLiveTicketPreviewFromForm();
      });

      label.appendChild(cb);
      label.appendChild(document.createTextNode((opt.emoji ? opt.emoji + ' ' : '') + opt.label));
      container.appendChild(label);
    });
  }

  function loadPanelIntoForm(p, options) {
    document.getElementById('ticket_panel_id').value = p.id || '';
    document.getElementById('ticket_panel_title').value = p.title || '';
    document.getElementById('ticket_panel_desc').value = p.description || '';
    document.getElementById('ticket_panel_color').value = p.color || '#5865f2';
    document.getElementById('ticket_panel_selector').value = p.selector_type || 'select';
    document.getElementById('ticket_panel_channel').value = p.channel_id || '';
    document.getElementById('ticket_panel_thumbnail').checked = !!p.thumbnail;
    document.getElementById('ticket_panel_image_url').value = p.image_url || '';

    const titleEl = document.getElementById('ticket-panel-form-title');
    if (titleEl) titleEl.innerHTML = `✏️ Modifier le Panneau (ID: ${p.id})`;
    const btnCancel = document.getElementById('btn-cancel-ticket-panel');
    if (btnCancel) btnCancel.style.display = 'inline-block';

    const channelSel = document.getElementById('ticket_panel_channel');
    const selectorSel = document.getElementById('ticket_panel_selector');
    if (channelSel.syncCustomSelect) channelSel.syncCustomSelect();
    if (selectorSel.syncCustomSelect) selectorSel.syncCustomSelect();

    let allowedArr = [];
    try {
      if (p.allowed_options && p.allowed_options !== '[]') {
        allowedArr = JSON.parse(p.allowed_options);
      } else {
        allowedArr = options.map(o => o.value);
      }
    } catch (e) {
      allowedArr = options.map(o => o.value);
    }
    renderAllowedOptionsCheckboxes(options, allowedArr);

    updateLiveTicketPreviewFromForm();
  }

  function resetPanelForm(options) {
    document.getElementById('ticket_panel_id').value = '';
    document.getElementById('ticket_panel_title').value = '🎫 Support / Tickets';
    document.getElementById('ticket_panel_desc').value = 'Sélectionnez ou cliquez sur le bouton correspondant pour ouvrir un ticket d\'assistance.';
    document.getElementById('ticket_panel_color').value = '#5865f2';
    document.getElementById('ticket_panel_selector').value = 'select';
    document.getElementById('ticket_panel_channel').value = '';
    document.getElementById('ticket_panel_thumbnail').checked = true;
    document.getElementById('ticket_panel_image_url').value = '';

    const titleEl = document.getElementById('ticket-panel-form-title');
    if (titleEl) titleEl.innerHTML = '🎨 Nouveau Panneau de Ticket';
    const btnCancel = document.getElementById('btn-cancel-ticket-panel');
    if (btnCancel) btnCancel.style.display = 'none';

    const channelSel = document.getElementById('ticket_panel_channel');
    const selectorSel = document.getElementById('ticket_panel_selector');
    if (channelSel.syncCustomSelect) channelSel.syncCustomSelect();
    if (selectorSel.syncCustomSelect) selectorSel.syncCustomSelect();

    renderAllowedOptionsCheckboxes(options, []);
    updateLiveTicketPreviewFromForm();
  }

  function updateLiveTicketPreviewFromForm() {
    const allowedCbs = document.querySelectorAll('.panel-allowed-option-cb:checked');
    const allCbs = document.querySelectorAll('.panel-allowed-option-cb');
    let allowedVals = [];
    if (allowedCbs.length > 0 && allowedCbs.length < allCbs.length) {
      allowedVals = Array.from(allowedCbs).map(cb => cb.value);
    }

    let filteredOpts = currentTicketOptions;
    if (allowedVals.length > 0) {
      filteredOpts = currentTicketOptions.filter(opt => allowedVals.includes(opt.value));
    }

    const panel = {
      title: document.getElementById('ticket_panel_title').value,
      description: document.getElementById('ticket_panel_desc').value,
      color: document.getElementById('ticket_panel_color').value,
      selector_type: document.getElementById('ticket_panel_selector').value,
      thumbnail: document.getElementById('ticket_panel_thumbnail').checked,
      image_url: document.getElementById('ticket_panel_image_url').value
    };

    updateTicketPreview(panel, filteredOpts);
  }

  const btnCreateNewPanel = document.getElementById('btn-create-new-ticket-panel');
  if (btnCreateNewPanel) {
    btnCreateNewPanel.addEventListener('click', () => {
      resetPanelForm(currentTicketOptions);
    });
  }

  const btnCancelPanel = document.getElementById('btn-cancel-ticket-panel');
  if (btnCancelPanel) {
    btnCancelPanel.addEventListener('click', () => {
      resetPanelForm(currentTicketOptions);
    });
  }

  // Live Preview Bindings for Ticket Panel
  ['ticket_panel_title', 'ticket_panel_desc', 'ticket_panel_color', 'ticket_panel_selector', 'ticket_panel_thumbnail', 'ticket_panel_image_url'].forEach(id => {
    const el = document.getElementById(id);
    if (el) {
      const eventName = el.type === 'checkbox' || el.tagName === 'SELECT' ? 'change' : 'input';
      el.addEventListener(eventName, () => {
        updateLiveTicketPreviewFromForm();
      });
    }
  });

  // Ticket Panel Submit
  formTicketPanel.addEventListener('submit', (e) => {
    e.preventDefault();
    const panelId = document.getElementById('ticket_panel_id').value;

    const allowedCbs = document.querySelectorAll('.panel-allowed-option-cb:checked');
    const allCbs = document.querySelectorAll('.panel-allowed-option-cb');
    let allowed_options = [];
    if (allowedCbs.length > 0 && allowedCbs.length < allCbs.length) {
      allowed_options = Array.from(allowedCbs).map(cb => cb.value);
    }

    const data = {
      id: panelId ? parseInt(panelId) : undefined,
      title: document.getElementById('ticket_panel_title').value,
      description: document.getElementById('ticket_panel_desc').value,
      color: document.getElementById('ticket_panel_color').value,
      selector_type: document.getElementById('ticket_panel_selector').value,
      channel_id: document.getElementById('ticket_panel_channel').value,
      thumbnail: document.getElementById('ticket_panel_thumbnail').checked ? 1 : 0,
      image_url: document.getElementById('ticket_panel_image_url').value,
      allowed_options
    };

    const url = panelId ? '/api/config/tickets/panel/update' : '/api/config/tickets/panel/add';

    fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    })
    .then(res => res.json())
    .then(resData => {
      if (resData.success) {
        if (resData.warning) {
          showToast('Panel enregistré, mais attention : ' + resData.warning, true);
        } else {
          showToast('Panel de tickets enregistré et déployé avec succès !');
        }
        loadGuildConfiguration();
      } else {
        showToast('Erreur: ' + resData.error, true);
      }
    })
    .catch(err => showToast('Erreur: ' + err.message, true));
  });

  formTicketOption.addEventListener('submit', (e) => {
    e.preventDefault();
    
    const rolesSelect = document.getElementById('ticket_opt_support_roles');
    const support_roles = Array.from(rolesSelect.selectedOptions).map(opt => opt.value);

    const pingSelect = document.getElementById('ticket_opt_ping_users');
    const ping_users = Array.from(pingSelect.selectedOptions).map(opt => opt.value);

    const memberAddSel = document.getElementById('ticket_opt_member_roles_add');
    const member_roles_add = memberAddSel ? Array.from(memberAddSel.selectedOptions).map(opt => opt.value) : [];

    const memberRemoveSel = document.getElementById('ticket_opt_member_roles_remove');
    const member_roles_remove = memberRemoveSel ? Array.from(memberRemoveSel.selectedOptions).map(opt => opt.value) : [];

    const certifyAddSel = document.getElementById('ticket_opt_certify_roles_add');
    const certify_roles_add = certifyAddSel ? Array.from(certifyAddSel.selectedOptions).map(opt => opt.value) : [];

    const certifyRemoveSel = document.getElementById('ticket_opt_certify_roles_remove');
    const certify_roles_remove = certifyRemoveSel ? Array.from(certifyRemoveSel.selectedOptions).map(opt => opt.value) : [];

    const id = document.getElementById('ticket_opt_id').value;

    const data = {
      id: id || null,
      label: document.getElementById('ticket_opt_label').value,
      value: document.getElementById('ticket_opt_value').value,
      emoji: document.getElementById('ticket_opt_emoji').value,
      button_style: document.getElementById('ticket_opt_style').value,
      category_id: document.getElementById('ticket_opt_category').value,
      required_role_id: document.getElementById('ticket_opt_view_role').value,
      support_roles,
      ping_users,
      description: document.getElementById('ticket_opt_description').value || null,
      menu_description: document.getElementById('ticket_opt_menu_description').value || null,
      image_url: document.getElementById('ticket_opt_image_url').value || null,
      member_roles_add,
      member_roles_remove,
      certify_roles_add,
      certify_roles_remove,
      show_member_button: document.getElementById('ticket_opt_show_member').checked ? 1 : 0,
      show_certify_button: document.getElementById('ticket_opt_show_certify').checked ? 1 : 0,
      require_age_verification: document.getElementById('ticket_opt_require_age_verification').checked ? 1 : 0,
      min_age_required: parseInt(document.getElementById('ticket_opt_min_age_required').value) || 18,
      age_verified_role_id: document.getElementById('ticket_opt_age_verified_role_id').value || null,
      age_verification_log_channel: document.getElementById('ticket_opt_age_verification_log_channel').value || null
    };

    fetch('/api/config/tickets/options/add', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    })
    .then(res => res.json())
    .then(resData => {
      if (resData.success) {
        showToast(id ? 'Catégorie de ticket modifiée !' : 'Catégorie de ticket ajoutée !');
        
        // Réinitialiser le formulaire
        formTicketOption.reset();
        document.getElementById('ticket_opt_id').value = '';
        document.getElementById('ticket-opt-form-title').textContent = '➕ Ajouter une option de ticket';
        document.getElementById('btn-ticket-submit').innerHTML = '<i class="fa-solid fa-plus"></i> Ajouter cette Catégorie';
        document.getElementById('btn-ticket-cancel-edit').style.display = 'none';

        // Synchroniser tous les custom selects pour réinitialisation
        ['ticket_opt_style', 'ticket_opt_category', 'ticket_opt_view_role', 'ticket_opt_support_roles', 'ticket_opt_ping_users', 'ticket_opt_member_roles_add', 'ticket_opt_member_roles_remove', 'ticket_opt_certify_roles_add', 'ticket_opt_certify_roles_remove', 'ticket_opt_age_verified_role_id', 'ticket_opt_age_verification_log_channel'].forEach(selId => {
          const selectEl = document.getElementById(selId);
          if (selectEl && selectEl.syncCustomSelect) {
            selectEl.syncCustomSelect();
          }
        });

        loadGuildConfiguration();
      } else {
        showToast('Erreur: ' + resData.error, true);
      }
    })
    .catch(err => showToast('Erreur: ' + err.message, true));
  });

  // Gérer le bouton Annuler la modification
  const btnTicketCancelEdit = document.getElementById('btn-ticket-cancel-edit');
  if (btnTicketCancelEdit) {
    btnTicketCancelEdit.addEventListener('click', () => {
      formTicketOption.reset();
      document.getElementById('ticket_opt_id').value = '';
      document.getElementById('ticket-opt-form-title').textContent = '➕ Ajouter une option de ticket';
      document.getElementById('btn-ticket-submit').innerHTML = '<i class="fa-solid fa-plus"></i> Ajouter cette Catégorie';
      btnTicketCancelEdit.style.display = 'none';

      // Synchroniser tous les custom selects pour réinitialisation
      ['ticket_opt_style', 'ticket_opt_category', 'ticket_opt_view_role', 'ticket_opt_support_roles', 'ticket_opt_ping_users', 'ticket_opt_member_roles_add', 'ticket_opt_member_roles_remove', 'ticket_opt_certify_roles_add', 'ticket_opt_certify_roles_remove', 'ticket_opt_age_verified_role_id', 'ticket_opt_age_verification_log_channel'].forEach(selId => {
        const selectEl = document.getElementById(selId);
        if (selectEl && selectEl.syncCustomSelect) {
          selectEl.syncCustomSelect();
        }
      });
    });
  }

  // Permissions Form Submit
  if (formPermissions) {
    formPermissions.addEventListener('submit', (e) => {
      e.preventDefault();
      const admin_role_id = document.getElementById('perm_admin_role_id').value;
      const modo_role_id = document.getElementById('perm_modo_role_id').value;

      const getMultiSelectValues = (id) => {
        const select = document.getElementById(id);
        if (!select) return [];
        return Array.from(select.selectedOptions).map(opt => opt.value);
      };

      const dashboard_roles = getMultiSelectValues('perm_dashboard_roles');
      const admin_cmds_roles = getMultiSelectValues('perm_admin_cmds_roles');
      const modo_cmds_roles = getMultiSelectValues('perm_modo_cmds_roles');

      saveConfig('/api/config/permissions', { 
        admin_role_id, 
        modo_role_id,
        dashboard_roles,
        admin_cmds_roles,
        modo_cmds_roles
      });
    });
  }

  function updatePermissionsRoleBadges() {
    const getRoleName = (roleId) => {
      const roleObj = rolesListState.find(r => r.id === roleId);
      return roleObj ? roleObj.name : `Rôle ID: ${roleId}`;
    };

    // 1. Rôle Admin
    const adminSel = document.getElementById('perm_admin_role_id');
    const adminBadgeContainer = document.getElementById('badge_admin_role_id');
    if (adminSel && adminBadgeContainer) {
      const val = adminSel.value;
      if (val) {
        adminBadgeContainer.innerHTML = `<span style="background: rgba(241, 196, 15, 0.2); border: 1px solid #f1c40f; color: #f1c40f; padding: 4px 12px; border-radius: 12px; font-weight: 600; font-size: 0.85rem; display: inline-flex; align-items: center; gap: 6px;"><i class="fa-solid fa-crown"></i> ${getRoleName(val)}</span>`;
      } else {
        adminBadgeContainer.innerHTML = `<span style="color: #8e9297; font-style: italic; font-size: 0.83rem;">(Aucun rôle Administrateur sélectionné)</span>`;
      }
    }

    // 2. Rôle Modo
    const modoSel = document.getElementById('perm_modo_role_id');
    const modoBadgeContainer = document.getElementById('badge_modo_role_id');
    if (modoSel && modoBadgeContainer) {
      const val = modoSel.value;
      if (val) {
        modoBadgeContainer.innerHTML = `<span style="background: rgba(231, 76, 60, 0.2); border: 1px solid #e74c3c; color: #e74c3c; padding: 4px 12px; border-radius: 12px; font-weight: 600; font-size: 0.85rem; display: inline-flex; align-items: center; gap: 6px;"><i class="fa-solid fa-shield-halved"></i> ${getRoleName(val)}</span>`;
      } else {
        modoBadgeContainer.innerHTML = `<span style="color: #8e9297; font-style: italic; font-size: 0.83rem;">(Aucun rôle Modérateur sélectionné)</span>`;
      }
    }

    // 3. Multi-sélecteurs
    const renderMultiBadges = (selectId, containerId, badgeColor) => {
      const sel = document.getElementById(selectId);
      const container = document.getElementById(containerId);
      if (!sel || !container) return;
      const selectedOpts = Array.from(sel.selectedOptions).filter(opt => opt.value);
      if (selectedOpts.length === 0) {
        container.innerHTML = `<span style="color: #8e9297; font-style: italic; font-size: 0.83rem;">(Aucun rôle dérivé configuré)</span>`;
        return;
      }
      container.innerHTML = selectedOpts.map(opt => 
        `<span style="background: ${badgeColor}22; border: 1px solid ${badgeColor}; color: ${badgeColor}; padding: 4px 12px; border-radius: 12px; font-weight: 600; font-size: 0.82rem; display: inline-flex; align-items: center; gap: 6px;"><i class="fa-solid fa-user-tag"></i> ${opt.textContent || getRoleName(opt.value)}</span>`
      ).join('');
    };

    renderMultiBadges('perm_dashboard_roles', 'badges_dashboard_roles', '#3498db');
    renderMultiBadges('perm_admin_cmds_roles', 'badges_admin_cmds_roles', '#f1c40f');
    renderMultiBadges('perm_modo_cmds_roles', 'badges_modo_cmds_roles', '#e74c3c');
  }

  // Écouteurs de changement pour mettre à jour les badges de rôles en direct
  ['perm_admin_role_id', 'perm_modo_role_id', 'perm_dashboard_roles', 'perm_admin_cmds_roles', 'perm_modo_cmds_roles'].forEach(id => {
    const el = document.getElementById(id);
    if (el) {
      el.addEventListener('change', updatePermissionsRoleBadges);
    }
  });

  // 3. Quarantaine
  formQuarantine.addEventListener('submit', (e) => {
    e.preventDefault();
    const role_id = document.getElementById('quarantine_role').value;
    const channel_id = document.getElementById('quarantine_channel').value;
    saveConfig('/api/config/quarantine', { role_id, channel_id });
  });


  // Shop Settings Form Submit (Suites privées category & prefix)
  const formShopSettings = document.getElementById('form-shop-settings');
  if (formShopSettings) {
    formShopSettings.addEventListener('submit', (e) => {
      e.preventDefault();
      const private_suite_category_id = document.getElementById('private_suite_category_id').value;
      const suite_channel_prefix = document.getElementById('suite_channel_prefix').value;
      const shop_channel_id = document.getElementById('shop_channel_id')?.value || '';
      saveConfig('/api/config/shop-settings', { private_suite_category_id, suite_channel_prefix, shop_channel_id });
    });
  }

  // Bouton d'actualisation manuelle de la boutique sur Discord
  const btnRefreshShop = document.getElementById('btn-refresh-discord-shop');
  if (btnRefreshShop) {
    btnRefreshShop.addEventListener('click', () => {
      btnRefreshShop.disabled = true;
      btnRefreshShop.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Mise à jour...';
      fetch('/api/config/shop/refresh-discord', { method: 'POST' })
        .then(res => res.json())
        .then(data => {
          btnRefreshShop.disabled = false;
          btnRefreshShop.innerHTML = '<i class="fa-solid fa-arrows-rotate"></i> Mettre à jour la boutique sur Discord';
          if (data.success) {
            showToast('✅ Boutique Discord actualisée avec succès !');
          } else {
            showToast('❌ Erreur: ' + (data.error || 'Impossible de mettre à jour'), true);
          }
        })
        .catch(err => {
          btnRefreshShop.disabled = false;
          btnRefreshShop.innerHTML = '<i class="fa-solid fa-arrows-rotate"></i> Mettre à jour la boutique sur Discord';
          showToast('❌ Erreur: ' + err.message, true);
        });
    });
  }

  // Bouton de resynchronisation manuelle des salons
  const btnSyncSuite = document.getElementById('btn-sync-suite-channels');
  if (btnSyncSuite) {
    btnSyncSuite.addEventListener('click', () => {
      btnSyncSuite.disabled = true;
      btnSyncSuite.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Resynchronisation...';
      fetch('/api/config/sync-channels', { method: 'POST' })
        .then(res => res.json())
        .then(data => {
          btnSyncSuite.disabled = false;
          btnSyncSuite.innerHTML = '<i class="fa-solid fa-rotate"></i> Resynchroniser les salons existants';
          if (data.success) {
            showToast('Noms des salons suites et tribunal resynchronisés avec succès !');
          } else {
            showToast('Erreur: ' + data.error, true);
          }
        })
        .catch(err => {
          btnSyncSuite.disabled = false;
          btnSyncSuite.innerHTML = '<i class="fa-solid fa-rotate"></i> Resynchroniser les salons existants';
          showToast('Erreur: ' + err.message, true);
        });
    });
  }

  // 4. Logs
  formLogs.addEventListener('submit', (e) => {
    e.preventDefault();
    const categories = logCategories();
    const channelMap = {};
    const checkedEvents = [];

    categories.forEach(cat => {
      const enableCb = document.getElementById(`log_enable_${cat}`);
      const channelSel = document.getElementById(`log_channel_${cat}`);
      if (enableCb && enableCb.checked) {
        checkedEvents.push(cat);
      }
      if (channelSel) {
        channelMap[cat] = channelSel.value || '';
      }
    });

    const channel_id = JSON.stringify(channelMap);
    const events = checkedEvents.length === 0 ? 'none' : checkedEvents.join(',');
    saveConfig('/api/config/logs', { channel_id, events });
  });

  // 5. Leveling Settings
  formLevelingSettings.addEventListener('submit', (e) => {
    e.preventDefault();
    const data = {
      xp_min: parseInt(document.getElementById('xp_min').value),
      xp_max: parseInt(document.getElementById('xp_max').value),
      xp_base: parseInt(document.getElementById('xp_base').value) || 120,
      xp_factor: parseFloat(document.getElementById('xp_factor').value) || 1.35,
      curve_base: parseInt(document.getElementById('curve_base').value) || 600,
      curve_step: parseInt(document.getElementById('curve_step').value) || 0,
      curve_power: parseFloat(document.getElementById('curve_power').value) || 1.5,
      xp_cooldown: parseInt(document.getElementById('xp_cooldown').value) || 0,
      xp_length_mode: document.getElementById('xp_length_mode').value === '1' ? 1 : 0,
      xp_length_full: parseInt(document.getElementById('xp_length_full').value) || 150,
      voice_xp_per_min: parseInt(document.getElementById('voice_xp_per_min').value) || 0,
      xp_ignored_channels: Array.from(document.getElementById('xp_ignored_channels').selectedOptions).map(o => o.value),
      karma_min: parseInt(document.getElementById('karma_min').value),
      karma_max: parseInt(document.getElementById('karma_max').value),
      money_min: parseInt(document.getElementById('money_min').value),
      money_max: parseInt(document.getElementById('money_max').value),
      nsfw_xp_reward: parseInt(document.getElementById('nsfw_xp_reward').value) || 0,
      nsfw_money_reward: parseInt(document.getElementById('nsfw_money_reward').value) || 0,
      announce_channel: document.getElementById('announce_channel').value,
      announce_msg: document.getElementById('announce_msg').value
    };
    saveConfig('/api/config/leveling', data);
  });

  const formKarmaSettings = document.getElementById('form-karma-settings');
  if (formKarmaSettings) {
    formKarmaSettings.addEventListener('submit', (e) => {
      e.preventDefault();
      const min_karma = parseInt(document.getElementById('karma_setting_min').value) || 1;
      const max_karma = parseInt(document.getElementById('karma_setting_max').value) || 3;
      saveConfig('/api/config/karma', { min_karma, max_karma });
    });
  }

  // --- ACTION REWARDS MANAGER ---
  const actionRewardsList = document.getElementById('action-rewards-list');

  if (formActionRewards) {
    const selActionName = document.getElementById('reward_action_name');
    if (selActionName) {
      selActionName.addEventListener('change', () => {
        const act = selActionName.value;
        const srInput = document.getElementById('reward_success_rate');
        if (srInput) {
          if (act === 'piller_banque') {
            srInput.value = 10;
            document.getElementById('reward_min_money').value = 200;
            document.getElementById('reward_max_money').value = 2000;
            document.getElementById('reward_min_karma').value = -10;
            document.getElementById('reward_max_karma').value = -5;
          } else if (act === 'voler') {
            srInput.value = 45;
          } else if (act === 'crime') {
            srInput.value = 50;
          } else {
            srInput.value = 100;
          }
        }
      });
    }

    formActionRewards.addEventListener('submit', (e) => {
      e.preventDefault();
      const action_name = document.getElementById('reward_action_name').value;
      const min_money = parseInt(document.getElementById('reward_min_money').value) || 0;
      const max_money = parseInt(document.getElementById('reward_max_money').value) || 0;
      const min_karma = parseInt(document.getElementById('reward_min_karma').value) || 0;
      const max_karma = parseInt(document.getElementById('reward_max_karma').value) || 0;
      const success_rate = parseFloat(document.getElementById('reward_success_rate').value) || 10;

      fetch('/api/config/action-rewards', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action_name, min_money, max_money, min_karma, max_karma, success_rate })
      })
        .then(res => res.json())
        .then(data => {
          if (data.success) {
            showToast(`Récompenses enregistrées pour /${action_name} !`);
            fetchAndRenderActionRewards();
          } else {
            showToast('Erreur: ' + (data.error || 'inconnue'), true);
          }
        })
        .catch(err => showToast(err.message, true));
    });
  }

  function fetchAndRenderActionRewards() {
    fetch('/api/config/action-rewards')
      .then(res => res.json())
      .then(rewards => {
        renderActionRewards(rewards);
      })
      .catch(console.error);
  }

  function renderActionRewards(rewards) {
    if (!actionRewardsList) return;
    if (!rewards || rewards.length === 0) {
      actionRewardsList.innerHTML = '<tr><td colspan="5" class="text-center">Aucune personnalisation spécifique. (Gains par défaut : 5-15 pièces, 1-3 karma)</td></tr>';
      return;
    }

    actionRewardsList.innerHTML = '';
    rewards.forEach(rew => {
      const tr = document.createElement('tr');
      const sRateText = (rew.success_rate !== undefined && rew.success_rate !== null) ? `${rew.success_rate}%` : '100%';
      tr.innerHTML = `
        <td><strong>/${rew.action_name}</strong></td>
        <td>💰 <strong>${rew.min_money}</strong> à <strong>${rew.max_money}</strong> pièces</td>
        <td>✨ <strong>${rew.min_karma}</strong> à <strong>${rew.max_karma}</strong> karma</td>
        <td>🎯 <strong>${sRateText}</strong></td>
        <td><button class="btn btn-danger btn-delete-action-reward" data-action="${rew.action_name}"><i class="fa-solid fa-trash-can"></i> Réinitialiser</button></td>
      `;

      tr.querySelector('.btn-delete-action-reward').addEventListener('click', () => {
        deleteActionReward(rew.action_name);
      });

      actionRewardsList.appendChild(tr);
    });
  }

  function deleteActionReward(action_name) {
    if (!confirm(`Voulez-vous réinitialiser les gains par défaut pour /${action_name} ?`)) return;

    fetch('/api/config/action-rewards/delete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action_name })
    })
      .then(res => res.json())
      .then(data => {
        if (data.success) {
          showToast(`Action /${action_name} réinitialisée aux valeurs par défaut !`);
          fetchAndRenderActionRewards();
        }
      })
      .catch(console.error);
  }

  // Réinitialisation des messages NSFW (FEU)
  document.getElementById('btn-reset-nsfw').addEventListener('click', () => {
    if (!confirm('Voulez-vous vraiment réinitialiser les compteurs FEU (NSFW) de TOUS les membres sur ce serveur ?')) return;

    fetch('/api/config/leveling/reset-nsfw', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' }
    })
      .then(res => res.json())
      .then(resData => {
        if (resData.success) {
          showToast('Compteurs FEU réinitialisés avec succès !');
        } else {
          showToast('Erreur: ' + resData.error, true);
        }
      })
      .catch(err => showToast(err.message, true));
  });

  // 5b. Automod Settings
  formAutomod.addEventListener('submit', (e) => {
    e.preventDefault();
    const data = {
      anti_link: document.getElementById('automod_anti_link').checked ? 1 : 0,
      anti_spam: document.getElementById('automod_anti_spam').checked ? 1 : 0,
      anti_massmention: document.getElementById('automod_anti_massmention').checked ? 1 : 0,
      anti_badwords: document.getElementById('automod_anti_badwords').checked ? 1 : 0,
      spam_max_msgs: parseInt(document.getElementById('automod_spam_max_msgs').value) || 5,
      massmention_limit: parseInt(document.getElementById('automod_massmention_limit').value) || 5,
      badwords_list: document.getElementById('automod_badwords_list').value,
      bypass_roles: document.getElementById('automod_bypass_roles').value
    };
    saveConfig('/api/config/automod', data);
  });

  // Helper Save function
  function saveConfig(endpoint, data) {
    const selectedGuild = document.getElementById('guild-select')?.value || (typeof guildSelect !== 'undefined' ? guildSelect?.value : null);
    const bodyData = (typeof data === 'object' && data !== null) ? { ...data } : {};
    if (selectedGuild && !bodyData.guildId) {
      bodyData.guildId = selectedGuild;
    }
    const targetUrl = selectedGuild 
      ? (endpoint.includes('?') ? `${endpoint}&guildId=${selectedGuild}` : `${endpoint}?guildId=${selectedGuild}`) 
      : endpoint;

    fetch(targetUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(bodyData)
    })
      .then(res => res.json())
      .then(resData => {
        if (resData.success) {
          showToast('Configuration enregistrée avec succès !');
        } else {
          showToast('Erreur: ' + (resData.error || 'inconnue'), true);
        }
      })
      .catch(err => showToast('Erreur serveur: ' + err.message, true));
  }

  // --- SHOP MANAGER ---

  // Gestion de l'affichage de la durée du rôle temporaire
  const roleTypeSelect = document.getElementById('shop_item_role_type');
  const durationRow = document.getElementById('shop_item_duration_row');
  if (roleTypeSelect && durationRow) {
    roleTypeSelect.addEventListener('change', () => {
      durationRow.style.display = roleTypeSelect.value === 'temporary' ? 'flex' : 'none';
    });
  }

  formAddShopItem.addEventListener('submit', (e) => {
    e.preventDefault();

    let roleDurationMs = 0;
    const roleType = document.getElementById('shop_item_role_type').value;
    if (roleType === 'temporary') {
      const val = parseInt(document.getElementById('shop_item_duration_val').value) || 0;
      const unit = document.getElementById('shop_item_duration_unit').value;
      if (val > 0) {
        if (unit === 'days') roleDurationMs = val * 24 * 60 * 60 * 1000;
        else if (unit === 'hours') roleDurationMs = val * 60 * 60 * 1000;
        else if (unit === 'minutes') roleDurationMs = val * 60 * 1000;
      }
    }

    const data = {
      item_name: document.getElementById('shop_item_name').value,
      price: parseInt(document.getElementById('shop_item_price').value),
      description: document.getElementById('shop_item_desc').value,
      role_id: document.getElementById('shop_item_role').value || null,
      role_duration_ms: roleDurationMs,
      reward_xp: parseInt(document.getElementById('shop_item_xp').value) || 0,
      reward_karma: parseInt(document.getElementById('shop_item_karma').value) || 0
    };

    fetch('/api/config/shop/add', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    })
      .then(res => res.json())
      .then(resData => {
        if (resData.success) {
          formAddShopItem.reset();
          if (durationRow) durationRow.style.display = 'none';
          // Reload configuration to refresh lists
          loadGuildConfiguration();
          showToast('Objet ajouté à la boutique !');
        } else {
          showToast('Erreur: ' + resData.error, true);
        }
      })
      .catch(err => showToast(err.message, true));
  });

  function renderShopItems(items) {
    if (items.length === 0) {
      shopItemsList.innerHTML = '<tr><td colspan="5" class="text-center">Aucun objet en vente pour le moment.</td></tr>';
      return;
    }

    shopItemsList.innerHTML = '';
    items.forEach(item => {
      const tr = document.createElement('tr');
      
      let roleDetails = 'Aucun';
      if (item.role_id) {
        const foundName = rolesList.find(r => r.id === item.role_id)?.name || `<@&${item.role_id}>`;
        if (item.role_duration_ms > 0) {
          const durationMins = Math.round(item.role_duration_ms / 60000);
          let durationStr = `${durationMins}m`;
          if (durationMins >= 1440) {
            durationStr = `${Math.round(durationMins / 1440)}j`;
          } else if (durationMins >= 60) {
            durationStr = `${Math.round(durationMins / 60)}h`;
          }
          roleDetails = `<span class="role-badge">${foundName}</span> <span style="font-size: 0.8rem; color: #f1c40f; font-weight: bold; margin-left: 5px;">⏱️ ${durationStr}</span>`;
        } else {
          roleDetails = `<span class="role-badge">${foundName}</span> <span style="font-size: 0.8rem; color: #2ecc71; font-weight: bold; margin-left: 5px;">♾️ Perm</span>`;
        }
      }

      let bonuses = [];
      if (item.reward_xp > 0) bonuses.push(`⭐ +${item.reward_xp} XP`);
      if (item.reward_karma > 0) bonuses.push(`✨ +${item.reward_karma} Karma`);
      const bonusText = bonuses.length > 0 ? `<div style="font-size: 0.8rem; color: #2ecc71; font-weight: bold; margin-top: 4px; display: flex; gap: 8px;">${bonuses.join(' | ')}</div>` : '';

      const isSuite = item.item_name.toLowerCase().startsWith('suite privée');

      const priceHTML = `
        <div style="display: flex; align-items: center; gap: 5px;">
          <span>💰</span>
          <input type="number" class="inner-input shop-price-input" data-name="${item.item_name}" value="${item.price}" style="width: 90px; text-align: right; padding: 4px;">
          <button class="btn btn-primary btn-save-price" data-name="${item.item_name}" style="padding: 5px 8px; font-size: 0.8rem;" title="Enregistrer le prix"><i class="fa-solid fa-floppy-disk"></i></button>
        </div>
      `;

      const actionHTML = isSuite
        ? `<span class="badge-lock" style="color: var(--text-muted); font-size: 0.9rem; font-weight: 600;"><i class="fa-solid fa-lock"></i> Permanent</span>`
        : `<button class="btn btn-danger btn-delete-shop" data-name="${item.item_name}"><i class="fa-solid fa-trash-can"></i> Supprimer</button>`;

      tr.innerHTML = `
        <td><strong>${item.item_name}</strong>${bonusText}</td>
        <td>${priceHTML}</td>
        <td>${item.description || '—'}</td>
        <td>${roleDetails}</td>
        <td style="text-align: center; vertical-align: middle;">${actionHTML}</td>
      `;

      // Event listener pour sauvegarder le prix
      tr.querySelector('.btn-save-price').addEventListener('click', () => {
        const input = tr.querySelector('.shop-price-input');
        const newPrice = parseInt(input.value);
        updateShopItemPrice(item.item_name, newPrice, item.rowid);
      });

      // Event listener pour supprimer
      if (!isSuite) {
        tr.querySelector('.btn-delete-shop').addEventListener('click', () => {
          deleteShopItem(item.item_name, item.rowid);
        });
      }

      shopItemsList.appendChild(tr);
    });
  }

  function updateShopItemPrice(item_name, price, rowid = null) {
    if (isNaN(price) || price < 0) {
      showToast('Veuillez entrer un prix valide.', true);
      return;
    }

    fetch('/api/config/shop/update-price', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ item_name, price, rowid })
    })
      .then(res => res.json())
      .then(resData => {
        if (resData.success) {
          loadGuildConfiguration();
          showToast('Prix de l\'article mis à jour avec succès !');
        } else {
          showToast('Erreur: ' + resData.error, true);
        }
      })
      .catch(err => showToast(err.message, true));
  }

  function deleteShopItem(item_name, rowid = null) {
    if (!confirm(`Voulez-vous vraiment supprimer "${item_name}" de la boutique ?`)) return;

    fetch('/api/config/shop/delete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ item_name, rowid })
    })
      .then(res => res.json())
      .then(resData => {
        if (resData.success) {
          loadGuildConfiguration();
          showToast('Objet supprimé de la boutique !');
        } else {
          showToast('Erreur: ' + (resData.error || 'Impossible de supprimer'), true);
        }
      })
      .catch(console.error);
  }

  // --- LEVEL REWARDS MANAGER ---

  formAddLevelReward.addEventListener('submit', (e) => {
    e.preventDefault();
    const data = {
      level: parseInt(document.getElementById('reward_level').value),
      role_id: document.getElementById('reward_role').value
    };

    fetch('/api/config/level-rewards/add', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    })
      .then(res => res.json())
      .then(resData => {
        if (resData.success) {
          formAddLevelReward.reset();
          loadGuildConfiguration();
          showToast('Récompense de niveau ajoutée !');
        } else {
          showToast('Erreur: ' + resData.error, true);
        }
      })
      .catch(err => showToast(err.message, true));
  });

  function renderLevelRewards(rewards) {
    if (rewards.length === 0) {
      levelRewardsList.innerHTML = '<tr><td colspan="3" class="text-center">Aucun rôle de récompense configuré.</td></tr>';
      return;
    }

    levelRewardsList.innerHTML = '';
    rewards.forEach(rew => {
      const tr = document.createElement('tr');
      const roleName = rolesList.find(r => r.id === rew.role_id)?.name || `<@&${rew.role_id}>`;

      tr.innerHTML = `
        <td><strong>Niveau ${rew.level}</strong></td>
        <td><span class="role-badge">${roleName}</span></td>
        <td><button class="btn btn-danger btn-delete-reward" data-level="${rew.level}"><i class="fa-solid fa-trash-can"></i> Supprimer</button></td>
      `;

      tr.querySelector('.btn-delete-reward').addEventListener('click', () => {
        deleteLevelReward(rew.level);
      });

      levelRewardsList.appendChild(tr);
    });
  }

  function deleteLevelReward(level) {
    if (!confirm(`Voulez-vous vraiment supprimer la récompense du niveau ${level} ?`)) return;

    fetch('/api/config/level-rewards/delete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ level })
    })
      .then(res => res.json())
      .then(resData => {
        if (resData.success) {
          loadGuildConfiguration();
          showToast('Récompense supprimée !');
        }
      })
      .catch(console.error);
  }

  // --- TOAST ---
  window.showToast = showToast; // utilisé aussi par les onglets écrits dans leur propre fichier
  function showToast(message, isError = false) {
    let tEl = document.getElementById('toast');
    if (!tEl) {
      tEl = document.createElement('div');
      tEl.id = 'toast';
      tEl.className = 'toast glass';
      document.body.appendChild(tEl);
    }
    tEl.textContent = message;
    if (isError) {
      tEl.style.borderColor = '#e74c3c';
      tEl.style.color = '#e74c3c';
      tEl.style.boxShadow = '0 4px 20px rgba(231, 76, 60, 0.4)';
    } else {
      tEl.style.borderColor = '#2ecc71';
      tEl.style.color = '#2ecc71';
      tEl.style.boxShadow = '0 4px 20px rgba(46, 204, 113, 0.4)';
    }
    tEl.classList.add('show');
    setTimeout(() => {
      tEl.classList.remove('show');
    }, 3500);
  }
  window.showToast = showToast;

  // --- ACTION GIFS MANAGER ---

  // Groupe « Échecs » : une entrée commune, puis une par action (les listes des phrases copient celle-ci)
  ['select-action-view', 'gif_action_name'].forEach(id => {
    const list = document.getElementById(id);
    if (!list) return;
    const group = document.createElement('optgroup');
    group.label = '💥 Échecs des actions';
    group.append(new Option('Échec : toutes les actions', 'echec'));
    list.querySelectorAll('optgroup').forEach(g => {
      if (!/Économiques/i.test(g.label)) g.querySelectorAll('option').forEach(o => group.append(new Option(`Échec : ${o.textContent}`, `echec-${o.value}`)));
    });
    list.append(group);
  });

  function fetchAndRenderGifs() {
    const selectedAction = document.getElementById('select-action-view').value;
    const container = document.getElementById('gifs-grid-container');
    container.innerHTML = '<p class="text-center" style="grid-column: 1/-1;">Chargement des GIFs...</p>';
    
    fetch('/api/config/action-gifs')
      .then(res => res.json())
      .then(gifs => {
        const actionGifs = gifs.filter(g => g.action_name === selectedAction);
        container.innerHTML = '';
        if (actionGifs.length === 0) {
          container.innerHTML = '<p class="text-center" style="grid-column: 1/-1; color: #8e9297;">Aucun GIF configuré pour cette action.</p>';
          return;
        }
        
        actionGifs.forEach(gif => {
          const card = document.createElement('div');
          card.className = 'gif-card';
          
          const img = document.createElement('img');
          img.src = gif.gif_url;
          img.alt = gif.action_name;
          card.appendChild(img);
          
          const overlay = document.createElement('div');
          overlay.className = 'gif-card-overlay';
          
          const delBtn = document.createElement('button');
          delBtn.className = 'btn-delete-gif';
          delBtn.innerHTML = '<i class="fa-solid fa-trash"></i> Supprimer';
          delBtn.addEventListener('click', () => {
            if (confirm('Voulez-vous supprimer ce GIF ?')) {
              fetch('/api/config/action-gifs/delete', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ id: gif.id })
              })
              .then(res => res.json())
              .then(resData => {
                if (resData.success) {
                  showToast('GIF supprimé !');
                  fetchAndRenderGifs();
                } else {
                  alert('Erreur lors de la suppression.');
                }
              });
            }
          });
          
          overlay.appendChild(delBtn);

          // Déplacer vers une autre action (GIF mal rangé)
          const moveSel = document.createElement('select');
          moveSel.className = 'gif-move-select';
          moveSel.title = 'Déplacer ce GIF vers une autre action';
          moveSel.innerHTML = '<option value="">↪ Déplacer vers…</option>' +
            Array.from(document.querySelectorAll('#select-action-view option'))
              .filter(o => o.value !== gif.action_name)
              .map(o => `<option value="${o.value}">${o.textContent}</option>`).join('');
          moveSel.addEventListener('click', e => e.stopPropagation());
          moveSel.addEventListener('change', () => {
            if (!moveSel.value) return;
            fetch('/api/config/action-gifs/move', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ id: gif.id, action_name: moveSel.value })
            }).then(r => r.json()).then(d => {
              if (d.success) { showToast('GIF déplacé !'); fetchAndRenderGifs(); }
              else alert('Déplacement impossible.');
            });
          });
          overlay.appendChild(moveSel);
          card.appendChild(overlay);
          container.appendChild(card);
        });
      })
      .catch(err => {
        console.error(err);
        container.innerHTML = '<p class="text-center" style="grid-column: 1/-1; color: var(--danger-color);">Erreur de chargement des GIFs.</p>';
      });
  }

  document.getElementById('select-action-view').addEventListener('change', fetchAndRenderGifs);

  // --- NETTOYAGE D'UN MEMBRE : salons ciblés par /nettoyer-membre ---
  (() => {
    const list = document.getElementById('cleanup-channel-list');
    if (!list) return;
    const filter = document.getElementById('cleanup-channel-filter');
    const count = document.getElementById('cleanup-count');
    let channels = [];
    let selected = new Set();
    const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const updateCount = () => { count.textContent = `${selected.size} salon(s) sélectionné(s)`; };
    const render = () => {
      const q = (filter.value || '').toLowerCase();
      // Salons textuels, annonces, forums et vocaux (les vocaux ont aussi un fil de discussion)
      const usable = channels.filter(c => [0, 2, 5, 13, 15].includes(c.type) && c.name.toLowerCase().includes(q));
      list.innerHTML = usable.map(c => {
        const icon = c.type === 15 ? '💬' : (c.type === 2 || c.type === 13) ? '🔊' : '#';
        return `<label style="display:flex;gap:6px;align-items:center;padding:6px 8px;border-radius:6px;background:rgba(255,255,255,.04);cursor:pointer">
          <input type="checkbox" value="${c.id}" ${selected.has(c.id) ? 'checked' : ''}> <span>${icon} ${esc(c.name)}</span></label>`;
      }).join('') || '<span class="text-muted">Aucun salon.</span>';
      updateCount();
    };
    list.addEventListener('change', e => {
      if (e.target.type !== 'checkbox') return;
      e.target.checked ? selected.add(e.target.value) : selected.delete(e.target.value);
      updateCount();
    });
    filter.addEventListener('input', render);
    document.getElementById('btn-cleanup-all').addEventListener('click', () => {
      list.querySelectorAll('input[type=checkbox]').forEach(cb => { cb.checked = true; selected.add(cb.value); });
      updateCount();
    });
    document.getElementById('btn-cleanup-none').addEventListener('click', () => {
      list.querySelectorAll('input[type=checkbox]').forEach(cb => { cb.checked = false; selected.delete(cb.value); });
      updateCount();
    });
    document.getElementById('btn-cleanup-save').addEventListener('click', () => {
      fetch('/api/config/member-cleanup', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ channel_ids: [...selected] })
      }).then(r => r.json()).then(d => {
        if (d.success) showToast(`✅ ${d.channel_ids.length} salon(s) enregistré(s) pour /nettoyer-membre`);
        else showToast(`❌ Erreur : ${d.error}`, true);
      }).catch(err => showToast(`❌ Erreur réseau : ${err.message}`, true));
    });
    document.addEventListener('dashboard:channels-ready', e => {
      channels = (e.detail || []).slice().sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
      fetch('/api/config/member-cleanup').then(r => r.ok ? r.json() : { channel_ids: [] }).then(d => {
        selected = new Set(d.channel_ids || []);
        render();
      }).catch(render);
    });
  })();

  // --- PHRASES PERSONNALISÉES PAR ACTION ---
  (() => {
    const sel = document.getElementById('phrase_action_name');
    const tTarget = document.getElementById('phrase_target');
    const tSelf = document.getElementById('phrase_self');
    const count = document.getElementById('phrase-count');
    if (!sel || !tTarget || !tSelf) return;
    let saved = {};
    const source = document.querySelector('#select-action-view optgroup[label*="NSFW"]')?.parentElement || document.getElementById('select-action-view');
    // Seulement les vraies actions entre membres (pas travailler, daily…)
    sel.innerHTML = Array.from(source.querySelectorAll('optgroup'))
      .filter(g => !/Économiques/i.test(g.label))
      .map(g => `<optgroup label="${g.label}">${g.innerHTML}</optgroup>`).join('');
    const lines = v => String(v || '').split(/\r?\n|\|\|/).map(l => l.trim()).filter(Boolean);
    const show = () => {
      const row = saved[sel.value] || {};
      tTarget.value = lines(row.target_message).join('\n');
      tSelf.value = lines(row.self_message).join('\n');
      const n = lines(row.target_message).length + lines(row.self_message).length;
      count.textContent = n ? `${n} phrase(s) perso utilisée(s) pour cette action` : 'Phrases automatiques pour cette action';
    };
    const load = () => fetch('/api/config/action-phrases').then(r => r.ok ? r.json() : []).then(rows => {
      saved = {}; (rows || []).forEach(r => { saved[r.action_name] = r; }); show();
    }).catch(() => {});
    const save = (target, self) => fetch('/api/config/action-phrases', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action_name: sel.value, target_message: target, self_message: self })
    }).then(r => r.json()).then(d => { if (d.success) { showToast('Phrases enregistrées !'); load(); } else alert(d.error || 'Erreur'); });
    sel.addEventListener('change', show);
    document.getElementById('btn-phrase-save').addEventListener('click', () => save(tTarget.value, tSelf.value));
    document.getElementById('btn-phrase-clear').addEventListener('click', () => {
      if (confirm('Effacer les phrases perso de cette action ?')) save('', '');
    });
    document.addEventListener('dashboard:guilds-ready', load);
    document.querySelector('[data-tab="tab-gifs"]')?.addEventListener('click', load);
    load();
  })();

  const formAddGif = document.getElementById('form-add-gif');
  formAddGif.addEventListener('submit', (e) => {
    e.preventDefault();
    const action_name = document.getElementById('gif_action_name').value;
    const gif_url = document.getElementById('gif_url').value;
    
    fetch('/api/config/action-gifs/add', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action_name, gif_url })
    })
    .then(res => res.json())
    .then(resData => {
      if (resData.success) {
        showToast('GIF ajouté avec succès !');
        document.getElementById('gif_url').value = '';
        document.getElementById('select-action-view').value = action_name;
        fetchAndRenderGifs();
      } else {
        alert('Erreur lors de l\'ajout du GIF : ' + (resData.error || 'Erreur inconnue'));
      }
    })
    .catch(err => {
      console.error(err);
      alert('Erreur lors de l\'ajout du GIF : ' + err.message);
    });
  });

  // --- INTERACTION CLIC AVATAR ET TELEVERSEMENT DE FICHIERS ---

  // Cliquer sur l'avatar du bot pour modifier l'image
  document.getElementById('discord-avatar-click-container').addEventListener('click', () => {
    const wrapper = document.getElementById('bot-avatar-wrapper');
    if (wrapper.style.display === 'none') {
      wrapper.style.display = 'inline-flex';
      document.getElementById('bot-avatar-url-input').focus();
    } else {
      wrapper.style.display = 'none';
    }
  });

  // Gestionnaire de téléversement pour les inputs génériques (.file-upload-input)
  document.querySelectorAll('.file-upload-input').forEach(input => {
    input.addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (!file) return;
      
      const targetId = e.target.getAttribute('data-target');
      const targetInput = document.getElementById(targetId);
      
      const formData = new FormData();
      formData.append('file', file);
      
      showToast('Téléversement en cours...');
      fetch('/api/upload', {
        method: 'POST',
        body: formData
      })
      .then(res => res.json())
      .then(resData => {
        if (resData.success) {
          showToast('Fichier téléversé avec succès !');
          targetInput.value = resData.url;
          // Déclencher l'événement 'input' pour rafraîchir l'embed Discord interactif
          targetInput.dispatchEvent(new Event('input'));
        } else {
          showToast('Erreur: ' + resData.error, true);
        }
      })
      .catch(err => showToast('Erreur de téléversement: ' + err.message, true));
    });
  });

  // Téléversement d'avatar du bot
  document.getElementById('bot-avatar-file-input').addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;
    
    const formData = new FormData();
    formData.append('file', file);
    
    showToast('Téléversement de l\'avatar...');
    fetch('/api/upload', {
      method: 'POST',
      body: formData
    })
    .then(res => res.json())
    .then(resData => {
      if (resData.success) {
        const avatar_url = resData.url;
        showToast('Mise à jour de l\'avatar du bot...');
        fetch('/api/bot/avatar', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ avatar_url })
        })
        .then(res => res.json())
        .then(avatarData => {
          if (avatarData.success) {
            showToast('Image d\'avatar de l\'embed mise à jour avec succès !');
            document.getElementById('bot-avatar-url-input').value = '';
            document.getElementById('bot-avatar-wrapper').style.display = 'none';
            fetchBotInfo(avatarData.avatarURL);
          } else {
            showToast('Erreur avatar: ' + avatarData.error, true);
          }
        });
      } else {
        showToast('Erreur de téléversement: ' + resData.error, true);
      }
    })
    .catch(err => showToast('Erreur: ' + err.message, true));
  });

  // Téléversement de GIF pour les actions
  document.getElementById('gif-file-input').addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;
    
    const formData = new FormData();
    formData.append('file', file);
    
    showToast('Téléversement du GIF...');
    fetch('/api/upload', {
      method: 'POST',
      body: formData
    })
    .then(res => res.json())
    .then(resData => {
      if (resData.success) {
        showToast('GIF téléversé avec succès !');
        document.getElementById('gif_url').value = resData.url;
      } else {
        showToast('Erreur: ' + resData.error, true);
      }
    })
    .catch(err => showToast('Erreur: ' + err.message, true));
  });

  // --- LOGIQUE INTERACTIVE D'AUTO-RÔLES ---

  let autoroleButtonsList = []; // Stocke { role_id, label, emoji, style }

  document.getElementById('form-add-autorole-join').addEventListener('submit', (e) => {
    e.preventDefault();
    const role_id = document.getElementById('autorole-join-select').value;
    if (!role_id) return;
    fetch('/api/config/autoroles-on-join/add', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role_id })
    })
    .then(res => res.json())
    .then(data => {
      if (data.success) {
        showToast('Rôle de join ajouté !');
        loadGuildConfiguration();
      } else {
        showToast('Erreur: ' + data.error, true);
      }
    })
    .catch(err => showToast(err.message, true));
  });

  document.getElementById('form-add-autorole-role').addEventListener('submit', (e) => {
    e.preventDefault();
    const trigger_role_id = document.getElementById('autorole-trigger-select').value;
    const target_role_id = document.getElementById('autorole-target-select').value;
    if (!trigger_role_id || !target_role_id) return;
    fetch('/api/config/autoroles-on-role/add', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ trigger_role_id, target_role_id })
    })
    .then(res => res.json())
    .then(data => {
      if (data.success) {
        showToast('Liaison de rôle créée !');
        loadGuildConfiguration();
      } else {
        showToast('Erreur: ' + data.error, true);
      }
    })
    .catch(err => showToast(err.message, true));
  });

  const btnSyncAutoroleRole = document.getElementById('btn-sync-autorole-role');
  if (btnSyncAutoroleRole) {
    btnSyncAutoroleRole.addEventListener('click', () => {
      if (!confirm('Voulez-vous vraiment lancer la synchronisation rétroactive des auto-rôles pour tous les membres du serveur ? Cette opération peut prendre quelques secondes.')) return;
      
      btnSyncAutoroleRole.disabled = true;
      btnSyncAutoroleRole.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Synchronisation en cours...';

      fetch('/api/config/autoroles-on-role/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' }
      })
      .then(res => res.json())
      .then(data => {
        btnSyncAutoroleRole.disabled = false;
        btnSyncAutoroleRole.innerHTML = '<i class="fa-solid fa-arrows-rotate"></i> Synchroniser rétroactivement tous les membres';
        
        if (data.success) {
          showToast(`Liaisons synchronisées ! Rôles attribués: ${data.syncCount}, Échecs: ${data.errorCount}`);
          loadGuildConfiguration();
        } else {
          showToast('Erreur: ' + data.error, true);
        }
      })
      .catch(err => {
        btnSyncAutoroleRole.disabled = false;
        btnSyncAutoroleRole.innerHTML = '<i class="fa-solid fa-arrows-rotate"></i> Synchroniser rétroactivement tous les membres';
        showToast(err.message, true);
      });
    });
  }

  let autoroleSelectorsList = [];

  function buildRolesSelectHTML(selectedRoleId = '') {
    const selectedIds = String(selectedRoleId || '').split(',').map(s => s.trim()).filter(Boolean);
    let html = '<option value="">-- Choisir un ou plusieurs rôles (jusqu\'à 20) --</option>';
    if (typeof rolesList !== 'undefined' && Array.isArray(rolesList) && rolesList.length > 0) {
      rolesList.forEach(r => {
        const isSel = selectedIds.includes(String(r.id)) ? 'selected' : '';
        html += `<option value="${r.id}" ${isSel}>${r.name}</option>`;
      });
    }
    selectedIds.forEach(id => {
      if (id && (typeof rolesList === 'undefined' || !rolesList || !rolesList.find(r => String(r.id) === String(id)))) {
        const fallbackName = typeof getRoleName === 'function' ? getRoleName(id) : id;
        html += `<option value="${id}" selected>${fallbackName}</option>`;
      }
    });
    return html;
  }

  function openRolePickerPopover(roleSelectEl, triggerEl) {
    if (!roleSelectEl || !triggerEl) return;
    let existing = document.getElementById('role-picker-popover');
    if (existing) existing.remove();

    const rect = triggerEl.getBoundingClientRect();
    const popover = document.createElement('div');
    popover.id = 'role-picker-popover';
    popover.style.cssText = `
      position: fixed;
      top: ${Math.min(window.innerHeight - 340, rect.bottom + 6)}px;
      left: ${Math.max(10, Math.min(window.innerWidth - 330, rect.left))}px;
      width: 320px;
      background: #1e1f22;
      border: 1px solid #383a40;
      border-radius: 12px;
      box-shadow: 0 12px 32px rgba(0,0,0,0.85);
      z-index: 9999999;
      padding: 12px;
      display: flex;
      flex-direction: column;
      gap: 10px;
    `;

    const header = document.createElement('div');
    header.style.cssText = 'font-weight: 700; font-size: 0.82rem; color: #b5bac1; text-transform: uppercase; display: flex; justify-content: space-between; align-items: center;';
    header.innerHTML = '<span>🔍 Recherche & Sélection de Rôles</span> <span style="cursor: pointer; color: #8e9297; font-size: 1.1rem;" id="close-role-popover">✕</span>';
    popover.appendChild(header);

    const searchRow = document.createElement('div');
    searchRow.style.cssText = 'display: flex; gap: 6px; align-items: center;';

    const searchInput = document.createElement('input');
    searchInput.type = 'text';
    searchInput.placeholder = '🔎 Chercher un rôle...';
    searchInput.style.cssText = 'flex: 1; background: #2b2d31; border: 1px solid #383a40; border-radius: 6px; padding: 6px 10px; font-size: 0.82rem; color: #fff; outline: none;';

    const btnClearAll = document.createElement('button');
    btnClearAll.type = 'button';
    btnClearAll.textContent = '❌ Vider';
    btnClearAll.title = 'Décocher tous les rôles';
    btnClearAll.style.cssText = 'background: #da373c; color: #fff; border: none; border-radius: 6px; padding: 6px 10px; font-size: 0.78rem; font-weight: 700; cursor: pointer; flex-shrink: 0;';
    btnClearAll.addEventListener('click', () => {
      Array.from(roleSelectEl.options).forEach(o => o.selected = false);
      roleSelectEl.dispatchEvent(new Event('change'));
      renderRoleList();
    });

    searchRow.appendChild(searchInput);
    searchRow.appendChild(btnClearAll);
    popover.appendChild(searchRow);

    const roleListDiv = document.createElement('div');
    roleListDiv.style.cssText = 'display: flex; flex-direction: column; gap: 4px; max-height: 220px; overflow-y: auto; padding-right: 4px;';

    const renderRoleList = (query = '') => {
      roleListDiv.innerHTML = '';
      const roles = (typeof rolesList !== 'undefined' && Array.isArray(rolesList)) ? rolesList.filter(r => r.name !== '@everyone') : [];
      const filtered = roles.filter(r => !query || r.name.toLowerCase().includes(query.toLowerCase()));

      if (filtered.length === 0) {
        roleListDiv.innerHTML = '<div style="color: #8e9297; font-size: 0.8rem; text-align: center; padding: 12px 0;">Aucun rôle trouvé</div>';
        return;
      }

      filtered.forEach(r => {
        const isSelected = Array.from(roleSelectEl.selectedOptions).some(o => String(o.value) === String(r.id));
        let color = '#5865F2';
        if (r.color && r.color !== 0) {
          color = `#${r.color.toString(16).padStart(6, '0')}`;
        }

        const item = document.createElement('div');
        item.style.cssText = `
          display: flex; align-items: center; gap: 8px; padding: 6px 10px; border-radius: 6px; cursor: pointer;
          background: ${isSelected ? 'rgba(88,101,242,0.2)' : '#2b2d31'};
          border: 1px solid ${isSelected ? '#5865F2' : '#383a40'};
          transition: background 0.15s;
        `;

        item.innerHTML = `
          <span style="width: 10px; height: 10px; border-radius: 50%; background: ${color}; flex-shrink: 0;"></span>
          <span style="flex: 1; font-size: 0.85rem; color: #fff; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${r.name}</span>
          <input type="checkbox" ${isSelected ? 'checked' : ''} style="cursor: pointer; accent-color: #5865F2;">
        `;

        item.addEventListener('click', () => {
          let opt = Array.from(roleSelectEl.options).find(o => String(o.value) === String(r.id));
          if (!opt) {
            opt = document.createElement('option');
            opt.value = r.id;
            opt.textContent = r.name;
            roleSelectEl.appendChild(opt);
          }
          opt.selected = !opt.selected;
          roleSelectEl.dispatchEvent(new Event('change'));
          renderRoleList(searchInput.value.trim());
        });

        roleListDiv.appendChild(item);
      });
    };

    renderRoleList();
    searchInput.addEventListener('input', (e) => renderRoleList(e.target.value.trim()));

    popover.appendChild(roleListDiv);

    const footer = document.createElement('div');
    footer.style.cssText = 'display: flex; justify-content: flex-end; margin-top: 4px;';
    const btnVal = document.createElement('button');
    btnVal.type = 'button';
    btnVal.textContent = '✓ Valider';
    btnVal.style.cssText = 'background: #23a55a; color: #fff; border: none; border-radius: 6px; padding: 6px 16px; font-size: 0.82rem; font-weight: 700; cursor: pointer;';
    btnVal.addEventListener('click', () => popover.remove());
    footer.appendChild(btnVal);
    popover.appendChild(footer);

    document.body.appendChild(popover);
    popover.querySelector('#close-role-popover').addEventListener('click', () => popover.remove());

    const closeOnClickOutside = (e) => {
      if (!popover.contains(e.target) && !triggerEl.contains(e.target)) {
        popover.remove();
        document.removeEventListener('click', closeOnClickOutside);
      }
    };
    setTimeout(() => document.addEventListener('click', closeOnClickOutside), 10);
  }

  function updateRoleSelectTags(selectEl, tagsContainerEl) {
    if (!selectEl || !tagsContainerEl) return;
    tagsContainerEl.innerHTML = '';
    const selectedOptions = Array.from(selectEl.selectedOptions).filter(o => o.value);
    
    if (selectedOptions.length === 0) {
      tagsContainerEl.innerHTML = '<span style="font-size: 0.72rem; color: #8e9297; font-style: italic;">Aucun rôle sélectionné</span>';
      return;
    }

    selectedOptions.forEach(opt => {
      const roleId = opt.value;
      const roleObj = (typeof rolesList !== 'undefined' && Array.isArray(rolesList)) ? rolesList.find(r => String(r.id) === String(roleId)) : null;
      let color = '#5865F2';
      if (roleObj && roleObj.color && roleObj.color !== 0) {
        color = `#${roleObj.color.toString(16).padStart(6, '0')}`;
      }

      const tag = document.createElement('span');
      tag.style.cssText = `display: inline-flex; align-items: center; gap: 4px; background: ${color}25; border: 1px solid ${color}; color: #fff; font-size: 0.75rem; padding: 2px 8px; border-radius: 12px; font-weight: 600;`;
      tag.innerHTML = `
        <span style="width: 6px; height: 6px; border-radius: 50%; background: ${color}; display: inline-block;"></span>
        ${opt.text}
        <i class="fa-solid fa-xmark btn-remove-role-tag" style="cursor: pointer; opacity: 0.8; margin-left: 4px; color: #ff5555;" title="Retirer ce rôle"></i>
      `;

      const btnRemove = tag.querySelector('.btn-remove-role-tag');
      if (btnRemove) {
        btnRemove.addEventListener('click', (e) => {
          e.stopPropagation();
          opt.selected = false;
          selectEl.dispatchEvent(new Event('change'));
        });
      }

      tagsContainerEl.appendChild(tag);
    });
  }

  function renderSelectorsListUI() {
    const container = document.getElementById('selectors-list-container');
    if (!container) return;
    container.innerHTML = '';

    if (!autoroleSelectorsList || autoroleSelectorsList.length === 0) {
      container.innerHTML = `
        <div style="background: rgba(0,0,0,0.2); border: 1px dashed rgba(255,255,255,0.15); padding: 16px; border-radius: 8px; text-align: center; color: #8e9297; font-size: 0.88rem;">
          Aucun sélecteur configuré. Cliquez sur <strong>"Ajouter un sélecteur"</strong> ci-dessous pour en créer un (ex: Genre, Pronom...).
        </div>
      `;
      return;
    }

    autoroleSelectorsList.forEach((sel, index) => {
      const card = document.createElement('div');
      card.className = 'selector-item-card';
      card.style.cssText = 'display: flex; gap: 8px; align-items: center; margin-bottom: 10px; width: 100%; border-left: 4px solid #d96b52; border-radius: 8px; background: #2b2d31; padding: 4px; box-shadow: 0 2px 8px rgba(0,0,0,0.3);';

      let optionsListHtml = '';
      if (sel.options && sel.options.length > 0) {
        optionsListHtml = sel.options.map(opt => {
          const roleIds = String(opt.role_id || '').split(',').map(s => s.trim()).filter(Boolean);
          const tags = roleIds.map(rId => {
            const roleObj = (typeof rolesList !== 'undefined' && Array.isArray(rolesList)) ? rolesList.find(r => String(r.id) === String(rId)) : null;
            const name = roleObj ? roleObj.name : rId;
            let color = '#5865F2';
            if (roleObj && roleObj.color && roleObj.color !== 0) {
              color = `#${roleObj.color.toString(16).padStart(6, '0')}`;
            }
            return `<span style="display: inline-flex; align-items: center; gap: 4px; background: ${color}25; border: 1px solid ${color}; color: #fff; padding: 1px 6px; border-radius: 10px; font-size: 0.72rem; font-weight: 600;"><span style="width: 5px; height: 5px; border-radius: 50%; background: ${color}; display: inline-block;"></span>${name}</span>`;
          }).join(' ');
          return `
            <div style="display: flex; align-items: center; gap: 6px; background: rgba(0,0,0,0.25); padding: 4px 8px; border-radius: 6px; margin-top: 4px; flex-wrap: wrap;">
              <span style="font-size: 0.8rem; color: #fff; font-weight: 600;">${opt.emoji || '👨'} ${opt.label || 'Option'}</span>
              <div style="display: flex; flex-wrap: wrap; gap: 4px; align-items: center; margin-left: 4px;">${tags || '<span style="font-size: 0.7rem; color: #8e9297;">Aucun rôle</span>'}</div>
            </div>
          `;
        }).join('');
      }

      card.innerHTML = `
        <!-- Boîte de poignée de glisser (gauche) -->
        <div style="background: #1e1f22; border: 1px solid #383a40; border-radius: 6px; padding: 10px 12px; color: #8e9297; cursor: grab; display: flex; align-items: center; justify-content: center; min-height: 50px;">
          <i class="fa-solid fa-grip-vertical" style="font-size: 1rem;"></i>
        </div>
        
        <!-- Carte principale (milieu) -->
        <div style="background: #1e1f22; border: 1px solid #383a40; border-radius: 6px; padding: 8px 12px; flex: 1; display: flex; flex-direction: column; gap: 6px;">
          <div style="display: flex; justify-content: space-between; align-items: center;">
            <div style="display: flex; align-items: center; gap: 10px;">
              <span style="background: rgba(217,107,82,0.2); color: #d96b52; border: 1px solid rgba(217,107,82,0.4); border-radius: 4px; padding: 2px 8px; font-size: 0.75rem; font-weight: 700;">#${index + 1}</span>
              <span style="font-weight: 700; font-size: 0.92rem; color: #ffffff;">${sel.placeholder || 'Sélecteur ' + (index + 1)}</span>
              <span style="color: #8e9297; font-size: 0.78rem;">(${sel.options ? sel.options.length : 0} options)</span>
              <span style="background: rgba(88,101,242,0.15); border: 1px solid rgba(88,101,242,0.4); color: #8ea0f5; border-radius: 4px; padding: 1px 7px; font-size: 0.72rem; font-weight: 700; margin-left: 4px;">${
                sel.mode === 'add' ? '➕ Ajout' : sel.mode === 'remove' ? '➖ Retrait' : sel.mode === 'unique' ? '☝️ Unique' : sel.mode === 'verify' ? '✅ Définitif' : '🔄 Normal'
              }</span>
            </div>

            <button type="button" class="btn btn-edit-selector" style="background: #2b2d31; border: 1px solid #d96b52; color: #ffffff; padding: 5px 14px; border-radius: 6px; font-weight: 700; font-size: 0.82rem; cursor: pointer; white-space: nowrap; transition: background 0.2s;">
              ✏️ Modifier
            </button>
          </div>
          ${optionsListHtml ? `<div style="display: flex; flex-direction: column; gap: 2px;">${optionsListHtml}</div>` : ''}
        </div>

        <!-- Boîte de suppression (droite) -->
        <div class="btn-delete-selector" style="background: #1e1f22; border: 1px solid #383a40; border-radius: 6px; padding: 10px 14px; color: #ed4245; cursor: pointer; display: flex; align-items: center; justify-content: center; min-height: 50px;" title="Supprimer ce sélecteur">
          <i class="fa-regular fa-trash-can" style="font-size: 1rem;"></i>
        </div>
      `;

      card.querySelector('.btn-edit-selector').addEventListener('click', () => {
        openSelectorModal(index);
      });
      card.querySelector('.btn-delete-selector').addEventListener('click', () => {
        if (confirm(`Voulez-vous vraiment supprimer le sélecteur "${sel.placeholder}" ?`)) {
          autoroleSelectorsList.splice(index, 1);
          renderSelectorsListUI();
          renderButtonsCreatorPreview();
        }
      });

      container.appendChild(card);
    });
  }

  // Affiche un rôle prérequis ; un rôle supprimé reste visible pour ne pas être effacé en silence
  function setRequiredRoleSelect(select, roleId) {
    if (!select) return;
    select.querySelectorAll('option[data-missing-role]').forEach(o => o.remove());
    if (roleId && !Array.from(select.options).some(o => o.value === String(roleId))) {
      const option = new Option(`Rôle supprimé (${roleId})`, roleId);
      option.dataset.missingRole = '1';
      select.add(option);
    }
    select.value = roleId || '';
    if (select.syncCustomSelect) select.syncCustomSelect();
  }

  function openSelectorModal(index = -1) {
    const modal = document.getElementById('modal-selector-editor');
    if (!modal) return;

    document.getElementById('modal-selector-index').value = index;
    const titleEl = document.getElementById('modal-selector-title');
    const placeholderEl = document.getElementById('modal-selector-placeholder');
    const typeEl = document.getElementById('modal-selector-type');
    const modeEl = document.getElementById('modal-selector-mode');
    const optionsContainer = document.getElementById('modal-selector-options-list');
    const allowClearEl = document.getElementById('modal-selector-allow-clear');
    const requiredEl = document.getElementById('modal-selector-required-role');
    setRequiredRoleSelect(requiredEl, index >= 0 ? autoroleSelectorsList[index]?.required_role_id : '');
    if (allowClearEl) allowClearEl.checked = Boolean(index >= 0 && autoroleSelectorsList[index]?.allow_clear);

    optionsContainer.innerHTML = '';

    if (index >= 0 && autoroleSelectorsList[index]) {
      const sel = autoroleSelectorsList[index];
      if (titleEl) titleEl.textContent = 'MODIFIER LE SÉLECTEUR';
      if (placeholderEl) placeholderEl.value = sel.placeholder || '';
      if (typeEl) typeEl.value = sel.type || 'select';
      if (modeEl) modeEl.value = sel.mode || 'normal';

      if (sel.options && sel.options.length > 0) {
        sel.options.forEach(opt => addModalOptionRow(opt));
      } else {
        addModalOptionRow();
        addModalOptionRow();
      }
    } else {
      if (titleEl) titleEl.textContent = 'AJOUTER UN SÉLECTEUR';
      if (placeholderEl) placeholderEl.value = '';
      if (typeEl) typeEl.value = 'select';
      if (modeEl) modeEl.value = 'normal';
      addModalOptionRow();
      addModalOptionRow();
    }

    modal.style.display = 'block';
    modal.scrollIntoView({ behavior: 'smooth' });
  }

  function closeSelectorModal() {
    const modal = document.getElementById('modal-selector-editor');
    if (modal) modal.style.display = 'none';
  }

  function openActionPopup(btnEl) {
    let existingMenu = document.getElementById('action-popup-menu');
    if (existingMenu) existingMenu.remove();

    const rect = btnEl.getBoundingClientRect();
    const popup = document.createElement('div');
    popup.id = 'action-popup-menu';
    popup.style.cssText = `
      position: fixed;
      top: ${rect.bottom + 4}px;
      left: ${Math.max(10, rect.left - 80)}px;
      width: 230px;
      background: #2b2d31;
      border: 1px solid #383a40;
      border-radius: 8px;
      box-shadow: 0 8px 24px rgba(0,0,0,0.6);
      z-index: 9999999;
      padding: 6px 0;
      overflow: hidden;
    `;

    // Barre latérale corail droite (Style Screenshot 4)
    const rightBar = document.createElement('div');
    rightBar.style.cssText = 'position: absolute; top: 8px; right: 6px; width: 6px; bottom: 8px; background: #d96b52; border-radius: 4px;';
    popup.appendChild(rightBar);

    const actions = [
      'Envoyer un message',
      'Ajouter des rôles',
      'Ajouter un rôle temporaire',
      'Retirer des rôles',
      'Article de boutique',
      "Ajouter de l'argent"
    ];

    actions.forEach(actLabel => {
      const item = document.createElement('div');
      item.style.cssText = 'padding: 10px 18px; color: #dcddde; font-size: 0.92rem; font-weight: 500; cursor: pointer; transition: background 0.15s; padding-right: 20px;';
      item.textContent = actLabel;
      item.addEventListener('mouseenter', () => item.style.background = '#35373c');
      item.addEventListener('mouseleave', () => item.style.background = 'transparent');
      item.addEventListener('click', () => {
        showToast(`Action "${actLabel}" choisie !`);
        popup.remove();
      });
      popup.appendChild(item);
    });

    document.body.appendChild(popup);

    const closeHandler = (e) => {
      if (!popup.contains(e.target) && !btnEl.contains(e.target)) {
        popup.remove();
        document.removeEventListener('click', closeHandler);
      }
    };
    setTimeout(() => document.addEventListener('click', closeHandler), 10);
  }

  function openEmojiPickerPopover(targetInput, targetBtn) {
    let existing = document.getElementById('emoji-picker-popover');
    if (existing) existing.remove();

    const rect = targetBtn.getBoundingClientRect();
    const popover = document.createElement('div');
    popover.id = 'emoji-picker-popover';
    popover.style.cssText = `
      position: fixed;
      top: ${rect.bottom + 6}px;
      left: ${Math.max(10, Math.min(window.innerWidth - 310, rect.left - 100))}px;
      width: 300px;
      background: #1e1f22;
      border: 1px solid #383a40;
      border-radius: 12px;
      box-shadow: 0 12px 32px rgba(0,0,0,0.85);
      z-index: 9999999;
      padding: 12px;
      display: flex;
      flex-direction: column;
      gap: 10px;
    `;

    const allSmartphoneEmojis = [
      // Visages & Émotions
      '😀', '😃', '😄', '😁', '😆', '😅', '🤣', '😂', '🙂', '🙃', '🫠', '😉', '😊', '😇', '🥰', '😍', '🤩', '😘', '😗', '😚', '😙', '😋', '😛', '😜', '🤪', '😝', '🤑', '🤗', '🤭', '🤫', '🤔', '🫡', '🤐', '🤨', '😐', '😑', '😶', '🫥', '😏', '😒', '🙄', '😬', '🤥', '😌', '😔', '😪', '🤤', '😴', '😷', '🤒', '🤕', '🤢', '🤮', '🤧', '🥵', '🥶', '🥴', '😵', '🤯', '🤠', '🥳', '🥸', '😎', '🤓', '🧐', '😕', '🫤', '😟', '🙁', '😮', '😯', '😲', '😳', '🥺', '🥹', '😦', '😧', '😨', '😰', '😥', '😢', '😭', '😱', '😖', '😣', '😞', '😓', '😩', '😫', '🥱', '😤', '😡', '😠', '🤬', '😈', '👿', '💀', '☠️', '💩', '🤡', '👹', '👺', '👻', '👽', '👾', '🤖',
      // Mains, Personnes & Symboles
      '👍', '👎', '👏', '🙌', '👐', '🤲', '🤝', '👊', '🤛', '🤜', '🤞', '✌️', '🤟', '🤘', '🤌', '🤏', '👌', '👉', '👈', '👆', '👇', '☝️', '✋', '🤚', '🖐️', '🖖', '👋', '🤙', '💪', '🦾', '👨', '👩', '🧑', '👶', '👧', '👦', '👵', '👴', '👮‍♂️', '👮‍♀️', '🕵️‍♂️', '🕵️‍♀️', '💂‍♂️', '💂‍♀️', '🥷', '👑', '🎩', '🎓',
      // Coeurs & Couleurs
      '❤️', '🧡', '💛', '💚', '💙', '💜', '🖤', '🤍', '🤎', '💔', '❣️', '💕', '💞', '💓', '💗', '💖', '💘', '💝', '⭐', '🌟', '✨', '⚡', '🔥', '💥', '❄️', '🌈', '💎', '🚀', '📌', '📍', '💡', '🎯', '🎲', '🎰', '🎨', '🎵', '🎶', '🎁', '🏆', '🎉', '🔞', '💬', '📜', '🔔', '📣', '✅', '❌', '➡️', '⬅️', '⬆️', '⬇️', '🔴', '🔵', '🟢', '🟡', '🟣', '⚫', '⚪', '🟤', '🟧', '🟨', '🟩', '🟦', '🟪', '⬛', '⬜'
    ];

    const header = document.createElement('div');
    header.style.cssText = 'font-weight: 700; font-size: 0.82rem; color: #b5bac1; text-transform: uppercase; display: flex; justify-content: space-between; align-items: center;';
    header.innerHTML = '<span>Sélectionner un émoji smartphone</span> <span style="cursor: pointer; color: #8e9297; font-size: 1.1rem;" id="close-emoji-popover">✕</span>';
    popover.appendChild(header);

    // Barre de recherche + Bouton effacer
    const searchRow = document.createElement('div');
    searchRow.style.cssText = 'display: flex; gap: 6px; align-items: center;';

    const searchInput = document.createElement('input');
    searchInput.type = 'text';
    searchInput.placeholder = '🔍 Filtrer les émojis...';
    searchInput.style.cssText = 'flex: 1; background: #2b2d31; border: 1px solid #383a40; border-radius: 6px; padding: 6px 8px; font-size: 0.82rem; color: #fff; outline: none;';

    const btnClear = document.createElement('button');
    btnClear.type = 'button';
    btnClear.textContent = '❌ Aucun';
    btnClear.title = 'Effacer et ne mettre aucun émoji';
    btnClear.style.cssText = 'background: #da373c; color: #fff; border: none; border-radius: 6px; padding: 6px 10px; font-size: 0.78rem; font-weight: 700; cursor: pointer; flex-shrink: 0; transition: background 0.15s;';
    btnClear.addEventListener('mouseenter', () => btnClear.style.background = '#a1282b');
    btnClear.addEventListener('mouseleave', () => btnClear.style.background = '#da373c');
    btnClear.addEventListener('click', () => {
      targetInput.value = '';
      targetBtn.textContent = '➕';
      popover.remove();
    });

    searchRow.appendChild(searchInput);
    searchRow.appendChild(btnClear);
    popover.appendChild(searchRow);

    const grid = document.createElement('div');
    grid.style.cssText = 'display: grid; grid-template-columns: repeat(7, 1fr); gap: 4px; max-height: 210px; overflow-y: auto; padding-right: 4px;';

    const renderGrid = (filterQuery = '') => {
      grid.innerHTML = '';
      const filtered = allSmartphoneEmojis.filter(emo => !filterQuery || emo.includes(filterQuery));
      filtered.forEach(emo => {
        const item = document.createElement('button');
        item.type = 'button';
        item.textContent = emo;
        item.style.cssText = 'font-size: 1.25rem; background: #2b2d31; border: 1px solid #383a40; border-radius: 6px; padding: 4px; cursor: pointer; transition: transform 0.1s, background 0.1s; display: flex; align-items: center; justify-content: center;';
        item.addEventListener('mouseenter', () => { item.style.background = '#383a40'; item.style.transform = 'scale(1.2)'; });
        item.addEventListener('mouseleave', () => { item.style.background = '#2b2d31'; item.style.transform = 'scale(1)'; });
        item.addEventListener('click', () => {
          targetInput.value = emo;
          targetBtn.textContent = emo;
          popover.remove();
        });
        grid.appendChild(item);
      });
      if (filtered.length === 0) {
        grid.innerHTML = '<div style="grid-column: span 7; color: #8e9297; font-size: 0.8rem; text-align: center; padding: 12px 0;">Aucun émoji trouvé</div>';
      }
    };

    renderGrid();
    searchInput.addEventListener('input', (e) => renderGrid(e.target.value.trim()));

    popover.appendChild(grid);
    document.body.appendChild(popover);

    popover.querySelector('#close-emoji-popover').addEventListener('click', () => popover.remove());

    const closeOnClickOutside = (e) => {
      if (!popover.contains(e.target) && !targetBtn.contains(e.target) && !targetInput.contains(e.target)) {
        popover.remove();
        document.removeEventListener('click', closeOnClickOutside);
      }
    };
    setTimeout(() => document.addEventListener('click', closeOnClickOutside), 10);
  }

  function addModalOptionRow(opt = null) {
    const container = document.getElementById('modal-selector-options-list');
    if (!container) return;

    const row = document.createElement('div');
    row.className = 'modal-option-row';
    row.style.cssText = 'display: flex; flex-wrap: wrap; gap: 8px; align-items: center; background: #2b2d31; padding: 8px 12px; border-radius: 8px; border: 1px solid #383a40; margin-bottom: 8px;';

    const rolesOptionsHtml = buildRolesSelectHTML(opt ? opt.role_id : '');
    const emojiVal = opt ? (opt.emoji || '') : '';
    const labelVal = opt ? (opt.label || '') : '';
    const styleVal = opt ? (opt.style || 'PRIMARY') : 'PRIMARY';

    row.innerHTML = `
      <!-- Poignée :: -->
      <i class="fa-solid fa-grip-vertical" style="color: #8e9297; cursor: grab; font-size: 1rem;"></i>
      
      <!-- Bouton Emoji 🙂 -->
      <button type="button" class="btn-emoji-picker" style="width: 36px; height: 36px; background: #1e1f22; border: 1px solid #383a40; border-radius: 6px; color: #fff; font-size: 1.1rem; display: flex; align-items: center; justify-content: center; cursor: pointer;" title="Cliquer pour choisir l'émoji">
        ${emojiVal || '➕'}
      </button>

      <!-- Style du bouton (Couleur) -->
      <select class="opt-style" style="background: #1e1f22; border: 1px solid #383a40; border-radius: 6px; color: #fff; font-size: 0.8rem; padding: 6px 8px; outline: none; cursor: pointer;" title="Couleur du bouton">
        <option value="PRIMARY" ${styleVal === 'PRIMARY' ? 'selected' : ''}>🔵 Bleu</option>
        <option value="SECONDARY" ${styleVal === 'SECONDARY' ? 'selected' : ''}>⚪ Gris</option>
        <option value="SUCCESS" ${styleVal === 'SUCCESS' ? 'selected' : ''}>🟢 Vert</option>
        <option value="DANGER" ${styleVal === 'DANGER' ? 'selected' : ''}>🔴 Rouge</option>
      </select>

      <!-- Pill Badge du rôle (Cercle couleur + Émoji + Dropdown rôle + Tags sous le rôle) -->
      <div style="flex: 2.5; display: flex; flex-direction: column; background: #1e1f22; border: 1px solid #3498db; border-radius: 10px; padding: 6px 12px; min-width: 200px;">
        <div style="display: flex; align-items: center; width: 100%;">
          <span class="role-dot" style="width: 10px; height: 10px; border-radius: 50%; background: #3498db; display: inline-block; margin-right: 6px; flex-shrink: 0;"></span>
          <input type="text" class="opt-emoji" value="${emojiVal}" placeholder="😃" title="Taper un émoji avec le clavier de votre téléphone" style="width: 52px; min-width: 48px; height: 32px; background: #2b2d31; border: 1px solid #383a40; border-radius: 6px; font-size: 1.1rem; color: #fff; text-align: center; outline: none; margin-right: 6px; padding: 2px 4px;">
          <select class="opt-role role-select" multiple size="3" style="width: 100%; max-height: 70px; background: transparent; border: none; color: #3498db; font-weight: 700; font-size: 0.82rem; outline: none; cursor: pointer;">
            ${rolesOptionsHtml}
          </select>
          <button type="button" class="btn-role-search-popover" style="background: #2b2d31; border: 1px solid #383a40; border-radius: 6px; color: #b5bac1; font-size: 0.8rem; padding: 4px 8px; cursor: pointer; margin-left: 4px; flex-shrink: 0;" title="Rechercher des rôles">
            🔍
          </button>
        </div>
        <div class="opt-role-tags" style="display: flex; flex-wrap: wrap; gap: 4px; margin-top: 4px; min-height: 20px; cursor: pointer;" title="Cliquer pour choisir/rechercher des rôles"></div>
      </div>

      <!-- Intitulé personnalisé de l'option -->
      <input type="text" class="opt-label" value="${labelVal}" placeholder="Libellé (ex: Homme)" style="flex: 1; min-width: 120px; background: #1e1f22; border: 1px solid #383a40; border-radius: 6px; color: #fff; font-size: 0.85rem; padding: 8px 10px; outline: none;">
      <input type="text" class="opt-description" maxlength="100" placeholder="Description sous le choix (facultatif, menus seulement)" aria-label="Description affichée sous le choix" style="flex: 1 1 100%; order: 10; min-width: 120px; background: #1e1f22; border: 1px solid #383a40; border-radius: 6px; color: #fff; font-size: 0.85rem; padding: 8px 10px; outline: none;">

      <!-- Bouton Action Plus (+) -->
      <button type="button" class="btn-add-action-popup" style="width: 28px; height: 28px; border-radius: 50%; background: #383a40; border: none; color: #dcddde; display: inline-flex; justify-content: center; align-items: center; cursor: pointer; flex-shrink: 0;" title="Ajouter une action (Message, Rôles...)">
        <i class="fa-solid fa-plus" style="font-size: 0.8rem;"></i>
      </button>

      <!-- Conteneur d'outils droite (! / ✓ , v , x) -->
      <div style="display: flex; align-items: center; gap: 10px; background: #1e1f22; border: 1px solid #383a40; border-radius: 6px; padding: 6px 10px; margin-left: auto;">
        <span class="badge-status" style="background: #da373c; color: #fff; width: 18px; height: 18px; border-radius: 50%; font-size: 0.75rem; font-weight: 800; display: inline-flex; align-items: center; justify-content: center; transition: background 0.2s;" title="Requis">!</span>
        <i class="fa-solid fa-chevron-down" style="color: #949ba4; font-size: 0.8rem;"></i>
        <button type="button" class="btn-remove-option" style="background: none; border: none; color: #949ba4; cursor: pointer; font-size: 1rem; padding: 0;" title="Supprimer l'option">
          <i class="fa-solid fa-xmark"></i>
        </button>
      </div>
    `;

    row.querySelector('.opt-description').value = opt?.description || '';
    const roleSelect = row.querySelector('.opt-role');
    const roleDot = row.querySelector('.role-dot');
    const btnEmoji = row.querySelector('.btn-emoji-picker');
    const optEmojiInput = row.querySelector('.opt-emoji');
    const statusBadge = row.querySelector('.badge-status');
    const optRoleTags = row.querySelector('.opt-role-tags');

    if (btnEmoji && optEmojiInput) {
      btnEmoji.addEventListener('click', () => openEmojiPickerPopover(optEmojiInput, btnEmoji));
      const syncEmoji = () => {
        btnEmoji.textContent = optEmojiInput.value.trim() || '➕';
      };
      optEmojiInput.addEventListener('input', syncEmoji);
      optEmojiInput.addEventListener('change', syncEmoji);
      optEmojiInput.addEventListener('keyup', syncEmoji);
    }

    const updatePillColor = () => {
      if (!roleSelect) return;
      const selectedOpts = Array.from(roleSelect.selectedOptions).filter(o => o.value);
      const selectedId = selectedOpts[0] ? selectedOpts[0].value : null;
      const roleObj = (typeof rolesList !== 'undefined' && Array.isArray(rolesList)) ? rolesList.find(r => String(r.id) === String(selectedId)) : null;
      let color = '#3498db';
      if (roleObj && roleObj.color && roleObj.color !== 0) {
        color = `#${roleObj.color.toString(16).padStart(6, '0')}`;
      }
      if (roleDot) roleDot.style.background = color;
      if (roleSelect) {
        roleSelect.style.color = color;
        if (roleSelect.parentElement) roleSelect.parentElement.style.borderColor = color;
      }
      if (optRoleTags) {
        updateRoleSelectTags(roleSelect, optRoleTags);
      }
      if (statusBadge) {
        if (selectedOpts.length > 0) {
          statusBadge.style.background = '#23a55a';
          statusBadge.textContent = '✓';
          statusBadge.title = `${selectedOpts.length} rôle(s) configuré(s) !`;
        } else {
          statusBadge.style.background = '#da373c';
          statusBadge.textContent = '!';
          statusBadge.title = 'Veuillez choisir un ou plusieurs rôles';
        }
      }
    };

    if (roleSelect) {
      // Forcer la sélection programmatique des rôles (le HTML 'selected' dans innerHTML n'est pas toujours fiable pour les <select multiple>)
      if (opt && opt.role_id) {
        const selectedIds = String(opt.role_id).split(',').map(s => s.trim()).filter(Boolean);
        Array.from(roleSelect.options).forEach(option => {
          option.selected = selectedIds.includes(option.value);
        });
      }
      roleSelect.addEventListener('change', updatePillColor);
      const btnSearchRole = row.querySelector('.btn-role-search-popover');
      if (btnSearchRole) {
        btnSearchRole.addEventListener('click', () => openRolePickerPopover(roleSelect, btnSearchRole));
      }
      if (optRoleTags) {
        optRoleTags.addEventListener('click', (e) => {
          if (!e.target.classList.contains('btn-remove-role-tag')) {
            openRolePickerPopover(roleSelect, optRoleTags);
          }
        });
      }
      if (typeof makeSelectMultiple === 'function') {
        makeSelectMultiple(roleSelect);
      }
      updatePillColor();
    }

    row.querySelector('.btn-remove-option').addEventListener('click', () => {
      row.remove();
    });

    row.querySelector('.btn-add-action-popup').addEventListener('click', (e) => {
      openActionPopup(e.currentTarget);
    });

    container.appendChild(row);
  }

  function saveSelectorFromModal(isNew = false) {
    const indexInput = document.getElementById('modal-selector-index');
    let index = isNew ? -1 : parseInt(indexInput ? indexInput.value : "-1");

    const placeholder = document.getElementById('modal-selector-placeholder')?.value?.trim() || '';
    const type = document.getElementById('modal-selector-type')?.value || 'select';
    // Lire le mode propre à ce sélecteur, PAS le mode global
    const mode = document.getElementById('modal-selector-mode')?.value || 'normal';

    const optionRows = document.querySelectorAll('#modal-selector-options-list .modal-option-row');
    const collectedOptions = [];

    optionRows.forEach(r => {
      const emoji = r.querySelector('.opt-emoji')?.value?.trim() || '';
      const roleSelectEl = r.querySelector('.opt-role');
      let selectedRoles = [];
      if (roleSelectEl && roleSelectEl.multiple) {
        selectedRoles = Array.from(roleSelectEl.selectedOptions).map(o => o.value).filter(Boolean);
      } else if (roleSelectEl && roleSelectEl.value) {
        selectedRoles = [roleSelectEl.value];
      }
      const role_id = selectedRoles.slice(0, 20).join(',');
      const label = r.querySelector('.opt-label')?.value?.trim() || '';

      if (role_id) {
        collectedOptions.push({
          role_id,
          label: label || (typeof getRoleName === 'function' ? getRoleName(role_id) : 'Rôle'),
          emoji,
          style: r.querySelector('.opt-style')?.value || 'PRIMARY',
          description: type === 'buttons' ? '' : (r.querySelector('.opt-description')?.value?.trim() || '')
        });
      }
    });

    if (collectedOptions.length === 0) {
      alert('Veuillez ajouter au moins une option avec un rôle valide.');
      return;
    }

    const selectorObj = {
      placeholder: placeholder || 'Sélecteur',
      type,
      mode,
      required_role_id: document.getElementById('modal-selector-required-role')?.value || null,
      allow_clear: mode === 'unique' && type !== 'buttons' && Boolean(document.getElementById('modal-selector-allow-clear')?.checked),
      options: collectedOptions
    };

    if (index >= 0 && index < autoroleSelectorsList.length) {
      autoroleSelectorsList[index] = selectorObj;
    } else {
      autoroleSelectorsList.push(selectorObj);
    }

    if (indexInput) indexInput.value = "-1";

    closeSelectorModal();
    renderSelectorsListUI();
    renderButtonsCreatorPreview();
  }

  // Event Delegation global pour l'ouverture / fermeture / sauvegarde du sélecteur
  document.addEventListener('click', (e) => {
    const btnAdd = e.target.closest('#btn-open-add-selector-modal');
    if (btnAdd) {
      e.preventDefault();
      openSelectorModal(-1);
      return;
    }
    const btnClose = e.target.closest('#btn-close-selector-modal') || e.target.closest('#btn-cancel-selector-modal');
    if (btnClose) {
      e.preventDefault();
      closeSelectorModal();
      return;
    }
    const btnSaveNew = e.target.closest('#btn-save-as-new-selector');
    if (btnSaveNew) {
      e.preventDefault();
      saveSelectorFromModal(true);
      return;
    }
    const btnSave = e.target.closest('#btn-save-selector-modal');
    if (btnSave) {
      e.preventDefault();
      saveSelectorFromModal(false);
      return;
    }
  });

  const btnAddModalOpt = document.getElementById('btn-add-modal-option');
  if (btnAddModalOpt) {
    btnAddModalOpt.addEventListener('click', () => addModalOptionRow());
  }

  let editingAutoroleButtonIndex = -1;

  // S'assurer que le select de style des boutons est transformé en widget custom
  // même s'il était dans un bloc caché (display:none) au moment du init global
  const btnStyleEl = document.getElementById('new-button-style');
  if (btnStyleEl && !btnStyleEl.dataset.searchableTransformed) {
    if (typeof makeSelectSearchable === 'function') makeSelectSearchable(btnStyleEl);
  }

  const newBtnRoleEl = document.getElementById('new-button-role');
  const newBtnRoleTagsEl = document.getElementById('new-button-role-tags');
  if (newBtnRoleEl && newBtnRoleTagsEl) {
    newBtnRoleEl.addEventListener('change', () => {
      updateRoleSelectTags(newBtnRoleEl, newBtnRoleTagsEl);
    });
    newBtnRoleTagsEl.style.cursor = 'pointer';
    newBtnRoleTagsEl.title = 'Cliquer pour rechercher et sélectionner des rôles';
    newBtnRoleTagsEl.addEventListener('click', (e) => {
      if (!e.target.classList.contains('btn-remove-role-tag')) {
        openRolePickerPopover(newBtnRoleEl, newBtnRoleTagsEl);
      }
    });
  }

  const btnAddAutoroleBtn = document.getElementById('btn-add-autorole-button');
  if (btnAddAutoroleBtn) {
    btnAddAutoroleBtn.addEventListener('click', () => {
      const roleSelectEl = document.getElementById('new-button-role');
      let selectedRoles = [];
      if (roleSelectEl && roleSelectEl.multiple) {
        selectedRoles = Array.from(roleSelectEl.selectedOptions).map(o => o.value).filter(Boolean);
      } else if (roleSelectEl && roleSelectEl.value) {
        selectedRoles = [roleSelectEl.value];
      }

      if (selectedRoles.length === 0) {
        alert('Veuillez sélectionner au moins un rôle.');
        return;
      }

      const role_id = selectedRoles.slice(0, 20).join(',');
      const label = document.getElementById('new-button-label').value.trim();
      const emoji = document.getElementById('new-button-emoji').value.trim();
      const style = document.getElementById('new-button-style').value;

      if (!label) {
        alert('Veuillez saisir un libellé pour le bouton.');
        return;
      }

      if (editingAutoroleButtonIndex >= 0 && editingAutoroleButtonIndex < autoroleButtonsList.length) {
        autoroleButtonsList[editingAutoroleButtonIndex] = { role_id, label, emoji, style };
        editingAutoroleButtonIndex = -1;
      } else {
        if (autoroleButtonsList.length >= 25) {
          alert('Vous pouvez ajouter un maximum de 25 rôles/options.');
          return;
        }
        autoroleButtonsList.push({ role_id, label, emoji, style });
      }
      
      // Reset inputs & button appearance
      if (roleSelectEl) {
        Array.from(roleSelectEl.options).forEach(o => o.selected = false);
        if (newBtnRoleTagsEl) updateRoleSelectTags(roleSelectEl, newBtnRoleTagsEl);
      }
      document.getElementById('new-button-label').value = '';
      document.getElementById('new-button-emoji').value = '';
      const styleResetEl = document.getElementById('new-button-style');
      if (styleResetEl) {
        styleResetEl.value = 'PRIMARY';
        if (styleResetEl.syncCustomSelect) styleResetEl.syncCustomSelect();
      }

      btnAddAutoroleBtn.innerHTML = '<i class="fa-solid fa-plus"></i>';
      btnAddAutoroleBtn.style.background = '';
      btnAddAutoroleBtn.title = 'Ajouter le bouton';

      renderButtonsCreatorPreview();
    });
  }

  const autoroleTypeEl = document.getElementById('autorole-embed-type');
  if (autoroleTypeEl) {
    autoroleTypeEl.addEventListener('change', () => {
      updateAutoroleTypeVisibility();
      renderButtonsCreatorPreview();
    });
  }

  function updateAutoroleTypeVisibility() {
    const typeEl = document.getElementById('autorole-embed-type');
    const type = (typeEl && typeEl.value) ? typeEl.value : 'buttons';

    const buttonsCreator = document.getElementById('autorole-buttons-creator');
    const selectorsContainer = document.getElementById('selectors-list-container');
    const btnOpenAddSelector = document.getElementById('btn-open-add-selector-modal');
    const modalEditor = document.getElementById('modal-selector-editor');

    if (type === 'buttons') {
      if (buttonsCreator) buttonsCreator.style.display = 'block';
      if (selectorsContainer) selectorsContainer.style.display = 'none';
      if (btnOpenAddSelector) btnOpenAddSelector.style.display = 'none';
      if (modalEditor) modalEditor.style.display = 'none';
    } else {
      if (buttonsCreator) buttonsCreator.style.display = 'none';
      if (selectorsContainer) selectorsContainer.style.display = 'flex';
      if (btnOpenAddSelector) btnOpenAddSelector.style.display = 'inline-flex';
    }
  }

  updateAutoroleTypeVisibility();

  function renderButtonsCreatorPreview() {
    updateAutoroleTypeVisibility();

    const container = document.getElementById('autorole-embed-buttons-preview');
    const noButtonsText = document.getElementById('no-buttons-text');
    
    if (container) container.innerHTML = '';
    
    if (autoroleButtonsList && autoroleButtonsList.length > 0) {
      if (noButtonsText) noButtonsText.style.display = 'none';
      autoroleButtonsList.forEach((btn, index) => {
        const wrapper = document.createElement('div');
        wrapper.className = 'badge';
        wrapper.style.cssText = 'padding: 10px 14px; background: rgba(255,255,255,0.06); border: 1px solid rgba(255,255,255,0.15); border-radius: 8px; display: flex; flex-direction: column; gap: 6px; margin-bottom: 8px; width: 100%;';

        const styleLabel = btn.style === 'SUCCESS' ? 'Vert' : (btn.style === 'DANGER' ? 'Rouge' : (btn.style === 'SECONDARY' ? 'Gris' : 'Bleu'));
        const roleIds = String(btn.role_id || '').split(',').map(s => s.trim()).filter(Boolean);
        const roleTagsHtml = roleIds.map(rId => {
          const roleObj = (typeof rolesList !== 'undefined' && Array.isArray(rolesList)) ? rolesList.find(r => String(r.id) === String(rId)) : null;
          const name = roleObj ? roleObj.name : rId;
          let color = '#5865F2';
          if (roleObj && roleObj.color && roleObj.color !== 0) {
            color = `#${roleObj.color.toString(16).padStart(6, '0')}`;
          }
          return `<span style="display: inline-flex; align-items: center; gap: 4px; background: ${color}25; border: 1px solid ${color}; color: #fff; padding: 2px 8px; border-radius: 12px; font-size: 0.75rem; font-weight: 600;"><span style="width: 6px; height: 6px; border-radius: 50%; background: ${color}; display: inline-block;"></span>${name}</span>`;
        }).join(' ');

        wrapper.innerHTML = `
          <div style="display: flex; align-items: center; justify-content: space-between; width: 100%;">
            <span style="font-weight: 700; color: #ffffff; font-size: 0.9rem;">
              ${btn.emoji || '📌'} ${btn.label || 'Bouton'}
              <span style="background: rgba(88,101,242,0.3); padding: 2px 6px; border-radius: 4px; font-size: 0.72rem; margin-left: 6px;">${styleLabel}</span>
            </span>
            <div style="display: flex; align-items: center; gap: 8px;">
              <button type="button" class="btn-edit-autorole-btn" style="background: none; border: none; color: #3498db; cursor: pointer; font-size: 1rem; padding: 0 4px;" title="Modifier ce bouton"><i class="fa-solid fa-pen"></i></button>
              <button type="button" class="btn-remove-autorole-btn" style="background: none; border: none; color: #ff5555; cursor: pointer; font-size: 1.1rem; padding: 0 4px;" title="Supprimer ce bouton"><i class="fa-solid fa-xmark"></i></button>
            </div>
          </div>
          <div style="display: flex; flex-wrap: wrap; gap: 6px; align-items: center;">
            <span style="font-size: 0.75rem; color: #b9bbbe; font-weight: 600;">🏷️ Rôles attribués (${roleIds.length}) :</span>
            ${roleTagsHtml || '<span style="font-size: 0.72rem; color: #8e9297;">Aucun rôle</span>'}
          </div>
        `;

        const btnEdit = wrapper.querySelector('.btn-edit-autorole-btn');
        if (btnEdit) {
          btnEdit.addEventListener('click', () => {
            editingAutoroleButtonIndex = index;
            const roleSelectEl = document.getElementById('new-button-role');
            const selectedIds = String(btn.role_id || '').split(',').map(s => s.trim()).filter(Boolean);
            if (roleSelectEl) {
              Array.from(roleSelectEl.options).forEach(o => {
                o.selected = selectedIds.includes(o.value);
              });
              if (newBtnRoleTagsEl) updateRoleSelectTags(roleSelectEl, newBtnRoleTagsEl);
            }
            const labelEl = document.getElementById('new-button-label');
            const emojiEl = document.getElementById('new-button-emoji');
            const styleEl = document.getElementById('new-button-style');
            if (labelEl) labelEl.value = btn.label || '';
            if (emojiEl) emojiEl.value = btn.emoji || '';
            if (styleEl) {
              styleEl.value = btn.style || 'PRIMARY';
              if (styleEl.syncCustomSelect) styleEl.syncCustomSelect();
            }

            const btnAdd = document.getElementById('btn-add-autorole-button');
            if (btnAdd) {
              btnAdd.innerHTML = '<i class="fa-solid fa-check"></i>';
              btnAdd.style.background = '#23a55a';
              btnAdd.title = 'Enregistrer les modifications';
            }
          });
        }

        const btnRemove = wrapper.querySelector('.btn-remove-autorole-btn');
        if (btnRemove) {
          btnRemove.addEventListener('click', () => {
            autoroleButtonsList.splice(index, 1);
            if (editingAutoroleButtonIndex === index) editingAutoroleButtonIndex = -1;
            renderButtonsCreatorPreview();
          });
        }

        if (container) container.appendChild(wrapper);
      });
    }

    // Mettre à jour l'aperçu Discord réel selon le Type sélectionné (Boutons ou Sélecteur)
    const previewButtonsContainer = document.getElementById('autorole-preview-buttons');
    if (previewButtonsContainer) {
      previewButtonsContainer.innerHTML = '';
      previewButtonsContainer.style.cssText = 'display: flex; flex-direction: column; gap: 8px; width: 100%; margin-top: 10px;';

      const typeEl = document.getElementById('autorole-embed-type');
      const selectedType = typeEl ? typeEl.value : 'select';

      if (selectedType === 'buttons') {
        // TYPE BOUTONS : AFFICHER UNIQUEMENT LES BOUTONS
        if (autoroleButtonsList && autoroleButtonsList.length > 0) {
          const btnRow = document.createElement('div');
          btnRow.style.cssText = 'display: flex; gap: 8px; flex-wrap: wrap; margin-top: 10px; width: 100%;';

          autoroleButtonsList.forEach(btn => {
            const pBtn = document.createElement('button');
            pBtn.type = 'button';
            pBtn.style.cssText = 'padding: 8px 16px; font-size: 0.88rem; border-radius: 4px; border: none; cursor: pointer; display: inline-flex; align-items: center; gap: 6px; font-weight: 600; box-shadow: 0 2px 4px rgba(0,0,0,0.2);';
            
            let bgColor = '#5865F2';
            let textColor = '#ffffff';
            if (btn.style === 'SECONDARY') { bgColor = '#4f545c'; }
            else if (btn.style === 'SUCCESS') { bgColor = '#43b581'; }
            else if (btn.style === 'DANGER') { bgColor = '#f04747'; }
            
            pBtn.style.background = bgColor;
            pBtn.style.color = textColor;
            pBtn.innerHTML = `<span>${btn.emoji || ''}</span> <span>${btn.label || (typeof getRoleName === 'function' ? getRoleName(btn.role_id) : btn.role_id)}</span>`;
            btnRow.appendChild(pBtn);
          });
          previewButtonsContainer.appendChild(btnRow);
        } else if (autoroleSelectorsList && autoroleSelectorsList.length > 0) {
          autoroleSelectorsList.forEach(sel => {
            const btnRow = document.createElement('div');
            btnRow.style.cssText = 'display: flex; gap: 8px; flex-wrap: wrap; margin-top: 8px; width: 100%;';
            (sel.options || []).forEach(btn => {
              const pBtn = document.createElement('button');
              pBtn.type = 'button';
              pBtn.style.cssText = 'padding: 8px 16px; font-size: 0.88rem; border-radius: 4px; border: none; cursor: pointer; display: inline-flex; align-items: center; gap: 6px; font-weight: 600; box-shadow: 0 2px 4px rgba(0,0,0,0.2); background: #5865F2; color: #ffffff;';
              pBtn.innerHTML = `<span>${btn.emoji || ''}</span> <span>${btn.label || (typeof getRoleName === 'function' ? getRoleName(btn.role_id) : btn.role_id)}</span>`;
              btnRow.appendChild(pBtn);
            });
            previewButtonsContainer.appendChild(btnRow);
          });
        }
      } else {
        // TYPE SÉLECTEUR : AFFICHER UNIQUEMENT LE MENU DÉROULANT
        if (autoroleSelectorsList && autoroleSelectorsList.length > 0) {
          autoroleSelectorsList.forEach(sel => {
            const selectWrap = document.createElement('div');
            selectWrap.style.cssText = 'width: 100%; margin-top: 8px;';

            const selectEl = document.createElement('select');
            selectEl.className = 'custom-select';
            selectEl.style.cssText = 'width: 100%; background: #2f3136; border: 1px solid rgba(255,255,255,0.15); color: #dcddde; padding: 10px 12px; border-radius: 6px; font-size: 0.9rem; font-family: inherit; font-weight: 600;';
            
            const defaultOpt = document.createElement('option');
            defaultOpt.value = '';
            defaultOpt.textContent = `▼ ${sel.placeholder || 'Sélectionnez un rôle'}`;
            selectEl.appendChild(defaultOpt);

            (sel.options || []).forEach(btn => {
              const opt = document.createElement('option');
              opt.value = btn.role_id;
              opt.textContent = `${btn.emoji || '📌'} ${btn.label || (typeof getRoleName === 'function' ? getRoleName(btn.role_id) : btn.role_id)}`;
              selectEl.appendChild(opt);
            });

            selectWrap.appendChild(selectEl);
            previewButtonsContainer.appendChild(selectWrap);
          });
        } else if (autoroleButtonsList && autoroleButtonsList.length > 0) {
          const selectWrap = document.createElement('div');
          selectWrap.style.cssText = 'width: 100%; margin-top: 10px;';

          const selectEl = document.createElement('select');
          selectEl.className = 'custom-select';
          selectEl.style.cssText = 'width: 100%; background: #2f3136; border: 1px solid rgba(255,255,255,0.1); color: #dcddde; padding: 10px 12px; border-radius: 6px; font-size: 0.9rem; font-family: inherit;';
          
          const defaultOpt = document.createElement('option');
          defaultOpt.value = '';
          defaultOpt.textContent = '▼ Sélectionnez un rôle dans le menu...';
          selectEl.appendChild(defaultOpt);

          autoroleButtonsList.forEach(btn => {
            const opt = document.createElement('option');
            opt.value = btn.role_id;
            opt.textContent = `${btn.emoji || '📌'} ${btn.label || (typeof getRoleName === 'function' ? getRoleName(btn.role_id) : btn.role_id)}`;
            selectEl.appendChild(opt);
          });

          selectWrap.appendChild(selectEl);
          previewButtonsContainer.appendChild(selectWrap);
        }
      }
    }
  }

  document.getElementById('form-create-autorole-embed')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const channel_id = document.getElementById('autorole-embed-channel')?.value;
    const title = document.getElementById('autorole-embed-title')?.value?.trim() || '';
    const description = document.getElementById('autorole-embed-desc')?.value?.trim() || '';
    const color = document.getElementById('autorole-embed-color')?.value || '#5865F2';
    const thumbnail = parseInt(document.getElementById('autorole-embed-thumbnail')?.value || '0');
    const image_url = document.getElementById('autorole-embed-image')?.value?.trim() || '';
    const type = document.getElementById('autorole-embed-type')?.value || 'buttons';
    const mode = document.getElementById('autorole-embed-mode')?.value || 'normal';
    const existing_message_id = document.getElementById('autorole-embed-existing-msg')?.value?.trim() || null;

    if (!channel_id) {
      showToast('⚠️ Veuillez choisir un salon de destination.', true);
      return;
    }

    if (!existing_message_id) {
      if (!title && !description) {
        showToast("⚠️ Veuillez saisir au moins un titre ou une description pour l'embed.", true);
        return;
      }
    }

    if ((!autoroleSelectorsList || autoroleSelectorsList.length === 0) && (!autoroleButtonsList || autoroleButtonsList.length === 0)) {
      showToast('⚠️ Veuillez ajouter au moins un sélecteur ou un rôle/bouton.', true);
      return;
    }

    const finalSelectors = (type === 'buttons') ? [] : (autoroleSelectorsList || []);
    const finalOptions = (type === 'buttons') ? (autoroleButtonsList || []) : [];

    showToast('Envoi de la configuration...');
    fetch('/api/config/autorole-embeds/add', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        channel_id,
        title,
        description,
        color,
        thumbnail,
        image_url,
        type,
        mode,
        existing_message_id,
        required_role_id: document.getElementById('autorole-embed-required-role')?.value || '',
        selectors: finalSelectors,
        options: finalOptions
      })
    })
    .then(res => res.json())
    .then(data => {
      if (data.success) {
        showToast(existing_message_id ? 'Configuration ajoutée au message avec succès !' : 'Embed d\'auto-rôle envoyé et enregistré !');
        document.getElementById('autorole-embed-title').value = '';
        document.getElementById('autorole-embed-desc').value = '';
        document.getElementById('autorole-embed-image').value = '';
        document.getElementById('autorole-embed-existing-msg').value = '';
        setRequiredRoleSelect(document.getElementById('autorole-embed-required-role'), '');
        autoroleButtonsList = [];
        autoroleSelectorsList = [];
        renderSelectorsListUI();
        renderButtonsCreatorPreview();
        if (typeof loadGuildConfiguration === 'function') loadGuildConfiguration();
        if (typeof loadAllServerEmbeds === 'function') loadAllServerEmbeds();
      } else {
        showToast('Erreur: ' + data.error, true);
      }
    })
    .catch(err => showToast(err.message, true));
  });

  // --- LIVE PREVIEW POUR AUTO-RÔLES ---
  const updateAutorolePreview = () => {
    const titleInput = document.getElementById('autorole-embed-title');
    const descInput = document.getElementById('autorole-embed-desc');
    const colorInput = document.getElementById('autorole-embed-color');
    const thumbnailOpt = document.getElementById('autorole-embed-thumbnail')?.value;
    const imageUrl = document.getElementById('autorole-embed-image')?.value?.trim();
    const existingMsgId = document.getElementById('autorole-embed-existing-msg')?.value?.trim();
    const embedCard = document.getElementById('autorole-discord-embed');

    if (!embedCard) return;
    embedCard.style.display = 'block';
    embedCard.style.opacity = '1';
    embedCard.style.visibility = 'visible';

    let banner = document.getElementById('autorole-preview-existing-banner');
    if (existingMsgId) {
      if (!banner) {
        banner = document.createElement('div');
        banner.id = 'autorole-preview-existing-banner';
        banner.style.background = 'rgba(241, 196, 15, 0.15)';
        banner.style.border = '1px solid #f1c40f';
        banner.style.padding = '10px 14px';
        banner.style.borderRadius = '6px';
        banner.style.color = '#f1c40f';
        banner.style.fontSize = '0.85rem';
        banner.style.marginBottom = '12px';
        banner.style.fontWeight = '600';
        embedCard.parentNode.insertBefore(banner, embedCard);
      }
      banner.innerHTML = `<i class="fa-solid fa-pen-to-square"></i> Mode Édition : Modification du message Discord <strong>[${existingMsgId}]</strong>.`;
      banner.style.display = 'block';
    } else if (banner) {
      banner.style.display = 'none';
    }

    const titleText = titleInput ? titleInput.value : '';
    const descText = descInput ? descInput.value : '';
    const color = colorInput ? colorInput.value : '#5865F2';

    const pTitle = document.getElementById('autorole-preview-title');
    if (pTitle) pTitle.textContent = titleText || 'Aperçu du titre';

    const pDesc = document.getElementById('autorole-preview-desc');
    if (pDesc) pDesc.textContent = descText || 'Aperçu de la description...';

    embedCard.style.borderLeftColor = color;

    const thumbnailImg = document.getElementById('autorole-preview-thumbnail');
    const thumbnailPlaceholder = document.getElementById('autorole-thumbnail-placeholder');
    const guildId = typeof guildSelect !== 'undefined' ? guildSelect?.value : '';
    const selectedGuildInfo = (typeof guildsList !== 'undefined' && Array.isArray(guildsList)) ? guildsList.find(g => g.id === guildId) : null;
    
    if (thumbnailOpt === '1' && selectedGuildInfo && selectedGuildInfo.icon) {
      if (thumbnailImg) {
        thumbnailImg.src = `https://cdn.discordapp.com/icons/${selectedGuildInfo.id}/${selectedGuildInfo.icon}.png`;
        thumbnailImg.style.display = 'block';
      }
      if (thumbnailPlaceholder) thumbnailPlaceholder.style.display = 'none';
    } else {
      if (thumbnailImg) thumbnailImg.style.display = 'none';
      if (thumbnailPlaceholder) thumbnailPlaceholder.style.display = 'flex';
    }

    const previewImg = document.getElementById('autorole-preview-image');
    const imageOverlay = document.querySelector('#autorole-image-box .discord-image-input-overlay');
    if (previewImg) {
      if (imageUrl) {
        previewImg.src = imageUrl;
        previewImg.style.display = 'block';
        if (imageOverlay) imageOverlay.style.display = 'none';
      } else {
        previewImg.style.display = 'none';
        if (imageOverlay) imageOverlay.style.display = 'flex';
      }
    }
  };

  document.getElementById('autorole-embed-title').addEventListener('input', updateAutorolePreview);
  document.getElementById('autorole-embed-desc').addEventListener('input', updateAutorolePreview);
  document.getElementById('autorole-embed-color').addEventListener('input', updateAutorolePreview);
  document.getElementById('autorole-embed-thumbnail').addEventListener('change', updateAutorolePreview);
  document.getElementById('autorole-embed-image').addEventListener('input', updateAutorolePreview);
  document.getElementById('autorole-embed-type').addEventListener('change', () => {
    renderButtonsCreatorPreview();
    updateAutorolePreview();
  });
  document.getElementById('autorole-embed-existing-msg').addEventListener('input', updateAutorolePreview);

  // --- LOGIQUE INTERACTIVE DE L'AUTO-THREAD ---

  document.getElementById('form-add-autothread-channel').addEventListener('submit', (e) => {
    e.preventDefault();
    const channel_id = document.getElementById('autothread-channel-select').value;
    const image_only = document.getElementById('autothread-image-only').checked ? 1 : 0;

    if (!channel_id) return showToast('Choisissez un salon.', true);

    // Un salon déjà présent est remplacé par son nouveau réglage
    const updatedList = [...autothreadChannelsList.filter(ch => ch.channel_id !== channel_id), {
      channel_id, image_only,
      allow_video: document.getElementById('autothread-allow-video').checked ? 1 : 0,
      create_thread: document.getElementById('autothread-create-thread').checked ? 1 : 0,
      thread_name: document.getElementById('autothread-name').value.trim(),
      archive_minutes: Number(document.getElementById('autothread-archive').value)
    }];
    saveAutoThreadChannels(updatedList);
    
    // Reset form fields
    document.getElementById('autothread-channel-select').value = '';
    document.getElementById('autothread-image-only').checked = false;
    const select = document.getElementById('autothread-channel-select');
    if (select.syncCustomSelect) select.syncCustomSelect();
  });

  // --- LOGIQUE INTERACTIVE DU COUNTING ---

  document.getElementById('form-add-counting-channel').addEventListener('submit', (e) => {
    e.preventDefault();
    const channel_id = document.getElementById('counting-channel-select').value;
    const mode = document.getElementById('counting-mode-select').value;
    const start_number = parseFloat(document.getElementById('counting-start-number').value);

    fetch('/api/config/counting/add', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ channel_id, mode, start_number })
    })
    .then(res => res.json())
    .then(data => {
      if (data.success) {
        showToast('Salon de comptage configuré !');
        loadGuildConfiguration();
      } else {
        showToast('Erreur: ' + data.error, true);
      }
    })
    .catch(err => showToast(err.message, true));
  });

  // --- RENDERS POUR AUTO-ROLES & HYDRATION ---

  const btnFetchAutoroleMsg = document.getElementById('btn-fetch-autorole-existing-msg');
  if (btnFetchAutoroleMsg) {
    btnFetchAutoroleMsg.addEventListener('click', () => {
      const channelId = document.getElementById('autorole-embed-channel')?.value;
      const messageId = document.getElementById('autorole-embed-existing-msg')?.value?.trim();

      if (!messageId) {
        showToast('⚠️ Veuillez saisir un ID de message à récupérer.', true);
        return;
      }

      showToast('🔍 Récupération des données du message...');
      fetch(`/api/config/autorole-embeds/fetch-message?channelId=${channelId || ''}&messageId=${messageId}`)
        .then(res => res.json())
        .then(data => {
          if (data && !data.error) {
            populateAutoroleEmbedForm(data);
          } else {
            showToast(`❌ Erreur : ${data.error || 'Impossible de récupérer ce message'}`, true);
          }
        })
        .catch(err => {
          showToast(`❌ Erreur réseau : ${err.message}`, true);
        });
    });
  }

  function populateAutoroleEmbedForm(item) {
    if (!item) return;

    const chanEl = document.getElementById('autorole-embed-channel');
    if (chanEl && item.channel_id) {
      chanEl.value = item.channel_id;
      if (chanEl.syncCustomSelect) chanEl.syncCustomSelect();
    }

    const msgEl = document.getElementById('autorole-embed-existing-msg');
    if (msgEl) msgEl.value = item.id || item.message_id || '';

    const titleEl = document.getElementById('autorole-embed-title');
    if (titleEl) {
      titleEl.value = item.title === '(Message Existant)' ? '' : (item.title || '');
      titleEl.dispatchEvent(new Event('input'));
    }

    const descEl = document.getElementById('autorole-embed-desc');
    if (descEl) {
      descEl.value = item.description === '(Pas d\'embed)' ? '' : (item.description || '');
      descEl.dispatchEvent(new Event('input'));
    }

    const colorEl = document.getElementById('autorole-embed-color');
    if (colorEl) {
      colorEl.value = item.color || '#5865F2';
      colorEl.dispatchEvent(new Event('input'));
    }

    const thumbEl = document.getElementById('autorole-embed-thumbnail');
    if (thumbEl) {
      thumbEl.value = item.thumbnail ? '1' : '0';
      thumbEl.dispatchEvent(new Event('change'));
    }

    const imgEl = document.getElementById('autorole-embed-image');
    if (imgEl) {
      imgEl.value = item.image_url || '';
      imgEl.dispatchEvent(new Event('input'));
    }

    const typeEl = document.getElementById('autorole-embed-type');
    if (typeEl) {
      typeEl.value = item.type || 'buttons';
      if (typeEl.syncCustomSelect) typeEl.syncCustomSelect();
      typeEl.dispatchEvent(new Event('change'));
    }

    setRequiredRoleSelect(document.getElementById('autorole-embed-required-role'), item.required_role_id);

    const modeEl = document.getElementById('autorole-embed-mode');
    if (modeEl) {
      modeEl.value = item.mode || 'normal';
      if (modeEl.syncCustomSelect) modeEl.syncCustomSelect();
      modeEl.dispatchEvent(new Event('change'));
    }

    autoroleButtonsList = (item.options || []).map(opt => ({
      role_id: opt.role_id,
      label: opt.label || '',
      emoji: opt.emoji || '',
      style: opt.style || 'PRIMARY'
    }));

    if (item.type === 'buttons') {
      autoroleSelectorsList = [];
    } else if (item.selectors && item.selectors.length > 0) {
      autoroleSelectorsList = item.selectors;
    } else if (item.options && item.options.length > 0) {
      autoroleSelectorsList = [{
        placeholder: 'Sélecteur de Rôle',
        type: item.type || 'select',
        mode: item.mode || 'normal',
        options: item.options
      }];
    } else {
      autoroleSelectorsList = [];
    }

    if (typeof renderSelectorsListUI === 'function') renderSelectorsListUI();
    if (typeof renderButtonsCreatorPreview === 'function') renderButtonsCreatorPreview();
    if (typeof updateAutorolePreview === 'function') updateAutorolePreview();
    showToast(`✏️ Message [${item.id || item.message_id}] entièrement chargé avec ses ${autoroleSelectorsList.length || autoroleButtonsList.length} sélecteurs/rôles !`);

    const formCard = document.getElementById('form-create-autorole-embed');
    if (formCard) formCard.scrollIntoView({ behavior: 'smooth' });
  }
  window.populateAutoroleEmbedForm = populateAutoroleEmbedForm;

  function renderAutoroleJoin(list) {
    const container = document.getElementById('autorole-join-list');
    container.innerHTML = '';
    if (list.length === 0) {
      container.innerHTML = '<li style="color: #8e9297; padding: 10px; font-style: italic;">Aucun rôle automatique configuré.</li>';
      return;
    }
    list.forEach(item => {
      const roleName = getRoleName(item.role_id);
      const li = document.createElement('li');
      li.className = 'shop-item';
      li.style.display = 'flex';
      li.style.justifyContent = 'space-between';
      li.style.alignItems = 'center';
      li.style.padding = '8px 12px';
      li.style.background = 'rgba(255, 255, 255, 0.05)';
      li.style.marginBottom = '5px';
      li.style.borderRadius = '4px';

      li.innerHTML = `
        <span style="font-weight: 500;"><i class="fa-solid fa-user-tag" style="color: #5865F2;"></i> ${roleName}</span>
        <button class="btn btn-delete btn-sm" style="padding: 4px 8px; font-size: 0.8rem;"><i class="fa-solid fa-trash"></i></button>
      `;

      li.querySelector('.btn-delete').addEventListener('click', () => {
        fetch('/api/config/autoroles-on-join/delete', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ role_id: item.role_id })
        })
        .then(res => res.json())
        .then(data => {
          if (data.success) {
            showToast('Rôle de join supprimé !');
            loadGuildConfiguration();
          } else {
            showToast('Erreur: ' + data.error, true);
          }
        })
        .catch(err => showToast(err.message, true));
      });

      container.appendChild(li);
    });
  }

  function renderAutoroleRole(list) {
    const container = document.getElementById('autorole-role-list');
    container.innerHTML = '';
    if (list.length === 0) {
      container.innerHTML = '<li style="color: #8e9297; padding: 10px; font-style: italic;">Aucune liaison de rôle configurée.</li>';
      return;
    }
    list.forEach(item => {
      const triggerName = getRoleName(item.trigger_role_id);
      const targetName = getRoleName(item.target_role_id);
      const li = document.createElement('li');
      li.className = 'shop-item';
      li.style.display = 'flex';
      li.style.justifyContent = 'space-between';
      li.style.alignItems = 'center';
      li.style.padding = '8px 12px';
      li.style.background = 'rgba(255, 255, 255, 0.05)';
      li.style.marginBottom = '5px';
      li.style.borderRadius = '4px';

      li.innerHTML = `
        <span style="font-size: 0.9rem;">
          <i class="fa-solid fa-tag" style="color: #E67E22;"></i> <strong>${triggerName}</strong> 
          <i class="fa-solid fa-arrow-right" style="margin: 0 5px; font-size: 0.8rem; color: #8e9297;"></i> 
          <strong>${targetName}</strong>
        </span>
        <button class="btn btn-delete btn-sm" style="padding: 4px 8px; font-size: 0.8rem;"><i class="fa-solid fa-trash"></i></button>
      `;

      li.querySelector('.btn-delete').addEventListener('click', () => {
        fetch('/api/config/autoroles-on-role/delete', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ trigger_role_id: item.trigger_role_id, target_role_id: item.target_role_id })
        })
        .then(res => res.json())
        .then(data => {
          if (data.success) {
            showToast('Liaison de rôle supprimée !');
            loadGuildConfiguration();
          } else {
            showToast('Erreur: ' + data.error, true);
          }
        })
        .catch(err => showToast(err.message, true));
      });

      container.appendChild(li);
    });
  }

  function renderActiveAutoroles(list) {
    const container = document.getElementById('active-autoroles-container');
    if (!container) return;
    container.innerHTML = '';

    const autorolesOnly = (list || []).filter(item => item && item.options && item.options.length > 0);
    
    if (autorolesOnly.length === 0) {
      container.innerHTML = '<p style="color: #8e9297; text-align: center; font-style: italic;">Aucun rôle réaction actif.</p>';
      return;
    }

    autorolesOnly.forEach(item => {
      try {
        const channelName = getChannelName(item.channel_id);
        const card = document.createElement('div');
        card.className = 'card';
        card.style.background = 'rgba(255,255,255,0.03)';
        card.style.border = '1px solid rgba(255,255,255,0.08)';
        card.style.padding = '10px 14px';
        card.style.borderRadius = '6px';
        card.style.display = 'flex';
        card.style.justifyContent = 'space-between';
        card.style.alignItems = 'center';
        card.style.gap = '12px';

        card.innerHTML = `
          <h4 style="margin: 0; color: #fff; font-size: 0.92rem; font-weight: 600; flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${item.title || '(Message Existant)'}</h4>
          <div style="display: flex; gap: 6px; flex-shrink: 0;">
            <button type="button" class="btn btn-edit-embed btn-sm" style="padding: 5px 10px; font-size: 0.8rem; background: #3498db; color: #fff; border-radius: 4px; border: none; cursor: pointer;"><i class="fa-solid fa-pen-to-square"></i> Modifier</button>
            <button type="button" class="btn btn-delete btn-sm" style="padding: 5px 10px; font-size: 0.8rem; background: #da373c; color: #fff; border-radius: 4px; border: none; cursor: pointer;"><i class="fa-solid fa-trash"></i> Supprimer</button>
          </div>
        `;

        const editBtn = card.querySelector('.btn-edit-embed');
        if (editBtn) {
          editBtn.addEventListener('click', () => {
            const autoroleTabBtn = document.querySelector('.tab-btn[data-tab="tab-reactionroles"]');
            if (autoroleTabBtn) autoroleTabBtn.click();
            populateAutoroleEmbedForm(item);
          });
        }

        card.querySelector('.btn-delete').addEventListener('click', () => {
          if (!confirm('Voulez-vous vraiment supprimer ce rôle réaction ? Le message sera supprimé de Discord et de la base de données.')) return;
          fetch('/api/config/autorole-embeds/delete', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ message_id: item.message_id, channel_id: item.channel_id })
          })
          .then(res => res.json())
          .then(data => {
            if (data.success) {
              showToast('Rôle réaction supprimé !');
              loadGuildConfiguration();
            } else {
              showToast('Erreur: ' + data.error, true);
            }
          })
          .catch(err => showToast(err.message, true));
        });

        container.appendChild(card);
      } catch (err) {
        console.error('Error rendering active autorole item:', err, item);
      }
    });
  }

  function renderSimpleEmbedsSavedList(list, recurringList = []) {
    const containers = [
      document.getElementById('simple-embeds-saved-list'),
      document.getElementById('all-server-embeds-list')
    ].filter(Boolean);
    if (containers.length === 0) return;

    const combined = [
      ...(list || []),
      ...(recurringList || []).map(r => ({
        ...r,
        message_id: r.id,
        is_recurring: true
      }))
    ];

    containers.forEach(container => {
      container.innerHTML = '';

      if (combined.length === 0) {
        container.innerHTML = '<p style="color: #8e9297; font-style: italic; font-size: 0.85rem;">Aucun embed enregistré ou récurrent pour le moment. Créez-en un via le formulaire !</p>';
        return;
      }

      combined.forEach(item => {
        const channelName = typeof getChannelName === 'function' ? getChannelName(item.channel_id) : item.channel_id;
        const itemCard = document.createElement('div');
        itemCard.style.background = 'rgba(255,255,255,0.03)';
        itemCard.style.border = '1px solid rgba(255,255,255,0.08)';
        itemCard.style.padding = '10px 14px';
        itemCard.style.borderRadius = '8px';
        itemCard.style.display = 'flex';
        itemCard.style.alignItems = 'center';
        itemCard.style.justifyContent = 'space-between';
        itemCard.style.gap = '10px';

        const recurringBadge = item.is_recurring 
          ? `<span style="background: rgba(230, 126, 34, 0.2); color: #e67e22; border: 1px solid rgba(230, 126, 34, 0.4); padding: 2px 8px; border-radius: 12px; font-size: 0.75rem; font-weight: 700; margin-left: 8px;">🔁 Récurrent (${item.frequency || 'daily'} à ${item.send_time || '12:00'})</span>` 
          : '';

        itemCard.innerHTML = `
          <div style="display: flex; flex-direction: column; gap: 3px; flex: 1; min-width: 0;">
            <div style="font-weight: 600; color: #fff; font-size: 0.95rem; display: flex; align-items: center;">
              ${item.title || '(Sans titre)'} ${recurringBadge}
            </div>
            <div style="font-size: 0.8rem; color: #b9bbbe;">
              <i class="fa-solid fa-hashtag" style="color: #5865F2;"></i> <strong>${channelName}</strong> ${item.is_recurring ? '' : `· ID: <code>${item.message_id || item.id}</code>`}
            </div>
            <div style="font-size: 0.8rem; color: #8e9297; font-style: italic; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
              "${(item.description || '').slice(0, 70)}"
            </div>
          </div>
          <div style="display: flex; gap: 6px; align-items: center;">
            <button type="button" class="btn btn-sm btn-load-embed" style="background: #9b59b6; color: #fff; padding: 6px 12px; font-size: 0.82rem; border-radius: 6px; flex-shrink: 0; cursor: pointer;">
              <i class="fa-solid fa-download"></i> Charger dans l'Éditeur
            </button>
            <button type="button" class="btn btn-sm btn-delete-saved-embed" style="background: #e74c3c; color: #fff; padding: 6px 10px; font-size: 0.82rem; border-radius: 6px; flex-shrink: 0; cursor: pointer;" title="Supprimer">
              <i class="fa-solid fa-trash"></i>
            </button>
          </div>
        `;

        itemCard.querySelector('.btn-load-embed').addEventListener('click', () => {
          safeSetVal('simple_embed_channel', item.channel_id);
          if (!item.is_recurring) safeSetVal('simple_embed_edit_msg_id', item.message_id || item.id);
          safeSetVal('simple_embed_title', item.title || '');
          safeSetVal('simple_embed_desc', item.description || '');
          safeSetVal('simple_embed_color', item.color || '#5865F2');
          safeSetVal('simple_embed_image', item.image_url || item.image || '');
          safeSetVal('simple_embed_thumbnail', item.thumbnail_url || (item.thumbnail ? 'server' : 'none'));
          safeSetVal('simple_embed_author_name', item.author_name || '');
          safeSetVal('simple_embed_author_icon', item.author_icon || '');
          safeSetVal('simple_embed_footer_text', item.footer_text || item.footer || '');
          if (item.ping_type) safeSetVal('simple_embed_ping', item.ping_type);
          if (item.frequency) safeSetVal('simple_embed_recurring_freq', item.frequency);
          if (item.send_time) safeSetVal('simple_embed_send_time', item.send_time);

          if (typeof updatePreview === 'function') updatePreview();

          const formEl = document.getElementById('form-simple-embed');
          if (formEl) formEl.scrollIntoView({ behavior: 'smooth' });
          showToast('Embed chargé dans l\'éditeur !');
        });

        itemCard.querySelector('.btn-delete-saved-embed').addEventListener('click', () => {
          if (item.is_recurring) {
            if (!confirm('Supprimer ce message récurrent ?')) return;
            fetch('/api/config/recurring-embeds/delete', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ id: item.id })
            })
            .then(res => res.json())
            .then(data => {
              if (data.success) {
                showToast('Message récurrent supprimé !');
                itemCard.remove();
                if (typeof loadAllServerEmbeds === 'function') loadAllServerEmbeds();
                if (typeof loadGuildConfiguration === 'function') loadGuildConfiguration();
              } else {
                showToast('Erreur: ' + (data.error || 'Impossible de supprimer'), true);
              }
            })
            .catch(err => showToast(err.message, true));
          } else {
            if (!confirm('Supprimer cet embed de la liste / de Discord ?')) return;
            fetch('/api/config/autorole-embeds/delete', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ message_id: item.message_id || item.id, channel_id: item.channel_id })
            })
            .then(res => res.json())
            .then(data => {
              if (data.success) {
                showToast('Embed supprimé !');
                itemCard.remove();
                if (typeof loadAllServerEmbeds === 'function') loadAllServerEmbeds();
                if (typeof loadGuildConfiguration === 'function') loadGuildConfiguration();
              } else {
                showToast('Erreur: ' + (data.error || 'Impossible de supprimer'), true);
              }
            })
            .catch(err => showToast(err.message, true));
          }
        });

        container.appendChild(itemCard);
      });
    });
  }

  function loadAllServerEmbeds() {
    const container = document.getElementById('all-server-embeds-list') || document.getElementById('simple-embeds-saved-list');
    if (!container) return;

    container.innerHTML = '<p style="color: #8e9297; font-style: italic;"><i class="fa-solid fa-spinner fa-spin"></i> Chargement des messages embeds du serveur...</p>';

    const guildId = document.getElementById('guild-select')?.value || (typeof guildSelect !== 'undefined' ? guildSelect?.value : null);
    const targetUrl = guildId ? `/api/config/embeds/all-server-embeds?guildId=${guildId}` : '/api/config/embeds/all-server-embeds';

    fetch(targetUrl)
      .then(res => res.json())
      .then(data => {
        if (!Array.isArray(data)) {
          container.innerHTML = '<p style="color: #e74c3c; font-style: italic;">Erreur lors du chargement des embeds.</p>';
          return;
        }
        renderAllServerEmbeds(data);
      })
      .catch(err => {
        console.error('Erreur loadAllServerEmbeds:', err);
        container.innerHTML = '<p style="color: #e74c3c; font-style: italic;">Erreur réseau lors de la récupération des embeds.</p>';
      });
  }
  window.loadAllServerEmbeds = loadAllServerEmbeds;

  function renderAllServerEmbeds(list) {
    const containers = [
      document.getElementById('all-server-embeds-list'),
      document.getElementById('simple-embeds-saved-list')
    ].filter(Boolean);

    if (containers.length === 0) return;

    containers.forEach(container => {
      container.innerHTML = '';

      if (!list || list.length === 0) {
        container.innerHTML = '<p style="color: #8e9297; font-style: italic; font-size: 0.85rem;">Aucun embed trouvé ou récurrent pour le moment sur ce serveur.</p>';
        return;
      }

      list.forEach(item => {
        const channelName = item.channel_name || (typeof getChannelName === 'function' ? getChannelName(item.channel_id) : item.channel_id);
        const itemCard = document.createElement('div');
        itemCard.style.background = 'rgba(255,255,255,0.03)';
        itemCard.style.border = '1px solid rgba(255,255,255,0.08)';
        itemCard.style.padding = '12px 16px';
        itemCard.style.borderRadius = '8px';
        itemCard.style.display = 'flex';
        itemCard.style.alignItems = 'center';
        itemCard.style.justifyContent = 'space-between';
        itemCard.style.gap = '12px';

        const recurringBadge = item.is_recurring 
          ? `<span style="background: rgba(230, 126, 34, 0.2); color: #e67e22; border: 1px solid rgba(230, 126, 34, 0.4); padding: 3px 10px; border-radius: 12px; font-size: 0.75rem; font-weight: 700; margin-left: 8px;">🔁 Récurrent (${item.frequency || 'daily'} à ${item.send_time || '12:00'})</span>` 
          : '<span style="background: rgba(88, 101, 242, 0.2); color: #5865F2; border: 1px solid rgba(88, 101, 242, 0.4); padding: 3px 10px; border-radius: 12px; font-size: 0.75rem; font-weight: 700; margin-left: 8px;">📌 Embed Salon</span>';

        itemCard.innerHTML = `
          <div style="display: flex; flex-direction: column; gap: 4px; flex: 1; min-width: 0;">
            <div style="font-weight: 700; color: #fff; font-size: 0.95rem; display: flex; align-items: center; flex-wrap: wrap; gap: 6px;">
              ${item.title || '(Sans titre)'} ${recurringBadge}
            </div>
            <div style="font-size: 0.82rem; color: #b9bbbe;">
              <i class="fa-solid fa-hashtag" style="color: #5865F2;"></i> <strong>${channelName}</strong> ${item.is_recurring ? '' : `· ID: <code>${item.id}</code>`}
            </div>
            <div style="font-size: 0.8rem; color: #8e9297; font-style: italic; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
              "${(item.description || '').slice(0, 80)}"
            </div>
          </div>
          <div style="display: flex; gap: 8px; align-items: center;">
            <button type="button" class="btn btn-sm btn-load-embed" style="background: #9b59b6; color: #fff; padding: 6px 14px; font-size: 0.82rem; border-radius: 6px; flex-shrink: 0; cursor: pointer; font-weight: 600;">
              <i class="fa-solid fa-download"></i> Charger dans l'Éditeur
            </button>
            <button type="button" class="btn btn-sm btn-delete-saved-embed" style="background: #e74c3c; color: #fff; padding: 6px 10px; font-size: 0.82rem; border-radius: 6px; flex-shrink: 0; cursor: pointer;" title="Supprimer">
              <i class="fa-solid fa-trash"></i>
            </button>
          </div>
        `;

        itemCard.querySelector('.btn-load-embed').addEventListener('click', () => {
          const tabBtn = document.querySelector('.tab-btn[data-tab="tab-embed-sender"]');
          if (tabBtn) tabBtn.click();

          safeSetVal('simple_embed_channel', item.channel_id);
          if (!item.is_recurring) {
            safeSetVal('simple_embed_edit_msg_id', item.id || item.message_id || '');
            safeSetVal('simple_embed_send_mode', 'now');
            const recGroup = document.getElementById('group_simple_embed_recurring_options');
            if (recGroup) recGroup.style.display = 'none';
          } else {
            safeSetVal('simple_embed_edit_msg_id', '');
            safeSetVal('simple_embed_send_mode', 'recurring');
            if (item.frequency) safeSetVal('simple_embed_frequency', item.frequency);
            if (item.send_time) safeSetVal('simple_embed_time', item.send_time);
            const recGroup = document.getElementById('group_simple_embed_recurring_options');
            if (recGroup) recGroup.style.display = 'block';
          }

          safeSetVal('simple-embed-preview-title', item.title || '');
          safeSetVal('simple-embed-preview-desc', item.description || '');
          safeSetVal('simple_embed_color', item.color || '#5865F2');
          safeSetVal('simple_embed_image', item.image || item.image_url || '');
          safeSetVal('simple-embed-preview-author-name', item.author_name || '');
          safeSetVal('simple_embed_author_icon', item.author_icon || '');
          safeSetVal('simple-embed-preview-footer-text', item.footer || item.footer_text || '');
          if (item.ping_type) safeSetVal('simple_embed_ping', item.ping_type);

          if (typeof updatePreview === 'function') updatePreview();

          const formEl = document.getElementById('form-simple-embed');
          if (formEl) formEl.scrollIntoView({ behavior: 'smooth' });
          if (typeof showToast === 'function') showToast('Embed chargé dans l\'éditeur !');
        });

        itemCard.querySelector('.btn-delete-saved-embed').addEventListener('click', () => {
          if (item.is_recurring) {
            if (!confirm('Supprimer ce message récurrent ?')) return;
            fetch('/api/config/recurring-embeds/delete', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ id: item.id })
            })
            .then(res => res.json())
            .then(data => {
              if (data.success) {
                if (typeof showToast === 'function') showToast('Message récurrent supprimé !');
                loadAllServerEmbeds();
                if (typeof loadGuildConfiguration === 'function') loadGuildConfiguration();
              } else {
                if (typeof showToast === 'function') showToast('Erreur: ' + data.error, true);
              }
            });
          } else {
            if (!confirm('Supprimer cet embed de la liste ?')) return;
            fetch('/api/config/autorole-embeds/delete', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ message_id: item.id, channel_id: item.channel_id })
            })
            .then(res => res.json())
            .then(data => {
              if (data.success) {
                if (typeof showToast === 'function') showToast('Embed supprimé !');
                loadAllServerEmbeds();
                if (typeof loadGuildConfiguration === 'function') loadGuildConfiguration();
              } else {
                if (typeof showToast === 'function') showToast('Erreur: ' + data.error, true);
              }
            });
          }
        });

        container.appendChild(itemCard);
      });
    });
  }
  window.renderAllServerEmbeds = renderAllServerEmbeds;

  document.addEventListener('click', (e) => {
    if (e.target && (e.target.id === 'btn-refresh-all-embeds' || e.target.closest('#btn-refresh-all-embeds'))) {
      loadAllServerEmbeds();
    }
    const tabBtn = e.target.closest('.tab-btn[data-tab="tab-embed-sender"]');
    if (tabBtn && typeof loadAllServerEmbeds === 'function') {
      loadAllServerEmbeds();
    }
  });

  // --- RENDERS POUR AUTO-THREAD ---

  let autothreadChannelsList = [];

  function renderAutoThreadChannels(list) {
    autothreadChannelsList = list;
    const container = document.getElementById('autothread-channels-list-tbody');
    container.innerHTML = '';
    if (list.length === 0) {
      container.innerHTML = '<tr><td colspan="3" style="color: #8e9297; text-align: center; font-style: italic; padding: 15px;">Aucun salon Auto-Thread configuré.</td></tr>';
      return;
    }
    list.forEach(item => {
      const channelName = getChannelName(item.channel_id);
      const tr = document.createElement('tr');
      
      const typeLabel = [item.image_only === 1 ? (item.allow_video === 0 ? '🖼️ Images seulement' : '🖼️ Images et vidéos') : '💬 Tous les messages', item.create_thread === 0 ? 'sans fil' : 'avec un fil'].join(' · ');

      tr.innerHTML = `
        <td style="font-weight: 600;"><i class="fa-solid fa-hashtag" style="color: #7289da;"></i> ${channelName}</td>
        <td><span class="badge" style="background: rgba(114, 137, 218, 0.2); color: #7289da; padding: 4px 8px; border-radius: 4px;">${typeLabel}</span></td>
        <td>
          <button class="btn btn-delete btn-sm" style="padding: 4px 8px; font-size: 0.8rem;"><i class="fa-solid fa-trash"></i> Retirer</button>
        </td>
      `;

      tr.querySelector('.btn-delete').addEventListener('click', () => {
        if (!confirm('Voulez-vous désactiver l\'Auto-Thread pour ce salon ?')) return;
        const updatedList = autothreadChannelsList.filter(ch => ch.channel_id !== item.channel_id);
        saveAutoThreadChannels(updatedList);
      });

      container.appendChild(tr);
    });
  }

  function saveAutoThreadChannels(channels) {
    fetch('/api/config/autothread', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ channels })
    })
    .then(res => res.json())
    .then(data => {
      if (data.success) {
        showToast('Configuration Auto-Thread mise à jour !');
        renderAutoThreadChannels(channels);
      } else {
        showToast('Erreur: ' + data.error, true);
      }
    })
    .catch(err => showToast(err.message, true));
  }

  // --- RENDERS POUR COUNTING ---

  function renderCountingChannels(list) {
    const container = document.getElementById('counting-channels-list-tbody');
    if (!container) return;
    container.innerHTML = '';
    if (list.length === 0) {
      container.innerHTML = '<tr><td colspan="8" style="color: #8e9297; text-align: center; font-style: italic; padding: 15px;">Aucun salon de comptage configuré.</td></tr>';
      return;
    }
    list.forEach(item => {
      const channelName = getChannelName(item.channel_id);
      const tr = document.createElement('tr');
      
      const modeLabel = item.mode === 'math' ? 'Mathématique' : (item.mode === 'reverse' ? 'Inversé' : 'Normal');

      const emojiSuccess = item.emoji_success || '✅';
      const emojiError = item.emoji_error || '❌';
      const emojiHighscore = item.emoji_highscore || '🏆';
      const emojiChance = item.emoji_chance || '🍀';

      tr.innerHTML = `
        <td style="font-weight: 600;"><i class="fa-solid fa-hashtag" style="color: #7289da;"></i> ${channelName}</td>
        <td><span class="badge" style="background: rgba(114, 137, 218, 0.2); color: #7289da; padding: 4px 8px; border-radius: 4px;">${modeLabel}</span></td>
        <td style="font-weight: bold; color: #fff;">${item.current_number}</td>
        <td>${item.start_number}</td>
        <td style="font-weight: bold; color: #2ecc71;">${item.high_score}</td>
        <td><span title="Succès: ${emojiSuccess} | Erreur: ${emojiError} | Record: ${emojiHighscore} | Chance: ${emojiChance}">${emojiSuccess} ${emojiError} ${emojiHighscore} ${emojiChance}</span></td>
        <td>${item.last_user_id ? `<@${item.last_user_id}>` : '<span style="color:#8e9297; font-style:italic;">Aucun</span>'}</td>
        <td>
          <button class="btn btn-delete btn-sm" style="padding: 4px 8px; font-size: 0.8rem;"><i class="fa-solid fa-trash"></i> Retirer</button>
        </td>
      `;

      tr.querySelector('.btn-delete').addEventListener('click', () => {
        if (!confirm('Voulez-vous supprimer ce salon de comptage ? Les statistiques et le record seront effacés.')) return;
        fetch('/api/config/counting/delete', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ channel_id: item.channel_id })
        })
        .then(res => res.json())
        .then(data => {
          if (data.success) {
            showToast('Salon de comptage retiré !');
            loadGuildConfiguration();
          } else {
            showToast('Erreur: ' + data.error, true);
          }
        })
        .catch(err => showToast(err.message, true));
      });

      container.appendChild(tr);
    });
  }

  function getRoleName(roleId) {
    if (!roleId) return 'Aucun rôle';
    const ids = String(roleId).split(',').map(s => s.trim()).filter(Boolean);
    if (ids.length === 0) return 'Aucun rôle';
    const names = ids.map(id => {
      const role = (typeof rolesList !== 'undefined' && Array.isArray(rolesList)) ? rolesList.find(r => String(r.id) === String(id)) : null;
      return role ? role.name : id;
    });
    return names.join(' + ');
  }

  function getChannelName(channelId) {
    const chan = channelsList.find(c => c.id === channelId);
    return chan ? chan.name : channelId;
  }

  function makeSelectSearchable(selectElement) {
    if (!selectElement) return;
    if (selectElement.multiple) return;
    if (selectElement.dataset.searchableTransformed) return;
    selectElement.dataset.searchableTransformed = 'true';

    // Cacher le sélecteur natif
    selectElement.style.display = 'none';

    // Créer le wrapper
    const wrapper = document.createElement('div');
    wrapper.className = 'custom-select-wrapper';
    selectElement.parentNode.insertBefore(wrapper, selectElement);
    wrapper.appendChild(selectElement);

    // Créer le déclencheur (bouton)
    const trigger = document.createElement('div');
    trigger.className = 'custom-select-trigger';
    
    const triggerText = document.createElement('span');
    triggerText.textContent = selectElement.options[selectElement.selectedIndex]?.text || 'Sélectionner...';
    trigger.appendChild(triggerText);

    const icon = document.createElement('i');
    icon.className = 'fa-solid fa-chevron-down';
    trigger.appendChild(icon);
    wrapper.appendChild(trigger);

    // Créer le panneau des options
    const panel = document.createElement('div');
    panel.className = 'custom-select-options-panel';

    // Créer la barre de recherche
    const searchWrapper = document.createElement('div');
    searchWrapper.className = 'custom-select-search-wrapper';
    
    const searchIcon = document.createElement('i');
    searchIcon.className = 'fa-solid fa-magnifying-glass';
    searchWrapper.appendChild(searchIcon);

    const searchInput = document.createElement('input');
    searchInput.type = 'text';
    searchInput.placeholder = 'Rechercher...';
    searchInput.className = 'custom-select-search-input';
    searchWrapper.appendChild(searchInput);
    panel.appendChild(searchWrapper);

    // Créer la liste des options
    const optionsList = document.createElement('div');
    optionsList.className = 'custom-select-options-list';
    panel.appendChild(optionsList);
    wrapper.appendChild(panel);

    function renderOptions() {
      optionsList.innerHTML = '';
      const query = searchInput.value.toLowerCase().trim();
      
      Array.from(selectElement.options).forEach((opt, idx) => {
        const text = opt.text;
        if (query && opt.value !== '' && !text.toLowerCase().includes(query)) return;

        const item = document.createElement('div');
        item.className = 'custom-select-option-item';
        if (opt.selected) {
          item.classList.add('selected');
        }
        item.textContent = text;
        item.dataset.value = opt.value;

        item.addEventListener('click', () => {
          selectElement.selectedIndex = idx;
          triggerText.textContent = text;
          
          optionsList.querySelectorAll('.custom-select-option-item').forEach(el => el.classList.remove('selected'));
          item.classList.add('selected');
          
          selectElement.dispatchEvent(new Event('change'));
          wrapper.classList.remove('open');
        });

        optionsList.appendChild(item);
      });

      if (optionsList.children.length === 0) {
        const noResult = document.createElement('div');
        noResult.className = 'custom-select-option-item';
        noResult.style.color = '#72767d';
        noResult.style.cursor = 'default';
        noResult.textContent = 'Aucun résultat';
        optionsList.appendChild(noResult);
      }
    }

    trigger.addEventListener('click', (e) => {
      e.stopPropagation();
      document.querySelectorAll('.custom-select-wrapper').forEach(w => {
        if (w !== wrapper) w.classList.remove('open');
      });

      wrapper.classList.toggle('open');
      if (wrapper.classList.contains('open')) {
        renderOptions();
        searchInput.value = '';
        searchInput.focus();
      }
    });

    searchInput.addEventListener('input', renderOptions);

    document.addEventListener('click', (e) => {
      if (!wrapper.contains(e.target)) {
        wrapper.classList.remove('open');
      }
    });

    // Synchronisation en cas de changement manuel
    selectElement.addEventListener('change', () => {
      triggerText.textContent = selectElement.options[selectElement.selectedIndex]?.text || 'Sélectionner...';
    });

    selectElement.syncCustomSelect = () => {
      triggerText.textContent = selectElement.options[selectElement.selectedIndex]?.text || 'Sélectionner...';
      if (wrapper.classList.contains('open')) {
        renderOptions();
      }
    };
  }

  function makeSelectMultiple(selectElement) {
    if (!selectElement) return;
    if (!selectElement.multiple) return;
    if (selectElement.dataset.searchableTransformed) return;
    selectElement.dataset.searchableTransformed = 'true';

    // Cacher le sélecteur natif
    selectElement.style.display = 'none';

    // Créer le wrapper
    const wrapper = document.createElement('div');
    wrapper.className = 'custom-select-wrapper multiple';
    selectElement.parentNode.insertBefore(wrapper, selectElement);
    wrapper.appendChild(selectElement);

    // Créer le déclencheur (bouton)
    const trigger = document.createElement('div');
    trigger.className = 'custom-select-trigger';
    
    const triggerText = document.createElement('span');
    trigger.appendChild(triggerText);

    const icon = document.createElement('i');
    icon.className = 'fa-solid fa-chevron-down';
    trigger.appendChild(icon);
    wrapper.appendChild(trigger);

    // Créer le panneau des options
    const panel = document.createElement('div');
    panel.className = 'custom-select-options-panel';

    // Créer la barre de recherche
    const searchWrapper = document.createElement('div');
    searchWrapper.className = 'custom-select-search-wrapper';
    
    const searchIcon = document.createElement('i');
    searchIcon.className = 'fa-solid fa-magnifying-glass';
    searchWrapper.appendChild(searchIcon);

    const searchInput = document.createElement('input');
    searchInput.type = 'text';
    searchInput.placeholder = 'Rechercher...';
    searchInput.className = 'custom-select-search-input';
    searchWrapper.appendChild(searchInput);
    panel.appendChild(searchWrapper);

    // Créer la liste des options
    const optionsList = document.createElement('div');
    optionsList.className = 'custom-select-options-list';
    panel.appendChild(optionsList);
    wrapper.appendChild(panel);

    function updateTriggerText() {
      const selectedOptions = Array.from(selectElement.selectedOptions);
      if (selectedOptions.length === 0) {
        triggerText.textContent = 'Aucun sélectionné...';
        triggerText.style.color = '#72767d';
      } else {
        triggerText.textContent = selectedOptions.map(opt => opt.text).join(', ');
        triggerText.style.color = '#fff';
      }
    }

    function renderOptions() {
      optionsList.innerHTML = '';
      const filter = searchInput.value.toLowerCase().trim();
      let count = 0;

      Array.from(selectElement.options).forEach((option, idx) => {
        if (!option.value) return; // ignorer les placeholders vides

        if (!filter || option.text.toLowerCase().includes(filter)) {
          count++;
          const item = document.createElement('div');
          item.className = 'custom-select-option-item';
          item.style.display = 'flex';
          item.style.alignItems = 'center';
          item.style.gap = '10px';
          
          const checkbox = document.createElement('input');
          checkbox.type = 'checkbox';
          checkbox.checked = option.selected;
          checkbox.style.cursor = 'pointer';
          
          item.appendChild(checkbox);

          const roleId = option.value;
          const roleObj = (typeof rolesList !== 'undefined' && Array.isArray(rolesList)) ? rolesList.find(r => String(r.id) === String(roleId)) : null;
          if (roleObj && roleObj.color && roleObj.color !== 0) {
            const hexColor = `#${roleObj.color.toString(16).padStart(6, '0')}`;
            const dot = document.createElement('span');
            dot.style.cssText = `width: 8px; height: 8px; border-radius: 50%; background: ${hexColor}; flex-shrink: 0; display: inline-block;`;
            item.appendChild(dot);
          }
          
          const labelSpan = document.createElement('span');
          labelSpan.textContent = option.text;
          
          item.appendChild(labelSpan);

          if (option.selected) {
            item.classList.add('selected');
          }

          item.addEventListener('click', (e) => {
            e.stopPropagation();
            option.selected = !option.selected;
            checkbox.checked = option.selected;
            item.classList.toggle('selected', option.selected);
            updateTriggerText();
            selectElement.dispatchEvent(new Event('change'));
          });

          checkbox.addEventListener('click', (e) => {
            e.stopPropagation();
            option.selected = checkbox.checked;
            item.classList.toggle('selected', checkbox.checked);
            updateTriggerText();
            selectElement.dispatchEvent(new Event('change'));
          });

          optionsList.appendChild(item);
        }
      });

      if (count === 0) {
        const noResult = document.createElement('div');
        noResult.className = 'custom-select-option-item';
        noResult.style.color = '#72767d';
        noResult.style.cursor = 'default';
        noResult.textContent = 'Aucun résultat';
        optionsList.appendChild(noResult);
      }
    }

    trigger.addEventListener('click', (e) => {
      e.stopPropagation();
      document.querySelectorAll('.custom-select-wrapper').forEach(w => {
        if (w !== wrapper) w.classList.remove('open');
      });

      wrapper.classList.toggle('open');
      if (wrapper.classList.contains('open')) {
        renderOptions();
        searchInput.value = '';
        searchInput.focus();
      }
    });

    searchInput.addEventListener('input', renderOptions);

    document.addEventListener('click', (e) => {
      if (!wrapper.contains(e.target)) {
        wrapper.classList.remove('open');
      }
    });

    selectElement.addEventListener('change', () => {
      updateTriggerText();
    });

    selectElement.syncCustomSelect = () => {
      updateTriggerText();
      if (wrapper.classList.contains('open')) {
        renderOptions();
      }
    };

    updateTriggerText();
  }

  function initializeSearchableSelects() {
    const selectors = ['.role-select', '.channel-select', '.announce-channel-select', '.custom-select'];
    selectors.forEach(selector => {
      document.querySelectorAll(selector).forEach(select => {
        if (select.multiple) {
          makeSelectMultiple(select);
        } else {
          makeSelectSearchable(select);
        }
      });
    });
  }

  function updateXpCurvePreview() {
    const base = parseInt(document.getElementById('curve_base').value) || 600;
    const step = parseInt(document.getElementById('curve_step').value) || 0;
    const power = parseFloat(document.getElementById('curve_power').value) || 1.5;
    const need = l => Math.max(1, Math.round(base + step * Math.pow(Math.max(0, l), power)));
    const previewDiv = document.getElementById('xp-curve-preview');
    if (!previewDiv) return;

    previewDiv.innerHTML = '';
    const levelsToShow = [1, 2, 3, 4, 5, 10, 15, 20, 25, 30, 40, 50];
    levelsToShow.forEach(lvl => {
      // XP totale depuis le niveau 0 pour atteindre ce niveau
      let xpRequired = 0;
      for (let l = 0; l < lvl; l++) xpRequired += need(l);
      const card = document.createElement('div');
      card.style.background = 'rgba(255, 255, 255, 0.03)';
      card.style.border = '1px solid rgba(255, 255, 255, 0.04)';
      card.style.borderRadius = '6px';
      card.style.padding = '6px 8px';
      card.style.textAlign = 'center';
      card.innerHTML = `
        <div style="font-size: 0.72rem; opacity: 0.6; margin-bottom: 2px;">Niveau ${lvl}</div>
        <div style="font-size: 0.8rem; font-weight: 600; color: #00d2d3;">${xpRequired.toLocaleString('fr-FR')} XP</div>
        <div style="font-size: 0.68rem; opacity: 0.55;">≈ ${Math.round(xpRequired / 20).toLocaleString('fr-FR')} messages</div>
      `;
      previewDiv.appendChild(card);
    });
  }

  // Attach input event listeners for real-time recalculation
  ['curve_base', 'curve_step', 'curve_power'].forEach(id => document.getElementById(id)?.addEventListener('input', updateXpCurvePreview));

  // --- CONFIGURATION DES RECOMPENSES D'ACTIONS ---

  function updateActionRewardsForm() {
    const actionName = document.getElementById('reward_action_name').value;
    const reward = actionRewardsState.find(r => r.action_name === actionName);

    if (reward) {
      document.getElementById('reward_min_money').value = reward.min_money ?? 5;
      document.getElementById('reward_max_money').value = reward.max_money ?? 15;
      document.getElementById('reward_min_karma').value = reward.min_karma ?? 1;
      document.getElementById('reward_max_karma').value = reward.max_karma ?? 3;
    } else {
      document.getElementById('reward_min_money').value = 5;
      document.getElementById('reward_max_money').value = 15;
      document.getElementById('reward_min_karma').value = 1;
      document.getElementById('reward_max_karma').value = 3;
    }
  }

  const rewardActionSelect = document.getElementById('reward_action_name');
  if (rewardActionSelect) {
    rewardActionSelect.addEventListener('change', updateActionRewardsForm);
  }

  if (formActionRewards) {
    formActionRewards.addEventListener('submit', (e) => {
      e.preventDefault();
      const action_name = document.getElementById('reward_action_name').value;
      const data = {
        action_name,
        min_money: document.getElementById('reward_min_money').value,
        max_money: document.getElementById('reward_max_money').value,
        min_karma: document.getElementById('reward_min_karma').value,
        max_karma: document.getElementById('reward_max_karma').value
      };

      fetch('/api/config/action-rewards', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data)
      })
      .then(res => res.json())
      .then(resData => {
        if (resData.success) {
          showToast('Gains de l\'action mis à jour !');
          // Mettre à jour l'état local
          const index = actionRewardsState.findIndex(r => r.action_name === action_name);
          const updatedReward = {
            guild_id: guildSelect.value,
            action_name,
            min_money: parseInt(data.min_money),
            max_money: parseInt(data.max_money),
            min_karma: parseInt(data.min_karma),
            max_karma: parseInt(data.max_karma)
          };
          if (index !== -1) {
            actionRewardsState[index] = updatedReward;
          } else {
            actionRewardsState.push(updatedReward);
          }
        } else {
          showToast('Erreur: ' + resData.error, true);
        }
      })
      .catch(err => showToast('Erreur: ' + err.message, true));
    });
  }

  // --- ASSISTANT IA D'ADMINISTRATION ---
  const formAiChat = document.getElementById('form-ai-chat');
  const aiChatInput = document.getElementById('ai-chat-input');
  const aiChatMessages = document.getElementById('ai-chat-messages');

  if (formAiChat && aiChatInput && aiChatMessages) {
    formAiChat.addEventListener('submit', (e) => {
      e.preventDefault();
      const message = aiChatInput.value.trim();
      if (!message) return;

      // Vider le champ
      aiChatInput.value = '';

      // Ajouter le message de l'utilisateur dans l'interface
      const userBubble = document.createElement('div');
      userBubble.className = 'ai-message-bubble ai-user';
      userBubble.style.display = 'flex';
      userBubble.style.gap = '12px';
      userBubble.style.alignSelf = 'flex-end';
      userBubble.style.maxWidth = '80%';
      userBubble.style.flexDirection = 'row-reverse';
      userBubble.innerHTML = `
        <div style="width: 36px; height: 36px; background: #34495e; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-size: 1.1rem; flex-shrink: 0;">👤</div>
        <div style="background: rgba(52,152,219,0.15); padding: 12px 16px; border-radius: 16px 0 16px 16px; font-size: 0.92rem; line-height: 1.5; color: #e1e1e1;">
          ${message.replace(/</g, '&lt;').replace(/>/g, '&gt;')}
        </div>
      `;
      aiChatMessages.appendChild(userBubble);
      aiChatMessages.scrollTop = aiChatMessages.scrollHeight;

      // Ajouter l'indicateur d'écriture
      const typingBubble = document.createElement('div');
      typingBubble.id = 'ai-typing';
      typingBubble.className = 'ai-message-bubble ai-bot';
      typingBubble.style.display = 'flex';
      typingBubble.style.gap = '12px';
      typingBubble.style.alignSelf = 'flex-start';
      typingBubble.style.maxWidth = '80%';
      typingBubble.innerHTML = `
        <div style="width: 36px; height: 36px; background: #9b59b6; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-size: 1.1rem; flex-shrink: 0;">🤖</div>
        <div style="background: rgba(255,255,255,0.06); padding: 12px 16px; border-radius: 0 16px 16px 16px; font-size: 0.92rem; line-height: 1.5; color: #e1e1e1; font-style: italic;">
          En train d'analyser vos consignes... ⚙️
        </div>
      `;
      aiChatMessages.appendChild(typingBubble);
      aiChatMessages.scrollTop = aiChatMessages.scrollHeight;

      // Envoyer la requête au backend
      fetch('/api/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message })
      })
      .then(res => {
        if (!res.ok) {
          // Gestion des erreurs HTTP (ex: 403 Forbidden réservé owner)
          return res.json().then(errData => {
            throw new Error(errData.error || 'Erreur lors de la communication avec l\'IA.');
          });
        }
        return res.json();
      })
      .then(data => {
        // Enlever la bulle d'écriture
        const tb = document.getElementById('ai-typing');
        if (tb) tb.remove();

        // Afficher la réponse de l'IA
        const botBubble = document.createElement('div');
        botBubble.className = 'ai-message-bubble ai-bot';
        botBubble.style.display = 'flex';
        botBubble.style.gap = '12px';
        botBubble.style.alignSelf = 'flex-start';
        botBubble.style.maxWidth = '80%';
        
        let responseText = data.reply;
        if (data.actions && data.actions.length > 0) {
          responseText += `<br><br><div style="font-size: 0.82rem; color: #2ecc71; background: rgba(46,204,113,0.08); padding: 8px 12px; border-radius: 6px; border: 1px dashed rgba(46,204,113,0.3);">⚙️ <strong>Actions exécutées :</strong><ul style="margin: 5px 0 0 15px; padding: 0;">`;
          data.actions.forEach(act => {
            let actName = act.type;
            if (act.type === 'create_role') actName = `Création du rôle <strong>"${act.name}"</strong>`;
            if (act.type === 'delete_role') actName = `Suppression du rôle`;
            if (act.type === 'update_automod') actName = `Mise à jour des filtres d'auto-modération`;
            if (act.type === 'add_badword') actName = `Ajout du mot interdit <strong>"${act.word}"</strong>`;
            responseText += `<li>${actName}</li>`;
          });
          responseText += `</ul></div>`;
          
          // Rafraîchir les configurations locales puisque des actions ont été prises
          loadGuildConfiguration();
        }

        botBubble.innerHTML = `
          <div style="width: 36px; height: 36px; background: #9b59b6; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-size: 1.1rem; flex-shrink: 0;">🤖</div>
          <div style="background: rgba(255,255,255,0.06); padding: 12px 16px; border-radius: 0 16px 16px 16px; font-size: 0.92rem; line-height: 1.5; color: #e1e1e1;">
            ${responseText}
          </div>
        `;
        aiChatMessages.appendChild(botBubble);
        aiChatMessages.scrollTop = aiChatMessages.scrollHeight;
      })
      .catch(err => {
        // Enlever la bulle d'écriture
        const tb = document.getElementById('ai-typing');
        if (tb) tb.remove();

        const botBubble = document.createElement('div');
        botBubble.className = 'ai-message-bubble ai-bot';
        botBubble.style.display = 'flex';
        botBubble.style.gap = '12px';
        botBubble.style.alignSelf = 'flex-start';
        botBubble.style.maxWidth = '80%';
        botBubble.innerHTML = `
          <div style="width: 36px; height: 36px; background: #e74c3c; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-size: 1.1rem; flex-shrink: 0;">⚠️</div>
          <div style="background: rgba(231,76,60,0.1); border: 1px solid rgba(231,76,60,0.2); padding: 12px 16px; border-radius: 0 16px 16px 16px; font-size: 0.92rem; line-height: 1.5; color: #ff8080;">
            ${err.message}
          </div>
        `;
        aiChatMessages.appendChild(botBubble);
        aiChatMessages.scrollTop = aiChatMessages.scrollHeight;
      });
    });
  }

  // Bouton de réinitialisation de la mémoire IA
  const btnResetAiChat = document.getElementById('btn-reset-ai-chat');
  if (btnResetAiChat) {
    btnResetAiChat.addEventListener('click', () => {
      fetch('/api/ai/reset', { method: 'POST' })
        .then(res => res.json())
        .then(() => {
          showToast('🧠 Mémoire de l\'assistant IA réinitialisée !');
          if (aiChatMessages) {
            aiChatMessages.innerHTML = `
              <div class="ai-message-bubble ai-bot" style="display: flex; gap: 12px; align-self: flex-start; max-width: 80%;">
                <div style="width: 36px; height: 36px; background: #9b59b6; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-size: 1.1rem; flex-shrink: 0;">🤖</div>
                <div style="background: rgba(255,255,255,0.06); padding: 12px 16px; border-radius: 0 16px 16px 16px; font-size: 0.92rem; line-height: 1.5; color: #e1e1e1;">
                  Conversation réinitialisée ! 🔄<br><br>
                  <em>Je suis prêt pour de nouvelles instructions d'administration. Que souhaitez-vous faire ?</em>
                </div>
              </div>
            `;
          }
        })
        .catch(err => showToast(`Erreur : ${err.message}`, true));
    });
  }

  // Recherche dynamique dans le menu latéral
  const sidebarTabSearch = document.getElementById('sidebar-tab-search');
  if (sidebarTabSearch) {
    sidebarTabSearch.addEventListener('input', (e) => {
      const q = e.target.value.trim().toLowerCase();
      const categories = document.querySelectorAll('.sidebar-category');

      categories.forEach(cat => {
        let hasVisibleBtn = false;
        const btns = cat.querySelectorAll('.tab-btn');

        btns.forEach(btn => {
          const text = btn.textContent.toLowerCase();
          if (!q || text.includes(q)) {
            btn.style.display = 'flex';
            hasVisibleBtn = true;
          } else {
            btn.style.display = 'none';
          }
        });

        const title = cat.querySelector('.category-title');
        if (title) {
          title.style.display = hasVisibleBtn ? 'flex' : 'none';
        }
      });
    });
  }

  // --- Role Themes Configuration ---
  function loadRoleThemes() {
    fetch('/api/config/role-themes')
      .then(res => res.json())
      .then(themes => {
        renderRoleThemes(themes);
      })
      .catch(console.error);
  }

  function renderRoleThemes(themes) {
    const roleThemesList = document.getElementById('role-themes-list');
    if (!roleThemesList) return;

    if (themes.length === 0) {
      roleThemesList.innerHTML = '<tr><td colspan="3" class="text-center">Aucun thème par rôle configuré.</td></tr>';
      return;
    }

    roleThemesList.innerHTML = '';
    themes.forEach(item => {
      const tr = document.createElement('tr');
      const roleName = rolesList.find(r => r.id === item.role_id)?.name || `<@&${item.role_id}>`;

      tr.innerHTML = `
        <td><span class="role-badge">${roleName}</span></td>
        <td><span class="badge badge-info" style="background: rgba(0, 210, 227, 0.15); color: #00d2d3; padding: 4px 10px; border-radius: 4px; font-weight: 500; font-size: 0.8rem;">${item.theme_name.toUpperCase()}</span></td>
        <td><button class="btn btn-danger btn-delete-theme" data-role-id="${item.role_id}" data-theme-name="${item.theme_name}"><i class="fa-solid fa-trash-can"></i> Supprimer</button></td>
      `;

      tr.querySelector('.btn-delete-theme').addEventListener('click', () => {
        deleteRoleTheme(item.role_id, item.theme_name);
      });

      roleThemesList.appendChild(tr);
    });
  }

  const formAddRoleTheme = document.getElementById('form-add-role-theme');
  if (formAddRoleTheme) {
    formAddRoleTheme.addEventListener('submit', (e) => {
      e.preventDefault();
      const role_id = document.getElementById('theme_role').value;
      const theme_name = document.getElementById('theme_name_select').value;

      if (!role_id || !theme_name) return;

      fetch('/api/config/role-themes/add', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role_id, theme_name })
      })
        .then(res => res.json())
        .then(resData => {
          if (resData.success) {
            formAddRoleTheme.reset();
            const themeRoleSel = document.getElementById('theme_role');
            if (themeRoleSel && themeRoleSel.syncCustomSelect) themeRoleSel.syncCustomSelect();
            const themeNameSel = document.getElementById('theme_name_select');
            if (themeNameSel && themeNameSel.syncCustomSelect) themeNameSel.syncCustomSelect();
            
            loadRoleThemes();
            showToast('Thème associé au rôle avec succès !');
          } else {
            showToast('Erreur: ' + resData.error, true);
          }
        })
        .catch(err => showToast(err.message, true));
    });
  }

  function deleteRoleTheme(roleId, themeName) {
    if (!confirm('Voulez-vous vraiment supprimer cette association de thème ?')) return;

    fetch('/api/config/role-themes/delete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role_id: roleId, theme_name: themeName })
    })
      .then(res => res.json())
      .then(resData => {
        if (resData.success) {
          loadRoleThemes();
          showToast('Association de thème supprimée !');
        } else {
          showToast('Erreur: ' + resData.error, true);
        }
      })
      .catch(err => showToast(err.message, true));
  }

  // --- Émoji Picker pour Mot Caché ---
  let serverEmojis = [];

  function loadServerEmojis() {
    fetch('/api/emojis')
      .then(res => res.json())
      .then(emojis => {
        serverEmojis = emojis || [];
        renderEmojiPicker(document.getElementById('emoji-search-input')?.value || '');
      })
      .catch(err => {
        console.error('Erreur chargement émojis:', err);
        serverEmojis = [];
        renderEmojiPicker(document.getElementById('emoji-search-input')?.value || '');
      });
  }

  function renderEmojiPicker(searchQuery = '') {
    const grid = document.getElementById('emoji-picker-grid');
    if (!grid) return;

    grid.innerHTML = '';
    
    // Émojis standards par défaut
    const standardEmojis = ['🔍', '📝', '✨', '🏆', '🎉', '💡', '🔥', '🎲', '💬', '❤️', '⭐', '🚀', '🐱', '🐶', '🍕', '🍺', '👑', '💎', '🎨', '⚙️'];
    
    const filteredStandards = standardEmojis.filter(emoji => 
      emoji.includes(searchQuery) || searchQuery === ''
    );

    filteredStandards.forEach(emoji => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn-select-emoji';
      btn.style = 'background: none; border: none; font-size: 1.5rem; cursor: pointer; padding: 4px; border-radius: 4px; transition: transform 0.1s; display: flex; align-items: center; justify-content: center;';
      btn.innerHTML = emoji;
      btn.title = emoji;
      
      btn.addEventListener('mouseenter', () => btn.style.transform = 'scale(1.2)');
      btn.addEventListener('mouseleave', () => btn.style.transform = 'scale(1.0)');
      btn.addEventListener('click', () => {
        document.getElementById('game_letter_emoji').value = emoji;
        document.getElementById('emoji-picker-dropdown').style.display = 'none';
      });
      grid.appendChild(btn);
    });

    const queryLower = searchQuery.toLowerCase();
    const filteredServer = serverEmojis.filter(emoji => 
      emoji.name.toLowerCase().includes(queryLower)
    );

    filteredServer.forEach(emoji => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn-select-emoji';
      btn.style = 'background: none; border: none; cursor: pointer; padding: 4px; border-radius: 4px; transition: transform 0.1s; display: flex; align-items: center; justify-content: center;';
      btn.innerHTML = `<img src="${emoji.url}" alt="${emoji.name}" style="width: 28px; height: 28px; object-fit: contain;">`;
      btn.title = `:${emoji.name}:`;
      
      btn.addEventListener('mouseenter', () => btn.style.transform = 'scale(1.2)');
      btn.addEventListener('mouseleave', () => btn.style.transform = 'scale(1.0)');
      btn.addEventListener('click', () => {
        document.getElementById('game_letter_emoji').value = emoji.identifier;
        document.getElementById('emoji-picker-dropdown').style.display = 'none';
      });
      grid.appendChild(btn);
    });

    if (filteredStandards.length === 0 && filteredServer.length === 0) {
      grid.innerHTML = '<div style="grid-column: span 5; color: #72767d; font-size: 0.8rem; text-align: center; padding: 10px 0;">Aucun émoji</div>';
    }
  }

  // Bind du bouton d'ouverture
  const btnEmojiPicker = document.getElementById('btn-open-emoji-picker');
  const divEmojiDropdown = document.getElementById('emoji-picker-dropdown');
  
  if (btnEmojiPicker && divEmojiDropdown) {
    btnEmojiPicker.addEventListener('click', (e) => {
      e.stopPropagation();
      const isVisible = divEmojiDropdown.style.display === 'block';
      divEmojiDropdown.style.display = isVisible ? 'none' : 'block';
      if (!isVisible) {
        const searchInput = document.getElementById('emoji-search-input');
        if (searchInput) {
          searchInput.value = '';
          searchInput.focus();
        }
        loadServerEmojis();
      }
    });

    divEmojiDropdown.addEventListener('click', (e) => {
      e.stopPropagation();
    });

    document.addEventListener('click', () => {
      divEmojiDropdown.style.display = 'none';
    });

    const searchInput = document.getElementById('emoji-search-input');
    if (searchInput) {
      searchInput.addEventListener('input', (e) => {
        renderEmojiPicker(e.target.value);
      });
    }
  }

  // --- RENDERS ET GESTIONNAIRES IA MULTI-CLÉS ---

  function loadGlobalLogoPreview() {
    fetch('/api/bot/info', { cache: 'no-store' })
      .then(res => res.json())
      .then(info => {
        const preview = document.getElementById('global-logo-preview');
        if (preview && info.avatarURL) preview.src = info.avatarURL;
      })
      .catch(() => {});
  }

  function loadOwnerAiKeys() {
    const section = document.getElementById('tab-owner-admin');
    if (!window.currentUser || !window.currentUser.isBotOwner || !section) return;
    // Le formulaire des modèles est déplacé dans le panneau global : il n'existe plus de réglage par serveur.
    const modelCard = document.querySelector('#tab-ai #form-ai-config')?.closest('.card');
    if (modelCard && !section.contains(modelCard)) {
      const heading = section.querySelector('.section-title');
      const headingContainer = heading ? heading.parentElement : null;
      if (headingContainer) headingContainer.insertAdjacentElement('afterend', modelCard);
      else if (heading) heading.insertAdjacentElement('afterend', modelCard);
      else section.prepend(modelCard);
    }
    fetch('/api/config/ai', { cache: 'no-store' })
      .then(res => { if (!res.ok) throw new Error('Accès propriétaire requis'); return res.json(); })
      .then(data => {
        const config = data.config || {};
        document.getElementById('ai-usages')?.replaceChildren(...(data.usages || []).map(u => {
          const group = document.createElement('div'), label = document.createElement('label'), select = document.createElement('select'), help = document.createElement('small');
          group.className = 'form-group'; help.className = 'form-help';
          select.id = `ai_usage_${u.key}`; select.dataset.usage = u.key; label.htmlFor = select.id; label.textContent = `${u.label} :`; help.textContent = u.help;
          u.modes.forEach(([key, text]) => select.add(new Option(text, key)));
          select.value = u.value;
          group.append(label, select, help);
          return group;
        }));
        safeSetVal('ai_groq_text_model', config.groq_text_model || 'openai/gpt-oss-120b');
        safeSetVal('ai_groq_vision_model', config.groq_vision_model || 'qwen/qwen3.8-27b');
        safeSetVal('ai_groq_server_model', config.groq_server_model || 'openai/gpt-oss-120b');
        safeSetVal('ai_gemini_model', config.gemini_model || 'gemini-3.5-flash-lite');
        const modes = document.getElementById('ai_qotd_provider');
        if (modes) { modes.replaceChildren(...(data.qotdModes || []).map(([key, label]) => new Option(label, key))); safeSetVal('ai_qotd_provider', (data.qotdModes || []).some(([key]) => key === config.qotd_provider) ? config.qotd_provider : 'auto-gemini'); }
        const keys = document.getElementById('ai-qotd-keys');
        if (keys) keys.textContent = 'Clés actives : ' + [['gemini', 'Gemini'], ['groq', 'Groq'], ['nvidia', 'NVIDIA']].map(([key, label]) => `${(data.activeKeys || []).includes(key) ? '🟢' : '🔴'} ${label}`).join('  ') + '. Une IA sans clé est passée. Pour en ajouter une : « Ajouter une Clé d\'API », plus bas.';
      })
      .catch(err => showToast(err.message, true));
    fetch('/api/config/ai/nsfw', { cache: 'no-store' }).then(async res => {
      const data = await res.json(), box = document.getElementById('ai-nsfw-models');
      if (!res.ok || !box) return;
      const all = [...new Set([...(data.available || []), ...data.chosen])];
      box.replaceChildren(...['Premier choix', 'Deuxième choix', 'Troisième choix'].map((text, i) => {
        const group = document.createElement('div'), label = document.createElement('label'), select = document.createElement('select');
        group.className = 'form-group'; select.id = `ai_nsfw_${i}`; label.htmlFor = select.id; label.textContent = `${text} :`;
        if (i) select.add(new Option('Aucun', ''));
        all.forEach(m => select.add(new Option(data.available.length && !data.available.includes(m) ? `${m} (plus disponible)` : m, m)));
        select.value = data.chosen[i] || '';
        group.append(label, select);
        return group;
      }));
      document.getElementById('ai-nsfw-result').textContent = data.error ? `⚠️ Liste des modèles indisponible : ${data.error}` : '';
    }).catch(() => {});
    fetch('/api/config/ai/keys', { cache: 'no-store' })
      .then(res => { if (!res.ok) throw new Error('Accès propriétaire requis'); return res.json(); })
      .then(data => renderAiKeys(data.keys || []))
      .catch(err => showToast(err.message, true));
  }

  function renderAiKeys(keys) {
    const tbody = document.getElementById('ai-keys-list-tbody');
    if (!tbody) return;
    tbody.innerHTML = '';

    if (keys.length === 0) {
      tbody.innerHTML = '<tr><td colspan="6" class="text-center" style="color: #8e9297; padding: 15px; font-style: italic;">Aucune clé d\'API configurée. Le bot utilisera le service gratuit Pollinations AI.</td></tr>';
      return;
    }

    keys.forEach(k => {
      const tr = document.createElement('tr');

      const tdProvider = document.createElement('td');
      let providerBadge = '<span class="badge" style="background: rgba(230,126,34,0.2); color: #e67e22; padding: 4px 8px; border-radius: 4px; font-weight: bold;">⚡ Groq API</span>';
      if (k.provider === 'gemini') {
        providerBadge = '<span class="badge" style="background: rgba(52,152,219,0.2); color: #3498db; padding: 4px 8px; border-radius: 4px; font-weight: bold;">✨ Gemini API</span>';
      } else if (k.provider === 'nvidia') {
        providerBadge = '<span class="badge" style="background: rgba(118,185,0,0.2); color: #9ad62b; padding: 4px 8px; border-radius: 4px; font-weight: bold;">🟢 NVIDIA API</span>';
      } else if (k.provider === 'ollama') {
        providerBadge = '<span class="badge" style="background: rgba(155,89,182,0.2); color: #9b59b6; padding: 4px 8px; border-radius: 4px; font-weight: bold;">🏠 Ollama Local</span>';      }
      tdProvider.innerHTML = providerBadge;

      const tdCategory = document.createElement('td');
      let catText = '🌐 Tous les générateurs';
      if (k.category === 'text') catText = '💬 Texte (Actions/Chat)';
      if (k.category === 'vision') catText = '👁️ Vision (Images)';
      if (k.category === 'server') catText = '🛡️ Gestion Serveur';
      tdCategory.textContent = catText;

      const tdLabel = document.createElement('td');
      tdLabel.innerHTML = `<strong>${k.label || 'Sans nom'}</strong>`;

      const tdKey = document.createElement('td');
      const masked = k.api_key || '***';
      tdKey.innerHTML = `<code>${masked}</code>`;

      const tdStatus = document.createElement('td');
      if (k.is_active === 1) {
        tdStatus.innerHTML = '<span style="color:#2ecc71; font-weight: bold;">🟢 Actif</span>';
      } else {
        tdStatus.innerHTML = '<span style="color:#e74c3c; font-weight: bold;">🔴 Inactif</span>';
      }

      const tdActions = document.createElement('td');
      tdActions.style.textAlign = 'center';
      tdActions.style.display = 'flex';
      tdActions.style.gap = '5px';
      tdActions.style.justifyContent = 'center';

      const btnEdit = document.createElement('button');
      btnEdit.type = 'button';
      btnEdit.className = 'btn-delete-gif';
      btnEdit.style.background = '#9b59b6';
      btnEdit.innerHTML = '<i class="fa-solid fa-pen-to-square"></i>';
      btnEdit.title = 'Modifier l\'usage ou les infos de cette clé';
      btnEdit.addEventListener('click', () => {
        document.getElementById('ai_key_id').value = k.id;
        document.getElementById('ai_key_provider').value = k.provider;
        document.getElementById('ai_key_category').value = k.category || 'all';
        document.getElementById('ai_key_label').value = k.label || '';
        document.getElementById('ai_key_val').value = '';
        document.getElementById('ai_key_val').placeholder = 'Inchangée (' + (k.api_key || '') + ')';
        
        ['ai_key_provider', 'ai_key_category'].forEach(id => {
          const el = document.getElementById(id);
          if (el && el.syncCustomSelect) el.syncCustomSelect();
        });

        const titleEl = document.getElementById('ai-key-form-title');
        if (titleEl) titleEl.textContent = `Modifier la Clé API "${k.label || 'Sans nom'}"`;
        
        const btnSubmit = document.getElementById('btn-submit-ai-key');
        if (btnSubmit) btnSubmit.innerHTML = '<i class="fa-solid fa-floppy-disk"></i> Enregistrer les modifications';

        const btnCancel = document.getElementById('btn-cancel-ai-key-edit');
        if (btnCancel) btnCancel.style.display = 'inline-flex';

        document.getElementById('form-add-ai-key').scrollIntoView({ behavior: 'smooth' });
      });

      const btnToggle = document.createElement('button');
      btnToggle.type = 'button';
      btnToggle.className = 'btn-delete-gif';
      btnToggle.style.background = k.is_active === 1 ? '#e67e22' : '#2ecc71';
      btnToggle.innerHTML = k.is_active === 1 ? '<i class="fa-solid fa-power-off"></i>' : '<i class="fa-solid fa-check"></i>';
      btnToggle.title = k.is_active === 1 ? 'Désactiver cette clé' : 'Activer cette clé';
      btnToggle.addEventListener('click', () => {
        fetch('/api/config/ai/keys/toggle', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: k.id, is_active: k.is_active === 1 ? 0 : 1 })
        })
        .then(res => res.json())
        .then(resData => {
          if (resData.success) {
            showToast('Statut de la clé mis à jour !');
            loadOwnerAiKeys();
          } else {
            showToast('Erreur: ' + resData.error, true);
          }
        });
      });

      const btnTest = document.createElement('button');
      btnTest.type = 'button';
      btnTest.className = 'btn-delete-gif';
      btnTest.style.background = '#3498db';
      btnTest.innerHTML = '<i class="fa-solid fa-vial"></i>';
      btnTest.title = 'Tester la validité de cette clé';
      btnTest.addEventListener('click', () => {
        showToast(`Test de la clé ${k.label}...`);
        fetch('/api/config/ai/keys/test', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: k.id })
        })
        .then(res => res.json())
        .then(resData => {
          if (resData.success) {
            showToast(resData.message);
          } else {
            showToast('Test échoué : ' + resData.error, true);
          }
        });
      });

      const btnDel = document.createElement('button');
      btnDel.type = 'button';
      btnDel.className = 'btn-delete-gif';
      btnDel.innerHTML = '<i class="fa-solid fa-trash"></i>';
      btnDel.title = 'Supprimer cette clé';
      btnDel.addEventListener('click', () => {
        if (!confirm(`Supprimer la clé "${k.label}" ?`)) return;
        fetch('/api/config/ai/keys/delete', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: k.id })
        })
        .then(res => res.json())
        .then(resData => {
          if (resData.success) {
            showToast('Clé supprimée avec succès !');
            loadOwnerAiKeys();
          } else {
            showToast('Erreur: ' + resData.error, true);
          }
        });
      });

      tdActions.appendChild(btnEdit);
      tdActions.appendChild(btnToggle);
      tdActions.appendChild(btnTest);
      tdActions.appendChild(btnDel);

      tr.appendChild(tdProvider);
      tr.appendChild(tdCategory);
      tr.appendChild(tdLabel);
      tr.appendChild(tdKey);
      tr.appendChild(tdStatus);
      tr.appendChild(tdActions);

      tbody.appendChild(tr);
    });
  }

  function resetAiKeyForm() {
    const keyIdInput = document.getElementById('ai_key_id');
    if (keyIdInput) keyIdInput.value = '';
    const form = document.getElementById('form-add-ai-key');
    if (form) form.reset();
    const valInput = document.getElementById('ai_key_val');
    if (valInput) valInput.placeholder = 'gsk_... ou AIzaSy...';
    
    ['ai_key_provider', 'ai_key_category'].forEach(id => {
      const el = document.getElementById(id);
      if (el && el.syncCustomSelect) el.syncCustomSelect();
    });

    const titleEl = document.getElementById('ai-key-form-title');
    if (titleEl) titleEl.textContent = 'Ajouter une Clé d\'API (Multi-Clés Pool)';
    
    const btnSubmit = document.getElementById('btn-submit-ai-key');
    if (btnSubmit) btnSubmit.innerHTML = '<i class="fa-solid fa-plus"></i> Ajouter la Clé au Pool';

    const btnCancel = document.getElementById('btn-cancel-ai-key-edit');
    if (btnCancel) btnCancel.style.display = 'none';
  }

  const btnCancelAiKeyEdit = document.getElementById('btn-cancel-ai-key-edit');
  if (btnCancelAiKeyEdit) {
    btnCancelAiKeyEdit.addEventListener('click', resetAiKeyForm);
  }

  // Actions 18+ : ordre des modèles Groq, et essai de chacun
  const nsfwChoice = () => [...new Set([...document.querySelectorAll('#ai-nsfw-models select')].map(s => s.value).filter(Boolean))];
  const postJson = (path, body) => fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    .then(async res => { const data = await res.json().catch(() => ({})); if (!res.ok) throw new Error(data.error || 'Action impossible'); return data; });
  document.getElementById('form-ai-nsfw')?.addEventListener('submit', e => {
    e.preventDefault();
    postJson('/api/config/ai/nsfw', { models: nsfwChoice() }).then(() => showToast('Modèles des actions 18+ enregistrés !'), err => showToast(err.message, true));
  });
  document.getElementById('btn-ai-nsfw-test')?.addEventListener('click', async e => {
    const button = e.currentTarget, out = document.getElementById('ai-nsfw-result');
    button.disabled = true;
    out.replaceChildren();
    for (const model of nsfwChoice()) {
      const line = document.createElement('p');
      line.className = 'description-text'; line.textContent = `⏳ ${model}…`;
      out.append(line);
      await postJson('/api/config/ai/nsfw/test', { model }).then(r => { line.textContent = `✅ ${model}, ${(r.ms / 1000).toFixed(1)} s : « ${r.text} »`; }, err => { line.textContent = `❌ ${model} : ${err.message}`; });
    }
    button.disabled = false;
  });

  // Question du jour : IA commune à tous les serveurs, et essai sans publication
  const sendQotdAi = path => fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ qotd_provider: document.getElementById('ai_qotd_provider').value }) })
    .then(async res => { const data = await res.json().catch(() => ({})); if (!res.ok) throw new Error(data.error || 'Action impossible'); return data; });
  document.getElementById('form-ai-qotd')?.addEventListener('submit', e => {
    e.preventDefault();
    sendQotdAi('/api/config/ai/qotd').then(() => showToast('IA de la question du jour enregistrée !'), err => showToast(err.message, true));
  });
  document.getElementById('btn-ai-qotd-test')?.addEventListener('click', async e => {
    const button = e.currentTarget, out = document.getElementById('ai-qotd-result');
    button.disabled = true;
    out.textContent = 'L\'IA écrit une question…';
    const names = { gemini: 'Gemini', groq: 'Groq', 'nvidia-super': 'NVIDIA Nemotron Super', 'nvidia-ultra': 'NVIDIA Nemotron Ultra' };
    await sendQotdAi('/api/config/ai/qotd/test').then(r => { out.textContent = `✅ ${names[r.provider] || r.provider} : « ${r.text} » (essai, non publié)`; }, err => { out.textContent = `❌ ${err.message}`; });
    button.disabled = false;
  });

  const formAiConfig = document.getElementById('form-ai-config');
  if (formAiConfig) {
    formAiConfig.addEventListener('submit', (e) => {
      e.preventDefault();
      const body = {
        routes: Object.fromEntries([...document.querySelectorAll('#ai-usages select')].map(s => [s.dataset.usage, s.value])),
        groq_text_model: document.getElementById('ai_groq_text_model').value,
        groq_vision_model: document.getElementById('ai_groq_vision_model').value,
        groq_server_model: document.getElementById('ai_groq_server_model').value,
        gemini_model: document.getElementById('ai_gemini_model').value
      };

      fetch('/api/config/ai/config/update', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      })
      .then(res => res.json())
      .then(resData => {
        if (resData.success) {
          showToast('Modèles et préférences IA enregistrés !');
        } else {
          showToast('Erreur: ' + resData.error, true);
        }
      })
      .catch(err => showToast(err.message, true));
    });
  }

  const formAddAiKey = document.getElementById('form-add-ai-key');
  if (formAddAiKey) {
    formAddAiKey.addEventListener('submit', (e) => {
      e.preventDefault();
      const keyId = document.getElementById('ai_key_id').value;
      const body = {
        provider: document.getElementById('ai_key_provider').value,
        category: document.getElementById('ai_key_category').value,
        label: document.getElementById('ai_key_label').value,
        api_key: document.getElementById('ai_key_val').value
      };
      if (keyId) body.id = keyId;

      const url = keyId ? '/api/config/ai/keys/update' : '/api/config/ai/keys/add';

      fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      })
      .then(res => res.json())
      .then(resData => {
        if (resData.success) {
          showToast(keyId ? 'Clé d\'API modifiée avec succès !' : 'Clé d\'API ajoutée avec succès au pool !');
          resetAiKeyForm();
          loadOwnerAiKeys();
        } else {
          showToast('Erreur: ' + resData.error, true);
        }
      })
      .catch(err => showToast(err.message, true));
    });
  }

  const btnTestAiKeyInput = document.getElementById('btn-test-ai-key-input');
  if (btnTestAiKeyInput) {
    btnTestAiKeyInput.addEventListener('click', () => {
      const provider = document.getElementById('ai_key_provider').value;
      const api_key = document.getElementById('ai_key_val').value;
      if (!api_key) {
        showToast('Veuillez d\'abord saisir une clé d\'API dans le champ.', true);
        return;
      }
      showToast('Test de la clé en cours...');
      fetch('/api/config/ai/keys/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider, api_key })
      })
      .then(res => res.json())
      .then(resData => {
        if (resData.success) {
          showToast(resData.message);
        } else {
          showToast('Test échoué : ' + resData.error, true);
        }
      })
      .catch(err => showToast(err.message, true));
    });
  }

  // --- STAR DE LA SEMAINE (DASHBOARD) ---
  function loadStarConfigAndLeaderboard() {
    fetch('/api/star/config')
      .then(res => res.json())
      .then(config => {
        if (!config) return;
        document.getElementById('star_is_active').value = config.is_active !== undefined ? config.is_active : 1;
        document.getElementById('star_announce_channel_id').value = config.announce_channel_id || '';
        document.getElementById('star_star_role_id').value = config.star_role_id || '';
        document.getElementById('star_reward_coins').value = config.reward_coins !== undefined ? config.reward_coins : 1000;
        document.getElementById('star_reward_karma').value = config.reward_karma !== undefined ? config.reward_karma : 50;
        document.getElementById('star_election_day').value = config.election_day !== undefined ? config.election_day : 0;
        document.getElementById('star_election_hour').value = config.election_hour !== undefined ? config.election_hour : 23;

        document.getElementById('star_points_normal').value = config.points_normal !== undefined ? config.points_normal : 1;
        document.getElementById('star_points_nsfw').value = config.points_nsfw !== undefined ? config.points_nsfw : 2;
        document.getElementById('star_points_selfie').value = config.points_selfie !== undefined ? config.points_selfie : 3;
        document.getElementById('star_points_nude').value = config.points_nude !== undefined ? config.points_nude : 5;

        // Populate Multi-Select Selfie Channels
        const selfieSelect = document.getElementById('star_selfie_channels');
        if (selfieSelect) {
          const selectedSelfies = config.selfie_channels ? config.selfie_channels.split(',') : [];
          Array.from(selfieSelect.options).forEach(opt => {
            opt.selected = selectedSelfies.includes(opt.value);
          });
        }

        // Populate Multi-Select Nude Channels
        const nudeSelect = document.getElementById('star_nude_channels');
        if (nudeSelect) {
          const selectedNudes = config.nude_channels ? config.nude_channels.split(',') : [];
          Array.from(nudeSelect.options).forEach(opt => {
            opt.selected = selectedNudes.includes(opt.value);
          });
        }

        document.getElementById('star_announce_title').value = config.announce_title || '⭐ Star de la Semaine !';
        document.getElementById('star_announce_color').value = config.announce_color || '#f1c40f';
        document.getElementById('star_announce_desc').value = config.announce_desc || 'Félicitations à {user} qui devient la **Star de la Semaine** avec **{points} points** ! 🌟\n\nIl/Elle remporte le rôle {role} et brille sur le serveur !';
        document.getElementById('star_announce_image').value = config.announce_image || '';
      })
      .catch(console.error);

    fetch('/api/star/leaderboard')
      .then(res => res.json())
      .then(data => {
        const winnerBanner = document.getElementById('star-current-winner-banner');
        if (winnerBanner) {
          if (data.currentStar) {
            winnerBanner.style.display = 'flex';
            winnerBanner.innerHTML = `
              <div style="font-size: 2rem;">👑</div>
              <div>
                <h4 style="margin: 0; color: #f1c40f;">Star Actuelle du Serveur</h4>
                <p style="margin: 3px 0 0 0; color: #e1e1e1; font-weight: 600;">${data.currentStar.displayName} (${data.currentStar.userId})</p>
              </div>
            `;
          } else {
            winnerBanner.style.display = 'none';
          }
        }

        const tbody = document.getElementById('star-leaderboard-tbody');
        if (tbody) {
          tbody.innerHTML = '';
          if (!data.leaderboard || data.leaderboard.length === 0) {
            tbody.innerHTML = '<tr><td colspan="7" style="text-align: center; color: #8e9297; padding: 20px;">Aucun point accumulé cette semaine. Envoyez des messages sur Discord pour apparaître dans le classement !</td></tr>';
          } else {
            const medals = ['🥇', '🥈', '🥉'];
            data.leaderboard.forEach((r, i) => {
              const tr = document.createElement('tr');
              const rankStr = medals[i] || `#${i + 1}`;
              tr.innerHTML = `
                <td><strong style="font-size: 1.1rem;">${rankStr}</strong></td>
                <td><strong>${r.displayName}</strong></td>
                <td><span style="background: rgba(241,196,15,0.2); color: #f1c40f; padding: 4px 10px; border-radius: 12px; font-weight: bold;">${r.points} pts</span></td>
                <td>${r.normal_count || 0}</td>
                <td>${r.nsfw_count || 0}</td>
                <td>${r.selfie_count || 0}</td>
                <td>${r.nude_count || 0}</td>
              `;
              tbody.appendChild(tr);
            });
          }
        }
      })
      .catch(console.error);
  }

  const formStarConfig = document.getElementById('form-star-config');
  if (formStarConfig) {
    formStarConfig.addEventListener('submit', (e) => {
      e.preventDefault();

      const selfieSelect = document.getElementById('star_selfie_channels');
      const selectedSelfieChannels = selfieSelect ? Array.from(selfieSelect.selectedOptions).map(o => o.value) : [];

      const nudeSelect = document.getElementById('star_nude_channels');
      const selectedNudeChannels = nudeSelect ? Array.from(nudeSelect.selectedOptions).map(o => o.value) : [];

      const payload = {
        is_active: document.getElementById('star_is_active').value,
        announce_channel_id: document.getElementById('star_announce_channel_id').value,
        star_role_id: document.getElementById('star_star_role_id').value,
        reward_coins: document.getElementById('star_reward_coins').value,
        reward_karma: document.getElementById('star_reward_karma').value,
        election_day: document.getElementById('star_election_day').value,
        election_hour: document.getElementById('star_election_hour').value,
        points_normal: document.getElementById('star_points_normal').value,
        points_nsfw: document.getElementById('star_points_nsfw').value,
        points_selfie: document.getElementById('star_points_selfie').value,
        points_nude: document.getElementById('star_points_nude').value,
        selfie_channels: selectedSelfieChannels,
        nude_channels: selectedNudeChannels,
        announce_title: document.getElementById('star_announce_title').value,
        announce_color: document.getElementById('star_announce_color').value,
        announce_desc: document.getElementById('star_announce_desc').value,
        announce_image: document.getElementById('star_announce_image').value
      };

      fetch('/api/star/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      })
        .then(res => res.json())
        .then(data => {
          if (data.success) {
            showToast('✅ Configuration Star de la Semaine enregistrée avec succès !');
          } else {
            showToast(`❌ Erreur : ${data.error}`, true);
          }
        })
        .catch(err => {
          showToast(`❌ Erreur réseau : ${err.message}`, true);
        });
    });
  }

  const btnUploadStarImage = document.getElementById('btn-upload-star-image');
  const fileUploadStarImage = document.getElementById('file-upload-star-image');
  if (btnUploadStarImage && fileUploadStarImage) {
    btnUploadStarImage.addEventListener('click', () => fileUploadStarImage.click());
    fileUploadStarImage.addEventListener('change', () => {
      const file = fileUploadStarImage.files[0];
      if (!file) return;
      const formData = new FormData();
      formData.append('file', file);

      fetch('/api/upload', {
        method: 'POST',
        body: formData
      })
        .then(res => res.json())
        .then(data => {
          if (data.success) {
            document.getElementById('star_announce_image').value = data.url;
            showToast('✅ Image téléversée avec succès !');
          } else {
            showToast(`❌ Erreur d'upload : ${data.error}`, true);
          }
        })
        .catch(err => showToast(`❌ Erreur réseau : ${err.message}`, true));
    });
  }

  const btnForceStarElection = document.getElementById('btn-force-star-election');
  if (btnForceStarElection) {
    btnForceStarElection.addEventListener('click', () => {
      if (!confirm('Êtes-vous sûr de vouloir forcer l\'élection de la Star de la Semaine maintenant ? L\'annonce sera envoyée sur Discord et le rôle sera réattribué.')) return;

      btnForceStarElection.disabled = true;
      btnForceStarElection.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Élection en cours...';

      fetch('/api/star/force-election', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' }
      })
        .then(res => res.json())
        .then(data => {
          btnForceStarElection.disabled = false;
          btnForceStarElection.innerHTML = '<i class="fa-solid fa-bolt"></i> Forcer l\'Élection Maintenant';

          if (data.success) {
            showToast(`🎉 Élection réussie ! La nouvelle Star est élue avec ${data.result.points} points.`);
            loadStarConfigAndLeaderboard();
          } else {
            showToast(`❌ ${data.error}`, true);
          }
        })
        .catch(err => {
          btnForceStarElection.disabled = false;
          btnForceStarElection.innerHTML = '<i class="fa-solid fa-bolt"></i> Forcer l\'Élection Maintenant';
          showToast(`❌ Erreur réseau : ${err.message}`, true);
        });
    });
  }

  // --- GESTION DES COMMANDES & PERMISSIONS ---
  let allCommandPermissions = [];
  let serverRolesForCmdPerms = [];

  function loadCommandPermissions() {
    const container = document.getElementById('cmd-permissions-container');
    const catSelect = document.getElementById('cmd-perm-category-filter');
    if (!container) return;

    fetch('/api/roles')
      .then(res => res.json())
      .then(roles => {
        serverRolesForCmdPerms = Array.isArray(roles) ? roles : [];
        return fetch('/api/config/command-permissions');
      })
      .then(res => res.json())
      .then(commands => {
        if (!Array.isArray(commands)) {
          container.innerHTML = '<p class="error-msg">Impossible de charger la liste des commandes.</p>';
          return;
        }

        allCommandPermissions = commands;

        const categories = [...new Set(commands.map(c => c.category))].sort();
        if (catSelect) {
          catSelect.innerHTML = '<option value="ALL">Toutes les catégories</option>' + 
            categories.map(cat => `<option value="${cat}">${cat.toUpperCase()}</option>`).join('');
        }

        renderCommandPermissionsList();
      })
      .catch(err => {
        console.error(err);
        container.innerHTML = '<p class="error-msg">Erreur lors de la récupération des commandes.</p>';
      });
  }

  function renderCommandPermissionsList() {
    const container = document.getElementById('cmd-permissions-container');
    const searchVal = (document.getElementById('cmd-perm-search')?.value || '').toLowerCase().trim();
    const catVal = document.getElementById('cmd-perm-category-filter')?.value || 'ALL';

    if (!container) return;

    let filtered = allCommandPermissions.filter(cmd => {
      if (!cmd) return false;
      const cName = String(cmd.name || '').toLowerCase();
      const cDesc = String(cmd.description || '').toLowerCase();
      const cCat = String(cmd.category || '').toLowerCase();

      const matchSearch = cName.includes(searchVal) || cDesc.includes(searchVal) || cCat.includes(searchVal);
      const matchCat = catVal === 'ALL' || cmd.category === catVal;
      return matchSearch && matchCat;
    });

    function catCatVal(cmd, catVal) {
      return catVal === 'ALL' ? cmd.category : catVal;
    }

    if (filtered.length === 0) {
      container.innerHTML = '<div style="text-align:center; padding:30px; color:#8e9297;">Aucune commande ne correspond à votre recherche.</div>';
      return;
    }

    let html = '';
    filtered.forEach(cmd => {
      const isEnabled = cmd.enabled;
      const configuredAllowedRoles = serverRolesForCmdPerms.filter(r => cmd.allowed_roles.includes(r.id));

      const catLower = (cmd.category || '').toLowerCase();
      const nameLower = (cmd.name || '').toLowerCase();

      const isAdminOrModCategory = ['administration', 'modération', 'sécurité', 'admin', 'moderation', 'config', 'support'].some(c => catLower.includes(c));
      const isAdminOrModCommandName = ['admin', 'ban', 'kick', 'unban', 'clear', 'quarantaine', 'automod', 'logs', 'embed', 'ticket', 'panel', 'config', 'setup', 'eval', 'reload', 'lock', 'unlock', 'mute', 'unmute', 'timeout', 'untimeout', 'warn', 'unwarn'].some(n => nameLower.includes(n));

      const isDefaultAdminCmd = (isAdminOrModCategory || isAdminOrModCommandName) && nameLower !== 'tribunal';

      let accessBadge = '';
      if (isDefaultAdminCmd) {
        if (cmd.allowed_roles.length === 0) {
          accessBadge = '<span class="discord-perm-badge badge-admin"><i class="fa-solid fa-lock"></i> Reservé aux Administrateurs</span>';
        } else {
          accessBadge = `<span class="discord-perm-badge badge-restricted"><i class="fa-solid fa-shield-halved"></i> Admins + ${cmd.allowed_roles.length} rôle(s) en dérogation</span>`;
        }
      } else {
        accessBadge = '<span class="discord-perm-badge badge-everyone"><i class="fa-solid fa-earth-americas"></i> Accessible à tout le monde</span>';
      }

      html += `
        <div class="discord-integration-card ${isEnabled ? 'enabled' : 'disabled'}" data-cmd="${cmd.name}">
          
          <!-- Card Header -->
          <div class="discord-card-header">
            <div class="discord-cmd-info">
              <div class="discord-cmd-title-row">
                <span class="discord-cmd-name">/${cmd.name}</span>
                <span class="discord-category-tag">${cmd.category}</span>
                <span class="access-badge-container">${accessBadge}</span>
              </div>
              <p class="discord-cmd-desc">${cmd.description || 'Aucune description'}</p>
            </div>

            <div class="discord-card-actions">
              <label class="switch-label" style="margin: 0;">
                <input type="checkbox" class="cmd-toggle-enabled" data-cmd="${cmd.name}" ${isEnabled ? 'checked' : ''}>
                <span class="slider"></span>
              </label>

              <button class="btn btn-save btn-sm btn-save-cmd-perm" data-cmd="${cmd.name}">
                <i class="fa-solid fa-floppy-disk"></i> Enregistrer
              </button>
            </div>
          </div>

          <!-- Card Content -->
          <div class="discord-card-body" style="grid-template-columns: 1fr;">
            
            ${isDefaultAdminCmd ? `
              <!-- Dérogations pour Commandes Admins -->
              <div class="discord-perm-column" data-type="allowed">
                <div class="discord-perm-header">
                  <span class="perm-title allowed"><i class="fa-solid fa-user-shield"></i> Rôles autorisés en dérogation (Staff / Modos)</span>
                  <span class="perm-hint allowed-hint">${cmd.allowed_roles.length === 0 ? 'Admins uniquement' : `${cmd.allowed_roles.length} rôle(s) en dérogation`}</span>
                </div>

                <div class="discord-role-badges-list allowed-badges">
                  ${configuredAllowedRoles.length > 0 ? configuredAllowedRoles.map(r => `
                    <span class="discord-role-pill" style="border-color: ${r.color && r.color !== '#000000' ? r.color : '#5865f2'};">
                      <span class="role-dot" style="background: ${r.color && r.color !== '#000000' ? r.color : '#99aab5'};"></span>
                      <span class="role-name">${r.name}</span>
                      <i class="fa-solid fa-xmark remove-role-btn" data-role-id="${r.id}" data-type="allowed" title="Retirer ce rôle"></i>
                    </span>
                  `).join('') : '<span class="empty-roles-text">🔒 Administrateurs du serveur uniquement (Aucune dérogation ajoutée)</span>'}
                </div>

                <div class="custom-string-select-container" data-cmd="${cmd.name}" data-type="allowed" style="position: relative; margin-top: 10px;">
                  <button type="button" class="cmd-select-trigger discord-add-role-btn">
                    <span><i class="fa-solid fa-plus"></i> Accorder une dérogation à un rôle (ex: Modérateur, Helper...)</span>
                    <i class="fa-solid fa-chevron-down arrow-icon"></i>
                  </button>

                  <div class="cmd-select-dropdown discord-dropdown-panel" style="display: none;">
                    <div class="discord-search-box">
                      <i class="fa-solid fa-magnifying-glass"></i>
                      <input type="text" class="cmd-internal-search-input" placeholder="🔍 Rechercher un rôle à autoriser...">
                    </div>

                    <div class="cmd-options-scroll-list">
                      ${serverRolesForCmdPerms.map(r => {
                        const isChecked = cmd.allowed_roles.includes(r.id);
                        return `
                          <label class="cmd-option-item">
                            <input type="checkbox" class="cmd-allowed-checkbox" value="${r.id}" ${isChecked ? 'checked' : ''}>
                            <span class="role-dot" style="background: ${r.color && r.color !== '#000000' ? r.color : '#99aab5'};"></span>
                            <span class="role-label" style="color: ${r.color && r.color !== '#000000' ? r.color : '#fff'}; font-weight: 600;">${r.name}</span>
                          </label>
                        `;
                      }).join('')}
                    </div>
                  </div>
                </div>
              </div>
            ` : `
              <!-- Commande Publique -->
              <div style="background: rgba(46, 204, 113, 0.05); border: 1px solid rgba(46, 204, 113, 0.15); padding: 12px 16px; border-radius: 8px; font-size: 0.88rem; color: #2ecc71; display: flex; align-items: center; justify-content: space-between;">
                <span><i class="fa-solid fa-globe" style="margin-right: 8px;"></i> Commande publique : Accessible par tous les membres du serveur.</span>
              </div>
            `}

          </div>
        </div>
      `;
    });

    container.innerHTML = html;

    // Gestion dynamique des cartes d'intégration Discord
    container.querySelectorAll('.discord-integration-card').forEach(card => {
      const isDefaultAdminCmd = card.querySelector('.badge-admin') !== null || card.querySelector('.badge-restricted') !== null;

      const updateColumnBadges = (type) => {
        const col = card.querySelector(`.discord-perm-column[data-type="${type}"]`);
        if (!col) return;
        const badgesContainer = col.querySelector(`.discord-role-badges-list`);
        const hintSpan = col.querySelector(`.perm-hint`);
        const checkedCheckboxes = col.querySelectorAll(`input[type="checkbox"]:checked`);

        const selectedRoleIds = Array.from(checkedCheckboxes).map(cb => cb.value);
        const rolesObj = serverRolesForCmdPerms.filter(r => selectedRoleIds.includes(r.id));

        hintSpan.textContent = rolesObj.length === 0 ? 'Admins uniquement' : `${rolesObj.length} rôle(s) en dérogation`;
        
        if (rolesObj.length === 0) {
          badgesContainer.innerHTML = '<span class="empty-roles-text">🔒 Administrateurs du serveur uniquement (Aucune dérogation ajoutée)</span>';
        } else {
          badgesContainer.innerHTML = rolesObj.map(r => `
            <span class="discord-role-pill" style="border-color: ${r.color && r.color !== '#000000' ? r.color : '#5865f2'};">
              <span class="role-dot" style="background: ${r.color && r.color !== '#000000' ? r.color : '#99aab5'};"></span>
              <span class="role-name">${r.name}</span>
              <i class="fa-solid fa-xmark remove-role-btn" data-role-id="${r.id}" data-type="allowed" title="Retirer cette dérogation"></i>
            </span>
          `).join('');
        }

        // Met à jour le badge d'accès principal en haut de carte
        const allowedCount = rolesObj.length;
        const badgeContainer = card.querySelector('.access-badge-container');
        if (badgeContainer) {
          if (allowedCount === 0) {
            badgeContainer.innerHTML = '<span class="discord-perm-badge badge-admin"><i class="fa-solid fa-lock"></i> Reservé aux Administrateurs</span>';
          } else {
            badgeContainer.innerHTML = `<span class="discord-perm-badge badge-restricted"><i class="fa-solid fa-shield-halved"></i> Admins + ${allowedCount} rôle(s) en dérogation</span>`;
          }
        }

        // Attacher le clic sur la croix des badges pour retirer la dérogation
        col.querySelectorAll('.remove-role-btn').forEach(btn => {
          btn.addEventListener('click', () => {
            const rId = btn.getAttribute('data-role-id');
            const targetCb = col.querySelector(`input[value="${rId}"]`);
            if (targetCb) {
              targetCb.checked = false;
              updateColumnBadges(type);
            }
          });
        });
      };

      // Gestion de l'ouverture/fermeture et recherche dans les StringSelect
      card.querySelectorAll('.custom-string-select-container').forEach(selContainer => {
        const trigger = selContainer.querySelector('.cmd-select-trigger');
        const dropdown = selContainer.querySelector('.cmd-select-dropdown');
        const searchInput = selContainer.querySelector('.cmd-internal-search-input');
        const items = selContainer.querySelectorAll('.cmd-option-item');
        const checkboxes = selContainer.querySelectorAll('input[type="checkbox"]');
        const type = selContainer.getAttribute('data-type');

        trigger.addEventListener('click', (e) => {
          e.stopPropagation();
          const isOpen = dropdown.style.display === 'block';
          document.querySelectorAll('.cmd-select-dropdown').forEach(d => d.style.display = 'none');
          dropdown.style.display = isOpen ? 'none' : 'block';
          if (!isOpen) searchInput.focus();
        });

        dropdown.addEventListener('click', (e) => {
          e.stopPropagation();
        });

        searchInput.addEventListener('input', (e) => {
          const query = e.target.value.toLowerCase().trim();
          items.forEach(item => {
            const text = item.textContent.toLowerCase();
            item.style.display = text.includes(query) ? 'flex' : 'none';
          });
        });

        checkboxes.forEach(chk => {
          chk.addEventListener('change', () => {
            updateColumnBadges(type);
          });
        });

        // Initialisation des listeners sur les croix de retrait
        updateColumnBadges(type);
      });
    });

    document.addEventListener('click', () => {
      document.querySelectorAll('.cmd-select-dropdown').forEach(d => d.style.display = 'none');
    });

    container.querySelectorAll('.btn-save-cmd-perm').forEach(btn => {
      btn.addEventListener('click', () => {
        const cmdName = btn.getAttribute('data-cmd');
        const card = btn.closest('.discord-integration-card');
        const isEnabled = card.querySelector('.cmd-toggle-enabled').checked;
        
        const allowedCheckboxes = card.querySelectorAll('.cmd-allowed-checkbox:checked');
        const allowedRoles = Array.from(allowedCheckboxes).map(c => c.value);

        const deniedCheckboxes = card.querySelectorAll('.cmd-denied-checkbox:checked');
        const deniedRoles = Array.from(deniedCheckboxes).map(c => c.value);

        btn.disabled = true;
        btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Sauvegarde...';

        fetch('/api/config/command-permissions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            command_name: cmdName,
            enabled: isEnabled,
            allowed_roles: allowedRoles,
            denied_roles: deniedRoles
          })
        })
          .then(res => res.json())
          .then(data => {
            btn.disabled = false;
            btn.innerHTML = '<i class="fa-solid fa-floppy-disk"></i> Enregistrer';
            if (data.success) {
              showToast(`✅ Permissions de /${cmdName} enregistrées !`);
            } else {
              showToast(`❌ Erreur : ${data.error}`, true);
            }
          })
          .catch(err => {
            btn.disabled = false;
            btn.innerHTML = '<i class="fa-solid fa-floppy-disk"></i> Enregistrer';
            showToast(`❌ Erreur réseau : ${err.message}`, true);
          });
      });
    });
  }

  const cmdSearchInput = document.getElementById('cmd-perm-search');
  const cmdCatSelect = document.getElementById('cmd-perm-category-filter');
  if (cmdSearchInput) {
    cmdSearchInput.addEventListener('input', renderCommandPermissionsList);
  }
  if (cmdCatSelect) {
    cmdCatSelect.addEventListener('change', renderCommandPermissionsList);
  }

  const tabCmdBtn = document.querySelector('[data-tab="tab-cmd-permissions"]');
  if (tabCmdBtn) {
    tabCmdBtn.addEventListener('click', loadCommandPermissions);
  }

  // --- SYSTEME DE QUETES & MISSIONS ---
  function loadQuestsConfig() {
    const container = document.getElementById('quests-list-container');
    if (!container) return;

    fetch('/api/config/quests')
      .then(res => res.json())
      .then(quests => {
        if (!Array.isArray(quests) || quests.length === 0) {
          container.innerHTML = '<div style="text-align:center; padding:30px; color:#8e9297;">Aucune quête créée pour le moment. Remplissez le formulaire ci-dessus pour ajouter votre première quête !</div>';
          return;
        }

        let html = '';
        quests.forEach(q => {
          let typeLabel = '💬 Messages';
          if (q.quest_type === 'reactions') typeLabel = '⭐ Réactions';
          else if (q.quest_type === 'confession') typeLabel = '🤫 Confessions Anonymes';
          else if (q.quest_type === 'photo_selfie') typeLabel = '🤳 Photo Selfie';
          else if (q.quest_type === 'photo_nude') typeLabel = '🔞 Photo NSFW / Nude';
          else if (q.quest_type === 'photo_outfit') typeLabel = '👗 Photo Outfit / Tenue';
          else if (q.quest_type === 'custom') typeLabel = '🎯 Action Spéciale';

          let rewards = [];
          if (q.reward_money > 0) rewards.push(`💰 +${q.reward_money} pièces`);
          if (q.reward_xp > 0) rewards.push(`⚡ +${q.reward_xp} XP`);
          if (q.reward_karma > 0) rewards.push(`⭐ +${q.reward_karma} Karma`);
          if (q.reward_chance > 0) rewards.push(`🍀 +${q.reward_chance} Chance(s)`);

          html += `
            <div class="card glass" style="padding: 18px 22px; margin-bottom: 12px; border-left: 4px solid ${q.enabled ? '#f1c40f' : '#8e9297'};">
              <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px;">
                <div>
                  <span style="font-size: 1.1rem; font-weight: 700; color: #fff;">${q.title}</span>
                  <span style="background: rgba(241,196,15,0.2); color: #f1c40f; padding: 3px 10px; border-radius: 12px; font-size: 0.78rem; font-weight: 600; margin-left: 8px;">${typeLabel}</span>
                  <p style="margin: 4px 0 0 0; color: #b9bbbe; font-size: 0.88rem;">${q.description || 'Aucune description'}</p>
                </div>

                <div style="display: flex; align-items: center; gap: 12px;">
                  <button class="btn btn-danger btn-sm btn-delete-quest" data-id="${q.id}">
                    <i class="fa-solid fa-trash"></i> Supprimer
                  </button>
                </div>
              </div>

              <div style="display: flex; gap: 20px; flex-wrap: wrap; margin-top: 12px; padding-top: 10px; border-top: 1px solid rgba(255,255,255,0.06); font-size: 0.85rem; color: #dcddde;">
                <div>🎯 <strong>Objectif :</strong> ${q.target_count} action(s)</div>
                <div>🏆 <strong>Récompenses :</strong> ${rewards.length > 0 ? rewards.join(' • ') : 'Aucune'}</div>
                <div>📌 <strong>Salons :</strong> ${q.channel_ids && q.channel_ids.length > 0 ? q.channel_ids.map(id => `<#${id}>`).join(', ') : 'Tous les salons'}</div>
              </div>
            </div>
          `;
        });

        container.innerHTML = html;

        container.querySelectorAll('.btn-delete-quest').forEach(btn => {
          btn.addEventListener('click', () => {
            const qId = btn.getAttribute('data-id');
            if (!confirm('Voulez-vous vraiment supprimer cette quête ?')) return;

            fetch('/api/config/quests/delete', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ id: qId })
            })
              .then(res => res.json())
              .then(data => {
                if (data.success) {
                  showToast('✅ Quête supprimée avec succès !');
                  loadQuestsConfig();
                } else {
                  showToast(`❌ Erreur : ${data.error}`, true);
                }
              })
              .catch(err => showToast(`❌ Erreur réseau : ${err.message}`, true));
          });
        });
      })
      .catch(err => {
        console.error(err);
        container.innerHTML = '<p class="error-msg">Erreur lors de la récupération des quêtes.</p>';
      });
  }

  const formAddQuest = document.getElementById('form-add-quest');
  if (formAddQuest) {
    formAddQuest.addEventListener('submit', (e) => {
      e.preventDefault();

      const selectedChannels = Array.from(document.getElementById('quest_channel_ids').selectedOptions).map(o => o.value);

      const data = {
        title: document.getElementById('quest_title').value,
        quest_type: document.getElementById('quest_type').value,
        target_count: parseInt(document.getElementById('quest_target_count').value) || 1,
        description: document.getElementById('quest_description').value,
        channel_ids: selectedChannels,
        reward_role_id: document.getElementById('quest_reward_role_id').value || null,
        reward_money: parseInt(document.getElementById('quest_reward_money').value) || 0,
        reward_xp: parseInt(document.getElementById('quest_reward_xp').value) || 0,
        reward_karma: parseInt(document.getElementById('quest_reward_karma').value) || 0,
        reward_chance: parseInt(document.getElementById('quest_reward_chance')?.value || '0') || 0
      };

      fetch('/api/config/quests/add', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data)
      })
        .then(res => res.json())
        .then(resData => {
          if (resData.success) {
            showToast('✅ Quête ajoutée avec succès !');
            formAddQuest.reset();
            loadQuestsConfig();
          } else {
            showToast(`❌ Erreur : ${resData.error}`, true);
          }
        })
        .catch(err => showToast(`❌ Erreur réseau : ${err.message}`, true));
    });
  }

  const tabQuestsBtn = document.querySelector('[data-tab="tab-quests"]');
  if (tabQuestsBtn) {
    tabQuestsBtn.addEventListener('click', loadQuestsConfig);
  }

  function resyncCustomSelects() {
    document.querySelectorAll('select.custom-select, select.channel-select, select.role-select, select.announce-channel-select, select.category-select').forEach(select => {
      if (select.syncCustomSelect) {
        try { select.syncCustomSelect(); } catch (e) {}
      }
    });
  }

  initializeSearchableSelects();
  resyncCustomSelects();

  const btnSendFeatures = document.getElementById('btn-send-features-embed');
  if (btnSendFeatures) {
    btnSendFeatures.addEventListener('click', () => {
      const channelSelect = document.getElementById('announce_channel_select');
      const channelId = channelSelect ? channelSelect.value : null;
      if (!channelId) {
        showToast('⚠️ Veuillez choisir un salon de destination.', true);
        return;
      }

      fetch('/api/config/announce-features', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ channel_id: channelId })
      })
      .then(res => res.json())
      .then(data => {
        if (data.success) {
          showToast('✅ Embed de présentation des fonctionnalités envoyé !');
        } else {
          showToast(`❌ Erreur : ${data.error}`, true);
        }
      })
      .catch(err => showToast(`❌ Erreur réseau : ${err.message}`, true));
    });
  }

  const btnSendCommands = document.getElementById('btn-send-commands-embed');
  if (btnSendCommands) {
    btnSendCommands.addEventListener('click', () => {
      const channelSelect = document.getElementById('announce_channel_select');
      const channelId = channelSelect ? channelSelect.value : null;
      if (!channelId) {
        showToast('⚠️ Veuillez choisir un salon de destination.', true);
        return;
      }

      fetch('/api/config/announce-commands', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ channel_id: channelId })
      })
      .then(res => res.json())
      .then(data => {
        if (data.success) {
          showToast('✅ Embed du catalogue des commandes envoyé !');
        } else {
          showToast(`❌ Erreur : ${data.error}`, true);
        }
      })
      .catch(err => showToast(`❌ Erreur réseau : ${err.message}`, true));
    });
  }

  // Initialiser l'envoyeur d'embeds simple
  initSimpleEmbedSender();
});

// --- ENVOYEUR D'EMBEDS SIMPLE ---
function initSimpleEmbedSender() {
  const form = document.getElementById('form-simple-embed');
  if (!form) return;

  const inputTitle = document.getElementById('simple_embed_title');
  const inputDesc = document.getElementById('simple_embed_desc');
  const inputColor = document.getElementById('simple_embed_color');
  const selectThumb = document.getElementById('simple_embed_thumbnail_option');
  const customThumbGroup = document.getElementById('group_simple_embed_custom_thumb');
  const inputCustomThumb = document.getElementById('simple_embed_custom_thumb_url');
  const fileCustomThumb = document.getElementById('simple_embed_custom_thumb_file');
  const inputImage = document.getElementById('simple_embed_image');
  const fileImage = document.getElementById('simple_embed_image_file');
  const inputAuthorName = document.getElementById('simple_embed_author_name');
  const inputAuthorIcon = document.getElementById('simple_embed_author_icon');
  const fileAuthorIcon = document.getElementById('simple_embed_author_icon_file');
  const inputFooterText = document.getElementById('simple_embed_footer_text');
  const selectPing = document.getElementById('simple_embed_ping');

  // Helper Téléverser un fichier
  const handleFileUpload = async (fileInput, textInput) => {
    if (!fileInput || !fileInput.files || fileInput.files.length === 0) return;
    const file = fileInput.files[0];
    const formData = new FormData();
    formData.append('file', file);

    try {
      showToast('📤 Téléversement de l\'image en cours...');
      const res = await fetch('/api/upload', {
        method: 'POST',
        body: formData
      });
      const data = await res.json();
      if (res.ok && data.success) {
        textInput.value = data.url;
        showToast('✅ Image téléversée avec succès !');
        updatePreview();
      } else {
        showToast(`❌ Erreur téléversement : ${data.error || 'Erreur inconnue'}`, true);
      }
    } catch (err) {
      showToast(`❌ Erreur réseau : ${err.message}`, true);
    }
  };

  if (fileImage) fileImage.addEventListener('change', () => handleFileUpload(fileImage, inputImage));
  if (fileCustomThumb) fileCustomThumb.addEventListener('change', () => handleFileUpload(fileCustomThumb, inputCustomThumb));
  if (fileAuthorIcon) fileAuthorIcon.addEventListener('change', () => handleFileUpload(fileAuthorIcon, inputAuthorIcon));

  document.addEventListener('change', async (e) => {
    if (e.target && (e.target.classList.contains('file-upload-input') || e.target.type === 'file')) {
      const targetId = e.target.getAttribute('data-target');
      if (targetId) {
        const targetInput = document.getElementById(targetId);
        if (targetInput && e.target.files && e.target.files.length > 0) {
          await handleFileUpload(e.target, targetInput);
        }
      }
    }
  });

  const btnUseMyProfile = document.getElementById('btn_simple_embed_use_my_profile');
  if (btnUseMyProfile) {
    btnUseMyProfile.addEventListener('click', async () => {
      let userObj = currentUser;
      if (!userObj) {
        try {
          const res = await fetch('/api/user');
          const data = await res.json();
          if (data && data.user) {
            userObj = data.user;
            currentUser = data.user;
          }
        } catch (e) {}
      }

      const guildId = document.getElementById('guild-select')?.value || (typeof guildSelect !== 'undefined' ? guildSelect?.value : null);

      let name = null;
      let avatar = null;

      if (userObj && userObj.id && userObj.id !== '0') {
        name = userObj.global_name || userObj.username;
        avatar = userObj.avatar_url;
        if (!avatar && userObj.avatar) {
          avatar = `https://cdn.discordapp.com/avatars/${userObj.id}/${userObj.avatar}.png?size=256`;
        }

        if (guildId) {
          try {
            const mRes = await fetch(`/api/members?guildId=${guildId}`);
            const members = await mRes.json();
            if (Array.isArray(members)) {
              const myMember = members.find(m => m.id === userObj.id);
              if (myMember && myMember.displayName) {
                name = myMember.displayName;
              }
            }
          } catch (e) {}
        }
      }

      if (!name || !avatar || avatar.includes('embed/avatars')) {
        if (typeof currentBotName !== 'undefined' && currentBotName) name = currentBotName;
        if (typeof currentBotAvatar !== 'undefined' && currentBotAvatar) avatar = currentBotAvatar;
      }

      if (!name) name = 'Administrateur';
      if (!avatar) avatar = 'https://cdn.discordapp.com/embed/avatars/0.png';

      const inputAuthorName = document.getElementById('simple_embed_author_name') || document.getElementById('simple-embed-preview-author-name');
      const inputAuthorIcon = document.getElementById('simple_embed_author_icon');

      if (inputAuthorName) {
        if (inputAuthorName.tagName === 'INPUT') {
          inputAuthorName.value = name;
          inputAuthorName.dispatchEvent(new Event('input', { bubbles: true }));
        } else {
          inputAuthorName.value = name;
        }
      }
      if (inputAuthorIcon) {
        inputAuthorIcon.value = avatar;
        if (inputAuthorIcon.tagName === 'INPUT') {
          inputAuthorIcon.dispatchEvent(new Event('input', { bubbles: true }));
        }
      }

      if (typeof showToast === 'function') showToast(`👤 Nom (${name}) et photo de profil insérés !`);
      updatePreview();
    });
  }

  const btnClearAuthor = document.getElementById('btn_simple_embed_clear_author');
  if (btnClearAuthor) {
    btnClearAuthor.addEventListener('click', () => {
      const inputAuthorName = document.getElementById('simple_embed_author_name') || document.getElementById('simple-embed-preview-author-name');
      const inputAuthorIcon = document.getElementById('simple_embed_author_icon');
      if (inputAuthorName) {
        inputAuthorName.value = '';
        if (inputAuthorName.tagName === 'INPUT') inputAuthorName.dispatchEvent(new Event('input', { bubbles: true }));
      }
      if (inputAuthorIcon) {
        inputAuthorIcon.value = '';
        if (inputAuthorIcon.tagName === 'INPUT') inputAuthorIcon.dispatchEvent(new Event('input', { bubbles: true }));
      }
      if (typeof showToast === 'function') showToast('🗑️ Section Auteur vidée.');
      updatePreview();
    });
  }

  // Elements preview
  const prevTitle = document.getElementById('simple-embed-preview-title');
  const prevDesc = document.getElementById('simple-embed-preview-desc');
  const prevContainer = document.getElementById('simple-embed-preview-container');
  const prevThumb = document.getElementById('simple-embed-preview-thumbnail');
  const thumbPlaceholder = document.getElementById('simple-embed-thumbnail-placeholder');
  const prevImage = document.getElementById('simple-embed-preview-image');
  const prevAuthor = document.getElementById('simple-embed-preview-author');
  const prevAuthorIcon = document.getElementById('simple-embed-preview-author-icon');
  const prevAuthorName = document.getElementById('simple-embed-preview-author-name');
  const prevFooter = document.getElementById('simple-embed-preview-footer');
  const prevFooterText = document.getElementById('simple-embed-preview-footer-text');
  const prevMention = document.getElementById('simple-embed-preview-mention');

  function updatePreview() {
    const inputTitle = document.getElementById('simple_embed_title') || document.getElementById('simple-embed-preview-title');
    const inputDesc = document.getElementById('simple_embed_desc') || document.getElementById('simple-embed-preview-desc');
    const inputColor = document.getElementById('simple_embed_color');
    const selectThumb = document.getElementById('simple_embed_thumbnail_option');
    const customThumbGroup = document.getElementById('group_simple_embed_custom_thumb');
    const inputCustomThumb = document.getElementById('simple_embed_custom_thumb_url');
    const inputImage = document.getElementById('simple_embed_image');
    const inputAuthorName = document.getElementById('simple_embed_author_name') || document.getElementById('simple-embed-preview-author-name');
    const inputAuthorIcon = document.getElementById('simple_embed_author_icon');
    const inputFooterText = document.getElementById('simple_embed_footer_text');
    const selectPing = document.getElementById('simple_embed_ping');

    const prevTitle = document.getElementById('simple-embed-preview-title');
    const prevDesc = document.getElementById('simple-embed-preview-desc');
    const prevContainer = document.getElementById('simple-embed-preview-container');
    const prevThumb = document.getElementById('simple-embed-preview-thumbnail');
    const thumbPlaceholder = document.getElementById('simple-embed-thumbnail-placeholder');
    const prevImage = document.getElementById('simple-embed-preview-image');
    const imageOverlay = document.querySelector('.discord-image-input-overlay');
    const prevAuthor = document.getElementById('simple-embed-preview-author');
    const prevAuthorIcon = document.getElementById('simple-embed-preview-author-icon');
    const prevAuthorName = document.getElementById('simple-embed-preview-author-name');
    const prevFooter = document.getElementById('simple-embed-preview-footer');
    const prevFooterText = document.getElementById('simple-embed-preview-footer-text');
    const prevMention = document.getElementById('simple-embed-preview-mention');

    // Title
    if (prevTitle) {
      const val = inputTitle ? (inputTitle.value || '') : '';
      if (prevTitle.tagName === 'INPUT') {
        if (inputTitle && prevTitle !== inputTitle) prevTitle.value = val;
      } else {
        prevTitle.innerText = val || 'Aperçu du Titre';
        prevTitle.style.display = 'block';
      }
    }

    // Description
    if (prevDesc) {
      const val = inputDesc ? (inputDesc.value || '') : '';
      if (prevDesc.tagName === 'TEXTAREA' || prevDesc.tagName === 'INPUT') {
        if (inputDesc && prevDesc !== inputDesc) prevDesc.value = val;
      } else {
        prevDesc.innerText = val || 'Aperçu de la description...';
      }
    }

    // Color
    if (inputColor && prevContainer) {
      prevContainer.style.borderLeftColor = inputColor.value || '#5865f2';
    }

    // Thumbnail (Miniature)
    const thumbVal = selectThumb ? selectThumb.value : (window.simpleEmbedThumbMode || 'none');
    let thumbSrc = null;

    if (thumbVal === 'custom') {
      if (customThumbGroup) customThumbGroup.style.display = 'block';
      if (inputCustomThumb && inputCustomThumb.value.trim()) {
        thumbSrc = inputCustomThumb.value.trim();
      }
    } else {
      if (customThumbGroup) customThumbGroup.style.display = 'none';
      if (thumbVal === 'user') {
        let userObj = currentUser;
        if (userObj) {
          thumbSrc = userObj.avatar_url || (userObj.avatar ? `https://cdn.discordapp.com/avatars/${userObj.id}/${userObj.avatar}.png?size=256` : null);
        }
      } else if (thumbVal === 'server') {
        const guildId = document.getElementById('guild-select')?.value || (typeof guildSelect !== 'undefined' ? guildSelect?.value : null);
        const guild = (typeof guildsList !== 'undefined' && Array.isArray(guildsList)) ? guildsList.find(g => g.id === guildId) : null;
        if (guild) {
          thumbSrc = guild.iconURL || guild.icon_url || (guild.icon ? `https://cdn.discordapp.com/icons/${guild.id}/${guild.icon}.png?size=256` : null);
        }
        if (!thumbSrc && typeof currentGuildIcon !== 'undefined' && currentGuildIcon) {
          thumbSrc = currentGuildIcon;
        }
      } else if (thumbVal === 'bot') {
        if (typeof currentBotAvatar !== 'undefined' && currentBotAvatar) {
          thumbSrc = currentBotAvatar;
        }
      }
    }

    if (thumbSrc && prevThumb) {
      prevThumb.src = thumbSrc;
      prevThumb.style.display = 'block';
      if (thumbPlaceholder) thumbPlaceholder.style.display = 'none';
    } else {
      if (prevThumb) prevThumb.style.display = 'none';
      if (thumbPlaceholder) thumbPlaceholder.style.display = 'flex';
    }

    // Image
    const imageVal = inputImage ? inputImage.value.trim() : '';
    if (imageVal && prevImage) {
      prevImage.src = imageVal;
      prevImage.style.display = 'block';
      if (imageOverlay) imageOverlay.style.display = 'none';
    } else {
      if (prevImage) prevImage.style.display = 'none';
      if (imageOverlay) imageOverlay.style.display = 'flex';
    }

    // Author (Optionnel - Se masque totalement si vide)
    const authorNameVal = inputAuthorName ? (inputAuthorName.value || '').trim() : '';
    const authorIconVal = inputAuthorIcon ? (inputAuthorIcon.value || '').trim() : '';

    if (authorNameVal || authorIconVal) {
      if (prevAuthorName) {
        if (prevAuthorName.tagName === 'INPUT') {
          prevAuthorName.value = authorNameVal;
        } else {
          prevAuthorName.innerText = authorNameVal || '';
          prevAuthorName.style.display = authorNameVal ? 'inline' : 'none';
        }
      }
      if (prevAuthorIcon) {
        if (authorIconVal) {
          prevAuthorIcon.src = authorIconVal;
          prevAuthorIcon.style.display = 'block';
          prevAuthorIcon.style.width = '24px';
          prevAuthorIcon.style.height = '24px';
          prevAuthorIcon.style.borderRadius = '50%';
          const uploadBtn = document.querySelector('.embed-avatar-upload-btn');
          if (uploadBtn) uploadBtn.style.display = 'none';
        } else {
          prevAuthorIcon.style.display = 'none';
          const uploadBtn = document.querySelector('.embed-avatar-upload-btn');
          if (uploadBtn) uploadBtn.style.display = 'flex';
        }
      }
      if (prevAuthor && prevAuthor.tagName !== 'INPUT') prevAuthor.style.display = 'flex';
    } else {
      if (prevAuthorName && prevAuthorName.tagName === 'INPUT') {
        prevAuthorName.value = '';
      }
      if (prevAuthorIcon) prevAuthorIcon.style.display = 'none';
      if (prevAuthor && prevAuthor.tagName !== 'INPUT') prevAuthor.style.display = 'none';
    }

    // Footer
    const footerVal = inputFooterText ? (inputFooterText.value || '').trim() : '';
    if (footerVal && prevFooter) {
      if (prevFooterText) prevFooterText.innerText = footerVal;
      prevFooter.style.display = 'flex';
    } else if (prevFooter) {
      prevFooter.style.display = 'none';
    }

    // Ping
    if (selectPing && prevMention) {
      if (selectPing.value === 'everyone') {
        prevMention.innerText = '@everyone';
        prevMention.style.display = 'block';
      } else if (selectPing.value === 'here') {
        prevMention.innerText = '@here';
        prevMention.style.display = 'block';
      } else {
        prevMention.style.display = 'none';
      }
    }
  }

  // --- Dashboard 2 Interactive Popovers & Click Handlers ---
  const thumbBox = document.getElementById('simple-embed-thumbnail-box');
  const thumbPopover = document.getElementById('simple-embed-thumbnail-popover');
  if (thumbBox && thumbPopover) {
    thumbBox.addEventListener('click', (e) => {
      e.stopPropagation();
      const current = thumbPopover.style.display;
      thumbPopover.style.display = (current === 'none' || !current) ? 'block' : 'none';
    });
  }

  document.querySelectorAll('.thumbnail-option-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const mode = btn.dataset.thumbMode;
      window.simpleEmbedThumbMode = mode;

      const selectThumb = document.getElementById('simple_embed_thumbnail_option');
      if (selectThumb) selectThumb.value = mode;

      const customRow = document.getElementById('group_simple_embed_custom_thumb');
      if (mode === 'custom') {
        if (customRow) customRow.style.display = 'flex';
      } else {
        if (customRow) customRow.style.display = 'none';
        if (thumbPopover) thumbPopover.style.display = 'none';
      }
      updatePreview();
    });
  });

  const imageBox = document.getElementById('simple-embed-image-box');
  const imageUrlWrap = document.getElementById('simple-embed-image-url-wrap');
  if (imageBox && imageUrlWrap) {
    imageBox.addEventListener('click', (e) => {
      if (e.target.tagName === 'INPUT' || e.target.closest('.btn-upload-label')) return;
      e.stopPropagation();
      const current = imageUrlWrap.style.display;
      imageUrlWrap.style.display = (current === 'none' || !current) ? 'block' : 'none';
      const inputImg = document.getElementById('simple_embed_image');
      if (inputImg && imageUrlWrap.style.display === 'block') inputImg.focus();
    });
  }

  const authorAvatarWrap = document.getElementById('simple-embed-author-avatar-wrap');
  const authorIconUrlWrap = document.getElementById('simple-embed-author-icon-url-wrap');
  if (authorAvatarWrap && authorIconUrlWrap) {
    authorAvatarWrap.addEventListener('click', (e) => {
      if (e.target.tagName === 'INPUT' || e.target.closest('.embed-avatar-upload-btn')) return;
      e.stopPropagation();
      const current = authorIconUrlWrap.style.display;
      authorIconUrlWrap.style.display = (current === 'none' || !current) ? 'block' : 'none';
      const inputAuthIcon = document.getElementById('simple_embed_author_icon');
      if (inputAuthIcon && authorIconUrlWrap.style.display === 'block') inputAuthIcon.focus();
    });
  }

  document.addEventListener('click', (e) => {
    if (thumbPopover && !e.target.closest('#simple-embed-thumbnail-wrap')) {
      thumbPopover.style.display = 'none';
    }
    if (imageUrlWrap && !e.target.closest('#simple-embed-image-box')) {
      imageUrlWrap.style.display = 'none';
    }
    if (authorIconUrlWrap && !e.target.closest('#simple-embed-author-avatar-wrap')) {
      authorIconUrlWrap.style.display = 'none';
    }
  });


  const simpleEmbedChanSelect = document.getElementById('simple_embed_channel');

  const safeSetVal = (id, val) => {
    const el = document.getElementById(id);
    if (!el) return;
    if ('value' in el) {
      el.value = val || '';
    } else {
      el.innerText = val || '';
    }
  };

  function loadAllServerEmbeds() {
    const listContainer = document.getElementById('all-server-embeds-list');
    if (!listContainer) return;

    listContainer.innerHTML = '<p style="color: #b9bbbe; font-size: 0.85rem;"><i class="fa-solid fa-spinner fa-spin"></i> Chargement des messages embeds de tous les salons...</p>';

    fetch('/api/config/embeds/all-server-embeds')
      .then(res => res.json())
      .then(embeds => {
        listContainer.innerHTML = '';
        if (!Array.isArray(embeds) || embeds.length === 0) {
          listContainer.innerHTML = '<p style="color: #8e9297; font-style: italic;">Aucun message embed enregistré sur le serveur.</p>';
          return;
        }

        embeds.forEach(emb => {
          const card = document.createElement('div');
          card.className = 'all-server-embed-card';
          card.style.cssText = 'background: rgba(0, 0, 0, 0.35); border: 1px solid rgba(255, 255, 255, 0.1); padding: 12px 16px; border-radius: 8px; display: flex; justify-content: space-between; align-items: center; gap: 12px; margin-bottom: 8px; transition: all 0.2s ease;';

          const titleText = emb.title ? emb.title.trim() : 'Embed sans titre';
          const descText = emb.description ? emb.description.trim().replace(/\n/g, ' ') : 'Aucune description';
          const chanName = emb.channel_name || 'Salon';

          card.innerHTML = `
            <div style="flex-grow: 1; min-width: 0;">
              <div style="font-weight: 700; color: #ffffff; font-size: 0.92rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; display: flex; align-items: center; gap: 8px;">
                <span style="background: rgba(155, 89, 182, 0.2); color: #9b59b6; padding: 2px 8px; border-radius: 4px; font-size: 0.76rem; font-weight: 600;">${chanName}</span>
                <span>📌 ${titleText}</span>
              </div>
              <div style="color: #b9bbbe; font-size: 0.82rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; margin-top: 3px;">
                ${descText.length > 75 ? descText.slice(0, 75) + '...' : descText}
              </div>
              <div style="color: #8e9297; font-size: 0.74rem; margin-top: 4px;">
                ID: <code style="background: rgba(0,0,0,0.4); padding: 2px 6px; border-radius: 4px; color: #9b59b6;">${emb.id}</code>
              </div>
            </div>
            <div style="display: flex; gap: 8px; flex-shrink: 0;">
              <button type="button" class="btn btn-edit-embed-card" data-id="${emb.id}" style="background: #5865F2; color: #ffffff; border: none; padding: 7px 14px; border-radius: 6px; font-size: 0.82rem; font-weight: 600; cursor: pointer; display: inline-flex; align-items: center; gap: 6px;" title="Charger cet embed dans l'éditeur">
                <i class="fa-solid fa-pen-to-square"></i> Modifier
              </button>
              <button type="button" class="btn btn-delete-embed-card" data-id="${emb.id}" style="background: #e74c3c; color: #ffffff; border: none; padding: 7px 14px; border-radius: 6px; font-size: 0.82rem; font-weight: 600; cursor: pointer; display: inline-flex; align-items: center; gap: 6px;" title="Supprimer définitivement ce message du salon Discord">
                <i class="fa-solid fa-trash-can"></i> Supprimer
              </button>
            </div>
          `;

          const btnEdit = card.querySelector('.btn-edit-embed-card');
          if (btnEdit) {
            btnEdit.addEventListener('click', () => {
              if (simpleEmbedChanSelect && emb.channel_id) simpleEmbedChanSelect.value = emb.channel_id;
              safeSetVal('simple_embed_edit_msg_id', emb.id);
              safeSetVal('simple_embed_title', emb.title || '');
              safeSetVal('simple-embed-preview-title', emb.title || '');
              safeSetVal('simple_embed_desc', emb.description || '');
              safeSetVal('simple-embed-preview-desc', emb.description || '');
              safeSetVal('simple_embed_color', emb.color || '#5865F2');
              safeSetVal('simple_embed_image', emb.image || '');
              safeSetVal('simple_embed_author_name', emb.author_name || '');
              safeSetVal('simple-embed-preview-author-name', emb.author_name || '');
              safeSetVal('simple_embed_author_icon', emb.author_icon || '');
              safeSetVal('simple_embed_footer_text', emb.footer || '');
              safeSetVal('simple-embed-preview-footer-text', emb.footer || '');
              showToast(`✏️ Message [${emb.id}] chargé dans l'éditeur !`);
              updatePreview();
              const formCard = document.getElementById('form-simple-embed');
              if (formCard) formCard.scrollIntoView({ behavior: 'smooth' });
            });
          }

          const btnDelete = card.querySelector('.btn-delete-embed-card');
          if (btnDelete) {
            btnDelete.addEventListener('click', async () => {
              const message_id = emb.id;
              const channel_id = emb.channel_id;

              if (!message_id) return;

              if (!confirm(`Voulez-vous vraiment supprimer définitivement ce message embed (${titleText}) du salon Discord ?`)) {
                return;
              }

              try {
                const res = await fetch('/api/config/embeds/delete-message', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ channel_id, message_id })
                });
                const data = await res.json();
                if (res.ok && data.success) {
                  showToast(data.message || '✅ Message Embed supprimé avec succès !');
                  safeSetVal('simple_embed_edit_msg_id', '');
                  if (form) form.reset();
                  updatePreview();
                  loadAllServerEmbeds();
                } else {
                  showToast(`❌ Erreur : ${data.error || 'Impossible de supprimer l\'embed'}`, true);
                }
              } catch (err) {
                showToast(`❌ Erreur réseau : ${err.message}`, true);
              }
            });
          }

          listContainer.appendChild(card);
        });
      })
      .catch(err => {
        console.error(err);
        listContainer.innerHTML = '<p style="color: #e74c3c;">Impossible de charger les messages embeds du serveur.</p>';
      });
  }

  const btnRefreshAllEmbeds = document.getElementById('btn-refresh-all-embeds');
  if (btnRefreshAllEmbeds) {
    btnRefreshAllEmbeds.addEventListener('click', loadAllServerEmbeds);
  }

  const sendModeSelect = document.getElementById('simple_embed_send_mode');
  const recurringGroup = document.getElementById('group_simple_embed_recurring_options');
  const submitBtn = document.getElementById('btn_submit_simple_embed');

  if (sendModeSelect) {
    sendModeSelect.addEventListener('change', () => {
      const mode = sendModeSelect.value;
      if (recurringGroup) recurringGroup.style.display = (mode === 'recurring') ? 'block' : 'none';
      if (submitBtn) {
        if (mode === 'recurring') {
          submitBtn.innerHTML = '<i class="fa-solid fa-clock"></i> Programmer cet Envoi Récurrent';
        } else {
          submitBtn.innerHTML = '<i class="fa-solid fa-paper-plane"></i> Envoyer';
        }
      }
    });
  }

  loadAllServerEmbeds();

  form.addEventListener('submit', async (e) => {
    e.preventDefault();

    const channel_id = document.getElementById('simple_embed_channel')?.value;
    if (!channel_id) return showToast('⚠️ Veuillez sélectionner un salon de destination.', true);

    const getVal = (id1, id2) => {
      const el1 = document.getElementById(id1);
      if (el1 && el1.value !== undefined && el1.value.trim() !== '') return el1.value.trim();
      const el2 = document.getElementById(id2);
      if (el2 && el2.value !== undefined) return el2.value.trim();
      return '';
    };

    const title = getVal('simple_embed_title', 'simple-embed-preview-title');
    const description = getVal('simple_embed_desc', 'simple-embed-preview-desc');
    const color = document.getElementById('simple_embed_color')?.value || '#5865f2';
    const image_url = getVal('simple_embed_image', 'simple_embed_image');
    const author_name = getVal('simple_embed_author_name', 'simple-embed-preview-author-name');
    const author_icon = getVal('simple_embed_author_icon', 'simple_embed_author_icon');
    const footer_text = getVal('simple_embed_footer_text', 'simple-embed-preview-footer-text');
    const editMsgId = document.getElementById('simple_embed_edit_msg_id')?.value || '';
    const send_mode = sendModeSelect ? sendModeSelect.value : 'now';

    const payload = {
      channel_id,
      title,
      description,
      color,
      thumbnail_url: null,
      image_url,
      author_name,
      author_icon,
      footer_text,
      ping_type: selectPing ? selectPing.value : 'none',
      existing_message_id: editMsgId
    };

    if (send_mode === 'recurring') {
      const frequency = document.getElementById('simple_embed_frequency')?.value || 'daily';
      const send_time = document.getElementById('simple_embed_time')?.value || '12:00';
      payload.frequency = frequency;
      payload.send_time = send_time;

      try {
        const res = await fetch('/api/config/embeds/schedule-recurring', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        const data = await res.json();
        if (res.ok && data.success) {
          showToast(data.message || '✅ Message Embed récurrent programmé avec succès !');
          form.reset();
          updatePreview();
          if (recurringGroup) recurringGroup.style.display = 'none';
          if (submitBtn) submitBtn.innerHTML = '<i class="fa-solid fa-paper-plane"></i> Envoyer';
          loadAllServerEmbeds();
        } else {
          showToast(`❌ Erreur : ${data.error || 'Impossible de programmer l\'embed récurrent'}`, true);
        }
      } catch (err) {
        showToast(`❌ Erreur réseau : ${err.message}`, true);
      }
      return;
    }

    try {
      const res = await fetch('/api/config/send-simple-embed', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      const data = await res.json();
      if (res.ok && data.success) {
        showToast(data.message || '✅ Message Embed envoyé avec succès !');
        form.reset();
        updatePreview();
        loadAllServerEmbeds();
      } else {
        showToast(`❌ Erreur : ${data.error || 'Impossible d\'envoyer l\'embed'}`, true);
      }
    } catch (err) {
      showToast(`❌ Erreur réseau : ${err.message}`, true);
    }
  });
}

// --- SYSTÈME DE SONDAGE ET ÉVALUATIONS PAR FORMULAIRE MULTI-SECTIONS ---
function addSondageQuestionInput(labelVal = '', typeVal = 'rating_text', optionsVal = []) {
  const container = document.getElementById('sondage-questions-container');
  if (!container) return;
  const qIndex = container.children.length + 1;
  const div = document.createElement('div');
  div.className = 'sondage-question-row';
  div.style.display = 'flex';
  div.style.flexDirection = 'column';
  div.style.gap = '6px';
  div.style.background = 'rgba(255,255,255,0.03)';
  div.style.padding = '8px 10px';
  div.style.borderRadius = '6px';
  div.style.border = '1px solid rgba(255,255,255,0.08)';

  const optionsStr = Array.isArray(optionsVal) ? optionsVal.join(', ') : (optionsVal || '');

  div.innerHTML = `
    <div style="display: flex; gap: 8px; align-items: center; width: 100%;">
      <input type="text" class="inner-input sondage-q-label" placeholder="ex: ${qIndex}. Intitulé de la question..." value="${labelVal}" style="flex: 1;">
      <select class="custom-select sondage-q-type" style="width: 200px;">
        <option value="rating_text" ${typeVal === 'rating_text' ? 'selected' : ''}>⭐ Étoiles (1-5) + Remarque</option>
        <option value="rating" ${typeVal === 'rating' ? 'selected' : ''}>⭐ Étoiles seules (1-5)</option>
        <option value="radio" ${typeVal === 'radio' ? 'selected' : ''}>🔘 Choix Unique (Radio)</option>
        <option value="checkbox" ${typeVal === 'checkbox' ? 'selected' : ''}>☑️ Choix Multiples (Checkboxes)</option>
        <option value="scale" ${typeVal === 'scale' ? 'selected' : ''}>📊 Échelle de 1 à 10</option>
        <option value="text" ${typeVal === 'text' ? 'selected' : ''}>💬 Texte Libre (Réponse écrite)</option>
      </select>
      <button type="button" class="btn-remove-q" style="padding: 6px 10px; border: none; background: rgba(231,76,60,0.2); color: #e74c3c; border-radius: 4px; cursor: pointer;" title="Supprimer la question"><i class="fa-solid fa-trash"></i></button>
    </div>
    <div class="sondage-q-options-row" style="display: ${['radio', 'checkbox'].includes(typeVal) ? 'block' : 'none'}; margin-top: 2px;">
      <input type="text" class="inner-input sondage-q-options" placeholder="Entrez les choix séparés par des virgules (ex: Oui, Non, Peut-être)" value="${optionsStr}" style="width: 100%; font-size: 0.82rem;">
    </div>
  `;

  const typeSel = div.querySelector('.sondage-q-type');
  const optsRow = div.querySelector('.sondage-q-options-row');

  typeSel.addEventListener('change', () => {
    if (['radio', 'checkbox'].includes(typeSel.value)) {
      optsRow.style.display = 'block';
    } else {
      optsRow.style.display = 'none';
    }
    updateSondagePreview();
  });

  div.querySelector('.btn-remove-q').addEventListener('click', () => {
    div.remove();
    updateSondagePreview();
  });
  div.querySelector('.sondage-q-label').addEventListener('input', updateSondagePreview);

  container.appendChild(div);
  updateSondagePreview();
}

function updateSondagePreview() {
  const inputTitle = document.getElementById('sondage_title');
  const inputDesc = document.getElementById('sondage_desc');
  const selectIcon = document.getElementById('sondage_icon');
  const customIconInput = document.getElementById('sondage_icon_custom');
  const selectTextType = document.getElementById('sondage_text_type');
  const inputColor = document.getElementById('sondage_color');

  const previewBorder = document.getElementById('sondage-preview-border');
  const previewTitle = document.getElementById('sondage-preview-title');
  const previewDesc = document.getElementById('sondage-preview-desc');
  const modalTitle = document.getElementById('sondage-modal-preview-title');
  const modalTextType = document.getElementById('sondage-modal-text-type');

  const inputAvatar = document.getElementById('sondage_avatar_image');
  const inputBanner = document.getElementById('sondage_banner_image');
  const previewThumbnail = document.getElementById('sondage-preview-thumbnail');
  const previewBanner = document.getElementById('sondage-preview-banner');

  if (previewBorder && inputColor) previewBorder.style.borderLeftColor = inputColor.value || '#78A8C6';
  if (previewTitle && inputTitle) previewTitle.textContent = inputTitle.value.trim() ? `📊 ${inputTitle.value.trim()}` : "📊 Avis sur l'Événement du Serveur";
  if (previewDesc && inputDesc) previewDesc.textContent = inputDesc.value.trim() ? inputDesc.value.trim() : "Consignes affichées dans l'embed au-dessus du bouton...";
  if (modalTitle && inputTitle) modalTitle.textContent = `Modal : ${inputTitle.value.trim() || "Avis sur l'Événement du Serveur"}`;

  if (previewThumbnail && inputAvatar) {
    const url = inputAvatar.value.trim();
    if (url && (url.startsWith('http://') || url.startsWith('https://'))) {
      previewThumbnail.src = url;
      previewThumbnail.style.display = 'block';
    } else {
      previewThumbnail.style.display = 'none';
    }
  }

  if (previewBanner && inputBanner) {
    const url = inputBanner.value.trim();
    if (url && (url.startsWith('http://') || url.startsWith('https://'))) {
      previewBanner.src = url;
      previewBanner.style.display = 'block';
    } else {
      previewBanner.style.display = 'none';
    }
  }

  if (modalTextType && selectTextType) {
    modalTextType.textContent = selectTextType.value === 'court' ? 'Ligne unique' : 'Paragraphe Multiligne';
  }

  let iconVal = '⭐';
  if (selectIcon) {
    if (selectIcon.value === 'custom') {
      if (customIconInput) customIconInput.style.display = 'block';
      iconVal = (customIconInput && customIconInput.value.trim()) ? customIconInput.value.trim() : '⭐';
    } else {
      if (customIconInput) customIconInput.style.display = 'none';
      iconVal = selectIcon.value;
    }
  }

  document.querySelectorAll('.sondage-preview-icon-item').forEach(el => {
    el.textContent = iconVal;
  });

  const questionsPreviewContainer = document.getElementById('sondage-modal-preview-questions');
  if (questionsPreviewContainer) {
    const questionRows = document.querySelectorAll('.sondage-question-row');
    const hasGeneralRemark = document.getElementById('sondage_has_general_remark')?.checked;
    const textFormat = selectTextType ? selectTextType.value : 'long';
    
    if (questionRows.length > 0) {
      let qHtml = '';
      questionRows.forEach((qRow, idx) => {
        const qLabelInput = qRow.querySelector('.sondage-q-label');
        const qTypeSelect = qRow.querySelector('.sondage-q-type');
        const qOptsInput = qRow.querySelector('.sondage-q-options');

        const qLabel = (qLabelInput && qLabelInput.value.trim()) ? qLabelInput.value.trim() : `Question ${idx + 1}`;
        const qType = qTypeSelect ? qTypeSelect.value : 'rating_text';

        let inputBoxPreview = '';
        if (qType === 'rating_text' || qType === 'rating') {
          inputBoxPreview = `<div style="background: #202225; color: #72767d; padding: 4px 8px; border-radius: 4px; font-size: 0.75rem;">Note de 1 à 5 (${iconVal})</div>`;
        } else if (qType === 'text_long') {
          inputBoxPreview = `<div style="background: #202225; color: #72767d; padding: 4px 8px; border-radius: 4px; font-size: 0.75rem;">Explication (Paragraphe Multiligne)</div>`;
        } else if (qType === 'text_short') {
          inputBoxPreview = `<div style="background: #202225; color: #72767d; padding: 4px 8px; border-radius: 4px; font-size: 0.75rem;">Réponse courte (Ligne unique)</div>`;
        } else if (qType === 'radio' || qType === 'checkbox') {
          const optsText = (qOptsInput && qOptsInput.value.trim()) ? qOptsInput.value.trim() : 'Option 1, Option 2';
          inputBoxPreview = `<div style="background: #202225; color: #b9bbbe; padding: 4px 8px; border-radius: 4px; font-size: 0.75rem;">Choix: ${optsText}</div>`;
        }

        qHtml += `
          <div style="margin-bottom: 8px;">
            <label style="color: #b9bbbe; font-size: 0.75rem; display: block; font-weight: 600;">${idx + 1}. ${qLabel}</label>
            ${inputBoxPreview}
          </div>
        `;
      });

      if (hasGeneralRemark) {
        qHtml += `
          <div>
            <label style="color: #b9bbbe; font-size: 0.75rem; display: block; font-weight: 600;">Remarques & Observations Générales</label>
            <div style="background: #202225; color: #72767d; padding: 4px 8px; border-radius: 4px; font-size: 0.75rem;">${textFormat === 'court' ? 'Ligne unique' : 'Rédigez ici vos explications...'}</div>
          </div>
        `;
      }

      questionsPreviewContainer.innerHTML = qHtml;
    } else {
      let defaultHtml = `
        <div style="margin-bottom: 6px;">
          <label style="color: #b9bbbe; font-size: 0.75rem; display: block;">Votre Note de 1 à 5 (${iconVal})</label>
          <div style="background: #202225; color: #72767d; padding: 4px 8px; border-radius: 4px; font-size: 0.75rem;">Entrez un chiffre de 1 à 5 (ex: 5)</div>
        </div>
      `;
      if (hasGeneralRemark) {
        defaultHtml += `
          <div>
            <label style="color: #b9bbbe; font-size: 0.75rem; display: block;">Explication / Vos remarques (${textFormat === 'court' ? 'Ligne unique' : 'Paragraphe Multiligne'})</label>
            <div style="background: #202225; color: #72767d; padding: 4px 8px; border-radius: 4px; font-size: 0.75rem;">Rédigez ici vos explications...</div>
          </div>
        `;
      }
      questionsPreviewContainer.innerHTML = defaultHtml;
    }
  }
}

function renderSondagesSavedList(sondages) {
  const container = document.getElementById('sondages-saved-list');
  if (!container) return;
  container.innerHTML = '';

  if (!sondages || sondages.length === 0) {
    container.innerHTML = '<p style="color: #8e9297; font-style: italic; font-size: 0.85rem;">Aucun sondage enregistré pour le moment. Publiez-en un avec le formulaire ci-dessous !</p>';
    return;
  }

  sondages.forEach(s => {
    const channelName = typeof getChannelName === 'function' ? getChannelName(s.channel_id) : s.channel_id;
    const card = document.createElement('div');
    card.style.background = 'rgba(255,255,255,0.03)';
    card.style.border = '1px solid rgba(255,255,255,0.08)';
    card.style.padding = '10px 14px';
    card.style.borderRadius = '8px';
    card.style.display = 'flex';
    card.style.alignItems = 'center';
    card.style.justifyContent = 'space-between';
    card.style.gap = '10px';

    card.innerHTML = `
      <div style="display: flex; flex-direction: column; gap: 3px; flex: 1; min-width: 0;">
        <div style="font-weight: 600; color: #fff; font-size: 0.95rem;">📊 ${s.title}</div>
        <div style="font-size: 0.8rem; color: #b9bbbe;">
          Salon: <strong>#${channelName}</strong> · Note : <strong>${s.avg_rating || 0}/5 ${s.rating_icon || '⭐'}</strong> (${s.total_votes || 0} votes)
        </div>
      </div>
      <div style="display: flex; gap: 6px;">
        <button type="button" class="btn btn-sm btn-edit-sondage" style="background: #3498db; color: #fff; border: none; padding: 6px 12px; font-size: 0.82rem; border-radius: 6px; cursor: pointer;">
          <i class="fa-solid fa-pen-to-square"></i> Modifier
        </button>
        <button type="button" class="btn btn-sm btn-delete-sondage" style="background: #e74c3c; color: #fff; border: none; padding: 6px 12px; font-size: 0.82rem; border-radius: 6px; cursor: pointer;">
          <i class="fa-solid fa-trash"></i> Supprimer
        </button>
      </div>
    `;

    card.querySelector('.btn-edit-sondage').addEventListener('click', () => {
      safeSetVal('sondage_edit_id', s.id);
      const editBanner = document.getElementById('sondage-edit-banner');
      if (editBanner) editBanner.style.display = 'flex';

      safeSetVal('sondage_channel', s.channel_id);
      safeSetVal('sondage_results_channel', s.results_channel_id || '');
      safeSetVal('sondage_title', s.title || '');
      safeSetVal('sondage_desc', s.description || '');

      const iconSel = document.getElementById('sondage_icon');
      const customIconInput = document.getElementById('sondage_icon_custom');
      if (iconSel) {
        const standardIcons = ['⭐', '❤️', '👍', '🔥', '🎯', '💎', '👑', '🌟', '🏆', '📌', '✨'];
        if (standardIcons.includes(s.rating_icon)) {
          iconSel.value = s.rating_icon;
          if (customIconInput) customIconInput.style.display = 'none';
        } else {
          iconSel.value = 'custom';
          if (customIconInput) {
            customIconInput.style.display = 'block';
            customIconInput.value = s.rating_icon || '';
          }
        }
      }

      safeSetVal('sondage_text_type', s.text_type || 'long');
      safeSetVal('sondage_color', s.color || '#F1C40F');
      safeSetVal('sondage_short_desc', s.short_description || '');
      safeSetVal('sondage_avatar_image', s.avatar_image || '');
      safeSetVal('sondage_banner_image', s.banner_image || '');

      let mentionsStr = '';
      try {
        const mArr = typeof s.mentions === 'string' ? JSON.parse(s.mentions || '[]') : (s.mentions || []);
        mentionsStr = Array.isArray(mArr) ? mArr.join(' ') : '';
      } catch (e) {}
      safeSetVal('sondage_mentions', mentionsStr);

      const hasGenCheck = document.getElementById('sondage_has_general_remark');
      if (hasGenCheck) hasGenCheck.checked = s.has_general_remark !== 0;

      const qContainer = document.getElementById('sondage-questions-container');
      if (qContainer) {
        qContainer.innerHTML = '';
        let secArr = [];
        try {
          secArr = typeof s.sections === 'string' ? JSON.parse(s.sections || '[]') : (s.sections || []);
        } catch (e) {}

        if (Array.isArray(secArr) && secArr.length > 0) {
          secArr.forEach(sec => {
            addSondageQuestionInput(sec.label || '', sec.type || 'rating_text', sec.options || []);
          });
        } else {
          addSondageQuestionInput('Accueil & Organisation', 'rating_text');
        }
      }

      safeSetVal('sondage_google_url', s.google_form_url || '');
      updateGoogleAppsScriptCode(s.id);

      updateSondagePreview();
      if (typeof showToast === 'function') showToast(`Formulaire "${s.title}" chargé pour modification dans l'éditeur ci-dessous.`);
      
      const formEl = document.getElementById('form-sondage');
      if (formEl) formEl.scrollIntoView({ behavior: 'smooth' });
    });

    card.querySelector('.btn-delete-sondage').addEventListener('click', async () => {
      if (!confirm('Supprimer ce sondage de la base de données ?')) return;
      try {
        const res = await fetch('/api/config/delete-sondage', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sondage_id: s.id })
        });
        const data = await res.json();
        if (data.success) {
          if (typeof showToast === 'function') showToast('Sondage supprimé !');
          loadSondagesSavedList();
        } else {
          if (typeof showToast === 'function') showToast(`Erreur : ${data.error}`, true);
        }
      } catch (err) {
        if (typeof showToast === 'function') showToast(`Erreur : ${err.message}`, true);
      }
    });

    container.appendChild(card);
  });
}

function updateGoogleAppsScriptCode(sondageId) {
  const codeBox = document.getElementById('apps-script-code');
  if (!codeBox) return;
  const sId = sondageId || 'VOTRE_ID_SONDAGE';
  const scriptCode = `function onFormSubmit(e) {
  var response = e.response;
  var itemResponses = response.getItemResponses();
  var answers = [];
  for (var i = 0; i < itemResponses.length; i++) {
    answers.push({
      question: itemResponses[i].getItem().getTitle(),
      answer: itemResponses[i].getResponse()
    });
  }
  var payload = {
    sondageId: '${sId}',
    userEmail: response.getRespondentEmail() || '',
    answers: answers
  };
  UrlFetchApp.fetch('http://82.65.75.176:49602/api/google-forms/webhook?sondage_id=${sId}', {
    method: 'post',
    contentType: 'application/json',
    payload: JSON.stringify(payload)
  });
}`;
  codeBox.value = scriptCode;
}

async function loadSondagesSavedList() {
  try {
    const res = await fetch('/api/config/sondages');
    const sondages = await res.json();
    renderSondagesSavedList(sondages);
  } catch (e) {
    console.error('Erreur chargement sondages:', e);
  }
}

function initSondageModule() {
  const form = document.getElementById('form-sondage');
  const inputTitle = document.getElementById('sondage_title');
  const inputDesc = document.getElementById('sondage_desc');
  const selectIcon = document.getElementById('sondage_icon');
  const customIconInput = document.getElementById('sondage_icon_custom');
  const selectTextType = document.getElementById('sondage_text_type');
  const inputColor = document.getElementById('sondage_color');
  const hasGeneralRemark = document.getElementById('sondage_has_general_remark');
  const btnAddQ = document.getElementById('btn-add-sondage-question');
  const qContainer = document.getElementById('sondage-questions-container');

  const btnCopyScript = document.getElementById('btn-copy-apps-script');
  if (btnCopyScript) {
    btnCopyScript.addEventListener('click', () => {
      const codeBox = document.getElementById('apps-script-code');
      if (codeBox && codeBox.value) {
        navigator.clipboard.writeText(codeBox.value);
        if (typeof showToast === 'function') showToast('📋 Script Google Apps Script copié dans le presse-papier !');
      }
    });
  }

  updateGoogleAppsScriptCode(document.getElementById('sondage_edit_id') ? document.getElementById('sondage_edit_id').value : '');

  if (qContainer && qContainer.children.length === 0) {
    addSondageQuestionInput('Accueil & Organisation', 'rating_text');
    addSondageQuestionInput('Ambiance & Animations', 'rating_text');
  }

  if (btnAddQ) {
    btnAddQ.addEventListener('click', () => addSondageQuestionInput('', 'rating_text'));
  }

  const btnCancelEdit = document.getElementById('btn-cancel-sondage-edit');
  if (btnCancelEdit) {
    btnCancelEdit.addEventListener('click', () => {
      safeSetVal('sondage_edit_id', '');
      const editBanner = document.getElementById('sondage-edit-banner');
      if (editBanner) editBanner.style.display = 'none';
      if (form) form.reset();
      updateGoogleAppsScriptCode('');
      updateSondagePreview();
      if (typeof showToast === 'function') showToast('Modification annulée.');
    });
  }

  if (inputTitle) inputTitle.addEventListener('input', updateSondagePreview);
  if (inputDesc) inputDesc.addEventListener('input', updateSondagePreview);
  if (selectIcon) selectIcon.addEventListener('change', updateSondagePreview);
  if (customIconInput) customIconInput.addEventListener('input', updateSondagePreview);
  if (selectTextType) selectTextType.addEventListener('change', updateSondagePreview);
  if (inputColor) inputColor.addEventListener('input', updateSondagePreview);
  if (hasGeneralRemark) hasGeneralRemark.addEventListener('change', updateSondagePreview);

  const inputAvatarImg = document.getElementById('sondage_avatar_image');
  const inputBannerImg = document.getElementById('sondage_banner_image');
  if (inputAvatarImg) inputAvatarImg.addEventListener('input', updateSondagePreview);
  if (inputBannerImg) inputBannerImg.addEventListener('input', updateSondagePreview);

  if (form) {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const existing_sondage_id = document.getElementById('sondage_edit_id') ? document.getElementById('sondage_edit_id').value : null;
      const channel_id = document.getElementById('sondage_channel').value;
      const results_channel_id = document.getElementById('sondage_results_channel').value;
      const title = inputTitle.value;
      const description = inputDesc.value;
      const google_form_url = document.getElementById('sondage_google_url') ? document.getElementById('sondage_google_url').value.trim() : '';

      let rating_icon = '⭐';
      if (selectIcon) {
        rating_icon = selectIcon.value === 'custom' ? (customIconInput ? customIconInput.value.trim() || '⭐' : '⭐') : selectIcon.value;
      }

      const text_type = selectTextType ? selectTextType.value : 'long';
      const color = inputColor ? inputColor.value : '#78A8C6';
      const short_description = document.getElementById('sondage_short_desc') ? document.getElementById('sondage_short_desc').value : '';
      const avatar_image = document.getElementById('sondage_avatar_image') ? document.getElementById('sondage_avatar_image').value.trim() : '';
      const banner_image = document.getElementById('sondage_banner_image') ? document.getElementById('sondage_banner_image').value.trim() : '';
      const mentionsInput = document.getElementById('sondage_mentions') ? document.getElementById('sondage_mentions').value.trim() : '';

      const mentions = mentionsInput ? mentionsInput.split(/\s+/).filter(Boolean) : [];

      const qRows = document.querySelectorAll('.sondage-question-row');
      const sections = [];
      qRows.forEach((row, idx) => {
        const lbl = row.querySelector('.sondage-q-label').value.trim();
        const typ = row.querySelector('.sondage-q-type').value;
        const optsInput = row.querySelector('.sondage-q-options');
        const optsRaw = optsInput ? optsInput.value.trim() : '';
        const options = optsRaw ? optsRaw.split(',').map(s => s.trim()).filter(Boolean) : [];

        if (lbl) {
          sections.push({ id: `sec_${idx + 1}`, label: lbl, type: typ, options: options });
        }
      });

      if (sections.length === 0) {
        sections.push({ id: 'sec_1', label: title || 'Évaluation', type: 'rating_text' });
      }

      if (!channel_id) return showToast('⚠️ Veuillez choisir un salon de destination.', true);
      if (!title.trim()) return showToast('⚠️ Le titre du sondage est requis.', true);

      try {
        const res = await fetch('/api/config/send-sondage', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            existing_sondage_id,
            channel_id,
            results_channel_id: results_channel_id || null,
            title,
            description,
            rating_icon,
            text_type,
            color,
            sections,
            has_general_remark: hasGeneralRemark ? hasGeneralRemark.checked : true,
            avatar_image,
            banner_image,
            short_description,
            mentions,
            google_form_url
          })
        });

        const data = await res.json();
        if (res.ok && data.success) {
          if (typeof showToast === 'function') showToast(existing_sondage_id ? '✅ Sondage mis à jour avec succès !' : '✅ Sondage publié avec succès dans le salon !');
          form.reset();
          safeSetVal('sondage_edit_id', '');
          const editBanner = document.getElementById('sondage-edit-banner');
          if (editBanner) editBanner.style.display = 'none';
          if (qContainer) {
            qContainer.innerHTML = '';
            addSondageQuestionInput('Accueil & Organisation', 'rating_text');
            addSondageQuestionInput('Ambiance & Animations', 'rating_text');
          }
          updateSondagePreview();
          loadSondagesSavedList();
        } else {
          if (typeof showToast === 'function') showToast(`❌ Erreur : ${data.error}`, true);
        }
      } catch (err) {
        if (typeof showToast === 'function') showToast(`❌ Erreur réseau : ${err.message}`, true);
      }
    });
  }

  // --- SELECTION MESSAGE RÔLES RÉACTION ---
  const autoroleChanSelect = document.getElementById('autorole-embed-channel');
  const selectChannelAutorolesGroup = document.getElementById('group_select_channel_autoroles');
  const selectChannelAutoroles = document.getElementById('select_channel_autoroles');
  const existingMsgInput = document.getElementById('autorole-embed-existing-msg');
  let fetchedChannelMessagesList = [];

  const loadMessageDetailsIntoForm = (item) => {
    if (!item) return;
    if (typeof populateAutoroleEmbedForm === 'function') {
      populateAutoroleEmbedForm(item);
    }
  };

  if (autoroleChanSelect) {
    autoroleChanSelect.addEventListener('change', () => {
      const channelId = autoroleChanSelect.value;
      if (!channelId) {
        if (selectChannelAutorolesGroup) selectChannelAutorolesGroup.style.display = 'none';
        if (selectChannelAutoroles) selectChannelAutoroles.innerHTML = '<option value="">-- Sélectionner un message --</option>';
        fetchedChannelMessagesList = [];
        return;
      }

      fetch(`/api/config/embeds/fetch-channel-messages?channelId=${channelId}`)
        .then(res => res.json())
        .then(data => {
          fetchedChannelMessagesList = Array.isArray(data) ? data : [];
          if (selectChannelAutoroles) {
            selectChannelAutoroles.innerHTML = '<option value="">-- Sélectionner un message à charger / modifier / copier --</option>';
            if (fetchedChannelMessagesList.length > 0) {
              fetchedChannelMessagesList.forEach(m => {
                const opt = document.createElement('option');
                opt.value = m.id;
                const textPreview = m.title || (m.description ? m.description.slice(0, 40) : `Message ${m.id}`);
                opt.textContent = `${m.author} : ${textPreview} (${m.id})`;
                selectChannelAutoroles.appendChild(opt);
              });
              if (selectChannelAutorolesGroup) selectChannelAutorolesGroup.style.display = 'block';
            } else {
              if (selectChannelAutorolesGroup) selectChannelAutorolesGroup.style.display = 'none';
            }
          }
        })
        .catch(console.error);
    });
  }

  if (selectChannelAutoroles) {
    selectChannelAutoroles.addEventListener('change', () => {
      const msgId = selectChannelAutoroles.value;
      if (!msgId) return;

      const channelId = autoroleChanSelect ? autoroleChanSelect.value : '';
      if (existingMsgInput) existingMsgInput.value = msgId;

      showToast('🔍 Récupération des données complètes du message...');
      fetch(`/api/config/autorole-embeds/fetch-message?channelId=${channelId || ''}&messageId=${msgId}`)
        .then(res => res.json())
        .then(data => {
          if (data && !data.error) {
            populateAutoroleEmbedForm(data);
          } else {
            showToast(`❌ Erreur : ${data.error || 'Impossible de récupérer ce message'}`, true);
          }
        })
        .catch(err => {
          showToast(`❌ Erreur réseau : ${err.message}`, true);
        });
    });
  }

  if (existingMsgInput) {
    let fetchTimeout = null;
    existingMsgInput.addEventListener('input', () => {
      const msgId = existingMsgInput.value.trim();
      if (!msgId || msgId.length < 15) return;
      clearTimeout(fetchTimeout);
      fetchTimeout = setTimeout(() => {
        // Toujours passer par cette route : elle rend aussi les modes et rôles prérequis enregistrés
        fetch(`/api/config/autorole-embeds/fetch-message?channelId=${autoroleChanSelect?.value || ''}&messageId=${msgId}`)
          .then(res => res.json())
          .then(det => {
            if (det && det.id) loadMessageDetailsIntoForm(det);
          })
          .catch(console.error);
      }, 500);
    });
  }

}

// --- ROLE BOOSTERS & INVITE TRACKER MODULES ---

function loadRoleBoosters() {
  fetch('/api/config/role-boosters')
    .then(r => r.json())
    .then(boosters => {
      const list = document.getElementById('role-boosters-list');
      if (!list) return;
      if (!Array.isArray(boosters) || boosters.length === 0) {
        list.innerHTML = '<tr><td colspan="5" class="text-center">Aucun rôle booster configuré.</td></tr>';
        return;
      }
      list.innerHTML = boosters.map(b => {
        const role = rolesList.find(r => r.id === b.role_id);
        const roleName = role ? role.name : (b.role_id || 'Rôle inconnu');
        return `
          <tr>
            <td><strong>@${roleName}</strong></td>
            <td><span class="nav-badge badge-gold" style="font-size: 0.85rem;">x${b.xp_multiplier}</span></td>
            <td><span class="nav-badge badge-purple" style="font-size: 0.85rem;">x${b.karma_multiplier}</span></td>
            <td><span class="nav-badge badge-green" style="font-size: 0.85rem;">x${b.money_multiplier}</span></td>
            <td class="text-center">
              <button type="button" class="btn btn-sm btn-logout" onclick="deleteRoleBooster('${b.role_id}')">
                <i class="fa-solid fa-trash"></i>
              </button>
            </td>
          </tr>
        `;
      }).join('');
    })
    .catch(console.error);
}

window.deleteRoleBooster = function(roleId) {
  if (!confirm('Supprimer ce rôle booster ?')) return;
  fetch('/api/config/role-boosters/delete', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ role_id: roleId })
  })
  .then(r => r.json())
  .then(res => {
    if (res.success) {
      showToast('Rôle booster supprimé !');
      loadRoleBoosters();
    } else {
      showToast('Erreur: ' + res.error, true);
    }
  })
  .catch(err => showToast('Erreur: ' + err.message, true));
};

const formAddRoleBooster = document.getElementById('form-add-role-booster');
if (formAddRoleBooster) {
  formAddRoleBooster.addEventListener('submit', (e) => {
    e.preventDefault();
    const role_id = document.getElementById('booster_role').value;
    const xp_multiplier = parseFloat(document.getElementById('booster_xp').value) || 1.0;
    const karma_multiplier = parseFloat(document.getElementById('booster_karma').value) || 1.0;
    const money_multiplier = parseFloat(document.getElementById('booster_money').value) || 1.0;

    if (!role_id) return showToast('Sélectionnez un rôle', true);

    fetch('/api/config/role-boosters/add', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role_id, xp_multiplier, karma_multiplier, money_multiplier })
    })
    .then(r => r.json())
    .then(res => {
      if (res.success) {
        showToast('Rôle booster enregistré !');
        formAddRoleBooster.reset();
        loadRoleBoosters();
      } else {
        showToast('Erreur: ' + res.error, true);
      }
    })
    .catch(err => showToast('Erreur: ' + err.message, true));
  });
}

function loadInviteTracker() {
  fetch('/api/config/invites')
    .then(r => r.json())
    .then(data => {
      const config = data.config || {};
      const leaderboard = data.leaderboard || [];

      const enabledInput = document.getElementById('invites_enabled');
      const channelInput = document.getElementById('invites_log_channel');

      if (enabledInput) enabledInput.checked = config.enabled === 1;
      if (channelInput) channelInput.value = config.log_channel_id || '';

      if (channelInput && channelInput.syncCustomSelect) channelInput.syncCustomSelect();

      const list = document.getElementById('invite-leaderboard-list');
      if (list) {
        if (!Array.isArray(leaderboard) || leaderboard.length === 0) {
          list.innerHTML = '<tr><td colspan="5" class="text-center">Aucune invitation enregistrée pour le moment.</td></tr>';
          return;
        }

        list.innerHTML = leaderboard.map((row, idx) => {
          const inviterMember = membersList.find(m => m.id === row.inviter_id);
          const name = inviterMember ? inviterMember.name : (row.inviter_id || 'Utilisateur inconnu');
          const medal = idx === 0 ? '🥇 ' : (idx === 1 ? '🥈 ' : (idx === 2 ? '🥉 ' : ''));
          return `
            <tr>
              <td><strong>${medal}${idx + 1}</strong></td>
              <td><i class="fa-solid fa-user" style="color:#d4af37;"></i> <strong>@${name}</strong></td>
              <td><span class="nav-badge badge-green">${row.regular || 0}</span></td>
              <td><span class="nav-badge badge-red">${row.left || 0}</span></td>
              <td><span class="nav-badge badge-gold" style="font-size: 0.95rem;">${row.total} invs</span></td>
            </tr>
          `;
        }).join('');
      }
    })
    .catch(console.error);
}

const formInvitesConfig = document.getElementById('form-invites-config');
if (formInvitesConfig) {
  formInvitesConfig.addEventListener('submit', (e) => {
    e.preventDefault();
    const enabled = document.getElementById('invites_enabled').checked ? 1 : 0;
    const log_channel_id = document.getElementById('invites_log_channel').value || null;

    fetch('/api/config/invites', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ log_channel_id, enabled })
    })
    .then(r => r.json())
    .then(res => {
      if (res.success) {
        showToast('Configuration des invitations enregistrée !');
        loadInviteTracker();
      } else {
        showToast('Erreur: ' + res.error, true);
      }
    })
    .catch(err => showToast('Erreur: ' + err.message, true));
  });
}

document.addEventListener('DOMContentLoaded', () => {
  initSondageModule();
});

// ============================================================
// 🤖 COMMANDES PERSONNALISÉES (DASHBOARD 2)
// ============================================================
let ccCurrentActions = [];
let currentGuildRolesList = [];
let currentGuildShopItemsList = [];

function initCcActionsBuilder() {
  const select = document.getElementById('cc-add-action-select');
  if (!select) return;

  select.addEventListener('change', (e) => {
    const actType = e.target.value;
    if (!actType) return;
    addCcActionCard(actType);
    select.value = '';
  });
}

function addCcActionCard(type, initialData = {}) {
  const id = 'act_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5);
  const cardData = { id, type, ...initialData };
  ccCurrentActions.push(cardData);
  renderCcActionsList();
}

function removeCcActionCard(id) {
  ccCurrentActions = ccCurrentActions.filter(a => a.id !== id);
  renderCcActionsList();
}

let currentGuildCommandsList = [];

function renderCcActionsList() {
  const container = document.getElementById('cc-actions-builder-container');
  if (!container) return;

  if (!ccCurrentActions.length) {
    container.innerHTML = `<div style="text-align: center; color: #72767d; border: 2px dashed #40444b; padding: 20px; border-radius: 8px; font-size: 0.85rem;">Aucune action configurée. Utilisez le menu <strong>"+ Ajouter une action"</strong> ci-dessus.</div>`;
    return;
  }

  const roles = (currentGuildRolesList && currentGuildRolesList.length) ? currentGuildRolesList : (typeof rolesList !== 'undefined' && Array.isArray(rolesList) ? rolesList : (window.guildRoles || []));

  container.innerHTML = ccCurrentActions.map((act, index) => {
    let title = '';
    let icon = '';
    let fields = '';

    if (act.type === 'reply') {
      title = 'Envoyer un message (Texte / Embed) (Optionnel)';
      icon = 'fa-comment-dots';
      fields = `
        <div style="margin-bottom: 8px;">
          <label style="font-size:0.75rem; color:#b9bbbe; font-weight:700;">MESSAGE TEXTE (OPTIONNEL)</label>
          <textarea class="inner-input cc-act-field" data-id="${act.id}" data-key="text" rows="2" placeholder="Texte de réponse optionnel (ex: Merci {user} !)" style="width:100%; background:#202225; border:1px solid #40444b; color:#fff; border-radius:6px; padding:8px;">${act.text || ''}</textarea>
        </div>
        <details style="margin-top:6px; font-size:0.8rem; color:#00b894;">
          <summary style="cursor:pointer; font-weight:700;">🎨 Ajouter un Embed (Optionnel)</summary>
          <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px; margin-top:8px;">
            <input type="text" class="inner-input cc-act-field" data-id="${act.id}" data-key="title" placeholder="Titre d'embed" value="${act.title || ''}" style="background:#202225; border:1px solid #40444b; color:#fff; padding:6px; font-size:0.85rem;">
            <input type="color" class="inner-input cc-act-field" data-id="${act.id}" data-key="color" value="${act.color || '#5865F2'}" style="height:35px; width:100%; border:none; border-radius:4px; cursor:pointer;">
          </div>
          <textarea class="inner-input cc-act-field" data-id="${act.id}" data-key="description" rows="2" placeholder="Description de l'embed" style="width:100%; background:#202225; border:1px solid #40444b; color:#fff; margin-top:8px; padding:6px; font-size:0.85rem;">${act.description || ''}</textarea>
          <input type="text" class="inner-input cc-act-field" data-id="${act.id}" data-key="imageUrl" placeholder="URL Image de l'embed (ex: https://...)" value="${act.imageUrl || ''}" style="width:100%; background:#202225; border:1px solid #40444b; color:#fff; margin-top:8px; padding:6px; font-size:0.85rem;">
        </details>`;
    } else if (act.type === 'add_role') {
      title = 'Ajouter des rôles';
      icon = 'fa-user-plus';
      fields = `
        <label style="font-size:0.75rem; color:#b9bbbe; font-weight:700;">SÉLECTIONNER LE RÔLE À AJOUTER</label>
        <select class="inner-input cc-act-field" data-id="${act.id}" data-key="roleId" style="width:100%; background:#202225; border:1px solid #40444b; color:#fff; padding:8px; border-radius:6px;">
          <option value="">-- Choisir un rôle (${roles.length} rôles disponibles) --</option>
          ${roles.map(r => `<option value="${r.id}" ${act.roleId === r.id ? 'selected' : ''}>${r.name}</option>`).join('')}
        </select>`;
    } else if (act.type === 'add_temp_role') {
      title = 'Ajouter un rôle temporaire';
      icon = 'fa-clock';
      fields = `
        <div style="display:grid; grid-template-columns:2fr 1fr; gap:10px;">
          <div>
            <label style="font-size:0.75rem; color:#b9bbbe; font-weight:700;">RÔLE TEMPORAIRE</label>
            <select class="inner-input cc-act-field" data-id="${act.id}" data-key="roleId" style="width:100%; background:#202225; border:1px solid #40444b; color:#fff; padding:8px; border-radius:6px;">
              <option value="">-- Choisir un rôle (${roles.length} rôles disponibles) --</option>
              ${roles.map(r => `<option value="${r.id}" ${act.roleId === r.id ? 'selected' : ''}>${r.name}</option>`).join('')}
            </select>
          </div>
          <div>
            <label style="font-size:0.75rem; color:#b9bbbe; font-weight:700;">DURÉE</label>
            <select class="inner-input cc-act-field" data-id="${act.id}" data-key="durationMs" style="width:100%; background:#202225; border:1px solid #40444b; color:#fff; padding:8px; border-radius:6px;">
              <option value="3600000" ${act.durationMs == 3600000 ? 'selected' : ''}>1 Heure</option>
              <option value="43200000" ${act.durationMs == 43200000 ? 'selected' : ''}>12 Heures</option>
              <option value="86400000" ${act.durationMs == 86400000 ? 'selected' : ''}>24 Heures</option>
              <option value="259200000" ${act.durationMs == 259200000 ? 'selected' : ''}>3 Jours</option>
              <option value="604800000" ${act.durationMs == 604800000 ? 'selected' : ''}>7 Jours</option>
            </select>
          </div>
        </div>`;
    } else if (act.type === 'remove_role') {
      title = 'Retirer des rôles';
      icon = 'fa-user-minus';
      fields = `
        <label style="font-size:0.75rem; color:#b9bbbe; font-weight:700;">RÔLE À RETIRER</label>
        <select class="inner-input cc-act-field" data-id="${act.id}" data-key="roleId" style="width:100%; background:#202225; border:1px solid #40444b; color:#fff; padding:8px; border-radius:6px;">
          <option value="">-- Choisir un rôle (${roles.length} rôles disponibles) --</option>
          ${roles.map(r => `<option value="${r.id}" ${act.roleId === r.id ? 'selected' : ''}>${r.name}</option>`).join('')}
        </select>`;
    } else if (act.type === 'give_item') {
      title = 'Article de boutique (Offrir un objet)';
      icon = 'fa-gift';
      const shopOpts = currentGuildShopItemsList.map(i => `<option value="${i.item_name}" ${act.itemName === i.item_name ? 'selected' : ''}>${i.item_name} (${i.price} 💰)</option>`).join('');

      fields = `
        <div style="display:grid; grid-template-columns:3fr 1fr; gap:10px;">
          <div>
            <label style="font-size:0.75rem; color:#b9bbbe; font-weight:700;">SÉLECTIONNER UN OBJET DE LA BOUTIQUE</label>
            <select class="inner-input cc-act-field" data-id="${act.id}" data-key="itemName" style="width:100%; background:#202225; border:1px solid #40444b; color:#fff; padding:8px; border-radius:6px;">
              <option value="">-- Choisir un objet de la boutique --</option>
              ${shopOpts}
            </select>
            <input type="text" class="inner-input cc-act-field" data-id="${act.id}" data-key="itemNameCustom" placeholder="Ou saisissez un nom d'objet personnalisé" value="${act.itemNameCustom || (act.itemName && !currentGuildShopItemsList.some(i => i.item_name === act.itemName) ? act.itemName : '')}" style="width:100%; background:#202225; border:1px solid #40444b; color:#fff; padding:6px; border-radius:6px; margin-top:6px;">
          </div>
          <div>
            <label style="font-size:0.75rem; color:#b9bbbe; font-weight:700;">QUANTITÉ</label>
            <input type="number" class="inner-input cc-act-field" data-id="${act.id}" data-key="quantity" value="${act.quantity || 1}" min="1" style="width:100%; background:#202225; border:1px solid #40444b; color:#fff; padding:8px; border-radius:6px;">
          </div>
        </div>`;
    } else if (act.type === 'add_money') {
      title = 'Ajouter de l\'argent / Karma';
      icon = 'fa-coins';
      fields = `
        <label style="font-size:0.75rem; color:#b9bbbe; font-weight:700;">MONTANT D'ARGENT À AJOUTER AU SOLDE</label>
        <input type="number" class="inner-input cc-act-field" data-id="${act.id}" data-key="amount" placeholder="ex: 500" value="${act.amount || 100}" style="width:100%; background:#202225; border:1px solid #40444b; color:#fff; padding:8px; border-radius:6px;">`;
    } else if (act.type === 'delete_trigger') {
      title = 'Supprimer le message déclencheuse';
      icon = 'fa-trash';
      fields = `<div style="font-size:0.85rem; color:#b9bbbe;">🗑️ Le message envoyé par l'utilisateur pour déclencher la commande sera automatiquement effacé par le bot.</div>`;
    }

    return `
      <div class="card glass inner-card" style="background: rgba(32, 34, 37, 0.9); border: 1px solid rgba(255,255,255,0.08); padding: 12px; border-radius: 8px;">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
          <div style="font-weight: 700; color: #fff; font-size: 0.9rem;"><i class="fa-solid ${icon}" style="color: #d66d4b; margin-right: 6px;"></i> ${index + 1}. ${title}</div>
          <button type="button" class="btn btn-danger" style="padding: 3px 8px; font-size: 0.75rem;" onclick="removeCcActionCard('${act.id}')"><i class="fa-solid fa-xmark"></i></button>
        </div>
        <div>${fields}</div>
      </div>`;
  }).join('');

  container.querySelectorAll('.cc-act-field').forEach(input => {
    input.addEventListener('change', (e) => {
      const id = e.target.getAttribute('data-id');
      const key = e.target.getAttribute('data-key');
      const val = e.target.value;
      const targetAct = ccCurrentActions.find(a => a.id === id);
      if (targetAct) {
        targetAct[key] = val;
        if (key === 'itemNameCustom' && val) {
          targetAct.itemName = val;
        }
      }
    });
  });
}
window.removeCcActionCard = removeCcActionCard;

function updateServerTagsDropdown() {
  const tagSelect = document.getElementById('cc-cond-tag-select');
  const tagValInput = document.getElementById('cc-cond-tag-val');
  if (!tagSelect) return;

  const fetchEndpoint = (url) => fetch(url).then(r => r.ok ? r.json() : null).catch(() => null);

  Promise.all([
    fetchEndpoint('/api/server-tags'),
    fetchEndpoint('/api/bot/server-tags'),
    fetchEndpoint('/api/guilds')
  ]).then(([res1, res2, guildsData]) => {
    let tagsList = [];
    if (res1 && res1.success && Array.isArray(res1.tags) && res1.tags.length > 0) {
      tagsList = res1.tags;
    } else if (res2 && res2.success && Array.isArray(res2.tags) && res2.tags.length > 0) {
      tagsList = res2.tags;
    } else if (Array.isArray(guildsData) && guildsData.length > 0) {
      tagsList = guildsData.map(g => ({ guildId: g.id, guildName: g.name, tag: g.name }));
    }

    const curVal = tagSelect.value || (tagValInput ? tagValInput.value : '');

    if (tagsList.length > 0) {
      tagSelect.innerHTML = '<option value="">-- Choisir le Tag d\'un Serveur --</option>' +
        tagsList.map(t => {
          const displayTag = t.tag || t.guildName;
          const isSelected = (displayTag === curVal || t.tag === curVal) ? 'selected' : '';
          return `<option value="${displayTag}" ${isSelected}>🏷️ [${displayTag}] — ${t.guildName}</option>`;
        }).join('');
      if (curVal) tagSelect.value = curVal;
    } else {
      tagSelect.innerHTML = '<option value="">-- Aucun serveur disponible --</option>';
    }
  }).catch(console.error);
}
window.updateServerTagsDropdown = updateServerTagsDropdown;

document.addEventListener('DOMContentLoaded', () => {
  initCcActionsBuilder();
  updateServerTagsDropdown();
});

function loadCustomCommands(guildId) {
  if (!guildId) return;

  Promise.all([
    fetch(`/api/roles?guildId=${guildId}`).then(r => r.json()).catch(() => []),
    fetch(`/api/shop-items/${guildId}`).then(r => r.json()).catch(() => ({ items: [] })),
    fetch(`/api/bot/custom-commands/${guildId}`).then(r => r.json()).catch(() => ({}))
  ]).then(([rolesData, shopData, cmdData]) => {
    currentGuildRolesList = Array.isArray(rolesData) ? rolesData : [];
    currentGuildShopItemsList = (shopData && Array.isArray(shopData.items)) ? shopData.items : [];

    const tagRoleSelect = document.getElementById('cc-cond-tag-role-select');
    if (tagRoleSelect) {
      const pendingVal = tagRoleSelect.getAttribute('data-pending-val') || tagRoleSelect.value;
      tagRoleSelect.innerHTML = `<option value="">-- Aucun rôle supplémentaire --</option>` +
        currentGuildRolesList.map(r => `<option value="${r.id}">${r.name}</option>`).join('');
      if (pendingVal) tagRoleSelect.value = pendingVal;
    }

    const settings = cmdData.settings || {};
    const commands = cmdData.commands || [];
    currentGuildCommandsList = commands;

    const prefixInput = document.getElementById('cc-prefix-input');
    if (prefixInput) prefixInput.value = settings.prefix || '/';

    const deleteInput = document.getElementById('cc-delete-trigger-input');
    if (deleteInput) deleteInput.checked = (settings.delete_trigger == 1 || settings.delete_trigger === true);

    updateServerTagsDropdown();

    renderCustomCommands(commands, guildId);
    renderCcActionsList();
  }).catch(console.error);
}

function renderCustomCommands(commands, guildId) {
  const tbody = document.getElementById('cc-table-tbody');
  if (!tbody) return;

  if (!commands || !commands.length) {
    tbody.innerHTML = `<tr><td colspan="4" style="text-align:center; color:#b9bbbe; padding:20px;">Aucune commande personnalisée créée.</td></tr>`;
    return;
  }

  const prefix = document.getElementById('cc-prefix-input')?.value || '/';

  tbody.innerHTML = commands.map(cmd => {
    let actions = [];
    try { actions = JSON.parse(cmd.actions_json || '[]'); } catch(e) {}
    const textAction = actions.find(a => a.type === 'text' || a.type === 'reply');
    const preview = textAction ? (textAction.text || textAction.content || '').substring(0, 60) + ((textAction.text || textAction.content || '').length > 60 ? '…' : '') : `[${actions.length} action(s)]`;
    return `<tr>
      <td><strong style="color:#5865F2;">${prefix}${cmd.command_name}</strong></td>
      <td style="color:#b9bbbe; font-size:0.85rem;">${cmd.description || '—'}</td>
      <td style="color:#dcddde; font-size:0.85rem;">${preview}</td>
      <td style="text-align:center;">
        <button type="button" class="btn btn-primary" style="padding:5px 10px; font-size:0.78rem; margin-right:5px; background:#e17055; border:none;" onclick="editCustomCommand('${guildId}','${cmd.command_name}')" title="Modifier">
          <i class="fa-solid fa-pen-to-square"></i>
        </button>
        <button type="button" class="btn btn-danger" style="padding:5px 10px; font-size:0.78rem;" onclick="deleteCustomCommand('${guildId}','${cmd.command_name}')" title="Supprimer">
          <i class="fa-solid fa-trash"></i>
        </button>
      </td>
    </tr>`;
  }).join('');
}

function editCustomCommand(guildId, commandName) {
  const cmd = currentGuildCommandsList.find(c => c.command_name.toLowerCase() === commandName.toLowerCase());
  if (!cmd) return showToast('❌ Commande introuvable.', true);

  const nameInput = document.getElementById('cc-name-input');
  if (nameInput) nameInput.value = cmd.command_name;

  const descInput = document.getElementById('cc-desc-input');
  if (descInput) descInput.value = cmd.description || '';

  // Conditions
  let conditions = [];
  try { conditions = JSON.parse(cmd.conditions_json || '[]'); } catch(e) {}

  const tagCheck = document.getElementById('cc-cond-tag-check');
  const tagVal = document.getElementById('cc-cond-tag-val');
  const tagRoleSelect = document.getElementById('cc-cond-tag-role-select');
  const boosterCheck = document.getElementById('cc-cond-booster-check');
  const refusalMsg = document.getElementById('cc-cond-refusal-msg');

  const tagSelect = document.getElementById('cc-cond-tag-select');
  if (tagCheck) tagCheck.checked = false;
  if (tagVal) tagVal.value = '';
  if (tagSelect) tagSelect.value = '';
  if (tagRoleSelect) {
    tagRoleSelect.value = '';
    tagRoleSelect.removeAttribute('data-pending-val');
  }
  if (boosterCheck) boosterCheck.checked = false;
  if (refusalMsg) refusalMsg.value = '';

  for (const cond of conditions) {
    if (cond.type === 'has_server_tag') {
      if (tagCheck) tagCheck.checked = true;
      if (tagVal) tagVal.value = cond.tag || '';
      if (tagSelect && cond.tag) tagSelect.value = cond.tag;
      if (tagRoleSelect && cond.autoRoleId) {
        tagRoleSelect.value = cond.autoRoleId;
        tagRoleSelect.setAttribute('data-pending-val', cond.autoRoleId);
      }
    } else if (cond.type === 'is_booster') {
      if (boosterCheck) boosterCheck.checked = true;
    }
    if (cond.refusalMessage && refusalMsg) refusalMsg.value = cond.refusalMessage;
  }

  // Actions
  let actions = [];
  try { actions = JSON.parse(cmd.actions_json || '[]'); } catch(e) {}

  const replyTextAction = actions.find(a => a.type === 'reply' || a.type === 'text');
  const textReplyInput = document.getElementById('cc-text-reply');
  if (textReplyInput) {
    textReplyInput.value = replyTextAction ? (replyTextAction.text || replyTextAction.content || '') : '';
  }

  ccCurrentActions = actions.map((a, i) => ({
    id: 'act_' + Date.now() + '_' + i + '_' + Math.random().toString(36).substr(2, 4),
    ...a
  }));

  renderCcActionsList();

  const form = document.getElementById('form-add-custom-command');
  if (form) {
    form.scrollIntoView({ behavior: 'smooth' });
  }

  const prefix = document.getElementById('cc-prefix-input')?.value || '/';
  showToast(`🖊️ Commande ${prefix}${cmd.command_name} chargée pour modification !`);
}
window.editCustomCommand = editCustomCommand;

function deleteCustomCommand(guildId, commandName) {
  const prefix = document.getElementById('cc-prefix-input')?.value || '/';
  if (!confirm(`Supprimer la commande ${prefix}${commandName} ?`)) return;
  fetch(`/api/bot/custom-commands/${guildId}/${encodeURIComponent(commandName)}`, { method: 'DELETE' })
    .then(r => r.json())
    .then(() => { showToast('✅ Commande supprimée.'); loadCustomCommands(guildId); })
    .catch(() => showToast('❌ Erreur lors de la suppression.', true));
}
window.deleteCustomCommand = deleteCustomCommand;
window.loadCustomCommands = loadCustomCommands;

// Event Delegation pour la sauvegarde des paramètres de commande
document.addEventListener('click', async (e) => {
  const btnSettings = e.target.closest('#cc-save-settings-btn');
  if (btnSettings) {
    e.preventDefault();
    const guildId = document.getElementById('guild-select')?.value || (typeof guildSelect !== 'undefined' ? guildSelect?.value : null);
    if (!guildId) return showToast('❌ Sélectionnez un serveur.', true);

    const prefix = document.getElementById('cc-prefix-input')?.value || '/';
    const delete_trigger = document.getElementById('cc-delete-trigger-input')?.checked ? 1 : 0;

    try {
      const res = await fetch(`/api/bot/custom-commands/settings/${guildId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prefix, delete_trigger })
      });
      const data = await res.json();
      if (res.ok && data.success) {
        showToast('✅ Paramètres de commandes enregistrés !');
      } else {
        showToast(`❌ ${data.error || 'Erreur'}`, true);
      }
    } catch(err) {
      showToast(`❌ Erreur réseau : ${err.message}`, true);
    }
  }
});

// Event Delegation pour la création de commande personnalisée
document.addEventListener('submit', async (e) => {
  if (e.target && e.target.id === 'form-add-custom-command') {
    e.preventDefault();
    const guildId = document.getElementById('guild-select')?.value || (typeof guildSelect !== 'undefined' ? guildSelect?.value : null);
    if (!guildId) return showToast('❌ Sélectionnez un serveur.', true);

    const commandName = document.getElementById('cc-name-input')?.value?.trim().replace(/^\//, '');
    const description = document.getElementById('cc-desc-input')?.value?.trim();

    if (!commandName) return showToast('❌ Nom de commande requis.', true);

    // Collect conditions
    const conditions = [];
    const refusalMsg = document.getElementById('cc-cond-refusal-msg')?.value?.trim();
    const isTagChecked = document.getElementById('cc-cond-tag-check')?.checked;
    const tagVal = document.getElementById('cc-cond-tag-val')?.value?.trim();
    const tagRoleId = document.getElementById('cc-cond-tag-role-select')?.value;
    if (isTagChecked || tagVal || tagRoleId) {
      conditions.push({ type: 'has_server_tag', tag: tagVal || '', autoRoleId: tagRoleId || null, refusalMessage: refusalMsg });
    }
    if (document.getElementById('cc-cond-booster-check')?.checked) {
      conditions.push({ type: 'is_booster', refusalMessage: refusalMsg });
    }

    // Collect actions
    const finalActions = ccCurrentActions.map(a => {
      const clean = { ...a };
      delete clean.id;
      return clean;
    });

    const textReply = document.getElementById('cc-text-reply')?.value?.trim();
    if (textReply && !finalActions.some(a => a.type === 'reply' || a.type === 'text')) {
      finalActions.unshift({ type: 'reply', text: textReply });
    }

    if (!finalActions.length) {
      return showToast('❌ Veuillez saisir un message de réponse ou ajouter au moins une action.', true);
    }

    try {
      const res = await fetch(`/api/bot/custom-commands/${guildId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          command_name: commandName,
          description,
          actions_json: JSON.stringify(finalActions),
          conditions_json: JSON.stringify(conditions)
        })
      });
      const data = await res.json();
      if (res.ok && data.success) {
        showToast('✅ Commande enregistrée avec succès !');
        e.target.reset();
        ccCurrentActions = [];
        loadCustomCommands(guildId);
      } else {
        showToast(`❌ ${data.error || 'Erreur création commande'}`, true);
      }
    } catch(err) {
      showToast(`❌ Erreur réseau : ${err.message}`, true);
    }
  }
});

// ============================================================
// 💬 RÉACTIONS DE MOTS (DASHBOARD 2)
// ============================================================
function addEmojiToWrInput(emojiTag) {
  const input = document.getElementById('wr-emojis-input');
  if (!input) return;
  const current = input.value.trim();
  if (current) {
    input.value = current + ' ' + emojiTag;
  } else {
    input.value = emojiTag;
  }
  if (typeof showToast === 'function') showToast(`✨ Émoji ajouté !`);
}
window.addEmojiToWrInput = addEmojiToWrInput;

function loadWordReactions(guildId) {
  if (!guildId) return;

  fetch(`/api/emojis?guildId=${guildId}`)
    .then(r => r.json())
    .then(emojis => {
      const picker = document.getElementById('wr-server-emojis-picker');
      if (picker) {
        if (Array.isArray(emojis) && emojis.length > 0) {
          picker.innerHTML = emojis.map(e => `
            <button type="button" class="btn" onclick="addEmojiToWrInput('${e.identifier}')" title="${e.name}" style="background: rgba(255,255,255,0.06); border: 1px solid rgba(255,255,255,0.12); padding: 4px 8px; border-radius: 6px; display: inline-flex; align-items: center; gap: 6px; cursor: pointer; color: #fff; font-size: 0.8rem; transition: background 0.2s;">
              <img src="${e.url}" alt="${e.name}" style="width: 22px; height: 22px; object-fit: contain;">
              <span>:${e.name}:</span>
            </button>
          `).join('');
        } else {
          picker.innerHTML = `<span style="font-size: 0.8rem; color: #72767d;">Aucun émoji personnalisé trouvé sur ce serveur. Vous pouvez saisir des émojis standards ci-dessus (ex: 👋, ❤️, 🔥).</span>`;
        }
      }
    })
    .catch(() => {
      const picker = document.getElementById('wr-server-emojis-picker');
      if (picker) picker.innerHTML = `<span style="font-size: 0.8rem; color: #72767d;">Saisissez vos émojis manuellement.</span>`;
    });

  fetch(`/api/bot/word-reactions/${guildId}`)
    .then(r => r.json())
    .then(data => {
      const settings = data.settings || {};
      const reactions = data.reactions || [];

      const globalToggle = document.getElementById('wr-global-toggle');
      if (globalToggle) globalToggle.checked = settings.is_enabled !== false;

      renderWordReactions(reactions, guildId);
    })
    .catch(console.error);
}

function renderWordReactions(reactions, guildId) {
  const container = document.getElementById('wr-container-list');
  if (!container) return;

  if (!reactions || !reactions.length) {
    container.innerHTML = `<p style="color:#b9bbbe; text-align:center; padding:20px;">Aucune réaction de mot configurée.</p>`;
    return;
  }

  container.innerHTML = reactions.map(r => {
    let emojis = [];
    try { emojis = JSON.parse(r.emojis_json || '[]'); } catch(e) {}
    const emojiStr = Array.isArray(emojis) ? emojis.join(' ') : (r.emojis_json || '');
    return `<div style="display:flex; align-items:center; justify-content:space-between; padding:12px 16px; background:rgba(47,49,54,0.6); border-radius:8px; border:1px solid rgba(255,255,255,0.08); margin-bottom:10px; flex-wrap:wrap; gap:10px;">
      <div>
        <strong style="color:#dcddde;">🔤 ${r.trigger_word}</strong>
        <span style="color:#b9bbbe; font-size:0.85rem; margin-left:12px;">→ ${emojiStr || '(aucun)'}</span>
      </div>
      <button type="button" class="btn btn-danger" style="padding:5px 10px; font-size:0.78rem;" onclick="deleteWordReaction('${guildId}','${r.id}')">
        <i class="fa-solid fa-trash"></i> Supprimer
      </button>
    </div>`;
  }).join('');
}

function deleteWordReaction(guildId, id) {
  if (!confirm('Supprimer cette réaction ?')) return;
  fetch(`/api/bot/word-reactions/${guildId}/${id}`, { method: 'DELETE' })
    .then(r => r.json())
    .then(() => { showToast('✅ Réaction supprimée.'); loadWordReactions(guildId); })
    .catch(() => showToast('❌ Erreur lors de la suppression.', true));
}
window.deleteWordReaction = deleteWordReaction;
window.loadWordReactions = loadWordReactions;

(function initWordReactionsListeners() {
  const form = document.getElementById('form-add-word-reaction');
  if (form) {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      e.stopPropagation();
      const guildId = document.getElementById('guild-select')?.value || (typeof guildSelect !== 'undefined' ? guildSelect?.value : null);
      if (!guildId) return showToast('❌ Sélectionnez un serveur.', true);

      const triggerWord = document.getElementById('wr-trigger-input')?.value?.trim();
      const emojisRaw = document.getElementById('wr-emojis-input')?.value?.trim();

      if (!triggerWord || !emojisRaw) return showToast('❌ Mot et émojis requis.', true);

      const emojis = emojisRaw.split(/[\s,]+/).filter(Boolean);

      try {
        const res = await fetch(`/api/bot/word-reactions/${guildId}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ trigger_word: triggerWord, emojis_json: JSON.stringify(emojis) })
        });
        const data = await res.json();
        if (res.ok && data.success) {
          showToast('✅ Réaction de mot ajoutée !');
          form.reset();
          loadWordReactions(guildId);
        } else {
          showToast(`❌ ${data.error || 'Erreur création réaction'}`, true);
        }
      } catch(err) {
        showToast(`❌ Erreur réseau : ${err.message}`, true);
      }
    });
  }
})();

// ============================================================
// 🖼️ LOGO BOT SERVEUR & IDENTITÉ (DASHBOARD 2)
// ============================================================
function loadServerBotProfile(guildId) {
  if (!guildId) return;
  fetch(`/api/bot/server-bot-profile/${guildId}`)
    .then(r => r.json())
    .then(profile => {
      const logoInput = document.getElementById('sbp-logo-url');
      const nameInput = document.getElementById('sbp-name-input');
      const previewImg = document.getElementById('sbp-preview-img');

      if (logoInput) logoInput.value = profile.custom_logo_url || '';
      if (nameInput) nameInput.value = profile.custom_name || '';

      if (profile.custom_logo_url) {
        if (previewImg) {
          previewImg.src = profile.custom_logo_url;
          previewImg.onerror = () => { previewImg.src = 'https://cdn.discordapp.com/embed/avatars/0.png'; };
        }
      } else {
        fetch('/api/bot/info')
          .then(res => res.json())
          .then(info => {
            if (previewImg && info.avatarURL) previewImg.src = info.avatarURL;
          })
          .catch(() => {
            if (previewImg) previewImg.src = 'https://cdn.discordapp.com/embed/avatars/0.png';
          });
      }

      if (typeof fetchBotInfo === 'function') {
        fetchBotInfo(profile.custom_logo_url || null);
      }
    })
    .catch(console.error);
}
window.loadServerBotProfile = loadServerBotProfile;

// Event Delegation pour le profil du bot serveur (clic téléversement, réinitialisation, changement fichier, saisie URL, soumission formulaire)
document.addEventListener('click', async (e) => {
  const btnUpload = e.target.closest('#btn-upload-sbp-logo');
  if (btnUpload) {
    e.preventDefault();
    const fileInput = document.getElementById('sbp-file-input');
    if (fileInput) fileInput.click();
    return;
  }

  const btnReset = e.target.closest('#btn-reset-sbp-logo');
  if (btnReset) {
    e.preventDefault();
    const guildId = document.getElementById('guild-select')?.value || (typeof guildSelect !== 'undefined' ? guildSelect?.value : null);
    if (!guildId) return showToast('❌ Sélectionnez un serveur.', true);

    if (!confirm('Réinitialiser le logo et nom personnalisés pour ce serveur ? L\'avatar par défaut du Portail Développeur Discord sera restauré.')) return;

    try {
      if (typeof showToast === 'function') showToast('⏳ Réinitialisation de l\'avatar...');
      const res = await fetch(`/api/bot/server-bot-profile/${guildId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ custom_logo_url: null, custom_name: null })
      });
      const data = await res.json();
      if (res.ok && data.success) {
        const logoInput = document.getElementById('sbp-logo-url');
        const nameInput = document.getElementById('sbp-name-input');
        const previewImg = document.getElementById('sbp-preview-img');

        if (logoInput) logoInput.value = '';
        if (nameInput) nameInput.value = '';
        
        fetch('/api/bot/info')
          .then(res => res.json())
          .then(info => {
            if (previewImg && info.avatarURL) previewImg.src = info.avatarURL;
          })
          .catch(() => {
            if (previewImg) previewImg.src = 'https://cdn.discordapp.com/embed/avatars/0.png';
          });

        if (typeof showToast === 'function') showToast('✅ Logo et nom personnalisés retirés ! Avatar par défaut restauré.');
        if (typeof fetchBotInfo === 'function') fetchBotInfo(null);
      } else {
        if (typeof showToast === 'function') showToast(`❌ ${data.error || 'Erreur lors de la réinitialisation'}`, true);
      }
    } catch (err) {
      console.error('Erreur réinitialisation logo serveur:', err);
      if (typeof showToast === 'function') showToast('❌ Erreur de connexion lors de la réinitialisation.', true);
    }
    return;
  }

  const btnGlobal = e.target.closest('#btn-set-global-logo');
  if (btnGlobal) {
    e.preventDefault();
    if (!window.currentUser || !window.currentUser.isBotOwner) return showToast('Action réservée au propriétaire du bot.', true);
    const logoInput = document.getElementById('global-logo-url');
    const avatar_url = logoInput ? logoInput.value.trim() : '';
    if (!avatar_url) return showToast('❌ Saisissez une URL d\'image ou téléversez une image d\'abord.', true);

    if (!confirm('Appliquer cette image comme Logo Global du Bot sur l\'ensemble de Discord (tous les serveurs) ?')) return;

    try {
      showToast('⏳ Application du Logo Global sur Discord...');
      const res = await fetch('/api/bot/global-avatar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ avatar_url })
      });
      const data = await res.json();
      if (res.ok && data.success) {
        showToast('🌐 Logo Global du Bot mis à jour avec succès sur tous les serveurs Discord !');
        const previewImg = document.getElementById('global-logo-preview');
        if (previewImg) previewImg.src = data.avatarURL || avatar_url;
      } else {
        showToast(`❌ ${data.error || 'Erreur lors de la mise à jour globale'}`, true);
      }
    } catch (err) {
      console.error('Erreur global logo:', err);
      showToast('❌ Erreur de connexion lors de la mise à jour globale.', true);
    }
  }
});

document.addEventListener('change', async (e) => {
  if (e.target && (e.target.id === 'sbp-file-input' || e.target.id === 'global-logo-file-input' || e.target.classList.contains('file-upload-input') || e.target.getAttribute('data-target'))) {
    const file = e.target.files[0];
    if (!file) return;

    const targetId = e.target.getAttribute('data-target');
    const targetInput = targetId ? document.getElementById(targetId) : null;

    const formData = new FormData();
    formData.append('file', file);

    const isGlobalLogo = e.target.id === 'global-logo-file-input';
    const logoInput = document.getElementById(isGlobalLogo ? 'global-logo-url' : 'sbp-logo-url');
    const previewImg = document.getElementById(isGlobalLogo ? 'global-logo-preview' : 'sbp-preview-img');

    try {
      if (typeof showToast === 'function') showToast('⏳ Téléversement de l\'image en cours...');
      const res = await fetch('/api/upload', {
        method: 'POST',
        body: formData
      });
      const data = await res.json();
      if (res.ok && (data.url || data.path)) {
        const uploadedUrl = data.url || data.path;
        if (e.target.id === 'sbp-file-input' || isGlobalLogo) {
          if (logoInput) logoInput.value = uploadedUrl;
          if (previewImg) previewImg.src = uploadedUrl;
        }
        if (targetInput) {
          targetInput.value = uploadedUrl;
          targetInput.dispatchEvent(new Event('input', { bubbles: true }));
          targetInput.dispatchEvent(new Event('change', { bubbles: true }));
        }
        if (typeof updateAutorolePreview === 'function') updateAutorolePreview();
        if (typeof updatePreview === 'function') updatePreview();
        if (typeof showToast === 'function') showToast('✅ Image téléversée avec succès !');
      } else {
        if (typeof showToast === 'function') showToast(`❌ Erreur téléversement : ${data.error || 'Erreur inconnue'}`, true);
      }
    } catch (err) {
      if (typeof showToast === 'function') showToast(`❌ Erreur réseau : ${err.message}`, true);
    }
  }
});

document.addEventListener('input', (e) => {
  if (e.target && (e.target.id === 'sbp-logo-url' || e.target.id === 'global-logo-url')) {
    const url = e.target.value.trim();
    const previewImg = document.getElementById(e.target.id === 'global-logo-url' ? 'global-logo-preview' : 'sbp-preview-img');
    if (previewImg) {
      if (url) {
        previewImg.src = url;
        previewImg.onerror = () => { previewImg.src = 'https://cdn.discordapp.com/embed/avatars/0.png'; };
      } else {
        previewImg.src = 'https://cdn.discordapp.com/embed/avatars/0.png';
      }
    }
  }
});

document.addEventListener('submit', async (e) => {
  if (e.target && e.target.id === 'form-server-bot-profile') {
    e.preventDefault();
    e.stopPropagation();

    const guildId = document.getElementById('guild-select')?.value || (typeof guildSelect !== 'undefined' ? guildSelect?.value : null);
    if (!guildId) return showToast('❌ Sélectionnez un serveur.', true);

    const custom_logo_url = document.getElementById('sbp-logo-url')?.value?.trim() || null;
    const custom_name = document.getElementById('sbp-name-input')?.value?.trim() || null;

    try {
      if (typeof showToast === 'function') showToast('⏳ Enregistrement du logo et du nom...');
      const res = await fetch(`/api/bot/server-bot-profile/${guildId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ custom_logo_url, custom_name })
      });
      const data = await res.json();
      if (res.ok && data.success) {
        if (typeof showToast === 'function') showToast('✅ Logo et nom du bot enregistrés avec succès !');
        if (typeof fetchBotInfo === 'function') fetchBotInfo(custom_logo_url);
      } else {
        if (typeof showToast === 'function') showToast(`❌ ${data.error || 'Erreur lors de l\'enregistrement'}`, true);
      }
    } catch (err) {
      console.error('Erreur enregistrement logo serveur:', err);
      if (typeof showToast === 'function') showToast('❌ Erreur de connexion lors de l\'enregistrement.', true);
    }
  }
});

const casinoGamesMeta = [
  { id: 'blackjack', name: '🃏 Blackjack (21)', desc: 'Jeu de cartes interactif contre le croupier' },
  { id: 'slots', name: '🎰 Machine à Sous', desc: 'Rouleaux animés et combinaisons de symboles' },
  { id: '421', name: '🎲 4-2-1 (Dés)', desc: 'Lancer de 3 dés et combinaisons mythiques' },
  { id: 'roulette', name: '🎡 Roulette', desc: 'Pari sur Rouge/Noir, Pair/Impair ou Numéro (0-36)' },
  { id: 'poker', name: '🎴 Vidéo Poker', desc: 'Tirage de 5 cartes et combinaisons de poker' },
  { id: 'coinflip', name: '🪙 Pile ou Face', desc: 'Pari rapide 50/50 Quitte ou Double' },
  { id: 'coq', name: '🐓 Combat de Coqs', desc: 'Duel d\'arène (nécessite Coq de Combat)' }
];

async function loadCasinoConfig() {
  const container = document.getElementById('casino-games-container');
  if (!container) return;
  const currentGuildId = document.getElementById('guild-select')?.value || (typeof selectedGuildId !== 'undefined' ? selectedGuildId : '');
  if (!currentGuildId) return;

  try {
    const res = await fetch(`/api/config/casino?guildId=${currentGuildId}`);
    if (!res.ok) return;
    const configs = await res.json();

    container.innerHTML = '';

    casinoGamesMeta.forEach(game => {
      const cfg = configs.find(c => c.game_name === game.id) || {
        win_rate: 45, min_bet: 10, max_bet: 5000, payout_multiplier: 2.0, is_enabled: 1
      };

      const card = document.createElement('div');
      card.className = 'card glass';
      card.style.cssText = 'padding: 18px; border-radius: 10px; border: 1px solid rgba(255,255,255,0.08); margin-bottom: 15px;';
      card.innerHTML = `
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 14px;">
          <div>
            <h3 style="margin: 0; color: #fff; font-size: 1.05rem; font-weight: 700;">${game.name}</h3>
            <span style="color: #949ba4; font-size: 0.82rem;">${game.desc}</span>
          </div>
          <label class="switch-label" style="display: flex; align-items: center; gap: 8px;">
            <span style="font-size: 0.82rem; color: #fff;">Activer</span>
            <input type="checkbox" id="casino-enable-${game.id}" ${cfg.is_enabled ? 'checked' : ''}>
            <span class="slider"></span>
          </label>
        </div>

        <div class="form-row" style="display: flex; gap: 15px; flex-wrap: wrap;">
          <div class="form-group" style="flex: 1; min-width: 130px;">
            <label style="font-size: 0.8rem; font-weight: 600; color: #b9bbbe;">Taux de Victoire (%) :</label>
            <input type="number" id="casino-winrate-${game.id}" value="${cfg.win_rate}" min="1" max="100" class="custom-input">
          </div>
          <div class="form-group" style="flex: 1; min-width: 130px;">
            <label style="font-size: 0.8rem; font-weight: 600; color: #b9bbbe;">Mise Minimale :</label>
            <input type="number" id="casino-minbet-${game.id}" value="${cfg.min_bet}" min="1" class="custom-input">
          </div>
          <div class="form-group" style="flex: 1; min-width: 130px;">
            <label style="font-size: 0.8rem; font-weight: 600; color: #b9bbbe;">Mise Maximale :</label>
            <input type="number" id="casino-maxbet-${game.id}" value="${cfg.max_bet}" min="1" class="custom-input">
          </div>
          <div class="form-group" style="flex: 1; min-width: 130px;">
            <label style="font-size: 0.8rem; font-weight: 600; color: #b9bbbe;">Multiplicateur (x) :</label>
            <input type="number" id="casino-mult-${game.id}" value="${cfg.payout_multiplier}" min="1" step="0.1" class="custom-input">
          </div>
        </div>

        <div style="display: flex; justify-content: flex-end; margin-top: 10px;">
          <button type="button" class="btn btn-save btn-save-casino-game" data-game="${game.id}" style="background: #2ecc71; color: #fff; padding: 6px 16px; font-size: 0.85rem; font-weight: 700; border-radius: 6px; border: none; cursor: pointer;">
            💾 Sauvegarder ${game.name.split(' ')[0]}
          </button>
        </div>
      `;

      card.querySelector('.btn-save-casino-game').addEventListener('click', () => saveCasinoGameConfig(game.id));
      container.appendChild(card);
    });
  } catch (err) {
    console.error('Erreur loadCasinoConfig:', err);
  }
}

async function saveCasinoGameConfig(gameId) {
  const currentGuildId = document.getElementById('guild-select')?.value || (typeof selectedGuildId !== 'undefined' ? selectedGuildId : '');
  if (!currentGuildId) return showToast('❌ Sélectionnez un serveur.', true);

  const isEnabled = document.getElementById(`casino-enable-${gameId}`)?.checked ? 1 : 0;
  const winRate = document.getElementById(`casino-winrate-${gameId}`)?.value;
  const minBet = document.getElementById(`casino-minbet-${gameId}`)?.value;
  const maxBet = document.getElementById(`casino-maxbet-${gameId}`)?.value;
  const mult = document.getElementById(`casino-mult-${gameId}`)?.value;

  try {
    const res = await fetch(`/api/config/casino?guildId=${currentGuildId}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        game_name: gameId,
        win_rate: winRate,
        min_bet: minBet,
        max_bet: maxBet,
        payout_multiplier: mult,
        is_enabled: isEnabled
      })
    });
    const data = await res.json();
    if (data.success) {
      showToast('✅ Configuration sauvegardée avec succès !');
    } else {
      showToast(`❌ ${data.error || 'Erreur lors de la sauvegarde'}`, true);
    }
  } catch (e) {
    showToast('❌ Erreur de connexion.', true);
  }
}

const allGuildModulesConfig = [
  {
    category: '⚙️ Gestion & Bot',
    color: '#5865F2',
    modules: [
      { key: 'welcome', name: 'Arrivées & Départs', icon: 'fa-door-open', desc: 'Messages d\'accueil et de départ personnalisés avec embeds.' },
      { key: 'boost', name: 'Remerciements Boost Nitro', icon: 'fa-rocket', desc: 'Annonces automatiques et bonus VIP pour les boosts de serveur.' },
      { key: 'announcements', name: 'Annonces & Guides', icon: 'fa-bullhorn', desc: 'Publication guidée d\'annonces et règles du serveur.' },
      { key: 'custom_commands', name: 'Commandes Personnalisées', icon: 'fa-terminal', desc: 'Commandes slash sur-mesure avec répondeur automatique.' },
      { key: 'word_reactions', name: 'Réactions aux Mots', icon: 'fa-icons', desc: 'Ajout de réactions ou réponses sur détection de mot-clé.' },
      { key: 'autoroles', name: 'Auto-Rôles à l\'Arrivée', icon: 'fa-user-plus', desc: 'Attribution automatique de rôles aux nouveaux membres.' },
      { key: 'reactionroles', name: 'Rôles Réaction', icon: 'fa-rectangle-list', desc: 'Sélecteurs de rôles par boutons ou menus déroulants.' },
      { key: 'autothread', name: 'Auto-Thread', icon: 'fa-hashtag', desc: 'Création automatique de fil sous chaque message.' },
      { key: 'logs', name: 'Logs d\'Activité', icon: 'fa-list-check', desc: 'Historique des actions de modération et événements.' },
      { key: 'assistant_ai', name: 'Assistant IA Admin', icon: 'fa-robot', desc: 'Assistance IA pour la gestion des rôles et règles.' }
    ]
  },
  {
    category: '🛡️ Sécurité & Modération',
    color: '#e74c3c',
    modules: [
      { key: 'quarantine', name: 'Quarantaine Anti-Raid', icon: 'fa-shield-halved', desc: 'Isolement temporaire et retrait de rôles des membres suspects.' },
      { key: 'automod', name: 'Auto-Modération', icon: 'fa-user-shield', desc: 'Détection automatique de spam, majuscules et liens.' },
      { key: 'forums', name: 'Forums Illimités', icon: 'fa-comments', desc: 'Réouverture automatique des forums archivés.' },
      { key: 'tribunal', name: 'Jeu du Tribunal', icon: 'fa-gavel', desc: 'Procès interactifs et jugements par la communauté.' }
    ]
  },
  {
    category: '🎮 Divertissement & Jeux',
    color: '#2ecc71',
    modules: [
      { key: 'confessions', name: 'Confessions Anonymes', icon: 'fa-mask', desc: 'Soumission et modération de confessions anonymes.' },
      { key: 'counting', name: 'Salons de Comptage', icon: 'fa-calculator', desc: 'Jeu de comptage collaboratif.' },
      { key: 'game_word', name: 'Jeu Mot Caché', icon: 'fa-gamepad', desc: 'Devinette de mots avec indices et pièces à gagner.' },
      { key: 'action_verite', name: 'Action ou Vérité', icon: 'fa-dice', desc: 'Questions et défis personnalisés.' },
      { key: 'birthdays', name: 'Anniversaires', icon: 'fa-cake-candles', desc: 'Annonce et rôle du jour pour les anniversaires des membres.' },
      { key: 'bump', name: 'Rappels de Bump', icon: 'fa-bell', desc: 'Notifications de rappel pour bump le serveur.' },
      { key: 'gifs', name: 'GIFs & Actions RP', icon: 'fa-file-video', desc: 'Commandes d\'interactions et d\'actions animées RP.' },
      { key: 'casino', name: 'Casino & Combats de Coqs', icon: 'fa-dice-five', desc: 'Blackjack, Slots, 421, Roulette, Poker, Coinflip et Combat de Coqs.' }
    ]
  },
  {
    category: '📈 Économie & Progression',
    color: '#e67e22',
    modules: [
      { key: 'leveling', name: 'Niveaux & XP', icon: 'fa-arrow-trend-up', desc: 'XP textuel/vocal, cartes de rang et classement.' },
      { key: 'quests', name: 'Système de Quêtes', icon: 'fa-scroll', desc: 'Missions quotidiennes récompensées en pièces.' },
      { key: 'karma', name: 'Système de Karma', icon: 'fa-star', desc: 'Système de réputation des membres.' },
      { key: 'shop', name: 'Boutique & Suites Privées', icon: 'fa-shop', desc: 'Achat d\'objets, rôles temporaires et suites privées.' },
      { key: 'tickets', name: 'Support & Tickets', icon: 'fa-ticket', desc: 'Création de tickets avec formulaires.' },
      { key: 'star', name: 'Star de la Semaine', icon: 'fa-star', desc: 'Mise en valeur du membre vedette de la semaine.' }
    ]
  }
];

async function loadGuildModules() {
  const container = document.getElementById('guild-modules-container');
  if (!container) return;
  const currentGuildId = document.getElementById('guild-select')?.value || (typeof selectedGuildId !== 'undefined' ? selectedGuildId : '');
  if (!currentGuildId) return;

  try {
    const res = await fetch(`/api/config/modules?guildId=${currentGuildId}`);
    if (!res.ok) return;
    const modulesStatus = await res.json();

    container.innerHTML = '';

    allGuildModulesConfig.forEach(cat => {
      const catSection = document.createElement('div');
      catSection.className = 'card glass';
      catSection.style.cssText = 'padding: 20px; border-radius: 12px; border: 1px solid rgba(255,255,255,0.08);';

      const catHeader = document.createElement('h3');
      catHeader.style.cssText = `margin: 0 0 15px 0; color: ${cat.color}; font-size: 1.1rem; border-bottom: 1px solid rgba(255,255,255,0.06); padding-bottom: 8px; font-weight: 700;`;
      catHeader.innerHTML = cat.category;
      catSection.appendChild(catHeader);

      const grid = document.createElement('div');
      grid.style.cssText = 'display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 15px;';

      cat.modules.forEach(mod => {
        const isEnabled = modulesStatus[mod.key] !== false;
        const modCard = document.createElement('div');
        modCard.style.cssText = `background: ${isEnabled ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.25)'}; border: 1px solid ${isEnabled ? 'rgba(255,255,255,0.08)' : 'rgba(231,76,60,0.2)'}; border-radius: 10px; padding: 15px; display: flex; flex-direction: column; justify-content: space-between; transition: all 0.2s ease;`;

        modCard.innerHTML = `
          <div>
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
              <div style="display: flex; align-items: center; gap: 10px;">
                <i class="fa-solid ${mod.icon}" style="font-size: 1.1rem; color: ${isEnabled ? cat.color : '#7f8c8d'};"></i>
                <h4 style="margin: 0; color: ${isEnabled ? '#fff' : '#8e9297'}; font-size: 0.95rem; font-weight: 700;">${mod.name}</h4>
              </div>
              <span class="nav-badge ${isEnabled ? 'badge-green' : 'badge-purple'}" style="background: ${isEnabled ? 'rgba(46,204,113,0.15)' : 'rgba(231,76,60,0.15)'}; color: ${isEnabled ? '#2ecc71' : '#e74c3c'}; font-size: 0.72rem; padding: 2px 8px; border-radius: 4px; border: 1px solid ${isEnabled ? 'rgba(46,204,113,0.3)' : 'rgba(231,76,60,0.3)'};">
                ${isEnabled ? 'ACTIF ✅' : 'INACTIF ❌'}
              </span>
            </div>
            <p style="color: #949ba4; font-size: 0.8rem; margin: 0 0 12px 0; line-height: 1.4;">${mod.desc}</p>
          </div>

          <div style="display: flex; justify-content: space-between; align-items: center; border-top: 1px solid rgba(255,255,255,0.04); padding-top: 10px;">
            <span style="font-size: 0.78rem; color: #b9bbbe; font-weight: 600;">Statut du module :</span>
            <label class="switch-label" style="display: flex; align-items: center; gap: 8px;">
              <input type="checkbox" id="module-toggle-${mod.key}" ${isEnabled ? 'checked' : ''}>
              <span class="slider"></span>
            </label>
          </div>
        `;

        grid.appendChild(modCard);
      });

      catSection.appendChild(grid);
      container.appendChild(catSection);
    });

    // Event listeners delegation for toggles
    container.querySelectorAll('input[id^="module-toggle-"]').forEach(toggle => {
      toggle.addEventListener('change', (e) => {
        const key = e.target.id.replace('module-toggle-', '');
        toggleGuildModule(key, e.target.checked);
      });
    });
  } catch (err) {
    console.error('Erreur loadGuildModules:', err);
  }
}

async function toggleGuildModule(moduleKey, isEnabled) {
  const currentGuildId = document.getElementById('guild-select')?.value || (typeof selectedGuildId !== 'undefined' ? selectedGuildId : '');
  if (!currentGuildId) return showToast('❌ Sélectionnez un serveur.', true);

  try {
    const res = await fetch(`/api/config/modules?guildId=${currentGuildId}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ module_key: moduleKey, is_enabled: isEnabled })
    });
    const data = await res.json();
    if (data.success) {
      showToast(isEnabled ? '✅ Module activé !' : '⚠️ Module désactivé !');
      loadGuildModules();
    } else {
      showToast(`❌ ${data.error || 'Erreur lors du changement'}`, true);
    }
  } catch (err) {
    showToast('❌ Erreur de connexion.', true);
  }
}

async function setAllGuildModules(actionAll) {
  const currentGuildId = document.getElementById('guild-select')?.value || (typeof selectedGuildId !== 'undefined' ? selectedGuildId : '');
  if (!currentGuildId) return showToast('❌ Sélectionnez un serveur.', true);

  try {
    const res = await fetch(`/api/config/modules?guildId=${currentGuildId}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ set_all: true, action_all: actionAll })
    });
    const data = await res.json();
    if (data.success) {
      showToast(data.message);
      loadGuildModules();
    } else {
      showToast(`❌ ${data.error || 'Erreur'}`, true);
    }
  } catch (err) {
    showToast('❌ Erreur de connexion.', true);
  }
}

document.addEventListener('DOMContentLoaded', () => {
  const btnEnableAll = document.getElementById('btn-enable-all-modules');
  const btnDisableAll = document.getElementById('btn-disable-all-modules');
  if (btnEnableAll) btnEnableAll.addEventListener('click', () => setAllGuildModules('enable'));
  if (btnDisableAll) btnDisableAll.addEventListener('click', () => setAllGuildModules('disable'));
});

window.handleImgUpload = async function(event, targetInputId) {
  const file = event.target.files && event.target.files[0];
  if (!file) return;

  const targetInput = document.getElementById(targetInputId);
  const formData = new FormData();
  formData.append('file', file);

  try {
    if (typeof showToast === 'function') showToast('⏳ Téléversement de l\'image en cours...');
    const res = await fetch('/api/upload', {
      method: 'POST',
      body: formData
    });
    const data = await res.json();
    if (res.ok && (data.url || data.path)) {
      let uploadedUrl = data.url || data.path;
      if (uploadedUrl.startsWith('/uploads/')) {
        uploadedUrl = window.location.origin + uploadedUrl;
      }
      if (targetInput) {
        targetInput.value = uploadedUrl;
        targetInput.dispatchEvent(new Event('input', { bubbles: true }));
        targetInput.dispatchEvent(new Event('change', { bubbles: true }));
      }
      if (typeof updateSondagePreview === 'function') updateSondagePreview();
      if (typeof showToast === 'function') showToast('✅ Image téléversée avec succès !');
    } else {
      if (typeof showToast === 'function') showToast(`❌ Erreur téléversement : ${data.error || 'Erreur inconnue'}`, true);
    }
  } catch (err) {
    if (typeof showToast === 'function') showToast(`❌ Erreur réseau : ${err.message}`, true);
  }
};

// ==========================================
// SYSTÈME DE DROPS D'ÉVÉNEMENTS (Halloween, Noël, Pâques, Custom...)
// ==========================================

async function loadEventDropConfig(guildId) {
  const currentGuildId = guildId || document.getElementById('guild-select')?.value || (typeof selectedGuildId !== 'undefined' ? selectedGuildId : '');
  if (!currentGuildId) return;

  try {
    const res = await fetch(`/api/event-drop/config?guildId=${currentGuildId}`);
    if (!res.ok) return;
    const cfg = await res.json();
    if (!cfg) return;

    if (typeof safeSetCheck === 'function') {
      safeSetCheck('event_drop_active', cfg.is_active === 1);
    } else {
      const el = document.getElementById('event_drop_active');
      if (el) el.checked = cfg.is_active === 1;
    }

    if (typeof safeSetVal === 'function') {
      safeSetVal('event_type_select', cfg.event_type || 'bonbon');
      safeSetVal('event_drop_mode', cfg.drop_mode || 'message');
      safeSetVal('event_drop_chance', cfg.drop_chance !== undefined ? cfg.drop_chance : 5);
      safeSetVal('event_min_qty', cfg.min_quantity !== undefined ? cfg.min_quantity : 1);
      safeSetVal('event_max_qty', cfg.max_quantity !== undefined ? cfg.max_quantity : 5);
      safeSetVal('event_drop_duration', cfg.drop_duration_seconds !== undefined ? cfg.drop_duration_seconds : 15);
      safeSetVal('event_custom_name', cfg.custom_name || 'Objet Spécial');
      safeSetVal('event_custom_emoji', cfg.custom_emoji || '✨');
    }

    const customFields = document.getElementById('custom_event_fields');
    if (customFields) {
      customFields.style.display = cfg.event_type === 'custom' ? 'block' : 'none';
    }

    const lblChance = document.getElementById('lbl_event_drop_chance');
    const inputChance = document.getElementById('event_drop_chance');
    if (lblChance) {
      lblChance.innerHTML = cfg.drop_mode === 'timer'
        ? '<i class="fa-solid fa-clock" style="color: #3498db;"></i> Intervalle minuteur (minutes, max 999) :'
        : '<i class="fa-solid fa-percent" style="color: #e67e22;"></i> Chance par message (%) :';
    }
    if (inputChance) {
      inputChance.max = cfg.drop_mode === 'timer' ? 999 : 100;
    }

    const allowedSelect = document.getElementById('event_allowed_channels');
    if (allowedSelect) {
      let allowedChannels = [];
      if (typeof cfg.allowed_channels === 'string') {
        try {
          allowedChannels = JSON.parse(cfg.allowed_channels);
        } catch (e) {
          allowedChannels = cfg.allowed_channels.split(',').map(s => s.trim()).filter(Boolean);
        }
      } else if (Array.isArray(cfg.allowed_channels)) {
        allowedChannels = cfg.allowed_channels;
      }

      Array.from(allowedSelect.options).forEach(opt => {
        opt.selected = allowedChannels.includes(opt.value) || allowedChannels.includes(String(opt.value));
      });
      if (allowedSelect.syncCustomSelect) allowedSelect.syncCustomSelect();
    }
  } catch (err) {
    console.error('Erreur chargement event drop config:', err);
  }
}

document.addEventListener('DOMContentLoaded', () => {
  const selType = document.getElementById('event_type_select');
  if (selType) {
    selType.addEventListener('change', () => {
      const customFields = document.getElementById('custom_event_fields');
      if (customFields) customFields.style.display = selType.value === 'custom' ? 'block' : 'none';
    });
  }

  const selMode = document.getElementById('event_drop_mode');
  if (selMode) {
    selMode.addEventListener('change', () => {
      const lblChance = document.getElementById('lbl_event_drop_chance');
      const inputChance = document.getElementById('event_drop_chance');
      if (lblChance) {
        lblChance.innerHTML = selMode.value === 'timer'
          ? '<i class="fa-solid fa-clock" style="color: #3498db;"></i> Intervalle minuteur (minutes, max 999) :'
          : '<i class="fa-solid fa-percent" style="color: #e67e22;"></i> Chance par message (%) :';
      }
      if (inputChance) {
        inputChance.max = selMode.value === 'timer' ? 999 : 100;
      }
    });
  }

  const formDrop = document.getElementById('form-event-drop-config');
  if (formDrop) {
    formDrop.addEventListener('submit', async (e) => {
      e.preventDefault();
      const currentGuildId = document.getElementById('guild-select')?.value || (typeof selectedGuildId !== 'undefined' ? selectedGuildId : '');
      if (!currentGuildId) return showToast('❌ Veuillez sélectionner un serveur.', true);

      const isActive = document.getElementById('event_drop_active')?.checked ? 1 : 0;
      const eventType = document.getElementById('event_type_select')?.value || 'bonbon';
      const dropMode = document.getElementById('event_drop_mode')?.value || 'message';
      const dropChance = parseInt(document.getElementById('event_drop_chance')?.value, 10) || 5;
      const minQty = parseInt(document.getElementById('event_min_qty')?.value, 10) || 1;
      const maxQty = parseInt(document.getElementById('event_max_qty')?.value, 10) || 5;
      const dropDuration = parseInt(document.getElementById('event_drop_duration')?.value, 10) || 15;
      const customName = document.getElementById('event_custom_name')?.value?.trim() || 'Objet Spécial';
      const customEmoji = document.getElementById('event_custom_emoji')?.value?.trim() || '✨';

      const allowedSelect = document.getElementById('event_allowed_channels');
      const allowedChannels = allowedSelect ? Array.from(allowedSelect.selectedOptions).map(o => o.value).filter(Boolean) : [];

      try {
        const res = await fetch(`/api/event-drop/save?guildId=${currentGuildId}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            is_active: isActive,
            event_type: eventType,
            drop_mode: dropMode,
            drop_chance: dropChance,
            min_quantity: minQty,
            max_quantity: maxQty,
            drop_duration_seconds: dropDuration,
            custom_name: customName,
            custom_emoji: customEmoji,
            allowed_channels: allowedChannels.join(',')
          })
        });
        const data = await res.json();
        if (data.success) {
          showToast('✅ Configuration des Drops d\'Événements enregistrée !');
        } else {
          showToast(`❌ Erreur : ${data.error || 'Impossible de sauvegarder'}`, true);
        }
      } catch (err) {
        showToast(`❌ Erreur réseau : ${err.message}`, true);
      }
    });
  }

  const btnTrigger = document.getElementById('btn-trigger-manual-event-drop');
  if (btnTrigger) {
    btnTrigger.addEventListener('click', async () => {
      const currentGuildId = document.getElementById('guild-select')?.value || (typeof selectedGuildId !== 'undefined' ? selectedGuildId : '');
      if (!currentGuildId) return showToast('❌ Veuillez sélectionner un serveur.', true);

      const eventType = document.getElementById('event_type_select')?.value || 'bonbon';
      const minQty = parseInt(document.getElementById('event_min_qty')?.value, 10) || 1;
      const maxQty = parseInt(document.getElementById('event_max_qty')?.value, 10) || 5;
      const qty = Math.floor(Math.random() * (Math.max(minQty, maxQty) - minQty + 1)) + minQty;
      const customName = document.getElementById('event_custom_name')?.value?.trim() || 'Objet Spécial';
      const customEmoji = document.getElementById('event_custom_emoji')?.value?.trim() || '✨';

      const allowedSelect = document.getElementById('event_allowed_channels');
      const allowed = allowedSelect ? Array.from(allowedSelect.selectedOptions).map(o => o.value).filter(Boolean) : [];
      const channelId = allowed.length > 0 ? allowed[Math.floor(Math.random() * allowed.length)] : null;

      btnTrigger.disabled = true;
      const prevHtml = btnTrigger.innerHTML;
      btnTrigger.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Lancement en cours...';

      try {
        const res = await fetch(`/api/event-drop/trigger?guildId=${currentGuildId}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            channelId,
            eventType,
            quantity: qty,
            customName,
            customEmoji
          })
        });
        const data = await res.json();
        if (data.success) {
          showToast(`🎉 Drop immédiat lancé dans le salon <#${data.channelId}> !`);
        } else {
          showToast(`❌ Erreur drop : ${data.error || 'Échec du largage'}`, true);
        }
      } catch (err) {
        showToast(`❌ Erreur réseau : ${err.message}`, true);
      } finally {
        btnTrigger.disabled = false;
        btnTrigger.innerHTML = prevHtml;
      }
    });
  }

  const btnReset = document.getElementById('btn-reset-event-drop');
  if (btnReset) {
    btnReset.addEventListener('click', async () => {
      const currentGuildId = document.getElementById('guild-select')?.value || (typeof selectedGuildId !== 'undefined' ? selectedGuildId : '');
      if (!currentGuildId) return showToast('❌ Veuillez sélectionner un serveur.', true);

      const eventType = document.getElementById('event_type_select')?.value || 'bonbon';
      const eventName = document.getElementById('event_type_select')?.selectedOptions[0]?.text || eventType;

      const confirmed = window.confirm(`⚠️ ATTENTION : Confirmez-vous la remise à zéro complète du classement et des inventaires pour l'événement "${eventName}" ?\n\nCette action est irréversible.`);
      if (!confirmed) return;

      btnReset.disabled = true;
      const prevHtml = btnReset.innerHTML;
      btnReset.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Réinitialisation...';

      try {
        const res = await fetch(`/api/event-drop/reset?guildId=${currentGuildId}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ eventType })
        });
        const data = await res.json();
        if (data.success) {
          showToast(`🗑️ Classement réinitialisé avec succès (${data.count} entrées purgées) !`);
        } else {
          showToast(`❌ Erreur réinitialisation : ${data.error || 'Échec'}`, true);
        }
      } catch (err) {
        showToast(`❌ Erreur réseau : ${err.message}`, true);
      } finally {
        btnReset.disabled = false;
        btnReset.innerHTML = prevHtml;
      }
    });
  }
});



