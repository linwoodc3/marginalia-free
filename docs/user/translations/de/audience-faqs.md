# Fragen nach Art der Arbeit

*Mit KI erstellte Übersetzung, noch nicht von Muttersprachlern geprüft. Maßgeblich ist die englische Fassung. Die Screenshots zeigen die englische Oberfläche.*

**Kurz gesagt:** Suchen Sie unten Ihre Art der Arbeit. Jede Antwort beginnt mit der kurzen Antwort, dann folgen die Details. Marginalia hilft am meisten, wenn Ihre Arbeit in einem Dokument endet, auf das sich andere verlassen, und Sie zeigen müssen, woher jede Aussage stammt. Es kann Ihr Material nicht vor dem gewählten KI-Dienst verbergen; nutzen Sie für vertrauliche Arbeit daher ein Modell auf Ihrem eigenen Computer.

## Sprachen (für alle)

<details>
<summary>In welchen Sprachen funktioniert Marginalia?</summary>

Die Oberfläche bietet zehn Sprachen: Englisch, Deutsch, Japanisch, Koreanisch, Französisch, Spanisch, brasilianisches Portugiesisch, vereinfachtes und traditionelles Chinesisch sowie Arabisch. Die Übersetzung ist noch nicht vollständig; manche Bildschirme bleiben auf Englisch. Die übersetzten Hilfeseiten wurden mit KI entworfen und noch nicht von Muttersprachlern geprüft. Wählen Sie eine Sprache unter **Einstellungen → Marginalia → Sprache**. Standardmäßig folgt Marginalia der Sprache von Obsidian. Antworten und neue Dokumente können jede Sprache verwenden, die Ihr KI-Modell gut beherrscht.
</details>

<details>
<summary>Kann es Quellen in einer Sprache lesen, die ich nicht lese?</summary>

Ja, wenn Ihr KI-Modell diese Sprache beherrscht. Marginalia liest den Text in der Datei. Bitten Sie um eine Übersetzung zum Verständnis; die Originalstelle bleibt neben der Übersetzung, damit Sie sie prüfen können. Die Qualität hängt vom Modell ab; lassen Sie wichtige Stellen von jemandem prüfen, der die Sprache fließend beherrscht.
</details>

<details>
<summary>Kann ich Antworten in einer Sprache und Dokumente in einer anderen bekommen?</summary>

Ja. Eine Spracheinstellung steuert Oberfläche, Antworten und neue Dokumente. Öffnen Sie **Weitere Spracheinstellungen** unter **Einstellungen → Marginalia → Sprache**, um Antworten und Dokumente getrennt festzulegen. Sie können die Sprache auch in jeder einzelnen Anfrage nennen.
</details>

<details>
<summary>Kommt es mit Namen in anderen Schriften zurecht?</summary>

Ja. Bitten Sie Marginalia, Namen zu transliterieren, etwa arabische oder kyrillische Namen in lateinische Buchstaben, und die Originalschreibung jeweils daneben zu behalten. Nennen Sie das gewünschte Umschriftsystem, wenn Ihre Organisation einen Standard hat.
</details>

## OSINT und investigative Recherche

Sie sammeln offene Quellen, dokumentieren die Herkunft und brauchen Ergebnisse, die einer Prüfung standhalten.

<details>
<summary>Hält es fest, woher jeder Beleg stammt?</summary>

Ja. Jede Webseite, die Marginalia liest, wird mit ihrer endgültigen Adresse und dem Abrufzeitpunkt erfasst, und Zitate werden mit der geöffneten Seite abgeglichen. Fragen Sie nach jeder Aussage mit ihrer Quelle und der genauen Textstelle. Ein passendes Zitat zeigt, dass die Seite es gesagt hat, nicht dass die Seite stimmt.
</details>

<details>
<summary>Kann es eine Seite finden, die sich geändert hat oder verschwunden ist?</summary>

Oft. Marginalia kann die nächstgelegene gespeicherte Kopie in der Wayback Machine des Internet Archive suchen. Fragen Sie nach der archivierten Kopie und ihrem Aufnahmedatum.
</details>

<details>
<summary>Verbirgt es meine Identität, wenn es im Web liest?</summary>

