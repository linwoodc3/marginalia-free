# Exécuter une tâche planifiée

*Traduction rédigée avec l’IA et pas encore relue par un locuteur natif. La page anglaise fait foi. Les captures d’écran montrent l’interface en anglais.*

**En bref (Pro ou Team) :** Testez d’abord la demande dans une discussion normale, puis enregistrez-la sous **…** sous la zone de message → **Tâches planifiées**, et utilisez **Exécuter maintenant** pour la vérifier.

Les tâches planifiées sont une fonction **Pro**. Chaque tâche enregistre une demande et ouvre une nouvelle discussion chaque jour, chaque jour ouvré ou chaque semaine à l’heure choisie. Vous pouvez utiliser Marginalia pendant qu’il est ouvert, ou demander au planificateur de cet ordinateur d’ouvrir Obsidian le moment venu.

## Créer et tester une tâche

1. Exécutez d’abord la demande dans une discussion ordinaire. Si elle utilise les e-mails, l’actualité ou un autre compte, [connectez et vérifiez cette source](connections.md) avant.
2. Dans la discussion, cliquez sur **…** tout à droite de la bande **sous** la zone de message, puis sur **Tâches planifiées → Nouvelle tâche planifiée**.
3. Donnez-lui un nom, remplissez **Que doit faire Marginalia ?**, choisissez **Fréquence** et **Heure**, et sélectionnez un projet si vous le souhaitez. La demande devient le premier message d’une nouvelle discussion.
4. Laissez **Utiliser la planification de cet ordinateur** activé si vous voulez que le système d’exploitation ouvre Obsidian à l’heure prévue. Désactivez-le si la tâche ne doit s’exécuter que lorsque Marginalia est ouvert. Cliquez sur **Enregistrer**.
5. Dans la liste des tâches, choisissez **Exécuter maintenant** pour tester la demande, le modèle d’IA et les connexions. Si la tâche indique **Sur cet ordinateur**, choisissez **Tester la planification de l’ordinateur** pour tester le passage de l’ordinateur à Obsidian. Ce sont deux vérifications différentes.

![A filled scheduled-job form before saving](../../images/scheduled-job-form.png)

![Where to open Scheduled jobs](../../images/chat-options.png)

Commencez par une demande précise : `Every weekday at 08:00, review my calendar for today and list meetings that need preparation. Cite the event titles.` Pour un point sur les e-mails, précisez le compte et la période à lire.

## Ce qui se passe quand Marginalia est fermé

Avec **Utiliser la planification de cet ordinateur** activé, Marginalia enregistre une tâche au niveau utilisateur dans le Planificateur de tâches Windows, un LaunchAgent macOS ou un minuteur systemd utilisateur sous Linux. À l’heure prévue, il ouvre un lien `obsidian://` vers le coffre. Vous devez être connecté à une session de bureau, et l’ordinateur doit être allumé et disponible. La tâche ne réveille pas un ordinateur en veille ou éteint. Une exécution manquée est traitée une seule fois à la prochaine ouverture de Marginalia, sans rejouer chaque occurrence manquée.

La liste indique **Sur cet ordinateur** quand la tâche système est installée. Sur un autre ordinateur avec le coffre synchronisé, choisissez **Configurer sur cet ordinateur**. Utilisez **Pause**, **Reprendre**, le crayon ou l’icône de corbeille pour gérer une tâche. La demande enregistrée suit les approbations d’accès habituelles de Marginalia ; une tâche de l’ordinateur n’envoie ni ne publie rien par elle-même.

Pour les vérifications côté système d’exploitation et les noms exacts des tâches, consultez [Tâches planifiées de l’ordinateur](../../../features/system-scheduled-jobs.md).
