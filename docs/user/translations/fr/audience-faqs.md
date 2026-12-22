# Questions par type de travail

*Traduction rédigée avec l’IA et pas encore relue par un locuteur natif. La page anglaise fait foi. Les captures d’écran montrent l’interface en anglais.*

**En bref :** Trouvez votre type de travail ci-dessous. Chaque réponse commence par l’essentiel, puis donne le détail. Marginalia est le plus utile quand votre travail aboutit à un document dont d’autres dépendent et que vous devez montrer d’où vient chaque affirmation. Il ne peut pas soustraire vos documents au service d’IA que vous choisissez : pour un travail sensible, utilisez un modèle sur votre propre ordinateur.

## Langues (pour tous)

<details>
<summary>Dans quelles langues Marginalia fonctionne-t-il ?</summary>

L’interface propose dix langues : anglais, allemand, japonais, coréen, français, espagnol, portugais du Brésil, chinois simplifié, chinois traditionnel et arabe. La traduction reste partielle : certains écrans sont encore en anglais. Les pages d’aide traduites ont été rédigées avec l’IA et n’ont pas encore été relues par un locuteur natif. Choisissez une langue sous **Paramètres → Marginalia → Langue**. Par défaut, Marginalia suit la langue d’Obsidian. Les réponses et les nouveaux documents peuvent utiliser toute langue que votre modèle d’IA maîtrise bien.
</details>

<details>
<summary>Peut-il lire des sources dans une langue que je ne lis pas ?</summary>

Oui, si votre modèle d’IA maîtrise cette langue. Marginalia lit le texte du fichier. Demandez une traduction pour comprendre : il garde le passage original à côté de la traduction pour que vous puissiez vérifier. La qualité dépend du modèle ; faites vérifier les passages importants par une personne qui maîtrise la langue.
</details>

<details>
<summary>Puis-je avoir les réponses dans une langue et les documents dans une autre ?</summary>

Oui. Un seul réglage de langue contrôle l’interface, les réponses et les nouveaux documents. Ouvrez **Autres choix de langue** sous **Paramètres → Marginalia → Langue** pour régler séparément les réponses et les documents. Vous pouvez aussi demander une langue dans n’importe quelle demande ponctuelle.
</details>

<details>
<summary>Gère-t-il les noms écrits dans d’autres alphabets ?</summary>

Oui. Demandez à Marginalia de translittérer les noms, par exemple des noms arabes ou cyrilliques en lettres latines, et de garder l’orthographe d’origine à côté de chacun. Précisez le système de romanisation voulu si votre organisation en impose un.
</details>

## Chercheurs OSINT et enquêteurs

Vous collectez des sources ouvertes, conservez leur provenance et avez besoin de constats qui résistent à la contestation.

<details>
<summary>Garde-t-il la provenance de chaque élément de preuve ?</summary>

Oui. Chaque page web lue par Marginalia est enregistrée avec son adresse finale et l’heure de récupération, et les citations sont vérifiées par rapport à la page ouverte. Demandez chaque affirmation avec sa source et son passage exact. Une citation vérifiée montre que la page l’a dit, pas que la page dit vrai.
</details>

<details>
<summary>Peut-il retrouver une page modifiée ou disparue ?</summary>

Souvent. Marginalia peut chercher la copie enregistrée la plus proche dans la Wayback Machine d’Internet Archive. Demandez la copie archivée et sa date de capture.
</details>

<details>
<summary>Masque-t-il mon identité quand il lit le web ?</summary>

Non. Les pages web sont récupérées depuis la connexion réseau de votre ordinateur, et votre fournisseur d’IA voit vos demandes. Appliquez vos propres mesures de sécurité opérationnelle, comme un réseau approuvé ou un VPN, avant d’enquêter sur des cibles sensibles.
</details>

<details>
<summary>Peut-il lire des captures d’écran, des images et des vidéos ?</summary>

Les images et captures d’écran, oui, avec un modèle capable de lire les images. L’audio, oui, une fois la **Transcription** activée dans les paramètres : Marginalia transforme l’enregistrement en texte et travaille à partir de celui-ci. L’image des vidéos, non ; la piste sonore d’un `.mp4` peut être transcrite, et les fichiers de sous-titres (`.srt`, `.vtt`) sont lus comme du texte.
</details>

<details>
<summary>Plusieurs modèles peuvent-ils vérifier mutuellement leurs constats ?</summary>