Nein. Webseiten werden über die Netzwerkverbindung Ihres Computers abgerufen, und Ihr KI-Anbieter sieht Ihre Anfragen. Sorgen Sie selbst für operative Sicherheit, etwa ein genehmigtes Netzwerk oder VPN, bevor Sie zu sensiblen Zielen recherchieren.
</details>

<details>
<summary>Kann es Screenshots, Bilder und Videos lesen?</summary>

Bilder und Screenshots ja, mit einem Modell, das Bilder verarbeiten kann. Audio ja, sobald Sie in den Einstellungen **Transkription** einschalten: Marginalia wandelt die Aufnahme in Text um und arbeitet damit. Videobilder nein; die Tonspur einer `.mp4` lässt sich transkribieren, und Untertiteldateien (`.srt`, `.vtt`) werden als Text gelesen.
</details>

<details>
<summary>Können mehrere Modelle die Ergebnisse der anderen prüfen?</summary>

Ja, in Pro. **Agentische Recherche** lässt Modelle verschiedener Hersteller recherchieren und sich gegenseitig hinterfragen; jede Quellenstelle wird aufbewahrt. Nutzen Sie sie, wenn Sie unabhängige Prüfungen brauchen, und lesen Sie die wichtigsten Quellen selbst.
</details>

## Wissenschaft und Forschung

Sie durchsuchen die Literatur, lesen Fachartikel und brauchen Zitate, die Sie verteidigen können.

<details>
<summary>Welche wissenschaftlichen Quellen kann es durchsuchen?</summary>

OpenAlex, Crossref, PubMed und arXiv sind ohne Anmeldung integriert, in jedem Plan. Semantic Scholar funktioniert mit einem kostenlosen Schlüssel. Es kann ein einzelnes Werk über DOI, PubMed-ID oder arXiv-ID nachschlagen und frei zugängliche PDFs in `Marginalia/Papers` speichern. Scopus und Web of Science sind nicht integriert.
</details>

<details>
<summary>Erfindet es Zitate?</summary>

Es ist so gebaut, dass es das nicht tut, aber prüfen Sie trotzdem. Suchergebnisse stammen aus den Quellen selbst, zusammengeführt über DOI oder ID, und eine fehlgeschlagene Quelle wird benannt, nicht ersetzt. Bitten Sie Marginalia, jedes Zitat mit einer Textstelle zu belegen, und öffnen Sie die wichtigsten Artikel dann selbst.
</details>

<details>
<summary>Funktioniert es mit Zotero, BibTeX oder LaTeX?</summary>

Nicht direkt. Es gibt keine Zotero-Verbindung, und `.bib`- und `.tex`-Dateien werden nicht als solche gelesen; speichern Sie eine Kopie als `.txt`, um sie zu lesen. Marginalia schreibt Word, PDF und Markdown; bitten Sie bei Bedarf um LaTeX-Quelltext in einer Notiz.
</details>

<details>
<summary>Kann ich es mit Forschungsdaten über Personen nutzen?</summary>

Nur wenn Ihr Ethikvotum und Ihre Datenregeln erlauben, diese Daten an Ihren KI-Dienst zu senden. Inhalte einer Anfrage gehen an diesen Dienst. Ein Modell auf Ihrem eigenen Computer hält die Daten lokal.
</details>

## Studierende

Sie lesen, schreiben und lernen, oft mit kleinem Budget.

<details>
<summary>Kann ich es kostenlos nutzen?</summary>

Ja. Free braucht keine Lizenz. Kombinieren Sie es mit einem kostenlosen Google-Gemini-Schlüssel oder einem kostenlosen Modell auf Ihrem Computer. Im kostenlosen Plan von Google kann Google Ihre gesendeten Inhalte zur Verbesserung seiner Produkte nutzen; senden Sie daher keine privaten Arbeiten.
</details>

<details>
<summary>Darf ich es für mein Studium nutzen?</summary>

Prüfen Sie zuerst die Regeln Ihrer Hochschule und Ihrer Lehrenden. Die Regeln zur KI-Nutzung sind unterschiedlich. Marginalia kann erklären, Ihre Argumentation prüfen und auf Quellen verweisen; was Sie einreichen dürfen, entscheidet Ihr Kurs.
</details>

