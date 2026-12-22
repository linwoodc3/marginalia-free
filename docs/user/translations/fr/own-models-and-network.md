# Vos propres modèles, réseaux d’entreprise et réseaux fermés

*Traduction rédigée avec l’IA et pas encore relue par un locuteur natif. La page anglaise fait foi. Les captures d’écran montrent l’interface en anglais.*

**En bref :** Marginalia fonctionne sans compte Anthropic ou OpenAI, dans toutes les formules. Ajoutez votre service sous **Paramètres → Marginalia → Fournisseurs d’API**. Derrière un proxy d’entreprise, Marginalia trouve généralement seul le proxy et les certificats de votre organisation. Sinon, définissez-les sous **Réseau et recherche web**.

## Connecter votre propre modèle

Ouvrez **Paramètres → Marginalia → Fournisseurs d’API → Ajouter un fournisseur**, ou **Ajouter un modèle sur cet ordinateur**. Choisissez un préréglage s’il en existe un adapté, saisissez l’adresse et la clé fournies par votre fournisseur ou votre organisation, puis testez. Envoyez un court bonjour dans une nouvelle discussion avant le vrai travail.

| Vous avez | Choisissez | Clé nécessaire |
| --- | --- | --- |
| Azure OpenAI | Préréglage Azure OpenAI | Oui |
| Amazon Bedrock | Préréglage Amazon Bedrock | Oui |
| Mistral | Préréglage Mistral | Oui |
| Ollama, LM Studio ou llama.cpp sur cet ordinateur | **Ajouter un modèle sur cet ordinateur** | Non |
| Un serveur de modèles interne au travail | **Ajouter un fournisseur** avec son adresse | Seulement si votre serveur en exige une |
| Tout service qui accepte le format de discussion d’OpenAI | **Ajouter un fournisseur** | Généralement |

Pour un modèle sur votre ordinateur, le choix **L’IA tourne sur cet ordinateur** au premier lancement cherche Ollama ou LM Studio et continue de vérifier jusqu’à ce qu’un modèle soit prêt.

![La configuration du premier lancement cherche un modèle sur cet ordinateur](../../images/setup-local-model.png)

<details>
<summary>Serveurs internes qui utilisent http:// simple</summary>

Marginalia utilise HTTPS pour internet. Pour un serveur de modèles sur le réseau de votre organisation qui utilise `http://` simple, activez l’accès au réseau privé sous **Réseau et recherche web**. Ne le faites que sur un réseau de confiance.
</details>

<details>
<summary>La liste des modèles s’est chargée, mais la discussion échoue</summary>

Une liste de modèles prouve que l’adresse et la clé fonctionnent, pas qu’un modèle peut répondre. Utilisez le bouton de test, puis un court bonjour. Causes fréquentes : l’ID du modèle est erroné (404), la clé n’a pas l’accès (401 ou 403), ou vous avez atteint une limite d’utilisation (429).
</details>

## Réseaux d’entreprise : proxy et certificats

Au démarrage, Marginalia lit votre proxy dans les réglages réseau de l’ordinateur, ainsi que les certificats de votre organisation dans le trousseau du Mac, le magasin de certificats de Windows ou le paquet de certificats de Linux. Si une requête échoue avec une erreur de certificat, il les relit et réessaie une fois.

Si cela échoue encore, ouvrez **Paramètres → Marginalia → Réseau et recherche web** et définissez :

- **Proxy :** l’adresse du proxy fournie par votre service informatique. Les fichiers de proxy automatique (PAC) ne sont pas pris en charge ; demandez l’adresse simple au service informatique.
- **Ne pas utiliser le proxy pour :** les adresses internes qui ne doivent pas passer par le proxy.
- **Faire confiance aux certificats de cet ordinateur** ou **Fichier de certificat supplémentaire :** pour les réseaux qui inspectent le trafic sécurisé.
- **Tester une adresse :** vérifie une adresse avec ces réglages.

## Recherche web

Choisissez un **Service de recherche** sous **Réseau et recherche web** : SearXNG (un serveur de recherche que vous ou votre organisation exploitez ; sans clé), Brave Search ou Tavily (chacun avec votre propre clé). Lire une page web ne nécessite aucun service de recherche. La recherche scientifique intégrée fonctionne sans aucun d’eux.

<details>
<summary>Ce qu’envoie une recherche</summary>

Une recherche n’envoie que la requête ; elle est donc autorisée à tous les niveaux d’accès. Lire une page peut transmettre du texte dans l’adresse ; cela suit donc votre niveau d’accès : une demande est faite d’abord avec **Me demander d’abord**, et c’est autorisé avec **Accès complet**.
</details>

## Transcription

Marginalia peut transformer des enregistrements en texte avec un modèle de reconnaissance vocale. C’est gratuit dans toutes les formules et désactivé tant que vous ne choisissez pas de modèle.

1. Ajoutez le fournisseur sous **Paramètres → Marginalia → Fournisseurs d’API**, s’il n’y figure pas encore.
2. Ouvrez **Paramètres → Marginalia → Transcription**. Choisissez le fournisseur et tapez le nom du modèle, par exemple `whisper-1`, `gpt-4o-transcribe` ou `whisper-large-v3`.
3. Dans la discussion, demandez : « Transcris Interviews/ana.m4a et enregistre la transcription. »

Les enregistrements peuvent être au format mp3, m4a, wav, webm, mp4, mpeg, ogg ou flac, jusqu’à 25 Mo. Les transcriptions enregistrées vont dans `Marginalia/Transcripts` et sont marquées comme transcriptions automatiques.

<details>
<summary>Quels services fonctionnent, et où va l’enregistrement</summary>

Tout service qui accepte le format de transcription d’OpenAI (`POST …/audio/transcriptions`) fonctionne : OpenAI, Azure OpenAI via une passerelle compatible, Groq, et les serveurs Whisper locaux comme faster-whisper-server ou un serveur whisper.cpp. Un service hébergé reçoit l’enregistrement entier selon ses conditions. Un serveur sur votre ordinateur ou votre réseau le garde chez vous.

Pour un enregistrement plus long, découpez-le en parties de moins de 25 Mo ou enregistrez-le à un débit plus faible. Les transcriptions automatiques comprennent mal les noms, les nombres, les accents et les paroles qui se chevauchent ; vérifiez les citations par rapport à l’enregistrement.
</details>

## Réseaux fermés (isolés)

Marginalia peut fonctionner entièrement hors ligne avec un serveur de modèles interne :

- Les clés de licence sont vérifiées sur votre ordinateur et ne contactent jamais de serveur.
- Les versions Free et Pro contiennent tout ce dont elles ont besoin ; rien n’est téléchargé au premier démarrage.
- La recherche web nécessite un service de recherche. Sur un réseau avec accès à internet via un proxy, Brave Search ou Tavily fonctionne avec votre propre clé, en utilisant les certificats trouvés par Marginalia. Sur un réseau entièrement fermé, seul un serveur SearXNG interne fonctionne, et il ne cherche que dans ce qui se trouve sur votre réseau. Lire une page dont vous avez l’adresse ne nécessite aucun service de recherche.
- La recherche scientifique, les connexions aux comptes et la création d’images nécessitent des services joignables depuis votre réseau. La transcription fonctionne avec un serveur Whisper sur votre réseau.

Votre service informatique peut verrouiller les réglages pour tout le monde ; consultez [Pour le service informatique et les administrateurs](for-it-admins.md).
