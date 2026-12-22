# Outils Pro

*Traduction rédigée avec l’IA et pas encore relue par un locuteur natif. La page anglaise fait foi. Les captures d’écran montrent l’interface en anglais.*

**En bref :** Avec une clé Pro ou Team, la plupart des outils Pro s’utilisent en les demandant dans la discussion. Les comptes connectés, les tâches planifiées et la création d’images demandent chacun une étape de configuration. Vérifiez chaque résultat avant de le partager.

| Vous voulez | Faites ceci | Configuration préalable |
| --- | --- | --- |
| Utiliser la messagerie, l’agenda, Drive, OneDrive ou des applications de travail | Nommez la source dans votre demande | [Connecter le compte](connections.md) |
| Exécuter une demande chaque jour ou chaque semaine | **…** sous la zone de message → **Tâches planifiées** | [Tâches planifiées](scheduled-jobs.md) |
| Combiner les commentaires de plusieurs relecteurs | Joignez chaque fichier Word renvoyé et demandez à Marginalia de combiner les relectures | Aucune |
| Étudier une question en profondeur | Palette de commandes → **Marginalia: Recherche par agents**, ou **Enquêter sur une question** | Aucune ; plus de modèles donnent plus de vérifications indépendantes |
| Utiliser un style de conception ou votre modèle maison | Demandez le style, ou joignez votre modèle | **Paramètres → Niveau d’accès → Modèle Word** (facultatif) |
| Créer une image | Demandez une image | **Paramètres → Création d’images** |
| Réaliser une vidéo explicative | **Créer** → **Vidéo ou animation** | Aucune |
| Analyser des données avec des statistiques et des graphiques | Joignez les données et demandez l’analyse | La version Pro avec Python |

## Plusieurs relecteurs sur un document

Joignez chaque copie relue du fichier Word, puis demandez par exemple : `Combine these three reviews. Show where reviewers agree, where they conflict, and what I need to decide.` Marginalia trie les commentaires, garde qui a dit quoi et peut rédiger une copie combinée avec suivi des modifications au nom de chaque relecteur. Il peut aussi rédiger une lettre de réponse. Vous tranchez chaque point.

<details>
<summary>Ce que fait Free à la place</summary>

Free relit un fichier Word avec un seul relecteur : ouvrez le fichier, choisissez **Relire avec l’IA**, puis acceptez ou refusez chaque modification proposée. La combinaison de plusieurs relecteurs, les registres de relecture et les lettres de réponse nécessitent Pro.
</details>

## Recherche plus poussée

- **Enquêter sur une question** effectue jusqu’à quatre tours dans Pro et s’arrête plus tôt quand un tour ne trouve rien de nouveau. Free effectue un tour.
- **Recherche par agents** fait chercher plusieurs modèles qui se contredisent mutuellement, en conservant chaque passage source. Utilisez-la quand la réponse compte et que vous voulez des vérifications indépendantes.
- **Explorateur de preuves** transforme les sources d’une réponse en page interactive où chaque affirmation renvoie à son passage exact.

<details>
<summary>Limites à connaître</summary>

Plus de tours et de modèles coûtent plus cher auprès de votre fournisseur d’IA. Chaque citation est vérifiée par rapport au fichier ou à la page que l’agent a ouvert : cela montre que la citation est réelle, pas que la source a raison. Lisez vous-même les sources clés avant de vous y fier.
</details>

## Styles de conception, images et vidéos

- **Profils de conception et styles maison :** Free utilise le style par défaut. Pro vous laisse choisir n’importe quel style ou appliquer votre propre modèle Word.
- **Images :** choisissez un fournisseur et un modèle d’images sous **Paramètres → Marginalia → Création d’images**. Les images sont enregistrées dans `Marginalia/Images`. Pour montrer des données, utilisez des graphiques, pas des images générées.
- **Vidéos :** choisissez **Créer → Vidéo ou animation**. Chaque source d’une vidéo doit être un vrai fichier ou une vraie page avec des citations exactes, sinon la création s’arrête.

<details>
<summary>Création d’images sur un réseau fermé</summary>

La création d’images nécessite un modèle d’images que votre ordinateur peut joindre. Sur un réseau fermé, utilisez un serveur d’images interne qui accepte le format d’images d’OpenAI. La politique de votre organisation peut désactiver la création d’images.
</details>

## Analyse Python

La version Pro pour votre ordinateur inclut le Python propre à Marginalia, avec un ensemble fixe de paquets d’analyse. Marginalia utilise uniquement ce Python, jamais celui déjà présent sur votre ordinateur, pour que les résultats soient reproductibles. Vérifiez-le sous **Paramètres → Marginalia → Moteur de discussion → Vérifier la configuration**.

<details>
<summary>Ce qui fonctionne sans Python</summary>

Tout le reste. Marginalia lit et écrit les PDF, fichiers Word, Excel, PowerPoint, CSV, e-mails et images sans Python. Python ajoute les statistiques, les graphiques tirés de données et des outils de fichiers plus poussés.
</details>

## Politique d’organisation

Les équipes informatiques peuvent verrouiller des réglages comme le niveau d’accès le plus large, les services d’IA autorisés et les connecteurs. Consultez [Pour l’informatique et les administrateurs](for-it-admins.md).
