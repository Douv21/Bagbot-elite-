# Passerelle IA ↔ Bagbot

Cette documentation historique décrit la première passerelle locale. L'architecture a depuis été étendue à un serveur MCP distant multi-clients, avec lecture de la structure Discord et opérations d'écriture limitées.

Voir désormais **[mcp-multi-ai.md](./mcp-multi-ai.md)** pour :
- configuration des jetons distincts Claude / Gemini CLI / autres clients MCP ;
- connexion HTTPS distante ;
- inventaire des salons, catégories, rôles et permissions ;
- propositions de modification avec approbation obligatoire par bouton dans le DM Discord du compte autorisé ;
- limites d'accès spécifiques à ChatGPT web et Gemini Apps.

## Architecture conservée

- L'API du bot reste locale sur `127.0.0.1:49605`.
- Le port 49605 n'est pas publié sur Internet.
- Le serveur MCP distant utilise HTTPS sur le port local 49602.
- La passerelle interne est authentifiée par `BAGBOT_ASSISTANT_TOKEN`.
- Les clients externes utilisent des jetons distincts dans `BAGBOT_MCP_HTTP_TOKENS`.
- Les écritures restent désactivées par défaut via `BAGBOT_MCP_WRITE_ENABLED=false`.

Aucun secret ne doit être commité dans GitHub ou envoyé dans une conversation. Ne pas modifier les redirections réseau ou les processus PM2 pour appliquer cette évolution sans validation et procédure de déploiement.
