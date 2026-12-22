# Confidentialité et sécurité

*Traduction rédigée avec l’IA et pas encore relue par un locuteur natif. La page anglaise fait foi. Les captures d’écran montrent l’interface en anglais.*

**En bref :** Votre coffre reste sur votre ordinateur, mais **tout ce dont une demande a besoin est envoyé par Internet au service d’IA que vous avez choisi**. Cela inclut votre message, les fichiers que Marginalia lit et le contenu des e-mails ou de l’agenda qu’il récupère. Les conditions de ce service déterminent ce qu’il conserve. Le créateur de Marginalia n’en reçoit rien. **Vous êtes responsable de la sécurité de vos informations tant que Marginalia est installé sur votre ordinateur.**

## Ce qui est envoyé au modèle d’IA

À chaque demande, Marginalia envoie au service d’IA que vous avez connecté :

- votre message et les messages précédents de cette discussion ;
- le texte des fichiers que vous joignez ou que Marginalia ouvre pour répondre, parfois le fichier entier ; les pages PDF sans texte peuvent être envoyées sous forme d’images ;
- les résultats des outils : corps des e-mails, entrées d’agenda, fichiers en ligne, résultats de recherche et pages web lues ;
- les instructions propres à Marginalia, les compétences utilisées et les préférences de travail ou objectifs que vous avez enregistrés.

| Votre option d’IA | Qui la reçoit |
| --- | --- |
| Abonnement Claude (Claude Code) | Anthropic, selon les conditions de votre abonnement |
| Abonnement ChatGPT (Codex) | OpenAI, selon les conditions de votre abonnement |
| Clé d’API ou service de l’organisation | Ce fournisseur, selon ses conditions ou le contrat de votre organisation |
| Clé Google Gemini gratuite | Google. **Avec la formule gratuite, Google peut utiliser ce que vous envoyez pour améliorer ses produits. N’envoyez pas de travail confidentiel.** |
| Ollama, LM Studio ou un autre modèle sur votre ordinateur | Personne d’autre. Tout reste sur votre ordinateur. |

![The free Gemini setup warns that Google may use what you send on its free plan](../../images/setup-free-key.png)

Le fournisseur peut journaliser, stocker ou examiner ce que vous envoyez, dans la mesure où ses conditions le permettent. Marginalia ne peut ni contrôler ni supprimer ce qu’un fournisseur conserve. Lisez les conditions de votre fournisseur avant d’envoyer des documents sensibles.

## Autres échanges réseau

| Échange | Ce qui est envoyé |
| --- | --- |
| Comptes connectés (Google, Microsoft, applications de travail) | Des requêtes de votre ordinateur vers ce service, avec votre connexion |
| Recherche web et lecture de pages | Les mots recherchés, ou l’adresse de la page |
| Recherche scientifique et Federal Register | Les mots recherchés |
| Transcription, si vous l’activez | L’enregistrement, vers le service de reconnaissance vocale choisi. Avec un serveur Whisper sur votre ordinateur, il reste sur votre ordinateur. |
| Installation de Claude Code, Codex ou OpenCode | Des téléchargements depuis l’éditeur de ce programme |
| Catalogues d’extensions | Des téléchargements depuis le catalogue que vous avez ajouté |
| Le créateur de Marginalia | **Rien.** Ni données d’utilisation, ni fichiers, ni prompts, ni vérification de licence |

## Ce qui peut mal tourner

Évaluez lucidement ces risques avant d’utiliser Marginalia pour un travail sensible :

- **Votre ordinateur est la frontière de sécurité.** Toute personne ou tout programme pouvant utiliser votre compte sur l’ordinateur peut lire votre coffre, vos discussions et les réglages de Marginalia. Quand Marginalia est ouvert, cela inclut les clés utilisées par ses outils. Un logiciel malveillant sur votre ordinateur contourne toutes les protections ci-dessous.
- **Les documents, e-mails et pages web peuvent contenir des instructions cachées.** Un texte écrit pour piloter l’IA (« injection de prompt ») peut tenter de lui faire révéler ou envoyer vos informations. Les cartes d’approbation et les niveaux d’accès réduisent ce risque. Ils ne le suppriment pas.
- **Les niveaux d’accès ne sont pas un bac à sable.** **Me demander d’abord**, **Coffre uniquement**, les dossiers privés et les cartes d’approbation sont des contrôles internes à Marginalia, pas une protection du système d’exploitation. Avec **Accès complet**, les agents de Marginalia peuvent faire une grande partie de ce que vous pouvez faire sur l’ordinateur.
- **Les modules complémentaires s’exécutent avec vos droits.** Les extensions, compétences et connecteurs installés depuis des catalogues ou fournis par d’autres personnes peuvent lire des données et agir. N’installez que ce en quoi vous avez confiance.
- **Les copies se propagent.** Un coffre synchronisé envoie vos discussions et fichiers à votre service de synchronisation. Les exports, lots partagés, rapports d’erreur et journaux de débogage peuvent contenir des prompts et du texte de documents. Lisez-les avant de les partager.
- **Les clés peuvent être exposées.** Sous Linux sans trousseau, les clés enregistrées ne sont pas verrouillées. Une clé collée dans une discussion ou une note est envoyée au service d’IA et enregistrée dans votre coffre.
- **Les réponses de l’IA peuvent être fausses.** Vérifiez les sources avant de vous fier à un résultat ou de le partager.

