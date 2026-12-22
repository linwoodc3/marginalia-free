# Eine geplante Aufgabe ausführen

*Mit KI erstellte Übersetzung, noch nicht von Muttersprachlern geprüft. Maßgeblich ist die englische Fassung. Die Screenshots zeigen die englische Oberfläche.*

**Kurz gesagt (Pro oder Team):** Testen Sie die Anfrage zuerst in einem normalen Chat, speichern Sie sie dann unter **…** unter dem Eingabefeld → **Geplante Aufgaben** und prüfen Sie sie mit **Jetzt ausführen**.

Geplante Aufgaben sind eine **Pro**-Funktion. Jede Aufgabe speichert eine Anfrage und öffnet zu einer täglichen, werktäglichen oder wöchentlichen Uhrzeit einen neuen Chat. Sie können Marginalia nutzen, während es geöffnet ist, oder den Zeitplaner dieses Computers bitten, Obsidian zur festgelegten Zeit zu öffnen.

## Eine Aufgabe erstellen und testen

1. Führen Sie die Anfrage zuerst in einem gewöhnlichen Chat aus. Nutzt sie E-Mail, Nachrichten oder ein anderes Konto, [verbinden und prüfen Sie diese Quelle](connections.md) vorher.
2. Klicken Sie im Chat auf **…** ganz rechts in der Leiste **unter** dem Eingabefeld und dann auf **Geplante Aufgaben → Neue geplante Aufgabe**.
3. Geben Sie einen Namen ein, schreiben Sie **Was soll Marginalia tun?**, wählen Sie **Wie oft** und **Zeit** und auf Wunsch ein Projekt. Die Anfrage wird zur ersten Nachricht in einem neuen Chat.
4. Lassen Sie **Zeitplan dieses Computers verwenden** eingeschaltet, wenn das Betriebssystem Obsidian zur festgelegten Zeit öffnen soll. Schalten Sie es aus, wenn die Aufgabe nur laufen soll, während Marginalia geöffnet ist. Klicken Sie auf **Speichern**.
5. Wählen Sie in der Aufgabenliste **Jetzt ausführen**, um Anfrage, KI-Modell und Verbindungen zu testen. Steht bei der Aufgabe **Auf diesem Computer**, wählen Sie **Computerzeitplan testen**, um die Übergabe vom Computer an Obsidian zu testen. Das sind zwei verschiedene Prüfungen.

![Ein ausgefülltes Formular für eine geplante Aufgabe vor dem Speichern](../../images/scheduled-job-form.png)

![Wo Sie Geplante Aufgaben öffnen](../../images/chat-options.png)

Beginnen Sie mit einer eng gefassten Anfrage: `Every weekday at 08:00, review my calendar for today and list meetings that need preparation. Cite the event titles.` Für eine E-Mail-Zusammenfassung geben Sie an, welches Konto und welcher Zeitraum gelesen werden sollen.

## Was passiert, wenn Marginalia geschlossen ist

Ist **Zeitplan dieses Computers verwenden** eingeschaltet, registriert Marginalia eine Aufgabe auf Benutzerebene in der Windows-Aufgabenplanung, einen macOS-LaunchAgent oder einen systemd-Timer für den Linux-Benutzer. Zur festgelegten Zeit öffnet es einen `obsidian://`-Link für den Vault. Sie müssen in einer Desktop-Sitzung angemeldet sein, und der Computer muss eingeschaltet und verfügbar sein. Die Aufgabe weckt keinen Computer aus dem Ruhezustand und schaltet keinen ausgeschalteten ein. Ein verpasster Lauf wird beim nächsten Öffnen von Marginalia einmal nachgeholt, statt jeden verpassten Termin zu wiederholen.

Die Liste zeigt **Auf diesem Computer**, wenn die Aufgabe im Betriebssystem eingerichtet ist. Auf einem anderen Computer mit dem synchronisierten Vault wählen Sie **Auf diesem Computer einrichten**. Mit **Pausieren**, **Fortsetzen**, dem Stift oder dem Papierkorb verwalten Sie eine Aufgabe. Die gespeicherte Anfrage unterliegt den normalen Zugriffszustimmungen von Marginalia; eine Aufgabe des Computers sendet oder veröffentlicht selbst nichts.

Prüfungen im Betriebssystem und die genauen Aufgabennamen finden Sie unter [Geplante Aufgaben des Computers](../../../features/system-scheduled-jobs.md).