Oui, dans Pro. **Recherche par agents** fait chercher des modèles de différents éditeurs qui se contredisent mutuellement, en conservant chaque passage source. Utilisez-la quand vous avez besoin de vérifications indépendantes, et lisez vous-même les sources clés.
</details>

## Universitaires et chercheurs

Vous explorez la littérature, lisez des articles et avez besoin de citations défendables.

<details>
<summary>Quelles sources scientifiques peut-il interroger ?</summary>

OpenAlex, Crossref, PubMed et arXiv sont intégrés sans connexion, dans toutes les formules. Semantic Scholar fonctionne avec une clé gratuite. Il peut rechercher une publication par DOI, identifiant PubMed ou identifiant arXiv, et enregistrer les PDF en libre accès dans `Marginalia/Papers`. Scopus et Web of Science ne sont pas intégrés.
</details>

<details>
<summary>Va-t-il inventer des citations ?</summary>

Il est conçu pour ne pas le faire, mais vérifiez quand même. Les résultats de recherche proviennent des sources elles-mêmes, fusionnés par DOI ou identifiant, et une source en échec est nommée, pas comblée. Demandez à Marginalia d’ancrer chaque citation dans un passage, puis ouvrez vous-même les articles clés.
</details>

<details>
<summary>Fonctionne-t-il avec Zotero, BibTeX ou LaTeX ?</summary>

Pas directement. Il n’y a pas de connexion Zotero, et les fichiers `.bib` et `.tex` ne sont pas lus comme tels ; enregistrez une copie en `.txt` pour la lire. Marginalia écrit en Word, PDF et Markdown ; demandez le source LaTeX dans une note si vous en avez besoin.
</details>

<details>
<summary>Puis-je l’utiliser avec des données de recherche sur des personnes ?</summary>

Seulement si votre avis éthique et vos règles de données autorisent l’envoi de ces données à votre service d’IA. Le contenu d’une demande va à ce service. Un modèle exécuté sur votre propre ordinateur garde les données en local.
</details>

## Étudiants

Vous lisez, écrivez et apprenez, souvent avec un petit budget.

<details>
<summary>Puis-je l’utiliser gratuitement ?</summary>

Oui. Free ne demande aucune licence. Associez-le à une clé Google Gemini gratuite ou à un modèle gratuit sur votre ordinateur. Avec la formule gratuite de Google, Google peut utiliser ce que vous envoyez pour améliorer ses produits ; n’envoyez donc pas de travail privé.
</details>

<details>
<summary>Ai-je le droit de l’utiliser pour mes cours ?</summary>

Vérifiez d’abord les règles de votre établissement et de votre enseignant. Les règles sur l’usage de l’IA varient. Marginalia peut expliquer, vérifier votre raisonnement et indiquer des sources ; ce que vous avez le droit de rendre dépend de votre cours.
</details>

<details>
<summary>Peut-il m’aider à apprendre, pas seulement donner des réponses ?</summary>

Oui. Sous **…** sous la zone de message → **Préférences de discussion…**, choisissez **Apprends-moi** pour plus d’explications.

![Chat preferences: Teach me, Standard, or Terse](../../images/chat-preferences.png)

Vous pouvez aussi demander à Marginalia de vous guider sur votre écriture plutôt que de la réécrire, ou lancer **Marginalia: S’entraîner au « et alors ? »** depuis la palette de commandes.
</details>

## Auteurs et rédacteurs

Vous rédigez des textes longs, les révisez et voulez garder votre propre voix.

<details>
<summary>Mon manuscrit servira-t-il à entraîner une IA ?</summary>

Marginalia ne s’entraîne pas dessus, et je ne le reçois jamais. Les conditions de votre fournisseur d’IA déterminent s’il s’entraîne sur ce que vous envoyez. Beaucoup de formules payantes et professionnelles ne le font pas ; certaines formules gratuites le font. Un modèle sur votre propre ordinateur garde votre manuscrit en local.
</details>

<details>
<summary>Peut-il travailler sur un livre entier ?</summary>

Travaillez chapitre par chapitre. Chaque modèle a une limite à ce qu’il peut lire en une fois. Tenez un court fichier de notes avec les personnages, les termes et les décisions, et joignez-le à chaque chapitre pour garder la cohérence.
</details>

<details>
<summary>Va-t-il écraser mon brouillon ?</summary>

Non, par défaut. **Conserver les originaux** est activé : les modifications d’un document existant vont dans une nouvelle version. Dans la relecture Word, chaque modification est suivie et vous l’acceptez ou la refusez.
</details>

<details>
<summary>Peut-il lire les fichiers EPUB, Scrivener ou Final Draft ?</summary>