<details>
<summary>Kann es mir beim Lernen helfen, statt nur Antworten zu geben?</summary>

Ja. Wählen Sie unter **…** unter dem Eingabefeld → **Chat-Einstellungen…** die Option **Erklär es mir** für ausführlichere Erklärungen.

![Chat-Einstellungen: Erklär es mir, Standard oder Knapp](../../images/chat-preferences.png)

Sie können Marginalia auch bitten, Ihr Schreiben zu coachen, statt es umzuschreiben, oder **Marginalia: Das „Na und?“ üben** aus der Befehlspalette ausführen.
</details>

## Autorinnen, Autoren und Schreibende

Sie entwerfen lange Texte, überarbeiten sie und wollen Ihre eigene Stimme behalten.

<details>
<summary>Wird mein Manuskript zum Training von KI verwendet?</summary>

Marginalia trainiert nicht damit, und ich erhalte es nie. Ob Ihr KI-Anbieter mit Ihren gesendeten Inhalten trainiert, bestimmen seine Bedingungen. Viele bezahlte und Business-Pläne tun es nicht; manche kostenlosen Pläne schon. Ein Modell auf Ihrem eigenen Computer hält Ihr Manuskript lokal.
</details>

<details>
<summary>Kann es an einem ganzen Buch arbeiten?</summary>

Arbeiten Sie Kapitel für Kapitel. Jedes Modell kann nur eine begrenzte Menge auf einmal lesen. Führen Sie eine kurze Notizdatei mit Figuren, Begriffen und Entscheidungen und hängen Sie sie jedem Kapitel an, damit alles stimmig bleibt.
</details>

<details>
<summary>Überschreibt es meinen Entwurf?</summary>

Standardmäßig nicht. **Originale behalten** ist eingeschaltet, daher kommen Änderungen an einem vorhandenen Dokument in eine neue Version. Bei der Word-Prüfung wird jede Änderung nachverfolgt, und Sie nehmen sie an oder lehnen sie ab.
</details>

<details>
<summary>Kann es EPUB-, Scrivener- oder Final-Draft-Dateien lesen?</summary>

Nicht direkt. Exportieren Sie zuerst nach Word, PDF oder reinen Text.
</details>

## Journalismus

Sie prüfen Aussagen unter Zeitdruck und schützen Ihre Quellen.

<details>
<summary>Kann ich vertrauliche Quellen schützen?</summary>

Nur, indem Sie deren Material von Cloud-KI fernhalten. Alles in einer Anfrage geht an Ihren KI-Dienst. Für Quellenmaterial nutzen Sie ein Modell auf Ihrem eigenen Computer, tragen Quellenordner unter **Private Dateien und Ordner** ein und lassen die Zugriffsstufe auf **Mich zuerst fragen**.
</details>

<details>
<summary>Kann es einen Entwurf auf Fakten prüfen?</summary>

Ja. Hängen Sie den Entwurf und die Quellen an und fragen Sie nach jeder Tatsachenbehauptung mit der stützenden Textstelle oder einem Hinweis, dass keine gefunden wurde. Es kann keine Fakten bestätigen, die in seinen Quellen nicht stehen. Die Entscheidung treffen weiterhin Sie.
</details>

<details>
<summary>Kann es Interviews transkribieren?</summary>

Ja, sobald Sie in den Einstellungen **Transkription** einschalten (in jedem Plan kostenlos). Wählen Sie ein Sprache-zu-Text-Modell: ein gehostetes wie OpenAI oder Groq oder einen Whisper-Server auf Ihrem eigenen Computer, damit die Aufnahme ihn nie verlässt. Bitten Sie dann um das Transkript einer Aufnahme in Ihrem Vault (bis 25 MB). Maschinelle Transkripte verhören sich bei Namen, Zahlen und Durcheinanderreden: Prüfen Sie jedes Zitat anhand der Aufnahme, bevor Sie es veröffentlichen.
</details>

<details>
<summary>Kann es Nachrichtenseiten hinter einer Bezahlschranke lesen?</summary>

