# Dépannage

*Traduction rédigée avec l’IA et pas encore relue par un locuteur natif. La page anglaise fait foi. Les captures d’écran montrent l’interface en anglais.*

**En bref :** La plupart des problèmes viennent de l’une de trois causes : le service d’IA n’est pas connecté, un compte doit être reconnecté, ou un réglage a changé et il faut une **nouvelle discussion**. Vérifiez d’abord ces points, puis cherchez votre problème ci-dessous. Si vous êtes bloqué, enregistrez un rapport d’erreur et écrivez au support.

## Marginalia n’apparaît pas dans Obsidian

Ouvrez **Paramètres → Plugins communautaires** et vérifiez que Marginalia est activé. Pour une installation manuelle depuis un ZIP, vérifiez que `manifest.json` se trouve directement dans `<vault>/.obsidian/plugins/marginalia/`, puis redémarrez Obsidian. Un ZIP de code source ou un niveau de dossier en trop ne s’installera pas comme plugin.

## La discussion s’ouvre mais aucune réponse n’arrive

Ouvrez **Paramètres → Marginalia → Moteur de discussion**. Vérifiez le programme sélectionné, l’état de la connexion et **Tester la connexion**. S’il manque un programme, cliquez sur **Télécharger**, installez-le depuis la page officielle qui s’ouvre, puis cliquez sur **Vérifier à nouveau**. S’il est déjà installé, indiquez le chemin complet de l’exécutable dans **Emplacement du programme**. Si vous utilisez le moteur intégré, vérifiez dans **Fournisseurs d’API** qu’un service et un modèle sont connectés. Un abonnement payant Claude ou ChatGPT n’est pas la même chose qu’une clé d’API.

## Un compte connecté n’est pas disponible dans la discussion

Ouvrez **Paramètres → Marginalia → Connecteurs → Vérifier les connecteurs**. Si la connexion a expiré, reconnectez-vous. Commencez une nouvelle discussion après avoir modifié la connexion. Si votre organisation bloque l’autorisation, demandez à son administrateur l’accès au service concerné. Consultez [Comptes et connexions](connections.md).

## Une tâche planifiée ne s’exécute pas

Ouvrez **Tâches planifiées** depuis le **…** sous la zone de message. Vérifiez que la tâche est activée et qu’elle indique **Sur cet ordinateur** si vous avez choisi la planification de l’ordinateur. **Exécuter maintenant** teste la demande ; **Tester la planification de l’ordinateur** teste le passage par le système d’exploitation. Restez connecté à une session de bureau. La veille et l’arrêt empêchent une exécution à l’heure. Sous Linux, Obsidian doit avoir un gestionnaire de liens `obsidian://` enregistré. Consultez [Tâches planifiées](scheduled-jobs.md).

## Un fichier est introuvable ou au mauvais endroit

Regardez dans **Fichiers créés** pour les fichiers créés par Marginalia. Vérifiez dans **Paramètres → Marginalia → Niveau d’accès** l’option **Conserver les originaux** et les choix de stockage, ainsi que **Dépannage → Tester où vont les fichiers de travail**. Indiquez le dossier et le nom de fichier voulus dans la demande suivante.

## Les fonctions payantes restent désactivées après l’ajout d’une clé

Lisez le message sous **Paramètres → Marginalia → Licence**. Il doit indiquer votre formule et sa date de fin. Commencez une **nouvelle discussion** pour charger les nouveaux outils. Si la clé a expiré, Marginalia repasse en Free après le délai de grâce ; collez votre clé de renouvellement. Consultez [Clés de licence et facturation](license-and-billing.md).

## Les paramètres ont disparu après une mise à jour

Le dossier a probablement été supprimé puis remplacé. Vos paramètres se trouvaient dans `data.json`, à l’intérieur de ce dossier. Collez de nouveau votre clé de licence et reconnectez votre IA et vos comptes. La prochaine fois, copiez la nouvelle version par-dessus l’ancien dossier. Consultez [Installer, mettre à jour ou supprimer](install-update-remove.md).

## Erreurs de certificat ou de proxy au travail

Des messages comme *certificate not trusted* ou des requêtes qui expirent signalent généralement un proxy d’entreprise. Ouvrez **Paramètres → Marginalia → Réseau et recherche web**, regardez ce que Marginalia a détecté, puis renseignez **Proxy** ou **Fichier de certificat supplémentaire** avec les informations de votre service informatique. Utilisez **Tester une adresse**. Consultez [Vos propres modèles et réseaux](own-models-and-network.md).

## Les réponses sont lentes, s’arrêtent tôt ou signalent une limite atteinte

La limite d’utilisation de votre service d’IA ou la taille de contexte du modèle a été atteinte. Commencez une nouvelle discussion, joignez moins de fichiers ou des fichiers plus petits, ou choisissez un autre modèle avec le nom du modèle à côté de **+**. Une erreur 429 signifie une limite de débit du fournisseur ; patientez ou vérifiez votre formule auprès du fournisseur.

## Claude Code ou Codex indique que vous n’êtes pas connecté

Utilisez le bouton **Se connecter** affiché par Marginalia, ou ouvrez **Paramètres → Marginalia → Moteur de discussion** et suivez la connexion pour ce programme. Une connexion dans une autre application de l’ordinateur n’est pas toujours reprise. Choisissez ensuite **Vérifier à nouveau**.

<details>
<summary>Erreurs de connexion Microsoft</summary>

- *Need admin approval* : votre organisation doit approuver Marginalia dans Microsoft Entra. Adressez-vous à votre service informatique.
- *AADSTS50020* ou *account does not exist in tenant* : choisissez le bon type de compte (professionnel ou scolaire, ou personnel) et réessayez.
- Les messages des canaux Teams et les transcriptions de réunion nécessitent l’approbation d’un administrateur, même après votre connexion.

</details>

<details>
<summary>Un PDF apparaît vide ou illisible</summary>

Les PDF numérisés ne contiennent pas de texte. Choisissez un modèle capable de lire les images : Marginalia envoie alors des images des pages. Marginalia ne peut pas modifier directement un PDF existant ; demandez une copie Word à modifier, ou un nouveau PDF.
</details>

<details>
<summary>Une copie Excel ou PowerPoint a perdu sa mise en forme</summary>

Les éditeurs de tableurs et de diapositives de Marginalia enregistrent des copies simplifiées. Les graphiques, macros, mises en page complexes et médias peuvent ne pas être conservés. Votre original reste intact. Utilisez Excel ou PowerPoint pour la mise en page finale.
</details>

## Enregistrer un rapport d’erreur utile

Dans la discussion, cliquez sur le **… en haut à droite**, puis sur **Enregistrer un rapport d’erreur**. Vous pouvez aussi lancer **Marginalia: Enregistrer un rapport d’erreur** depuis la palette de commandes d’Obsidian. Marginalia écrit une note dans `Marginalia/Exports` de votre coffre, avec les erreurs récentes et les détails de configuration, clés retirées. Lisez-la avant de la partager. **Paramètres → Marginalia → Dépannage** propose aussi un journal de débogage. Les journaux de débogage peuvent contenir vos prompts et du texte de documents ; désactivez le journal une fois terminé et lisez-le avant de le partager.

## Obtenir de l’aide

Écrivez au support en indiquant vos versions d’Obsidian et de Marginalia, ce que vous avez essayé, le texte exact de l’erreur et le rapport d’erreur si vous en avez un. N’envoyez pas de clés d’API, de clés de licence ni de documents privés.