Pas directement. Exportez d’abord en Word, PDF ou texte brut.
</details>

## Journalistes

Vous vérifiez des affirmations dans l’urgence et protégez vos sources.

<details>
<summary>Puis-je protéger des sources confidentielles ?</summary>

Seulement en tenant leurs documents à l’écart de l’IA dans le cloud. Tout ce qui figure dans une demande va à votre service d’IA. Pour les documents de sources, utilisez un modèle exécuté sur votre propre ordinateur, placez les dossiers de sources sous **Fichiers et dossiers privés** et gardez le niveau d’accès sur **Me demander d’abord**.
</details>

<details>
<summary>Peut-il vérifier les faits d’un brouillon ?</summary>

Oui. Joignez le brouillon et les sources, et demandez chaque affirmation factuelle avec le passage qui l’étaye, ou une mention indiquant qu’aucun n’a été trouvé. Il ne peut pas confirmer des faits absents de ses sources. La décision vous revient.
</details>

<details>
<summary>Peut-il transcrire des entretiens ?</summary>

Oui, une fois la **Transcription** activée dans les paramètres (gratuite dans toutes les formules). Choisissez un modèle de reconnaissance vocale : un service hébergé comme OpenAI ou Groq, ou un serveur Whisper sur votre propre ordinateur pour que l’enregistrement ne le quitte jamais. Demandez ensuite la transcription d’un enregistrement de votre coffre (jusqu’à 25 Mo). Les transcriptions automatiques comprennent mal les noms, les chiffres et les paroles qui se chevauchent : vérifiez chaque citation par rapport à l’enregistrement avant de publier.
</details>

<details>
<summary>Peut-il lire des sites d’information payants ?</summary>

Non. Il lit les pages que votre ordinateur peut atteindre sans connexion. Enregistrez en PDF ou HTML les articles auxquels vous avez accès et joignez-les.
</details>

## Éditeurs et traducteurs

Vous gardez une terminologie cohérente et montrez chaque modification.

<details>
<summary>Tient-il un glossaire ?</summary>

Oui, dans toutes les formules. Le contrôle terminologique conserve les termes approuvés et vérifie un texte par rapport à eux. Joignez votre glossaire en Word, Excel ou CSV.
</details>

<details>
<summary>Peut-il relire une traduction par rapport à l’original ?</summary>

Oui. La relecture de traduction compare la source et la traduction pour repérer les omissions, les ajouts, les glissements de sens et les dérives terminologiques. La traduction littérale conserve la structure pour une vérification ligne à ligne. Une personne qui maîtrise la langue doit approuver le texte final.
</details>

<details>
<summary>Lit-il les fichiers XLIFF, TMX ou d’autres outils de TAO ?</summary>

Pas directement. Exportez des tableaux bilingues en Word, Excel ou CSV depuis votre outil de traduction.
</details>

<details>
<summary>Mes modifications peuvent-elles afficher mon nom comme relecteur ?</summary>

Oui. Renseignez **Votre nom sur les modifications suivies** sous **Paramètres → Marginalia → Ma façon de travailler**.
</details>

## Développeurs

Vous voulez savoir comment il fonctionne, l’étendre ou y connecter vos outils.

<details>
<summary>Est-il open source ?</summary>

Oui. Le code source de l’édition Free est sous licence Apache 2.0. Les fonctions payantes sont activées par une clé de licence hors ligne.
</details>

<details>
<summary>Peut-il utiliser Claude Code, Codex ou OpenCode ?</summary>

Oui. Choisissez-en un sous **Paramètres → Marginalia → Moteur de discussion**, ou utilisez le moteur intégré avec n’importe quel service compatible OpenAI. Les outils et autorisations propres à Marginalia fonctionnent avec chacun.
</details>

<details>
<summary>Puis-je ajouter des serveurs MCP, des extensions et des compétences ?</summary>

Oui. Les compétences et les catalogues d’extensions fonctionnent dans toutes les formules (tapez `/plugin marketplace add owner/repo`). Les serveurs MCP des extensions installées ou d’OpenCode fonctionnent dans Free. Ajouter une adresse MCP ou une commande locale dans les paramètres nécessite Pro. La connexion GitHub est en lecture seule et gratuite.
</details>

<details>
<summary>Est-ce un assistant de programmation ?</summary>

Pas principalement. Il est conçu pour les documents, la recherche et la relecture. Pour le code, utilisez Claude Code, Codex ou votre IDE. Marginalia peut lire des fichiers de code et les expliquer.
</details>

## Graphistes et concepteurs pour l’impression

