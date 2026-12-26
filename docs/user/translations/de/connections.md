# Konten und externe Dienste verbinden

*Mit KI erstellte Übersetzung, noch nicht von Muttersprachlern geprüft. Maßgeblich ist die englische Fassung. Die Screenshots zeigen die englische Oberfläche.*

**Kurz gesagt (Pro oder Team):** Verbinden Sie unter **Einstellungen → Marginalia → Konnektoren → Ihre Konten verbinden**, wählen Sie **Konnektoren prüfen** und probieren Sie dann eine kleine Anfrage in einem neuen Chat aus.

Marginalia kann Ihre eigenen Notizen ohne Verbindung zu einem Arbeitskonto nutzen. Verbundene E-Mail, Kalender, Cloud-Dateien und Arbeits-Apps erfordern **Pro oder Team**. Fügen Sie eine Verbindung hinzu, wenn eine Aufgabe einen dieser Dienste nutzen soll. Eine GitHub-Verbindung und die integrierte Recherchesuche sind in Free verfügbar; siehe [Free, Pro und Team](plans-and-data.md).

## Ein Konto verbinden

1. Öffnen Sie **Einstellungen → Marginalia → Konnektoren → Ihre Konten verbinden**. Wählen Sie den Dienst und **Verbinden**. Schließen Sie die Anmeldung im Browser ab und prüfen Sie die angeforderten Berechtigungen.
2. Kehren Sie zu Marginalia zurück und wählen Sie **Konnektoren prüfen**. Dabei wird geprüft, ob der verbundene Dienst tatsächlich Werkzeuge bereitstellt; die Anmeldung im Browser allein ist noch kein vollständiger Test.
3. Starten Sie einen **neuen Chat** und probieren Sie eine kleine Leseanfrage, zum Beispiel eine aktuelle E-Mail finden, die Termine von morgen oder eine bestimmte Drive-Datei. Erst danach nutzen Sie die Verbindung für eine größere Aufgabe oder eine geplante Aufgabe.

![Ein Beispiel für eine Verbindungsprüfung mit funktionierenden Ergebnissen und solchen, die Aufmerksamkeit brauchen; Ihre verfügbaren Konnektoren sehen anders aus](../../images/connectors-check.png)

![Verbindungen im Bereich für Plugins und Skills des Chats](../../images/connections-panel.png)

Das Menü **…** unter dem Eingabefeld enthält **Verbindungen**; dort sehen Sie, welche externen Werkzeuge eingeschaltet sind. Kontoanmeldung und Verbindungsprüfung finden Sie unter **Einstellungen → Marginalia → Konnektoren**.

## Welche Verbindung Sie wählen

| Ihr Dienst | Hier beginnen |
| --- | --- |
| Gmail, Google Calendar, Google Drive | **Google** |
| Outlook, Microsoft-Kalender, OneDrive und unterstützte Arbeitsdienste | **Microsoft**; wählen Sie die Anmeldung mit Geschäfts-/Schulkonto oder persönlichem Konto |
| Notion, Jira, Dropbox, Linear und andere aufgeführte Arbeits-Apps | Der genannte Dienst unter **Ihre Konten verbinden** |
| Ein E-Mail-Anbieter mit IMAP-Zugang | **Andere E-Mail** und ein App-Passwort oder Bridge-Passwort |
| Ein Dienst ohne eigene Auswahl | **Konnektoren aus den Marktplätzen** oder **Konnektor hinzufügen** |

IMAP ist eine Verbindung zum Lesen von E-Mails, und ein App-Passwort ist ein separates Passwort, das der E-Mail-Anbieter ausstellt. MCP ist das Konnektor-Protokoll, das manche externe Werkzeuge nutzen. Sie müssen MCP nicht einrichten, um eine integrierte Kontoschaltfläche zu nutzen.

Unter Umständen muss Ihre Organisation eine Anmeldung genehmigen. Bei manchen Builds muss die Person, die Marginalia verteilt, eine Google- oder Microsoft-Anmelde-App registrieren, bevor diese Schaltflächen funktionieren. Die genaue Einrichtung, die Berechtigungsbereiche und die Schritte zur Registrierung finden Sie unter [Kontoregistrierung und Berechtigungen](../../../ACCOUNT_CONNECTION_SETUP.md). Senden Sie kein Client-Geheimnis und kein Kontopasswort im Chat.

## Eine Verbindung in einer Anfrage nutzen

Nennen Sie die Quelle und die Grenze: `Look at today's calendar and the last 24 hours of email. Give me the three items needing action, with links to the originals.` Soll Marginalia etwas entwerfen oder ändern, sagen Sie das ausdrücklich und prüfen Sie die vorgeschlagene Aktion. Verbundene Dienste können unterschiedlich viel lesen und schreiben; **Konnektoren prüfen** und eine kleine Aufgabe zeigen, was in Ihrer Einrichtung verfügbar ist.
