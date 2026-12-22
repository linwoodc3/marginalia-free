# Datenschutz und Sicherheit

*Mit KI erstellte Übersetzung, noch nicht von Muttersprachlern geprüft. Maßgeblich ist die englische Fassung. Die Screenshots zeigen die englische Oberfläche.*

**Kurz gesagt:** Ihr Vault bleibt auf Ihrem Computer, aber **alles, was eine Anfrage braucht, wird über das Internet an den KI-Dienst gesendet, den Sie gewählt haben**. Dazu gehören Ihre Nachricht, die Dateien, die Marginalia liest, und E-Mail- oder Kalenderinhalte, die es abruft. Was dieser Dienst aufbewahrt, bestimmen seine Bedingungen. Der Hersteller von Marginalia erhält davon nichts. **Solange Marginalia auf Ihrem Computer installiert ist, sind Sie für die Sicherheit Ihrer Informationen verantwortlich.**

## Was an das KI-Modell gesendet wird

Bei jeder Anfrage sendet Marginalia an den KI-Dienst, den Sie verbunden haben:

- Ihre Nachricht und die früheren Nachrichten dieser Unterhaltung;
- den Text von Dateien, die Sie anhängen oder die Marginalia für die Antwort öffnet, manchmal die ganze Datei; PDF-Seiten ohne Text werden eventuell als Bilder gesendet;
- Ergebnisse von Werkzeugen: E-Mail-Texte, Kalendereinträge, Cloud-Dateien, Suchergebnisse und gelesene Webseiten;
- Marginalias eigene Anweisungen, die genutzten Skills und gespeicherte Arbeitsvorlieben oder Ziele.

| Ihre KI-Option | Wer es erhält |
| --- | --- |
| Claude-Abo (Claude Code) | Anthropic, zu den Bedingungen Ihres Abos |
| ChatGPT-Abo (Codex) | OpenAI, zu den Bedingungen Ihres Abos |
| API-Schlüssel oder Dienst der Organisation | Dieser Anbieter, zu seinen Bedingungen oder nach dem Vertrag Ihrer Organisation |
| Kostenloser Google-Gemini-Schlüssel | Google. **Im kostenlosen Plan kann Google Ihre gesendeten Inhalte zur Verbesserung seiner Produkte nutzen. Senden Sie keine vertraulichen Arbeitsinhalte.** |
| Ollama, LM Studio oder ein anderes Modell auf Ihrem Computer | Niemand sonst. Es bleibt auf Ihrem Computer. |

![Die Einrichtung des kostenlosen Gemini-Schlüssels warnt, dass Google im kostenlosen Plan Ihre gesendeten Inhalte nutzen kann](../../images/setup-free-key.png)

Der Anbieter kann Ihre Inhalte protokollieren, speichern oder prüfen, soweit seine Bedingungen es erlauben. Marginalia kann nicht steuern oder löschen, was ein Anbieter aufbewahrt. Lesen Sie die Bedingungen Ihres Anbieters, bevor Sie vertrauliches Material senden.

## Weiterer Netzwerkverkehr

| Verkehr | Was gesendet wird |
| --- | --- |
| Verbundene Konten (Google, Microsoft, Arbeits-Apps) | Anfragen von Ihrem Computer an diesen Dienst mit Ihrer Anmeldung |
| Websuche und Lesen von Seiten | Die Suchbegriffe oder die Seitenadresse |
| Wissenschaftliche Suche und Suche im Federal Register | Die Suchbegriffe |
| Transkription, wenn Sie sie einschalten | Die Aufnahme, an den gewählten Sprache-zu-Text-Dienst. Mit einem Whisper-Server auf Ihrem Computer bleibt sie auf Ihrem Computer. |
| Installation von Claude Code, Codex oder OpenCode | Downloads vom Hersteller des jeweiligen Programms |
| Plugin-Marktplätze | Downloads vom Marktplatz, den Sie hinzugefügt haben |
| Der Hersteller von Marginalia | **Nichts.** Keine Nutzungsdaten, Dateien, Anfragen oder Lizenzprüfungen |

## Was schiefgehen kann

Schätzen Sie diese Risiken realistisch ein, bevor Sie Marginalia für vertrauliche Arbeit nutzen:

- **Ihr Computer ist die Sicherheitsgrenze.** Jede Person und jedes Programm, die Ihr Konto auf dem Computer nutzen können, können Ihren Vault, Ihre Unterhaltungen und die Einstellungen von Marginalia lesen. Solange Marginalia geöffnet ist, gilt das auch für die Schlüssel, die seine Werkzeuge nutzen. Schadsoftware auf Ihrem Computer hebelt jeden der folgenden Schutzmechanismen aus.
- **Dokumente, E-Mails und Webseiten können versteckte Anweisungen enthalten.** Text, der die KI steuern soll („Prompt-Injection“), kann versuchen, sie zum Preisgeben oder Senden Ihrer Informationen zu bringen. Zustimmungskarten und Zugriffsstufen verringern dieses Risiko. Sie beseitigen es nicht.
- **Zugriffsstufen sind keine Sandbox.** **Mich zuerst fragen**, **Nur Vault**, private Ordner und Zustimmungskarten sind Prüfungen innerhalb von Marginalia, kein Schutz durch das Betriebssystem. Mit **Vollzugriff** können die Agenten von Marginalia vieles tun, was Sie auf dem Computer tun können.
- **Erweiterungen laufen mit Ihren Berechtigungen.** Plugins, Skills und Konnektoren, die Sie von Marktplätzen oder anderen Personen installieren, können Daten lesen und Aktionen ausführen. Installieren Sie nur, was Sie für vertrauenswürdig halten.
- **Kopien verbreiten sich.** Ein synchronisierter Vault sendet Ihre Unterhaltungen und Dateien an Ihren Synchronisierungsdienst. Exporte, geteilte Pakete, Fehlerberichte und Debug-Protokolle können Anfragen und Dokumenttext enthalten. Lesen Sie sie, bevor Sie sie weitergeben.
- **Schlüssel können offengelegt werden.** Unter Linux ohne Schlüsselbund sind gespeicherte Schlüssel nicht gesperrt. Ein Schlüssel, den Sie in einen Chat oder eine Notiz einfügen, wird an den KI-Dienst gesendet und in Ihrem Vault gespeichert.
- **KI-Antworten können falsch sein.** Prüfen Sie die Quellen, bevor Sie sich auf ein Ergebnis verlassen oder es weitergeben.

