# Bagbot — connexion MCP multi-IA

Bagbot expose un seul endpoint MCP Streamable HTTP, compatible avec les clients MCP qui acceptent un en-tête Bearer :

- Endpoint public : `https://82.65.75.176/mcp` (si le certificat IP et la redirection TCP 443 vers 49602 sont actifs).
- Lecture : état du bot, serveurs, catégories/salons, rôles, permissions et commandes.
- Écriture : création/modification/suppression de salons, création/modification de rôles, réglage des surcharges de permissions et création d’un salon privé avec des menus de rôles (`create_role_menu_channel`, une seule approbation pour l’ensemble), et modification d’un message de menus existant (`update_role_menu_message`), et publication de menus dans un salon existant (`publish_role_menus`), et accès conditionnel d’un salon à deux rôles (`setup_gated_access`), panneaux de tickets (`publish_ticket_panel`) et rôles donnés par une catégorie de ticket (`set_ticket_roles`), rangement des rôles dans la liste (`arrange_roles`), suppression de messages de rôles du bot (`delete_role_menus`), réorganisation des salons avec sauvegarde (`reorganize_channels`, `restore_structure`), rôle « sans ping d’action » (`setup_action_no_ping`), modification groupée des menus (`update_role_menus`) et salons à la demande (`setup_optin_channels`), ménage des rôles avec sauvegarde (`delete_roles`, `restore_roles`), retrait de droits à des rôles avec sauvegarde (`limit_role_rights`, `restore_role_rights`), salon des départs (`setup_leave_channel`), salon ouvert par deux rôles sans rôle d’accès (`setup_direct_access`), rappel de bump, anniversaires, pépites, question du jour, concours, sondages, vocal à la demande et salons images (`set_bot_settings`), salons et types de logs (`setup_logs`), présentation des rôles avec sauvegarde (`style_roles`, `restore_role_style`), descriptions de salons (`set_channel_topics`) et rappel des rôles avec bouton (`publish_roles_reminder`).
- Sécurité : jeton distinct par client IA ; les écritures restent désactivées par défaut et nécessitent une approbation par bouton dans le DM Discord du compte autorisé.

## Variables .env

Générer des secrets différents (ne pas les publier ni les envoyer dans une conversation) :

```bash
openssl rand -hex 32
openssl rand -hex 32
openssl rand -hex 32
openssl rand -hex 32
```

Configurer ensuite dans le fichier `.env` :

```dotenv
# Secret interne entre le serveur MCP et l'API locale du bot
BAGBOT_ASSISTANT_TOKEN=SECRET_INTERNE_64_CARACTERES

# Un jeton externe indépendant pour chaque client MCP
BAGBOT_MCP_HTTP_TOKENS={"claude":"SECRET_CLAUDE_64_CARACTERES","gemini-cli":"SECRET_GEMINI_64_CARACTERES","chatgpt":"SECRET_CHATGPT_64_CARACTERES"}

# ID Discord du compte qui reçoit les demandes d'approbation
BAGBOT_MCP_APPROVER_ID=ID_DISCORD_DU_PROPRIETAIRE

# Laisser false tant que les secrets et l'approbateur ne sont pas configurés
BAGBOT_MCP_WRITE_ENABLED=false
```

Ne pas remplacer le certificat TLS, le port 49602, le port local 49605 ni les redirections réseau existantes. Conserver les secrets dans `.env`, jamais dans Git.

Après configuration, redémarrer les processus Bagbot concernés et vérifier que `bagbot_health` annonce `read: true`, `write: false` ou `write: true` selon le réglage.

## Claude

Dans Claude, ouvrir **Settings → Connectors → Add custom connector** :

1. URL : `https://82.65.75.176/mcp`
2. Méthode d'authentification : **API key**.
3. En-tête : **Authorization: Bearer**.
4. Coller le jeton Claude dédié.
5. Connecter le serveur et activer le connecteur dans la conversation.

Les connecteurs MCP distants sont disponibles sur les offres Claude Free, Pro, Max, Ultra, Team et Enterprise ; l'offre Free est limitée à un connecteur personnalisé.

## Gemini CLI

Gemini CLI prend en charge MCP Streamable HTTP. Depuis le terminal :

```bash
gemini mcp add --transport http --header "Authorization: Bearer VOTRE_JETON_GEMINI" bagbot https://82.65.75.176/mcp
gemini mcp list
```

Utiliser le jeton `gemini-cli`, jamais celui de Claude. La fonction Custom Connected Apps de Gemini Apps (web/mobile) est soumise à une disponibilité géographique distincte ; Gemini CLI est la voie documentée pour une connexion MCP en France.

## ChatGPT

Les connexions MCP personnalisées dans ChatGPT web sont soumises aux offres et autorisations d'espace de travail. La documentation OpenAI indique actuellement Business, Enterprise et Edu pour les connexions MCP personnalisées dans ChatGPT. Sur une offre Free, cette connexion directe n'est donc pas disponible dans l'application ChatGPT.

Solutions possibles selon l'environnement : un client Codex compatible MCP, ou une application utilisant l'API OpenAI Responses avec le serveur MCP distant. Ne pas confondre l'accès MCP de l'API avec l'activation d'un connecteur dans l'application ChatGPT.

## Parcours d'une modification

1. L'IA lit la configuration du serveur et propose une modification.
2. Elle appelle `bagbot_prepare_change`. Bagbot ne modifie encore rien.
3. Bagbot envoie au compte Discord approbateur un DM contenant la proposition et les boutons **Approuver / Refuser**.
4. Seul le clic du compte Discord configuré peut approuver. Une proposition expire après cinq minutes.
5. Après approbation, le même client IA peut appeler `bagbot_execute_change` avec l'identifiant et la confirmation exacts.
6. Bagbot vérifie de nouveau les permissions Discord du bot et bloque les permissions d'administration dangereuses.

La suppression de salon est également soumise à la confirmation explicite `SUPPRIMER LE SALON` dans la proposition, puis à l'approbation Discord.

## Outils MCP

- `bagbot_health`
- `bagbot_list_servers`
- `bagbot_get_server`
- `bagbot_list_commands`
- `bagbot_prepare_change`
- `bagbot_execute_change`

Les modifications restent limitées aux serveurs sur lesquels le bot est présent et aux permissions que Discord accorde au rôle du bot.