Vous créez des mises en page destinées à l’impression ou à l’écran.

<details>
<summary>Ses PDF sont-ils prêts pour un imprimeur ?</summary>

Non. Marginalia crée des PDF pour la lecture et le partage. Ils n’ont ni couleurs CMJN, ni fond perdu, ni traits de coupe, ni contrôle en amont. Utilisez votre logiciel de mise en page pour les fichiers prêts à imprimer.
</details>

<details>
<summary>Peut-il lire les fichiers InDesign, Illustrator ou Photoshop ?</summary>

Non. Exportez d’abord en PDF, PNG, JPG ou SVG. Il lit les images avec un modèle capable de les lire, et le SVG comme du texte.
</details>

<details>
<summary>Peut-il suivre ma charte graphique ou mon style maison ?</summary>

Oui, dans Pro. Joignez votre modèle Word, ou demandez l’un des profils de conception. Free utilise le style par défaut et peut utiliser un vrai modèle Word.
</details>

<details>
<summary>À qui appartiennent les images générées ?</summary>

Les conditions de votre fournisseur d’images en décident. La création d’images (Pro) utilise le fournisseur que vous avez choisi. Vérifiez ses conditions d’usage commercial avant d’imprimer des images générées.
</details>

## Analystes politiques, du renseignement et d’entreprise

Vous pesez les preuves, mettez les conclusions à l’épreuve et informez les décideurs.

<details>
<summary>Prend-il en charge l’analyse structurée ?</summary>

Oui, dans toutes les formules. Demandez des hypothèses concurrentes, une vérification des hypothèses de travail, des explications alternatives ou un niveau de confiance. Ce sont des méthodes, pas des preuves ; vous jugez le résultat.
</details>

<details>
<summary>Peut-il vérifier les chiffres d’un rapport à l’autre ?</summary>

Oui. Demandez-lui de rapprocher les chiffres, les définitions et les dates entre les sources. Avec Pro, le Python fourni produit des statistiques et des graphiques reproductibles à partir de vos données.
</details>

<details>
<summary>Puis-je l’utiliser sur un réseau fermé ou dédié ?</summary>

Il peut fonctionner entièrement hors ligne avec un serveur de modèles interne, et les clés de licence sont vérifiées hors ligne. Votre droit de l’utiliser sur un réseau donné dépend des règles de sécurité de votre organisation. Consultez [Vos propres modèles et réseaux](own-models-and-network.md).
</details>

## Professionnels du droit et de la conformité

Vous étudiez des règles et avez besoin de la formulation exacte.

<details>
<summary>Quelles sources juridiques sont intégrées ?</summary>

Le Federal Register, sans clé, et les décisions de justice de CourtListener, avec un jeton gratuit. Westlaw et Lexis ne sont pas intégrés.
</details>

<details>
<summary>Est-ce un conseil juridique ?</summary>

Non. Marginalia peut trouver et citer des sources et comparer des documents. Une personne qualifiée doit examiner toute conclusion juridique.
</details>

<details>
<summary>Puis-je l’utiliser avec des documents confidentiels ou de clients ?</summary>

Seulement si vos obligations professionnelles et envers vos clients autorisent leur envoi à votre service d’IA. Utilisez le service approuvé par votre organisation ou un modèle local, et gardez les dossiers clients privés.
</details>

## Managers et chefs d’équipe (Team)

Vous prenez des notes sur votre équipe et préparez des évaluations équitables.

<details>
<summary>Va-t-il noter ou classer mes collaborateurs ?</summary>

Non. Marginalia ne note ni ne classe jamais les personnes à partir de leur activité, comme les e-mails envoyés ou les tickets clos. Les notations sont uniquement celles que vous enregistrez. Les brouillons d’évaluation n’utilisent que les notes que vous avez approuvées, chacune reliée à sa source.
</details>

<details>
<summary>Où sont conservées mes notes sur les personnes ?</summary>

Dans votre coffre, sous `Marginalia/Year Notes/`. Les Year Notes privées sont chiffrées sur votre ordinateur et jamais envoyées à l’IA. Les notes que vous incluez dans une demande vont à votre service d’IA ; respectez donc les règles de votre organisation sur les dossiers du personnel.
</details>

<details>
<summary>Mon équipe peut-elle partager des documents grâce à lui ?</summary>

Oui. Les dossiers partagés associent votre coffre à un lecteur réseau et fusionnent les modifications Word sous forme de suivi des modifications au nom de chaque collègue. Consultez [Outils Team](team-features.md).
</details>