## Absence de responsabilité

Marginalia est fourni en l’état, sans garantie d’aucune sorte. **Les créateurs de Marginalia déclinent toute responsabilité** en cas de perte, de divulgation ou de mauvaise utilisation de vos informations, ou pour les actions de Marginalia, des services d’IA ou des comptes que vous connectez. Tant que Marginalia est installé sur votre ordinateur, vous êtes responsable de la sécurité de vos informations. Cela comprend les services d’IA et comptes que vous connectez, les accès que vous accordez, les modules que vous installez, ce que vous envoyez et la sécurité de votre ordinateur. Consultez les [Conditions d’utilisation](https://marginalia-plugin.com/terms) et la [Déclaration de confidentialité](https://marginalia-plugin.com/privacy).

## Réduire vos risques

![The access button at the bottom right of chat, with its three levels](../../images/access-menu.png)

- Pour un travail confidentiel, utilisez un modèle sur votre ordinateur ou le service approuvé par votre organisation.
- Gardez le niveau d’accès sur **Me demander d’abord** ou **Coffre uniquement**, sauf si une tâche exige davantage.
- Placez les dossiers sensibles sous **Paramètres → Niveau d’accès → Fichiers et dossiers privés**.
- Lisez chaque carte d’approbation avant de l’approuver, surtout pour tout ce qui envoie, téléverse ou lit une page web.
- Ne connectez que les comptes dont une tâche a besoin. Déconnectez-les une fois terminé.
- Gardez les clés dans les formulaires des paramètres, jamais dans une discussion ou une note.

<details>
<summary>Où sont conservées les clés et les connexions</summary>

Chaque clé, jeton et mot de passe est verrouillé dans le magasin d’identifiants de l’ordinateur : le Trousseau sur Mac, la protection des données Windows ou le Secret Service sous Linux. Un coffre synchronisé sur un autre ordinateur ne peut pas les ouvrir et vous demande de vous reconnecter. Sous Linux sans trousseau, les paramètres vous avertissent que les clés ne sont pas protégées.

Pendant que Marginalia fonctionne, ses outils reçoivent les clés nécessaires dans des fichiers privés que ses agents ne peuvent pas lire. Ces fichiers sont supprimés à la fermeture de Marginalia. Tout programme exécuté sous votre compte pourrait les lire tant que Marginalia est ouvert. Claude Code, Codex et OpenCode reçoivent les clés dont ils ont besoin pour la session.
</details>

<details>
<summary>Statistiques d’utilisation</summary>

Marginalia tient des décomptes quotidiens de votre utilisation, par exemple le type de tâche, le niveau d’accès ou le moteur d’IA. Ce sont des décomptes et des catégories, pas le texte de vos demandes ou fichiers. Les décomptes sont activés par défaut, restent sur cet ordinateur (hors du coffre, donc non synchronisés) et sont conservés 90 jours. Désactivez-les sous **Paramètres → Marginalia → Statistiques d’utilisation → Compter comment j’utilise Marginalia**. Rien n’est partagé, sauf si vous exportez les décomptes ou choisissez de les envoyer par e-mail.
</details>

<details>
<summary>Tâches planifiées et travail sans surveillance</summary>

Une tâche planifiée envoie sa demande à votre service d’IA à l’heure prévue, sans que vous la surveilliez. Les demandes d’approbation lors d’une exécution sans surveillance sont refusées, pas approuvées. Gardez des demandes planifiées précises et vérifiez leurs résultats.
</details>

## Signaler un problème de sécurité

Utilisez la fonction privée de GitHub **Security → Report a vulnerability** sur le dépôt Marginalia, ou écrivez au support. Ne publiez pas les problèmes de sécurité en public.
