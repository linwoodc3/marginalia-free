# Installer Marginalia et commencer votre première discussion

*Traduction rédigée avec l’IA et pas encore relue par un locuteur natif. La page anglaise fait foi. Les captures d’écran montrent l’interface en anglais.*

**En bref :** installez l’extension, cliquez sur l’icône **m**, répondez à **Comment utilisez-vous l’IA aujourd’hui ?** et dites bonjour. Cela prend environ dix minutes. Il vous faut Obsidian pour ordinateur et un service d’IA ; vous n’avez besoin ni de Node, ni de Python, ni de Microsoft Office.

Marginalia est un partenaire IA dans un coffre Obsidian. Un coffre est le dossier où Obsidian conserve vos notes.

| Avant de commencer | Pourquoi |
| --- | --- |
| Obsidian pour ordinateur (Mac, Windows ou Linux) | Marginalia ne fonctionne pas sur mobile |
| Une option d’IA : un abonnement Claude ou ChatGPT, une clé d’API, le service de votre organisation, une clé Google Gemini gratuite ou un modèle sur votre ordinateur | Marginalia n’inclut pas de service d’IA |
| Plugins communautaires activés : **Paramètres → Plugins communautaires → Activer les plugins communautaires** | Obsidian bloque les extensions tant que vous ne les autorisez pas |

## 1. Installer l’extension

Dans Obsidian, ouvrez **Paramètres → Plugins communautaires → Parcourir**, cherchez **Marginalia**, puis cliquez sur **Installer** et **Activer**. Si Marginalia n’est pas encore répertorié, utilisez le ZIP prêt à l’emploi de votre version.

<details>
<summary>Installer depuis un ZIP, étape par étape</summary>

1. Téléchargez le fichier `marginalia-plugin-<os>-<arch>.zip` adapté à votre ordinateur. Le bouton **Code → Download ZIP** de GitHub fournit le code source, pas l’extension prête à l’emploi.
2. Ouvrez ou créez un coffre dans Obsidian. Dans votre gestionnaire de fichiers, ouvrez le dossier caché `.obsidian/plugins` du coffre. Créez `plugins` si nécessaire. Sur Mac, **Cmd+Shift+.** affiche les dossiers cachés dans le Finder ; sous Windows, utilisez **Affichage → Afficher → Éléments masqués** dans l’Explorateur de fichiers.
3. Décompressez le ZIP et placez tout son dossier `marginalia` dans `.obsidian/plugins`. Vérifiez que `.obsidian/plugins/marginalia/manifest.json` existe ; un dossier englobant supplémentaire empêcherait Obsidian de le trouver.
4. Dans Obsidian, ouvrez **Paramètres → Plugins communautaires** et activez **Marginalia**. Redémarrez Obsidian s’il n’apparaît pas tout de suite.

L’extension prête à l’emploi ne vous demande pas d’exécuter `npm install`. Le [guide d’installation depuis un ZIP](../../../install-from-zip.html) montre l’emplacement des dossiers étape par étape.
</details>

## 2. Ouvrir Marginalia

Cliquez sur l’icône **m** dans le ruban de gauche d’Obsidian, ou ouvrez la palette de commandes (**Cmd+P** sur Mac ; **Ctrl+P** sous Windows et Linux) et lancez **Marginalia: Ouvrir AI Partner**.

![Une nouvelle discussion Marginalia](../../images/chat.png)

## 3. Connecter un service d’IA

À la première ouverture, suivez la question de configuration. Choisissez l’option qui correspond à ce que vous avez : un abonnement Claude, un abonnement ChatGPT, une clé d’API, une configuration fournie par votre organisation, une option gratuite ou un modèle sur cet ordinateur. Un abonnement et une clé d’API sont deux façons différentes de payer l’IA ; choisissez celle que vous utilisez réellement. S’il manque un programme, cliquez sur **Télécharger**, installez-le depuis la page officielle qui s’ouvre, puis revenez à Marginalia et cliquez sur **Vérifier à nouveau**. Le moteur intégré n’a besoin d’aucun programme séparé.

![Les choix d’IA au premier lancement](../../images/first-run.png)

Vous pouvez rouvrir la configuration depuis **… → Introduction** en haut à droite de la discussion. Pour une vérification directe, ouvrez **Paramètres → Marginalia → Moteur de discussion** et utilisez la vérification affichée pour le moteur choisi. **Fournisseurs d’API** est l’endroit où vous ajoutez et testez un service ou un modèle qui tourne sur cet ordinateur. Ne collez pas de clé d’API dans la discussion ; saisissez-la uniquement dans le formulaire de réglages du fournisseur.

Consultez [Choisir et connecter votre IA](ai-setup.md) pour chaque choix du premier lancement et ce qu’il faut faire si l’installation ou la connexion échoue.

## 4. Poser une petite question

Tapez `Bonjour. Que peux-tu faire pour m’aider avec mes notes ?` et appuyez sur **Entrée** ou **Envoyer**. Une réponse confirme que la discussion est connectée. Ouvrez ensuite une note ou utilisez **+ → Ajouter des fichiers** pour joindre un document, puis demandez par exemple : `Résume les trois décisions de cette note. Cite les passages que tu as utilisés.`

![Le menu d’ajout à côté de la zone de message](../../images/add-menu.png)

## Et ensuite ?

- [Discussion, fichiers et résultats](chat-and-files.md) : donner des documents à Marginalia et enregistrer le résultat.
- [Free, Pro et Team](plans-and-data.md) : ce que comprend chaque formule. [Clés de licence et facturation](license-and-billing.md) : activer Pro ou Team.
- [Comptes et connexions](connections.md) (Pro) : messagerie, agendas, Drive et applications de travail.
- [Confidentialité et sécurité](privacy-and-security.md) : ce qui quitte votre ordinateur.
- [Dépannage](troubleshooting.md) : les vérifications à faire quand aucune réponse n’arrive.
