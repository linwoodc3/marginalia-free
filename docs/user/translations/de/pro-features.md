# Pro-Werkzeuge

*Mit KI erstellte Übersetzung, noch nicht von Muttersprachlern geprüft. Maßgeblich ist die englische Fassung. Die Screenshots zeigen die englische Oberfläche.*

**Kurz gesagt:** Mit einem Pro- oder Team-Schlüssel nutzen Sie die meisten Pro-Werkzeuge, indem Sie im Chat danach fragen. Verbundene Konten, geplante Aufgaben und die Bilderstellung brauchen jeweils einen Einrichtungsschritt. Prüfen Sie jedes Ergebnis, bevor Sie es weitergeben.

| Sie möchten | So geht es | Vorher einrichten |
| --- | --- | --- |
| E-Mail, Kalender, Drive, OneDrive oder Arbeits-Apps nutzen | Nennen Sie die Quelle in Ihrer Anfrage | [Das Konto verbinden](connections.md) |
| Eine Anfrage täglich oder wöchentlich ausführen | **…** unter dem Eingabefeld → **Geplante Aufgaben** | [Geplante Aufgaben](scheduled-jobs.md) |
| Kommentare mehrerer Prüfer zusammenführen | Hängen Sie jede zurückgegebene Word-Datei an und bitten Sie Marginalia, die Prüfungen zusammenzuführen | Nichts |
| Eine Frage gründlich recherchieren | Befehlspalette → **Marginalia: Agentische Recherche** oder **Eine Frage untersuchen** | Nichts; mehr Modelle ergeben mehr unabhängige Prüfungen |
| Einen Designstil oder Ihre Hausvorlage nutzen | Fragen Sie nach dem Stil oder hängen Sie Ihre Vorlage an | **Einstellungen → Zugriffsstufe → Word-Vorlage** (optional) |
| Ein Bild erstellen | Fragen Sie nach einem Bild | **Einstellungen → Bilder erstellen** |
| Einen Erklärfilm erstellen | **Etwas erstellen** → **Film oder Animation** | Nichts |
| Daten mit Statistik und Diagrammen analysieren | Hängen Sie die Daten an und fragen Sie nach der Analyse | Das Pro-Release mit Python |

## Mehrere Prüfer an einem Dokument

Hängen Sie jede geprüfte Kopie der Word-Datei an und fragen Sie dann zum Beispiel: `Combine these three reviews. Show where reviewers agree, where they conflict, and what I need to decide.` Marginalia sortiert die Kommentare, behält bei, wer was gesagt hat, und kann eine zusammengeführte Kopie mit nachverfolgten Änderungen im Namen jedes Prüfers entwerfen. Es kann auch ein Antwortschreiben entwerfen. Über jeden Punkt entscheiden Sie.

<details>
<summary>Was Free stattdessen bietet</summary>

Free prüft eine Word-Datei mit einem Prüfer: Öffnen Sie die Datei, wählen Sie **Mit KI prüfen** und nehmen Sie jede vorgeschlagene Änderung an oder lehnen Sie sie ab. Das Zusammenführen mehrerer Prüfer, Prüfprotokolle und Antwortschreiben erfordern Pro.
</details>

## Gründlichere Recherche

- **Eine Frage untersuchen** läuft in Pro bis zu vier Runden und hört früher auf, wenn eine Runde nichts Neues findet. Free läuft eine Runde.
- **Agentische Recherche** lässt mehrere Modelle recherchieren und sich gegenseitig hinterfragen; jede Quellenstelle wird aufbewahrt. Nutzen Sie sie, wenn die Antwort wichtig ist und Sie unabhängige Prüfungen wollen.
- Der **Beleg-Explorer** macht aus den Quellen hinter einer Antwort eine interaktive Seite, auf der jede Aussage mit ihrer genauen Textstelle verlinkt ist.

<details>
<summary>Grenzen, die Sie kennen sollten</summary>

Mehr Runden und Modelle kosten bei Ihrem KI-Anbieter mehr. Jedes Quellenzitat wird mit der Datei oder Seite abgeglichen, die der Agent geöffnet hat. Das zeigt, dass das Zitat echt ist, nicht dass die Quelle recht hat. Lesen Sie die wichtigsten Quellen selbst, bevor Sie sich darauf verlassen.
</details>

## Designstile, Bilder und Filme

- **Designprofile und Hausstile:** Free nutzt den Standardstil. Mit Pro wählen Sie jeden Stil oder wenden Ihre eigene Word-Vorlage an.
- **Bilder:** Legen Sie einen Bildanbieter und ein Modell unter **Einstellungen → Marginalia → Bilder erstellen** fest. Bilder werden in `Marginalia/Images` gespeichert. Zeigen Sie Daten mit Diagrammen, nicht mit generierten Bildern.
- **Filme:** Wählen Sie **Etwas erstellen → Film oder Animation**. Jede Quelle in einem Film muss eine echte Datei oder Seite mit genauen Zitaten sein, sonst bricht die Erstellung ab.

<details>
<summary>Bilderstellung in einem geschlossenen Netzwerk</summary>

Die Bilderstellung braucht ein Bildmodell, das Ihr Computer erreichen kann. In einem geschlossenen Netzwerk nutzen Sie einen internen Bildserver, der das Bildformat von OpenAI akzeptiert. Die Richtlinie Ihrer Organisation kann die Bilderstellung ausschalten.
</details>

## Python-Analyse

Das Pro-Release für Ihren Computer enthält Marginalias eigenes Python mit einem festen Satz von Analysepaketen. Marginalia nutzt nur dieses Python, nie eines, das schon auf Ihrem Computer ist, damit Ergebnisse wiederholbar sind. Prüfen Sie es unter **Einstellungen → Marginalia → Chat-Laufzeit → Einrichtung prüfen**.

<details>
<summary>Was ohne Python funktioniert</summary>

Alles andere. Marginalia liest und schreibt PDF, Word, Excel, PowerPoint, CSV, E-Mail und Bilder ohne Python. Python ergänzt Statistik, Diagramme aus Daten und tiefergehende Dateiwerkzeuge.
</details>

## Organisationsrichtlinie

IT-Teams können Einstellungen sperren, etwa die weiteste Zugriffsstufe, erlaubte KI-Dienste und Konnektoren. Siehe [Für IT und Administratoren](for-it-admins.md).