Nein. Es liest Seiten, die Ihr Computer ohne Anmeldung erreichen kann. Speichern Sie Artikel, auf die Sie Zugriff haben, als PDF oder HTML und hängen Sie sie an.
</details>

## Lektorat und Übersetzung

Sie halten die Terminologie einheitlich und machen jede Änderung sichtbar.

<details>
<summary>Führt es ein Glossar?</summary>

Ja, in jedem Plan. Die Terminologiekontrolle bewahrt genehmigte Begriffe auf und prüft einen Text dagegen. Hängen Sie Ihr Glossar als Word, Excel oder CSV an.
</details>

<details>
<summary>Kann es eine Übersetzung mit dem Original abgleichen?</summary>

Ja. Die Übersetzungsprüfung vergleicht Ausgangstext und Übersetzung auf Auslassungen, Zusätze, Bedeutungsverschiebungen und abweichende Terminologie. Die wörtliche Übersetzung behält die Struktur für den zeilenweisen Abgleich bei. Den endgültigen Text sollte ein Mensch freigeben, der die Sprache fließend beherrscht.
</details>

<details>
<summary>Liest es XLIFF, TMX oder andere Dateien von CAT-Tools?</summary>

Nicht direkt. Exportieren Sie zweisprachige Tabellen aus Ihrem Übersetzungswerkzeug nach Word, Excel oder CSV.
</details>

<details>
<summary>Können meine Änderungen meinen Namen als Prüfer zeigen?</summary>

Ja. Legen Sie **Ihr Name bei nachverfolgten Änderungen** unter **Einstellungen → Marginalia → Meine Arbeitsweise** fest.
</details>

## Entwicklung

Sie wollen wissen, wie es funktioniert, es erweitern oder Ihre Werkzeuge anbinden.

<details>
<summary>Ist es Open Source?</summary>

Ja. Der Quellcode der Free-Edition steht unter der Apache License 2.0. Bezahlte Funktionen werden mit einem Offline-Lizenzschlüssel eingeschaltet.
</details>

<details>
<summary>Kann es Claude Code, Codex oder OpenCode nutzen?</summary>

Ja. Wählen Sie eines unter **Einstellungen → Marginalia → Chat-Laufzeit**, oder nutzen Sie die integrierte Engine mit einem beliebigen OpenAI-kompatiblen Dienst. Die eigenen Werkzeuge und Berechtigungen von Marginalia funktionieren mit jedem davon.
</details>

<details>
<summary>Kann ich MCP-Server, Plugins und Skills hinzufügen?</summary>

Ja. Skills und Plugin-Marktplätze funktionieren in jedem Plan (tippen Sie `/plugin marketplace add owner/repo`). MCP-Server aus installierten Plugins oder aus OpenCode funktionieren in Free. Eine MCP-Adresse oder einen lokalen Befehl in den Einstellungen hinzuzufügen, erfordert Pro. Die GitHub-Verbindung ist nur lesend und in Free enthalten.
</details>

<details>
<summary>Ist es ein Programmierassistent?</summary>

Nicht in erster Linie. Es ist für Dokumente, Recherche und Prüfung gebaut. Für Code nutzen Sie Claude Code, Codex oder Ihre IDE. Marginalia kann Code-Dateien lesen und erklären.
</details>

## Druck- und Grafikdesign

Sie gestalten Layouts für Druck oder Bildschirm.

<details>
<summary>Sind seine PDFs druckfertig für eine Druckerei?</summary>

Nein. Marginalia erstellt PDFs zum Lesen und Teilen. Sie haben keine CMYK-Farben, keinen Beschnitt, keine Schnittmarken und keinen Preflight. Für druckfertige Dateien nutzen Sie Ihr Layoutprogramm.
</details>

<details>
<summary>Kann es InDesign-, Illustrator- oder Photoshop-Dateien lesen?</summary>

Nein. Exportieren Sie zuerst nach PDF, PNG, JPG oder SVG. Bilder liest es mit einem Modell, das Bilder verarbeiten kann, SVG als Text.
</details>

<details>
<summary>Kann es meiner Marke oder meinem Hausstil folgen?</summary>

Ja, in Pro. Hängen Sie Ihre Word-Vorlage an oder fragen Sie nach einem der Designprofile. Free nutzt den Standardstil und kann eine echte Word-Vorlage verwenden.
</details>

