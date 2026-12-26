# Connecter des comptes et des services extérieurs

*Traduction rédigée avec l’IA et pas encore relue par un locuteur natif. La page anglaise fait foi. Les captures d’écran montrent l’interface en anglais.*

**En bref (Pro ou Team) :** connectez-vous dans **Paramètres → Marginalia → Connecteurs → Connecter vos comptes**, choisissez **Vérifier les connecteurs**, puis essayez une petite demande dans une nouvelle discussion.

Marginalia peut utiliser vos propres notes sans connexion à un compte professionnel. La messagerie, les agendas, les fichiers en ligne et les applications de travail connectés nécessitent **Pro ou Team**. Ajoutez une connexion quand vous voulez qu’une tâche utilise l’un de ces services. Une connexion GitHub et la recherche intégrée dans des sources de recherche sont disponibles dans Free ; consultez [Free, Pro et Team](plans-and-data.md).

## Connecter un compte

1. Ouvrez **Paramètres → Marginalia → Connecteurs → Connecter vos comptes**. Choisissez le service puis **Connecter**. Terminez la connexion dans le navigateur et examinez les autorisations demandées.
2. Revenez dans Marginalia et choisissez **Vérifier les connecteurs**. Cela vérifie que le service connecté fournit réellement des outils ; la connexion dans le navigateur seule n’est pas un test complet.
3. Commencez une **nouvelle discussion** et essayez une petite demande de lecture, par exemple trouver un e-mail récent, les événements de demain dans l’agenda ou un fichier Drive précis. Ce n’est qu’ensuite qu’il faut utiliser la connexion pour une tâche plus importante ou une tâche planifiée.

![Exemple de vérification des connexions avec des résultats fonctionnels et d’autres à examiner ; vos connecteurs disponibles seront différents](../../images/connectors-check.png)

![Les connexions dans le panneau Extensions et compétences de la discussion](../../images/connections-panel.png)

Le menu **…** sous la zone de message contient **Connexions** pour voir quels outils extérieurs sont activés. La connexion aux comptes et la vérification des connexions se trouvent dans **Paramètres → Marginalia → Connecteurs**.

## Quelle connexion choisir

| Votre service | Commencez ici |
| --- | --- |
| Gmail, Google Agenda, Google Drive | **Google** |
| Outlook, Calendrier Microsoft, OneDrive et services professionnels pris en charge | **Microsoft** ; choisissez une connexion professionnelle/scolaire ou personnelle |
| Notion, Jira, Dropbox, Linear et autres applications de travail listées | Le service nommé sous **Connecter vos comptes** |
| Un fournisseur de messagerie avec accès IMAP | **Autre messagerie** et un mot de passe d’application ou un mot de passe de passerelle (bridge) |
| Un service sans choix direct | **Connecteurs des places de marché** ou **Ajouter un connecteur** |

IMAP est un mode de connexion pour lire les e-mails, et un mot de passe d’application est un mot de passe distinct délivré par le fournisseur de messagerie. MCP est le protocole de connecteurs utilisé par certains outils extérieurs. Vous n’avez pas besoin de configurer MCP pour utiliser un bouton de compte intégré.

Votre organisation devra peut-être approuver une connexion. Certaines versions exigent que la personne qui distribue Marginalia enregistre une application de connexion Google ou Microsoft avant que ces boutons fonctionnent. Consultez [Account registration and permissions](../../../ACCOUNT_CONNECTION_SETUP.md) pour la configuration exacte, les portées (scopes) et les étapes d’enregistrement côté développeur. N’envoyez jamais de secret client ni de mot de passe de compte dans la discussion.

## Utiliser une connexion dans une demande

Nommez la source et la limite : `Regarde l’agenda d’aujourd’hui et les e-mails des dernières 24 heures. Donne-moi les trois éléments qui demandent une action, avec les liens vers les originaux.` Si vous voulez que Marginalia rédige ou modifie quelque chose, dites-le explicitement et examinez l’action proposée. Les services connectés ont des capacités de lecture et d’écriture différentes ; **Vérifier les connecteurs** et une petite tâche montrent ce qui est disponible dans votre configuration.
