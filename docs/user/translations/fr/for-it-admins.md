# Pour le service informatique et les administrateurs

*Traduction rédigée avec l’IA et pas encore relue par un locuteur natif. La page anglaise fait foi. Les captures d’écran montrent l’interface en anglais.*

**En bref :** Marginalia est une extension Obsidian pour ordinateur qui s’exécute sur le poste de chaque personne. Il n’y a pas de serveur Marginalia. Les licences sont vérifiées hors ligne. Avec une licence Pro ou Team, un fichier `policy.json` peut définir l’accès, les services d’IA, les connecteurs, les catalogues, un modèle Word et un guide de rédaction pour tous les utilisateurs d’un ordinateur.

## Ce qu’il faut approuver

| Élément | Détail |
| --- | --- |
| Où il s’exécute | Obsidian pour ordinateur sous macOS, Windows ou Linux |
| Trafic réseau | Uniquement vers le service d’IA, les comptes et les services de recherche configurés par une personne ou par la politique |
| Serveurs de l’éditeur | Aucun pendant l’exécution. Les vérifications de licence se font hors ligne. |
| Identifiants | Magasin d’identifiants du système d’exploitation (Trousseau, Windows Data Protection, Linux Secret Service) |
| Connexion Microsoft | Autorisations Graph déléguées ; l’accès en écriture à la messagerie et à l’agenda sert uniquement à enregistrer des brouillons et à ajouter des réservations dans l’agenda de la personne. Les messages des canaux Teams et les transcriptions de réunions nécessitent le consentement d’un administrateur. |
| Connexion Google | Gmail et Drive en lecture seule ; événements d’agenda pour les réservations dans l’agenda de la personne |

## Verrouiller les réglages avec une politique

Placez `policy.json` dans un dossier que les comptes ordinaires ne peuvent pas modifier :

| Système | Chemin |
| --- | --- |
| macOS | `/Library/Application Support/Marginalia/policy.json` |
| Windows | `C:\ProgramData\Marginalia\policy.json` |
| Linux | `/etc/marginalia/policy.json` |

```json
{
  "organization": "Contoso",
  "contact": "it-help@contoso.com",
  "maxAccessLevel": "askFirst",
  "allowedEngines": ["builtin", "opencode"],
  "allowedProviderHosts": ["llm.contoso.internal"],
  "connectors": "listed",
  "allowedConnectors": ["gmail"],
  "blockedFolders": ["C:\\HR"],
  "allowMarketplaces": false,
  "allowImageGeneration": false,
  "requiredWordTemplate": "C:\\ProgramData\\Marginalia\\templates\\memo.dotx",
  "requiredStyleGuide": "C:\\ProgramData\\Marginalia\\writing-guide.md"
}
```

Les personnes voient **Géré par Contoso** dans les réglages et ne peuvent pas assouplir ces réglages. Chaque réglage est facultatif.

<details>
<summary>Tous les réglages de la politique</summary>

| Réglage | Effet |
| --- | --- |
| `organization`, `contact` | Affichés dans les réglages, avec la personne à contacter pour une modification |
| `maxAccessLevel` | Accès le plus large autorisé : `readOnly`, `askFirst`, `vault` ou `fullComputer` |
| `allowedEngines` | `builtin`, `opencode`, `claude` (Claude Code), `codex` |
| `allowedProviderHosts` | Adresses de services d’IA autorisées ; un domaine autorise aussi ses sous-domaines ; `localhost` autorise un modèle local |
| `connectors`, `allowedConnectors` | `none`, `any` ou `listed` |
| `blockedFolders` | Chemins complets toujours masqués pour Marginalia |
| `allowMarketplaces` | `false` bloque l’ajout, l’installation et la mise à jour d’extensions de catalogue |
| `allowImageGeneration` | `false` désactive la création d’images |
| `requiredWordTemplate` | Chemin complet d’un fichier `.dotx` ou `.docx` pour les nouveaux documents Word générés. Marginalia ne le remplace pas par un autre modèle si ce fichier est introuvable ou si le contenu ne peut pas y être placé. La création de documents Word vierges, les autres modèles Word et l’éditeur Word enrichi intégré sont indisponibles tant que cette règle est définie ; les personnes peuvent demander à Marginalia de créer un document à partir d’un contenu. |
| `requiredStyleGuide` | Chemin complet d’un fichier texte ou Markdown en UTF-8, jusqu’à 64 Kio. Marginalia l’inclut dans les instructions de rédaction de l’agent. S’il ne peut pas lire le fichier, il demande à l’agent d’arrêter la rédaction et de demander au service informatique de le corriger. Vérifiez la conformité du texte généré ; il s’agit d’une consigne, pas d’un validateur de style automatique. |

Marginalia lit le fichier au démarrage et quand quelqu’un choisit **Vérifier à nouveau** dans les réglages. Démarrez une nouvelle conversation après avoir modifié une règle de rédaction pour que son agent reçoive les nouvelles instructions. Définissez `MARGINALIA_POLICY_FILE` pour utiliser un autre chemin. Un fichier illisible applique les réglages les plus stricts jusqu’à sa correction. Les réglages bloqués sont mis de côté, pas supprimés.

Conservez le modèle et le guide dans un emplacement géré par le service informatique et lisible par chaque compte. Ces règles de rédaction s’appliquent aux documents générés par Marginalia et aux instructions de ses agents ; elles ne contrôlent pas les fichiers créés dans d’autres applications ou avec d’autres outils.
Un chemin de fichier obligatoire non valide bloque le flux de rédaction concerné jusqu’à ce que le service informatique corrige l’entrée de la politique.
</details>

<details>
<summary>Politique sans licence</summary>

L’application d’une politique nécessite une licence Pro ou Team sur cet ordinateur. Sans licence, les réglages affichent la politique comme **Non appliqué**.
</details>

## Déployer sur de nombreux ordinateurs

1. Copiez le dossier `marginalia` du ZIP de la version dans le dossier `.obsidian/plugins/` de chaque coffre, ou demandez aux personnes de l’installer depuis les plugins communautaires.
2. Placez `policy.json`.
3. Donnez aux personnes l’adresse du service d’IA et la clé ou la connexion à utiliser.
4. Pour Pro ou Team, donnez à chaque personne la clé de licence. Elle fonctionne hors ligne.

Consultez [Vos propres modèles et réseaux](own-models-and-network.md) pour les proxys, les certificats et les réseaux fermés.

## Approbation des connexions Microsoft et Google

Votre locataire (tenant) peut exiger l’approbation d’un administrateur avant que les personnes puissent connecter un compte professionnel Microsoft. La page de connexion affiche les autorisations demandées. Approuvez l’application dans Microsoft Entra, ou bloquez-la, selon vos règles. Les messages des canaux Teams et les transcriptions de réunions ne sont demandés que si vous les avez approuvés.