<details>
<summary>Wem gehören generierte Bilder?</summary>

Das bestimmen die Bedingungen Ihres Bildanbieters. Die Bilderstellung (Pro) nutzt den Anbieter, den Sie festlegen. Prüfen Sie dessen Bedingungen zur kommerziellen Nutzung, bevor Sie generierte Bilder drucken.
</details>

## Analyse in Politik, Nachrichtendienst und Wirtschaft

Sie gewichten Belege, prüfen Schlussfolgerungen und informieren Entscheidungsträger.

<details>
<summary>Unterstützt es strukturierte Analyse?</summary>

Ja, in jedem Plan. Fragen Sie nach konkurrierenden Hypothesen, einer Annahmenprüfung, alternativen Erklärungen oder einer Einschätzung der Sicherheit. Das sind Methoden, keine Beweise; das Ergebnis beurteilen Sie.
</details>

<details>
<summary>Kann es Zahlen über mehrere Berichte hinweg prüfen?</summary>

Ja. Bitten Sie es, Zahlen, Definitionen und Daten über Quellen hinweg abzugleichen. Mit Pro führt das mitgelieferte Python wiederholbare Statistiken und Diagramme aus Ihren Daten aus.
</details>

<details>
<summary>Kann ich es in einem geschlossenen oder dedizierten Netzwerk nutzen?</summary>

Es kann mit einem internen Modellserver vollständig offline laufen, und Lizenzschlüssel werden offline geprüft. Ob Sie es in einem bestimmten Netzwerk nutzen dürfen, entscheiden die Sicherheitsregeln Ihrer Organisation. Siehe [Eigene Modelle und Netzwerke](own-models-and-network.md).
</details>

## Recht und Compliance

Sie recherchieren Vorschriften und brauchen den genauen Wortlaut.

<details>
<summary>Welche Rechtsquellen sind integriert?</summary>

Das Federal Register ohne Schlüssel und Gerichtsentscheidungen aus CourtListener mit einem kostenlosen Token. Westlaw und Lexis sind nicht integriert.
</details>

<details>
<summary>Ist das Rechtsberatung?</summary>

Nein. Marginalia kann Quellen finden und zitieren und Dokumente vergleichen. Jede rechtliche Schlussfolgerung muss eine qualifizierte Person prüfen.
</details>

<details>
<summary>Kann ich es mit vertraulichen Mandanten- oder Kundendokumenten nutzen?</summary>

Nur soweit Ihre beruflichen Pflichten und Ihre Pflichten gegenüber Mandanten erlauben, sie an Ihren KI-Dienst zu senden. Nutzen Sie den genehmigten Dienst Ihrer Organisation oder ein lokales Modell und halten Sie Mandantenordner privat.
</details>

## Führungskräfte und Teamleitungen (Team)

Sie führen Notizen über Ihr Team und bereiten Beurteilungen fair vor.

<details>
<summary>Bewertet oder reiht es meine Mitarbeitenden?</summary>

Nein. Marginalia bewertet oder reiht Personen nie anhand von Aktivität wie gesendeten E-Mails oder geschlossenen Tickets. Bewertungen sind nur das, was Sie eintragen. Beurteilungsentwürfe nutzen nur Notizen, denen Sie zugestimmt haben, jeweils mit ihrer Quelle verlinkt.
</details>

<details>
<summary>Wo werden meine Notizen über Personen aufbewahrt?</summary>

In Ihrem Vault unter `Marginalia/Year Notes/`. Private Jahresnotizen werden auf Ihrem Computer verschlüsselt und nie an eine KI gesendet. Notizen, die Sie in eine Anfrage aufnehmen, gehen an Ihren KI-Dienst; befolgen Sie daher die Regeln Ihrer Organisation für Personalunterlagen.
</details>

<details>
<summary>Kann mein Team darüber Dokumente teilen?</summary>

Ja. Gemeinsame Ordner koppeln Ihren Vault mit einem Netzlaufwerk und führen Word-Änderungen als nachverfolgte Änderungen im Namen der jeweiligen Person zusammen. Siehe [Team-Werkzeuge](team-features.md).
</details>
