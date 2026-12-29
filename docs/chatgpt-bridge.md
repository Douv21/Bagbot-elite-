# Passerelle ChatGPT ↔ Bagbot (première étape)

## État de cette étape

Cette branche ajoute une API locale authentifiée et strictement en lecture seule au processus Bagbot. Elle ne modifie pas les commandes Discord, les données SQLite, les permissions du dashboard, SSH, le réseau ou le démarrage PM2.

L'API reste liée à `127.0.0.1` sur le port `BOT_API_PORT` (49605 par défaut). Elle n'est donc pas accessible depuis Internet et ne doit pas être publiée directement.

## Configuration

Ajouter dans le fichier `.env` de Bagbot un secret aléatoire d'au moins 40 caractères :

```env
BAGBOT_ASSISTANT_TOKEN=<secret-aleatoire-long-et-unique>
```

Ne jamais mettre ce secret dans GitHub, dans un message Discord, ni dans un dépôt. Sans cette variable, l'API renvoie HTTP 503 et n'expose aucune donnée.

## Endpoints disponibles

Toutes les routes exigent l'en-tête `Authorization: Bearer <secret>`.

- `GET /assistant/v1/health` — état de connexion du bot et nombre de serveurs.
- `GET /assistant/v1/guilds` — liste des serveurs où le bot est présent.
- `GET /assistant/v1/guilds/:guildId` — informations du serveur, salons et rôles.
- `GET /assistant/v1/guilds/:guildId/commands` — commandes chargées par le bot.

Les routes ne donnent accès ni au contenu des messages, ni aux membres individuellement, ni aux clés IA, ni aux sessions, ni aux données privées SQLite. Aucune opération d'écriture n'est exposée.

## Connexion à ChatGPT

Cette API REST locale est la source de données côté Bagbot, mais elle n'est pas à elle seule un connecteur ChatGPT. Pour que ChatGPT puisse l'appeler, il faudra un adaptateur MCP HTTPS séparé et un relais sécurisé vers cette API locale (par exemple un tunnel sortant contrôlé). Ce relais doit être configuré sans ouvrir le port 49605 sur Internet et sans toucher aux accès Debian existants.

Aucun tunnel, reverse proxy, service Debian, port public ou déploiement n'est créé par cette branche. L'étape suivante est de choisir le point d'hébergement HTTPS de l'adaptateur MCP et le mécanisme de relais ; ne jamais transmettre le secret dans les échanges.
