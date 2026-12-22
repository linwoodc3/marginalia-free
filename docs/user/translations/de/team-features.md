# Team-Werkzeuge

*Mit KI erstellte Übersetzung, noch nicht von Muttersprachlern geprüft. Maßgeblich ist die englische Fassung. Die Screenshots zeigen die englische Oberfläche.*

**Kurz gesagt:** Team ergänzt eine Startseite für Führungskräfte, Jahresnotizen, ein Teamjournal und gemeinsame Ordner. Öffnen Sie die Seite für Führungskräfte mit **Manager** in der Leiste unter dem Eingabefeld. Marginalia bewertet oder reiht nie Personen für Sie; Bewertungen bleiben Ihre Entscheidung.

## Manager-Start

Klicken Sie auf **Manager** unter dem Eingabefeld oder führen Sie **Marginalia: Manager-Start** aus der Befehlspalette aus. Wählen Sie einen von vier Einstiegen:

| Auswahl | Was Sie bekommen |
| --- | --- |
| **Was mich heute braucht** | Was auf Sie wartet, was fällig ist und was Sie nach oben schulden, mit Quellen |
| **Einzelgespräch vorbereiten** | Bis zu fünf Themen zum Ansprechen, offene Nachfassaktionen in beide Richtungen und Notizen seit dem letzten Gespräch |
| **Etwas über jemanden notieren** | Beginnen Sie mit einer Zeile oder einer eingefügten E-Mail; stimmen Sie einer aufgeräumten Notizkarte zu, um sie zu speichern |
| **Beurteilungssaison** | Ein Beurteilungsentwurf, der nur auf Notizen beruht, denen Sie zugestimmt haben; jede Aussage ist mit ihrem Eintrag verlinkt |

![Manager steht auch im Menü mit Chatoptionen unter dem Eingabefeld](../../images/chat-options-manager.png)

Über diese Einstiege wird nichts gesendet, geplant oder gelöscht. Jeder Notiz stimmen Sie zu, bevor sie in die Unterlagen kommt.

<details>
<summary>Notizen der letzten 90 Tage finden</summary>

Der Manager-Start kann die relevanten Notizen, Dateien und E-Mails der letzten 90 Tage nach Erfolgen oder Rückmeldungen durchsuchen, die Ihnen vielleicht entgangen sind. Er schlägt nur Kandidaten mit ihren Quellen vor. Nichts kommt in die bestätigten Unterlagen, bevor Sie zustimmen. Ihr Posteingang wird nur durchsucht, wenn Sie diesen Rückblick wählen.
</details>

## Jahresnotizen

Die Jahresnotizen sind die Unterlagen hinter dem Manager-Start: datierte Notizen über Personen, Teams oder Projekte, jeweils mit dem ursprünglichen Wortlaut und der Quelle. Sie liegen in Ihrem Vault unter `Marginalia/Year Notes/`.

- **Schnell erfassen.** Eine Zeile reicht. Marginalia schlägt eine Formulierung und eine Kategorie vor und behält Ihr Original daneben.
- **Erst zustimmen, dann zählt es.** Nur bestätigte Notizen können einen Beurteilungsentwurf stützen.
- **Korrigieren statt überschreiben.** Eine bestätigte Notiz wird nie geändert; eine Korrektur wird als neuer Vorschlag gespeichert.

<details>
<summary>Private Jahresnotizen</summary>

Führen Sie **Marginalia: Private Jahresnotizen öffnen** aus, für Notizen, die nicht in die Arbeitsunterlagen sollen. Sie werden auf diesem Computer verschlüsselt, nie an eine KI gesendet und nach fünf Minuten ohne Aktivität gesperrt. Legen Sie bei der ersten Nutzung ein Passwort mit mindestens 12 Zeichen fest und speichern Sie den Wiederherstellungscode in einem Passwortmanager. **Es gibt keine Wiederherstellung durch Administratoren:** Ohne Ihr Passwort oder den Wiederherstellungscode lassen sich die Notizen nicht öffnen. Wer den Wiederherstellungscode und die verschlüsselte Datei hat, kann sie lesen; halten Sie den Code daher geheim.
</details>

<details>
<summary>Was Marginalia mit Personenunterlagen nicht tut</summary>

Es bewertet, reiht oder benotet keine Personen anhand von Aktivität wie gesendeten E-Mails oder geschlossenen Tickets. Es leitet keine Stimmung und keine Fähigkeiten aus dem Ton von E-Mails ab. Fehlende Notizen sind kein Beleg für schwache Leistung. Bewertungen sind nur das, was Sie selbst eintragen.
</details>

## Teamjournal

Richten Sie es unter **Einstellungen → Marginalia → Mein Team** ein: Wählen Sie einen Ordner für **Personennotizen**, optional eine **Notiz mit Teamliste**, Ihre **Bewertungsskala** und unter **Das Geschäftsjahr beginnt im** den Beginn Ihres Geschäftsjahres. Ältere Markdown-Personennotizen bleiben lesbar und werden nicht umgeschrieben.

## Gemeinsame Ordner

Koppeln Sie einen Vault-Ordner mit einem Ordner auf einem freigegebenen Netzlaufwerk: **Einstellungen → Marginalia → Gemeinsamer Ordner**, dann legen Sie **Ordner auf dem freigegebenen Laufwerk**, **Ordner in Ihrem Vault** und **Ihr Name für Kollegen** fest. Sie arbeiten weiter in Ihrem eigenen Vault und veröffentlichen, wenn Sie so weit sind.

| Status | Bedeutung | Aktion |
| --- | --- | --- |
| Neuere Version verfügbar | Jemand aus dem Team hat veröffentlicht | **Neueste Version holen** |
| Ihre Kopie ist neuer | Sie haben sie geändert | **Veröffentlichen** |
| Beide geändert | Sie haben beide bearbeitet | **Zusammenführen** oder beide behalten |

Führen Sie **Marginalia: Gemeinsame Dateien: gemeinsamen Ordner prüfen** aus, um jede Datei zu sehen; Dateien, die Aufmerksamkeit brauchen, stehen oben.

<details>
<summary>Wie das Zusammenführen funktioniert und was geschützt ist</summary>

- **Word-Dateien:** Die Änderungen einer Kollegin oder eines Kollegen kommen als nachverfolgte Änderungen in deren Namen an. Ihre Formatierung und unveränderte Absätze bleiben genau gleich.
- **Textdateien:** Getrennte Änderungen werden sauber zusammengeführt; überlappende Änderungen bleiben mit Markierungen nebeneinander stehen.
- **Andere Dateien:** **Beide behalten** speichert die gemeinsame Kopie neben Ihrer.

Veröffentlichen wird abgelehnt, wenn sich die gemeinsame Kopie seit Ihrem letzten Abruf geändert hat. Neueste Version holen wird abgelehnt, wenn Sie unveröffentlichte Änderungen haben. Zusammenführen speichert vorher eine Sicherung in `Marginalia/Shared backups`. Bei jedem Veröffentlichen bleibt die ersetzte Version auf dem Laufwerk erhalten.
</details>

<details>
<summary>Tipps zum Laufwerk</summary>

Nutzen Sie ein Netzlaufwerk. Cloud-synchronisierte Ordner wie OneDrive oder Dropbox können Konfliktkopien erzeugen; die Einstellungen warnen, wenn der Ordner danach aussieht. Die Berechtigungen des Laufwerks selbst bestimmen, wer Dateien lesen oder ändern kann. Marginalia zeigt, wer eine Datei geöffnet hat, auch in Word, kann aber niemanden aussperren.
</details>
