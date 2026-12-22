# Choisir et connecter votre IA

*Traduction rédigée avec l’IA et pas encore relue par un locuteur natif. La page anglaise fait foi. Les captures d’écran montrent l’interface en anglais.*

**En bref :** choisissez au premier lancement l’option qui correspond à la façon dont vous payez l’IA aujourd’hui. Les abonnements se connectent via un navigateur ; les clés se saisissent dans **Paramètres → Marginalia → Fournisseurs d’API**, jamais dans la discussion.

Marginalia a besoin d’un modèle pour vous répondre. La question du premier lancement, **Comment utilisez-vous l’IA aujourd’hui ?**, choisit un parcours de configuration. Rouvrez-la depuis **… en haut à droite de la discussion → Introduction**. Vous pourrez changer de parcours plus tard dans **Paramètres → Marginalia → Moteur de discussion**.

![La question de configuration du premier lancement](../../images/first-run.png)

| Choix au premier lancement | Ce que fait Marginalia | Ce que vous faites |
| --- | --- | --- |
| **Je paie Claude** | Cherche Claude Code et propose **Télécharger Claude Code** s’il est absent | Installez-le depuis la page officielle qui s’ouvre, revenez à Marginalia, cliquez sur **Vérifier à nouveau**, puis connectez-vous |
| **Je paie ChatGPT** | Cherche Codex et propose **Télécharger Codex** s’il est absent | Installez-le depuis la page officielle qui s’ouvre, revenez à Marginalia, cliquez sur **Vérifier à nouveau**, puis connectez-vous |
| **Je ne paie pas pour l’IA** | Propose une clé Google Gemini avec le moteur intégré | Utilisez **Obtenir une clé gratuite**, saisissez-la dans le formulaire de configuration, puis **Connecter** ; lisez la note de confidentialité affichée |
| **L’IA tourne sur cet ordinateur** | Cherche un modèle Ollama ou LM Studio en cours d’exécution | Lancez le programme de modèles local et téléchargez-y un modèle ; revenez et choisissez **Vérifier à nouveau** |
| **Mon organisation m’a donné un accès** ou **J’ai une clé** | Ouvre **Fournisseurs d’API** ; peut proposer **Télécharger OpenCode** | Saisissez l’adresse du service et la clé fournies par votre organisation ou votre fournisseur, puis testez le modèle |

Une **clé d’API** est un secret délivré par un fournisseur d’IA pour une utilisation de l’API facturée à la consommation. Elle est distincte d’un abonnement Claude ou ChatGPT. Gardez les clés dans le formulaire de réglages, pas dans un message de discussion ni dans une note. Un **modèle local** tourne dans un programme sur votre propre ordinateur ; Marginalia a quand même besoin que ce programme soit lancé.

## Claude Code, Codex et OpenCode

Pour ces trois programmes, l’extension gratuite détecte une installation existante et propose un bouton **Télécharger** si nécessaire. Ce bouton ouvre la page officielle du programme ; suivez les instructions d’installation qui s’y trouvent. Marginalia n’installe pas le programme à votre place. L’installateur Marginalia distinct pour Mac Intel inclut OpenCode.

Si l’installation ou la détection échoue, suivez la page officielle que Marginalia ouvre. Revenez ensuite à **Moteur de discussion → Vérifier à nouveau**. Si le programme est installé à un emplacement personnalisé, saisissez son chemin complet sous **Emplacement du programme** (ou **Emplacement d’OpenCode**). Une connexion Claude Code ou Codex ouvre le parcours de connexion propre au programme dans le navigateur ; OpenCode utilise le service d’IA configuré sous **Fournisseurs d’API**.

Le moteur de discussion **intégré** ne nécessite aucun programme séparé. Il lui faut quand même un fournisseur d’IA connecté ou un modèle local. Vérifiez que la configuration signale un modèle fonctionnel, puis envoyez un court bonjour avant votre première vraie tâche. Changer de moteur démarre une nouvelle discussion ; les conversations précédentes restent dans la liste des conversations.

Vous utilisez Azure, Amazon Bedrock, Mistral, un serveur interne ou un proxy professionnel ? Consultez [Vos propres modèles et réseaux](own-models-and-network.md).

<details>
<summary>Détails techniques pour les utilisateurs avancés</summary>

Pour savoir comment les moteurs partagent les outils et les autorisations de Marginalia, consultez [Chat runtimes](../../../CHAT_RUNTIMES.md).
</details>
