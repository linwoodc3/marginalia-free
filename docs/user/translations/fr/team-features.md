# Outils Team

*Traduction rédigée avec l’IA et pas encore relue par un locuteur natif. La page anglaise fait foi. Les captures d’écran montrent l’interface en anglais.*

**En bref :** Team ajoute une page d’accueil du manager, Year Notes, un journal d’équipe et des dossiers partagés. Ouvrez la page du manager avec **Manager** dans la bande sous la zone de message. Marginalia ne note ni ne classe jamais les personnes à votre place ; les notations restent votre décision.

## Accueil du manager

Cliquez sur **Manager** sous la zone de message, ou lancez **Marginalia: Accueil du manager** depuis la palette de commandes. Choisissez l’un des quatre points de départ :

| Choix | Ce que vous obtenez |
| --- | --- |
| **Ce qui m’attend aujourd’hui** | Ce qui attend votre action, ce qui arrive à échéance et ce que vous devez à votre hiérarchie, avec les sources |
| **Préparer un entretien individuel** | Jusqu’à cinq sujets à aborder, les suivis en attente dans les deux sens et les notes depuis la dernière réunion |
| **Noter quelque chose à propos de quelqu’un** | Partez d’une ligne ou d’un e-mail collé ; approuvez une fiche de note propre pour l’enregistrer |
| **Période des évaluations** | Un brouillon d’évaluation construit uniquement à partir des notes que vous avez approuvées, chaque affirmation étant reliée à sa fiche |

![Manager is also in the chat options menu under the message box](../../images/chat-options-manager.png)

Rien n’est envoyé, planifié ou supprimé depuis ces points de départ. Vous approuvez chaque note avant qu’elle rejoigne le dossier.

<details>
<summary>Retrouver les notes des 90 derniers jours</summary>

L’accueil du manager peut parcourir les notes, fichiers et e-mails pertinents des 90 derniers jours pour repérer des réussites ou des retours que vous auriez manqués. Il propose seulement des candidats avec leurs sources. Rien n’entre dans le dossier approuvé avant que vous l’approuviez. Il ne passe pas votre boîte de réception au crible, sauf si vous choisissez cette recherche rétrospective.
</details>

## Year Notes

Year Notes est le dossier sur lequel s’appuie l’accueil du manager : des notes datées sur des personnes, des équipes ou des projets, chacune avec sa formulation d’origine et sa source. Il se trouve dans votre coffre, sous `Marginalia/Year Notes/`.

- **Notez vite.** Une ligne suffit. Marginalia propose une formulation et une catégorie, et conserve votre texte d’origine à côté.
- **Approuvez avant que ça compte.** Seules les notes approuvées peuvent étayer un brouillon d’évaluation.
- **Corrigez, n’écrasez pas.** Une note approuvée n’est jamais modifiée ; une correction est enregistrée comme nouvelle suggestion.

<details>
<summary>Year Notes privées</summary>

Lancez **Marginalia: Ouvrir les Year Notes privées** pour les notes que vous ne voulez pas dans le dossier de travail. Elles sont chiffrées sur cet ordinateur, jamais envoyées à l’IA, et se verrouillent après cinq minutes d’inactivité. À la première utilisation, définissez un mot de passe d’au moins 12 caractères et enregistrez le code de récupération dans un gestionnaire de mots de passe. **Aucune récupération par un administrateur n’est possible :** sans votre mot de passe ni le code de récupération, les notes ne peuvent pas être ouvertes. Toute personne disposant du code de récupération et du fichier chiffré peut les lire ; gardez donc ce code pour vous.
</details>

<details>
<summary>Ce que Marginalia ne fera pas avec les dossiers des personnes</summary>

Il ne note, ne classe ni n’évalue les personnes à partir de leur activité, comme les e-mails envoyés ou les tickets clos. Il ne devine ni l’humeur ni les compétences d’après le ton des e-mails. L’absence de notes ne prouve pas une mauvaise performance. Les notations sont uniquement celles que vous enregistrez vous-même.
</details>

## Journal d’équipe

Configurez-le sous **Paramètres → Marginalia → Mon équipe** : choisissez un dossier **Notes sur les personnes**, une **Note de liste d’équipe** facultative, votre **Échelle de notation** et le mois indiqué dans **L’exercice commence en**. Les anciennes notes Markdown sur les personnes restent lisibles et ne sont pas réécrites.

## Dossiers partagés

Associez un dossier du coffre à un dossier sur un lecteur réseau partagé : **Paramètres → Marginalia → Dossier partagé**, puis renseignez **Dossier du lecteur partagé**, **Dossier de votre coffre** et **Votre nom pour vos collègues**. Vous continuez à travailler dans votre propre coffre et publiez quand vous êtes prêt.

| État | Signification | Action |
| --- | --- | --- |
| Nouvelle version disponible | Un collègue a publié | **Obtenir la dernière version** |
| Votre copie est plus récente | Vous l’avez modifiée | **Publier** |
| Modifié des deux côtés | Vous l’avez modifiée tous les deux | **Fusionner**, ou conserver les deux |

Lancez **Marginalia: Fichiers partagés : vérifier le dossier partagé** pour voir chaque fichier, ceux qui demandent votre attention en premier.

<details>
<summary>Comment fonctionne la fusion, et ce qui est protégé</summary>

- **Fichiers Word :** les modifications d’un collègue arrivent sous forme de suivi des modifications à son nom. Votre mise en forme et les paragraphes non modifiés restent strictement identiques.
- **Fichiers texte :** les modifications distinctes fusionnent proprement ; les modifications qui se chevauchent sont conservées côte à côte avec des marqueurs.
- **Autres fichiers :** **Conserver les deux** enregistre la copie partagée à côté de la vôtre.

La publication est refusée si la copie partagée a changé depuis votre dernière récupération. Obtenir la dernière version est refusé si vous avez des modifications non publiées. La fusion enregistre d’abord une sauvegarde dans `Marginalia/Shared backups`. Chaque publication conserve la version remplacée sur le lecteur.
</details>

<details>
<summary>Conseils pour le lecteur</summary>

Utilisez un lecteur réseau. Les dossiers synchronisés dans le cloud, comme OneDrive ou Dropbox, peuvent créer des copies en conflit ; les paramètres vous avertissent quand le dossier semble en être un. Les droits du lecteur lui-même déterminent qui peut lire ou modifier les fichiers. Marginalia indique qui a un fichier ouvert, y compris dans Word, mais ne peut empêcher personne d’y accéder.
</details>
