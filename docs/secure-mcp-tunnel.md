# Connexion MCP distante de Claude à Bagbot

## État et architecture

Cette branche conserve l'adaptateur local stdio et ajoute un endpoint MCP distant Streamable HTTP avec HTTPS natif Node.js.

```text
Claude (connecteur MCP personnalisé)
  -> https://82.65.75.176/mcp (TCP public 443)
  -> Freebox : TCP 443 vers 192.168.1.133:49602
  -> assistant-mcp-http.js (HTTPS + authentification Bearer)
  -> assistantMcpServer.js (outils MCP en lecture seule)
  -> http://127.0.0.1:49605/assistant/v1
  -> passerelle Bagbot protégée par BAGBOT_ASSISTANT_TOKEN
```

Le port `49602` est désormais réservé au listener MCP HTTPS. `src/dashboard2.js` reste intégré au tableau de bord principal sur `49601`, mais son listener autonome utilise `49603` par défaut. Si l'ancien `.env` contient encore `DASHBOARD2_PORT=49602`, le code le bascule automatiquement sur `49603` et journalise un avertissement. Aucun changement de code ne modifie SSH, les règles NAT, le pare-feu, PM2 ou les services Debian. Le serveur HTTP MCP n'est pas lancé automatiquement par le bot.

## Outils exposés

- `bagbot_health` : état du bot et nombre de serveurs.
- `bagbot_list_servers` : serveurs où le bot est présent.
- `bagbot_get_server` : salons, catégories et rôles d'un serveur.
- `bagbot_list_commands` : commandes chargées.

Tous les outils restent en lecture seule. Aucun message, historique, membre individuel, secret IA, session ou contenu SQLite n'est exposé. Aucun outil ne modifie Discord ou le bot.

## Authentification et écoute

L'endpoint distant utilise un secret dédié `BAGBOT_MCP_HTTP_TOKEN`, distinct de `BAGBOT_ASSISTANT_TOKEN`, avec comparaison en temps constant, limitation de débit et limite de taille JSON. Ne jamais réutiliser le token du pont local comme clé du connecteur Claude.

Par défaut, le listener MCP écoute sur `192.168.1.133:49602`, l'adresse LAN statique confirmée dans la configuration Freebox. Le port public 443 est redirigé vers ce port TCP. Si l'adresse LAN change, modifier `BAGBOT_MCP_HTTP_HOST`. Le serveur ne se lie pas à loopback car les paquets NAT arrivent sur l'adresse LAN de Debian.

## Certificat HTTPS directement sur l'IP

Let's Encrypt délivre désormais des certificats pour des adresses IP, mais ils sont valides environ 160 heures (un peu plus de six jours). Ils exigent le profil `shortlived` et un renouvellement automatisé. Certbot 5.4 ou supérieur prend en charge les demandes IP en mode webroot. Voir :
- https://letsencrypt.org/2026/03/11/shorter-certs-certbot
- https://letsencrypt.org/2026/01/15/6day-and-ip-general-availability

**État de la redirection au 29/12/2026 :** la capture Freebox fournie confirme les redirections TCP 443 vers `192.168.1.133:49602` et 80 vers `192.168.1.133:80`. Cela confirme uniquement le NAT, pas la présence d'un service HTTP ni l'accès au chemin de challenge. Le challenge HTTP-01 nécessite que le port public TCP 80 serve le fichier de validation. Ne pas lancer l'émission en production tant que le service répondant sur le port 80 et le renouvellement n'ont pas été vérifiés. Le plugin Certbot standalone occupe temporairement le port 80 ; le mode webroot évite d'arrêter le serveur HTTP existant mais nécessite un chemin de validation servi publiquement.

Certbot ne configure pas encore automatiquement le serveur web pour ces certificats IP. Les chemins habituels sont :
`/etc/letsencrypt/live/82.65.75.176/fullchain.pem` et `/etc/letsencrypt/live/82.65.75.176/privkey.pem`.
Le processus MCP surveille les fichiers et recharge son contexte TLS quand Certbot remplace le certificat. Cette surveillance ne crée pas à elle seule une tâche de renouvellement : il faut vérifier que le timer Certbot est activé et qu'il renouvelle effectivement le certificat avant son expiration.

## Configuration locale (à faire sur Debian, après autorisation)

Dans le fichier `.env` local, définir :
- `BAGBOT_ASSISTANT_TOKEN` : jeton de la passerelle locale existante.
- `BAGBOT_MCP_HTTP_TOKEN` : nouveau secret indépendant d'au moins 40 caractères.
- `BAGBOT_MCP_HTTP_HOST=192.168.1.133`
- `BAGBOT_MCP_HTTP_PORT=49602`
- `DASHBOARD2_PORT=49603` (listener autonome du Dashboard 2 ; le Dashboard principal demeure sur `49601`)
- `BAGBOT_MCP_TLS_CERT` et `BAGBOT_MCP_TLS_KEY` : chemins du certificat IP et de sa clé privée.

Ne pas placer les vrais secrets dans GitHub, les journaux ou ChatGPT.

Après installation des dépendances du projet, démarrage manuel (aucun service persistant automatique) :

```bash
npm run assistant:mcp:http
```

URL à saisir dans le connecteur MCP distant Claude : `https://82.65.75.176/mcp`.
Dans Claude, choisir l'authentification par clé API/Bearer et saisir la valeur de `BAGBOT_MCP_HTTP_TOKEN` localement dans l'interface Claude.

## Limites et validation

- Le port 443 doit réellement aboutir à Debian:49602 et le certificat doit être reconnu publiquement.
- Le Dashboard principal conserve son port `49601` ; le listener autonome du Dashboard 2 est déplacé sur `49603`.
- Le serveur doit être lancé séparément et rester actif pour que Claude puisse l'utiliser.
- Le dépôt ne contient pas de suite de tests existante ; aucune validation runtime sur Debian n'a été effectuée.
- La branche n'installe rien et ne redémarre aucun service.
- Les outils de cette version restent strictement en lecture seule. Les futures opérations d'écriture nécessiteront des permissions distinctes, une journalisation et une confirmation explicite ; l'identifiant Discord propriétaire seul ne prouve pas l'identité de l'appelant MCP.
