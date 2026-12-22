# Marginalia installieren und den ersten Chat starten

*Mit KI erstellte Übersetzung, noch nicht von Muttersprachlern geprüft. Maßgeblich ist die englische Fassung. Die Screenshots zeigen die englische Oberfläche.*

**Kurz gesagt:** Installieren Sie das Plugin, klicken Sie auf das Symbol **m**, beantworten Sie **Wie nutzen Sie KI heute?** und sagen Sie Hallo. Das dauert etwa zehn Minuten. Sie brauchen Obsidian für den Desktop und einen KI-Dienst; Node, Python oder Microsoft Office brauchen Sie nicht.

Marginalia ist ein KI-Partner in einem Obsidian-Vault. Ein Vault ist der Ordner, in dem Obsidian Ihre Notizen aufbewahrt.

| Bevor Sie beginnen | Warum |
| --- | --- |
| Obsidian für den Desktop (Mac, Windows oder Linux) | Marginalia läuft nicht auf Mobilgeräten |
| Eine KI-Option: ein Claude- oder ChatGPT-Abo, ein API-Schlüssel, der Dienst Ihrer Organisation, ein kostenloser Google-Gemini-Schlüssel oder ein Modell auf Ihrem Computer | Marginalia enthält keinen KI-Dienst |
| Community-Plugins eingeschaltet: **Einstellungen → Community-Plugins → Community-Plugins aktivieren** | Obsidian blockiert Plugins, bis Sie sie erlauben |

## 1. Das Plugin installieren

Öffnen Sie in Obsidian **Einstellungen → Community-Plugins → Durchsuchen**, suchen Sie nach **Marginalia** und wählen Sie **Installieren** und **Aktivieren**. Ist Marginalia noch nicht gelistet, nutzen Sie das fertige ZIP Ihrer Version.

<details>
<summary>Aus einem ZIP installieren, Schritt für Schritt</summary>

1. Laden Sie die Datei `marginalia-plugin-<os>-<arch>.zip` für Ihren Computer herunter. **Code → Download ZIP** auf GitHub liefert den Quellcode, nicht das einsatzbereite Plugin.
2. Öffnen oder erstellen Sie einen Vault in Obsidian. Öffnen Sie in Ihrem Dateimanager den versteckten Ordner `.obsidian/plugins` des Vaults. Legen Sie `plugins` bei Bedarf an. Auf dem Mac zeigt **Cmd+Shift+.** versteckte Ordner im Finder; unter Windows nutzen Sie im Datei-Explorer **Ansicht → Anzeigen → Ausgeblendete Elemente**.
3. Entpacken Sie das ZIP und legen Sie den gesamten Ordner `marginalia` in `.obsidian/plugins`. Prüfen Sie, ob `.obsidian/plugins/marginalia/manifest.json` vorhanden ist; ein zusätzlicher äußerer Ordner verhindert, dass Obsidian das Plugin findet.
4. Öffnen Sie in Obsidian **Einstellungen → Community-Plugins** und aktivieren Sie **Marginalia**. Starten Sie Obsidian neu, wenn es nicht sofort erscheint.

Für das fertige Plugin müssen Sie `npm install` nicht ausführen. Die [Anleitung zur ZIP-Installation](../../../install-from-zip.html) zeigt Schritt für Schritt, wohin der Ordner gehört.
</details>

## 2. Marginalia öffnen

Klicken Sie auf das Symbol **m** in der linken Menüleiste von Obsidian oder öffnen Sie die Befehlspalette (**Cmd+P** auf dem Mac; **Ctrl+P** unter Windows und Linux) und führen Sie **Marginalia: AI Partner öffnen** aus.

![Ein neuer Marginalia-Chat](../../images/chat.png)

## 3. Einen KI-Dienst verbinden

Folgen Sie beim ersten Öffnen der Einrichtungsfrage. Wählen Sie die Option, die zu dem passt, was Sie haben: ein Claude-Abo, ein ChatGPT-Abo, einen KI-API-Schlüssel, eine Einrichtung Ihrer Organisation, eine kostenlose Option oder ein Modell auf diesem Computer. Ein Abo und ein API-Schlüssel sind verschiedene Arten, für KI zu bezahlen; wählen Sie die, die Sie tatsächlich nutzen. Fehlt ein zusätzliches Programm, öffnen Sie mit **Herunterladen** dessen Herstellerseite, installieren es dort und wählen in Marginalia **Erneut prüfen**. Die integrierte Engine braucht kein zusätzliches Programm.

![Die KI-Auswahl beim ersten Start](../../images/first-run.png)

Sie können die Einrichtung über **… → Einführung** oben rechts im Chat erneut öffnen. Für eine direkte Prüfung öffnen Sie **Einstellungen → Marginalia → Chat-Laufzeit** und nutzen die Prüfung, die für Ihre gewählte Laufzeit angezeigt wird. Unter **API-Anbieter** fügen Sie einen Dienst oder ein Modell auf diesem Computer hinzu und testen es. Fügen Sie keinen API-Schlüssel in den Chat ein; geben Sie ihn nur im Einstellungsformular des Anbieters ein.

Unter [KI auswählen und verbinden](ai-setup.md) finden Sie jede Auswahl beim ersten Start und was zu tun ist, wenn Installation oder Anmeldung fehlschlagen.

## 4. Eine kleine Frage stellen

Tippen Sie `Hello. What can you help me do with my notes?` und drücken Sie **Enter** oder **Senden**. Eine Antwort bestätigt die Chatverbindung. Öffnen Sie dann eine Notiz oder nutzen Sie **+ → Dateien hinzufügen**, um ein Dokument anzuhängen, und fragen Sie zum Beispiel: `Summarize the three decisions in this note. Quote the passages you used.`

![Das Menü zum Hinzufügen neben dem Eingabefeld](../../images/add-menu.png)

## Wie geht es weiter?

- [Chat, Dateien und Ergebnisse](chat-and-files.md): Marginalia Material geben und das Ergebnis speichern.
- [Free, Pro und Team](plans-and-data.md): was jeder Plan enthält. [Lizenzschlüssel und Abrechnung](license-and-billing.md): Pro oder Team einschalten.
- [Konten und Verbindungen](connections.md) (Pro): E-Mail, Kalender, Drive und Arbeits-Apps.
- [Datenschutz und Sicherheit](privacy-and-security.md): was Ihren Computer verlässt.
- [Fehlerbehebung](troubleshooting.md): was Sie prüfen, wenn keine Antwort kommt.
