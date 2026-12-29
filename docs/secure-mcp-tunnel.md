# Connexion privée de ChatGPT à Bagbot

## Architecture

Le connecteur MCP est un processus local en entrée standard/sortie standard (stdio). Il appelle uniquement l'API assistant Bagbot liée à `127.0.0.1:49605`. Aucun port HTTP MCP n'est ouvert, aucun port de box n'est ajouté et le dashboard conserve sa configuration actuelle.

Le client officiel OpenAI Secure MCP Tunnel s'exécute sur Debian et initie une connexion HTTPS sortante vers OpenAI. Il relaie les appels ChatGPT vers le processus MCP local. La redirection publique existante du dashboard n'est pas utilisée par cette intégration.

```text
ChatGPT
  -> endpoint MCP hébergé par OpenAI
  -> tunnel-client (connexion HTTPS sortante depuis Debian)
  -> assistant-mcp.js (stdio local)
  -> http://127.0.0.1:49605/assistant/v1
  -> Bagbot / Discord
```

## Outils exposés

- `bagbot_health` : état du bot et nombre de serveurs.
- `bagbot_list_servers` : liste des serveurs où le bot est présent.
- `bagbot_get_server` : salons, catégories et rôles d'un serveur.
- `bagbot_list_commands` : commandes chargées.

Tous les outils sont en lecture seule. Aucun message, historique, membre individuel, secret IA, session ou contenu SQLite n'est exposé. Aucun outil ne modifie Discord ou le bot.

## Pré-requis

1. Bagbot installé et démarré sur Debian avec la passerelle locale de la PR précédente.
2. Dans le `.env` local de Bagbot, définir `BAGBOT_ASSISTANT_TOKEN` avec un secret aléatoire unique d'au moins 40 caractères. Ne pas le transmettre dans ChatGPT ou Discord et ne jamais le committer.
3. Installer les dépendances du projet après récupération de cette branche/PR : `npm install`.
4. Un tunnel Secure MCP créé dans les paramètres Platform OpenAI, associé au bon espace de travail ChatGPT.
5. Une clé API d'exécution limitée aux permissions de tunnel nécessaires (Tunnels Read + Use). Ne pas utiliser une clé administrateur.

## Démarrage local et test

Depuis le dossier du dépôt Bagbot :

```bash
npm install
npm run assistant:mcp
```

Le processus MCP utilise stdout uniquement pour le protocole. Les erreurs sont envoyées sur stderr. Il ne démarre aucun listener réseau. Il a besoin de `BAGBOT_ASSISTANT_TOKEN` et appelle par défaut `http://127.0.0.1:49605/assistant/v1`.

Si l'API locale utilise une autre adresse/port, définir `BAGBOT_ASSISTANT_BASE_URL` dans l'environnement du processus MCP. Ne pas y mettre une adresse publique.

## Secure MCP Tunnel

Suivre la documentation officielle OpenAI :
- https://developers.openai.com/api/docs/guides/secure-mcp-tunnels
- https://github.com/openai/tunnel-client

Créer le tunnel et la clé d'exécution depuis Platform. Garder les secrets hors du dépôt et des journaux. Sur Debian, installer le binaire officiel `tunnel-client`, puis utiliser la procédure guidée de la version installée :

```bash
tunnel-client help quickstart
```

Le profil stdio doit lancer le serveur local avec la commande suivante (adapter le chemin absolu au dossier réel du dépôt) :

```text
node /CHEMIN/ABSOLU/Bagbot-elite-/src/assistant-mcp.js
```

La commande de configuration officielle est basée sur `tunnel-client init --sample sample_mcp_stdio_local`, avec le nom du profil, le `tunnel_id` créé dans Platform et la commande ci-dessus. Entrer la clé d'exécution dans l'environnement sécurisé du terminal, pas dans la ligne de commande, et ne jamais la coller dans une conversation.

Avant tout démarrage durable, exécuter `tunnel-client doctor --profile <profil> --explain`, examiner le résultat, puis démarrer avec `tunnel-client run --profile <profil>`. Vérifier l'état `healthy/ready` selon les commandes documentées par la version installée.

## Connexion dans ChatGPT

Dans ChatGPT sur le Web, ouvrir les paramètres des Apps/Plugins, ajouter un serveur MCP personnalisé, choisir la connexion Tunnel et sélectionner le tunnel associé au même espace de travail. Examiner les outils découverts et n'activer que ceux attendus. Les libellés et permissions disponibles dépendent du compte et de l'espace de travail.

La connexion MCP personnalisée n'est pas automatiquement créée par le dépôt : elle nécessite une action dans les interfaces OpenAI Platform et ChatGPT. Le client tunnel doit rester actif pour que les outils soient disponibles.

## Limites de sécurité

- Ne pas rediriger le port local 49605 ni un nouveau port sur la box.
- Ne pas modifier SSH, pare-feu, NAT, reverse proxy, PM2 ou services Debian pour cette étape.
- Ne pas lancer le tunnel-client comme service persistant avant d'avoir validé le profil et le test manuel.
- Les outils de cette version restent strictement en lecture seule. Les futures opérations d'écriture nécessiteront une authentification/autorisation propriétaire distincte et une confirmation explicite ; l'identifiant Discord propriétaire seul ne prouve pas l'identité de l'appelant MCP.
- Si le tunnel ou les permissions OpenAI ne sont pas disponibles sur le compte, ne pas remplacer ce mécanisme par une exposition publique du dashboard.
