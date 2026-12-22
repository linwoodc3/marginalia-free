# Installer, mettre à jour ou supprimer Marginalia

*Traduction rédigée avec l’IA et pas encore relue par un locuteur natif. La page anglaise fait foi. Les captures d’écran montrent l’interface en anglais.*

**En bref :** installez depuis les **Plugins communautaires** d’Obsidian ou depuis le ZIP d’une version. Pour mettre à jour une installation par ZIP, décompressez la nouvelle version **par-dessus** l’ancien dossier ; ne supprimez jamais le dossier d’abord, car vos réglages s’y trouvent. Supprimer Marginalia laisse vos notes et les fichiers qu’il a créés dans votre coffre.

## Ce qu’il vous faut

- **Obsidian pour ordinateur** sur Mac, Windows ou Linux. Marginalia ne fonctionne pas sur Obsidian mobile.
- **Un service d’IA :** un abonnement Claude ou ChatGPT, une clé d’API, le service de votre organisation, une clé Google Gemini gratuite ou un modèle sur votre ordinateur. Consultez [Choisir et connecter votre IA](ai-setup.md).
- **Rien d’autre pour un usage de base.** Vous n’avez besoin ni de Node, ni de Python, ni de npm, ni de LibreOffice, ni de Microsoft Office.

Pour une première installation, suivez [Installation et première discussion](getting-started.md).

## Mettre à jour

| Mode d’installation | Comment mettre à jour |
| --- | --- |
| **Plugins communautaires** d’Obsidian | **Paramètres → Plugins communautaires → Vérifier les mises à jour**, puis **Mettre à jour** à côté de Marginalia |
| ZIP d’une version | Fermez Obsidian. Décompressez la nouvelle version et copiez son dossier `marginalia` **par-dessus** `<vault>/.obsidian/plugins/marginalia`, en remplaçant les fichiers quand on vous le demande. Ouvrez Obsidian. |

Le premier démarrage après une mise à jour peut prendre quelques secondes de plus, le temps que Marginalia décompresse ses fichiers. Vos réglages, clés, conversations et compétences sont conservés.

<details>
<summary>Pourquoi ne pas supprimer l’ancien dossier d’abord ?</summary>

`<vault>/.obsidian/plugins/marginalia/data.json` contient vos réglages, vos connexions et votre clé de licence. Les ZIP des versions n’incluent pas ce fichier ; copier par-dessus le dossier le conserve donc. Supprimer le dossier le supprime. Si c’est déjà fait, collez à nouveau votre clé de licence et reconnectez votre service d’IA et vos comptes.
</details>

<details>
<summary>Vérifier votre version</summary>

Ouvrez **Paramètres → Plugins communautaires**. La version est affichée sous Marginalia. Indiquez-la quand vous demandez de l’aide.
</details>

## Utiliser Marginalia sur plusieurs ordinateurs

Installez Marginalia sur chaque ordinateur. Si votre coffre se synchronise entre ordinateurs, les réglages se synchronisent avec lui, mais pas les clés ni les connexions : chaque ordinateur vous demande de vous reconnecter. Cela protège vos clés si une copie du coffre est perdue.

## Supprimer Marginalia

1. Ouvrez **Paramètres → Plugins communautaires**, désactivez Marginalia, puis choisissez **Désinstaller** (ou supprimez `<vault>/.obsidian/plugins/marginalia`).
2. Vos notes restent. Les fichiers créés par Marginalia restent dans votre coffre, surtout dans le dossier `Marginalia`. Ne supprimez ce dossier que si vous n’en voulez plus.

<details>
<summary>Ce que Marginalia a pu ajouter hors du coffre</summary>

- **Tâches planifiées sur cet ordinateur :** mettez en pause ou supprimez chaque tâche dans **Tâches planifiées** avant de supprimer Marginalia, pour que le planificateur de l’ordinateur cesse d’ouvrir Obsidian.
- **Claude Code, Codex ou OpenCode :** si Marginalia en a installé un, il reste installé. Supprimez-le en suivant les instructions propres à ce programme.
- **Clés enregistrées :** stockées dans le magasin d’identifiants de l’ordinateur (Trousseau sur Mac, Windows Data Protection ou le trousseau Linux). Elles sont inutilisables sans Marginalia. Supprimez-y les entrées si vous le souhaitez.
- **Comptes connectés :** pour révoquer complètement l’accès, retirez Marginalia de la page des applications connectées de votre compte Google ou Microsoft.

</details>