## Keine Haftung

Marginalia wird ohne Mängelgewähr und ohne jegliche Garantie bereitgestellt. **Die Entwickler von Marginalia übernehmen keine Haftung** für Verlust, Offenlegung oder Missbrauch Ihrer Informationen oder für Aktionen von Marginalia, den KI-Diensten oder den Konten, die Sie verbinden. Solange Marginalia auf Ihrem Computer installiert ist, sind Sie für Ihre Informationssicherheit verantwortlich. Dazu gehören die KI-Dienste und Konten, die Sie verbinden, die Zugriffe, die Sie gewähren, die Erweiterungen, die Sie installieren, was Sie senden, und die Sicherheit Ihres Computers. Siehe die [Nutzungsbedingungen](https://marginalia-plugin.com/terms) und die [Datenschutzerklärung](https://marginalia-plugin.com/privacy).

## Ihr Risiko verringern

![Die Zugriffsschaltfläche unten rechts im Chat mit ihren drei Stufen](../../images/access-menu.png)

- Nutzen Sie für vertrauliche Arbeit ein Modell auf Ihrem Computer oder den genehmigten Dienst Ihrer Organisation.
- Lassen Sie die Zugriffsstufe auf **Mich zuerst fragen** oder **Nur Vault**, sofern eine Aufgabe nicht mehr braucht.
- Tragen Sie vertrauliche Ordner unter **Einstellungen → Zugriffsstufe → Private Dateien und Ordner** ein.
- Lesen Sie jede Zustimmungskarte, bevor Sie zustimmen, besonders bei allem, was etwas sendet, hochlädt oder eine Webseite liest.
- Verbinden Sie nur die Konten, die eine Aufgabe braucht. Trennen Sie sie, wenn Sie fertig sind.
- Bewahren Sie Schlüssel in den Formularen der Einstellungen auf, nie im Chat oder in Notizen.

<details>
<summary>Wo Schlüssel und Anmeldungen aufbewahrt werden</summary>

Jeder Schlüssel, jedes Token und jedes Passwort wird mit dem Anmeldedatenspeicher des Computers geschützt: Schlüsselbund auf dem Mac, Windows-Datenschutz oder Linux Secret Service. Ein synchronisierter Vault auf einem anderen Computer kann sie nicht öffnen und bittet Sie, sich erneut anzumelden. Unter Linux ohne Schlüsselbund warnen die Einstellungen, dass Schlüssel nicht geschützt sind.

Während Marginalia läuft, erhalten seine Werkzeuge die nötigen Schlüssel in privaten Dateien, die seine Agenten nicht lesen dürfen. Diese Dateien werden entfernt, wenn Marginalia geschlossen wird. Jedes Programm, das unter Ihrem Konto läuft, könnte sie lesen, solange Marginalia geöffnet ist. Claude Code, Codex und OpenCode erhalten die Schlüssel, die sie für die Sitzung brauchen.
</details>

<details>
<summary>Nutzungszahlen</summary>

Marginalia zählt täglich, wie Sie es nutzen, etwa welche Art von Aufgabe, welche Zugriffsstufe oder welche KI-Engine. Das sind Zahlen und Kategorien, nicht der Text Ihrer Anfragen oder Dateien. Die Zählung ist standardmäßig eingeschaltet, bleibt auf diesem Computer (außerhalb des Vaults, daher keine Synchronisierung) und wird 90 Tage aufbewahrt. Schalten Sie sie unter **Einstellungen → Marginalia → Nutzungszahlen → Zählen, wie ich Marginalia nutze** aus. Nichts wird geteilt, es sei denn, Sie exportieren die Zahlen oder schicken sie per E-Mail.
</details>

<details>
<summary>Geplante Aufgaben und unbeaufsichtigte Arbeit</summary>

Eine geplante Aufgabe sendet ihre Anfrage zur festgelegten Zeit an Ihren KI-Dienst, ohne dass Sie zusehen. Zustimmungsanfragen in einem unbeaufsichtigten Lauf werden abgelehnt, nicht genehmigt. Halten Sie geplante Anfragen eng gefasst und prüfen Sie ihre Ergebnisse.
</details>

## Ein Sicherheitsproblem melden

Nutzen Sie im Marginalia-Repository auf GitHub die private Funktion **Security → Report a vulnerability** oder schreiben Sie dem Support. Veröffentlichen Sie Sicherheitsprobleme nicht.
