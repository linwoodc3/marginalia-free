# Für IT und Administratoren

*Mit KI erstellte Übersetzung, noch nicht von Muttersprachlern geprüft. Maßgeblich ist die englische Fassung. Die Screenshots zeigen die englische Oberfläche.*

**Kurz gesagt:** Marginalia ist ein Obsidian-Plugin für den Desktop, das auf dem Computer jeder Person läuft. Es gibt keinen Marginalia-Server. Lizenzen werden offline geprüft. Mit einer Pro- oder Team-Lizenz kann eine Datei `policy.json` für alle auf einem Computer Zugriff, KI-Dienste, Konnektoren, Marktplätze, eine Word-Vorlage und einen Schreibleitfaden festlegen.

## Was Sie genehmigen

| Punkt | Detail |
| --- | --- |
| Wo es läuft | Obsidian für den Desktop unter macOS, Windows oder Linux |
| Netzwerkverkehr | Nur zu dem KI-Dienst, den Konten und den Suchdiensten, die eine Person oder eine Richtlinie einrichtet |
| Server des Herstellers | Keine zur Laufzeit. Lizenzprüfungen erfolgen offline. |
| Anmeldedaten | Anmeldedatenspeicher des Betriebssystems (Schlüsselbund, Windows-Datenschutz, Linux Secret Service) |
| Microsoft-Anmeldung | Delegierte Graph-Berechtigungen; Schreibzugriff auf E-Mail und Kalender wird nur genutzt, um Entwürfe zu speichern und Platzhalter in den eigenen Kalender der Person einzutragen. Nachrichten in Teams-Kanälen und Besprechungstranskripte brauchen die Zustimmung eines Administrators. |
| Google-Anmeldung | Gmail und Drive nur lesend; Kalendertermine für Platzhalter im eigenen Kalender der Person |

## Einstellungen mit einer Richtlinie sperren

Legen Sie `policy.json` in einen Ordner, den normale Konten nicht ändern können:

| System | Pfad |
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

Die Nutzer sehen in den Einstellungen **Verwaltet von Contoso** und können diese Einstellungen nicht lockern. Jede Einstellung ist optional.

<details>
<summary>Alle Richtlinieneinstellungen</summary>

| Einstellung | Wirkung |
| --- | --- |
| `organization`, `contact` | Wird in den Einstellungen angezeigt, zusammen mit der Stelle, die man für eine Änderung fragt |
| `maxAccessLevel` | Weiteste erlaubte Zugriffsstufe: `readOnly`, `askFirst`, `vault` oder `fullComputer` |
| `allowedEngines` | `builtin`, `opencode`, `claude` (Claude Code), `codex` |
| `allowedProviderHosts` | Erlaubte Adressen von KI-Diensten; eine Domain erlaubt auch ihre Subdomains; `localhost` erlaubt ein lokales Modell |
| `connectors`, `allowedConnectors` | `none`, `any` oder `listed` |
| `blockedFolders` | Vollständige Pfade, die vor Marginalia immer verborgen sind |
| `allowMarketplaces` | `false` blockiert das Hinzufügen, Installieren und Aktualisieren von Marktplatz-Plugins |
| `allowImageGeneration` | `false` schaltet die Bilderstellung aus |
| `requiredWordTemplate` | Vollständiger Pfad zu einer `.dotx`- oder `.docx`-Datei für neu erzeugte Word-Dokumente. Marginalia setzt keine andere Vorlage ein, wenn diese Datei fehlt oder der Inhalt nicht hineinpasst. Solange diese Regel gilt, sind das Erstellen leerer Word-Dateien, andere Word-Vorlagen und der Word-Editor in der App nicht verfügbar; Nutzer können Marginalia bitten, aus Inhalten ein Dokument zu erstellen. |
| `requiredStyleGuide` | Vollständiger Pfad zu einer UTF-8-Text- oder Markdown-Datei, bis 64 KiB. Marginalia nimmt sie in die Schreibanweisungen des Agenten auf. Kann es die Datei nicht lesen, weist es den Agenten an, das Entwerfen zu beenden und die IT um eine Korrektur zu bitten. Prüfen Sie erzeugten Text auf Einhaltung; das ist eine Anleitung, keine maschinelle Stilprüfung. |

Marginalia liest die Datei beim Start und wenn jemand in den Einstellungen **Erneut prüfen** wählt. Starten Sie nach einer Änderung einer Schreibregel eine neue Unterhaltung, damit deren Agent die neuen Anweisungen erhält. Setzen Sie `MARGINALIA_POLICY_FILE`, um einen anderen Pfad zu nutzen. Ist die Datei nicht lesbar, gelten die strengsten Einstellungen, bis sie korrigiert ist. Gesperrte Einstellungen werden zurückgestellt, nicht gelöscht.

Legen Sie Vorlage und Leitfaden an einem von der IT verwalteten Ort ab, den jedes Konto lesen kann. Diese Schreibregeln gelten für die von Marginalia erzeugten Dokumente und die Anweisungen an den Agenten; sie steuern keine Dateien, die in anderen Anwendungen oder mit anderen Werkzeugen erstellt werden.
Ein ungültiger Pfad zu einer Pflichtdatei blockiert den betroffenen Schreibablauf, bis die IT den Eintrag in der Richtlinie korrigiert.
</details>

<details>
<summary>Richtlinie ohne Lizenz</summary>

Um eine Richtlinie anzuwenden, braucht der Computer eine Pro- oder Team-Lizenz. Ohne Lizenz zeigen die Einstellungen die Richtlinie als **Nicht angewendet**.
</details>

## Auf vielen Computern bereitstellen

1. Kopieren Sie den Ordner `marginalia` aus dem Release-ZIP in den Ordner `.obsidian/plugins/` jedes Vaults, oder lassen Sie die Nutzer es über die Community-Plugins installieren.
2. Legen Sie `policy.json` ab.
3. Geben Sie den Nutzern die Adresse des KI-Dienstes und den Schlüssel oder die Anmeldung, die sie nutzen sollen.
4. Für Pro oder Team geben Sie jeder Person den Lizenzschlüssel. Er funktioniert offline.

Proxys, Zertifikate und geschlossene Netzwerke behandelt [Eigene Modelle und Netzwerke](own-models-and-network.md).

## Genehmigung der Microsoft- und Google-Anmeldung

Ihr Mandant verlangt eventuell die Genehmigung eines Administrators, bevor Nutzer ein Microsoft-Arbeitskonto verbinden können. Die Anmeldeseite zeigt die angeforderten Berechtigungen. Genehmigen oder blockieren Sie die App in Microsoft Entra, wie Ihre Regeln es verlangen. Nachrichten in Teams-Kanälen und Besprechungstranskripte werden nur angefordert, wenn Sie sie genehmigt haben.
