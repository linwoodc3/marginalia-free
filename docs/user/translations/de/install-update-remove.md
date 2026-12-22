# Marginalia installieren, aktualisieren oder entfernen

*Mit KI erstellte Übersetzung, noch nicht von Muttersprachlern geprüft. Maßgeblich ist die englische Fassung. Die Screenshots zeigen die englische Oberfläche.*

**Kurz gesagt:** Installieren Sie über die **Community-Plugins** von Obsidian oder aus einem Release-ZIP. Um eine ZIP-Installation zu aktualisieren, entpacken Sie das neue Release **über** den alten Ordner; löschen Sie den Ordner nie vorher, denn dort liegen Ihre Einstellungen. Wenn Sie Marginalia entfernen, bleiben Ihre Notizen und die erstellten Dateien in Ihrem Vault.

## Was Sie brauchen

- **Obsidian für den Desktop** auf Mac, Windows oder Linux. Marginalia läuft nicht in Obsidian Mobile.
- **Einen KI-Dienst:** ein Claude- oder ChatGPT-Abo, einen API-Schlüssel, den Dienst Ihrer Organisation, einen kostenlosen Google-Gemini-Schlüssel oder ein Modell auf Ihrem Computer. Siehe [KI auswählen und verbinden](ai-setup.md).
- **Für die Grundnutzung nichts weiter.** Sie brauchen weder Node, Python, npm, LibreOffice noch Microsoft Office.

Für die erste Installation folgen Sie [Installation und erster Chat](getting-started.md).

## Aktualisieren

| Wie Sie installiert haben | Wie Sie aktualisieren |
| --- | --- |
| Obsidian-**Community-Plugins** | **Einstellungen → Community-Plugins → Nach Updates suchen**, dann **Aktualisieren** neben Marginalia |
| Release-ZIP | Schließen Sie Obsidian. Entpacken Sie das neue Release und kopieren Sie dessen Ordner `marginalia` **über** `<vault>/.obsidian/plugins/marginalia`; ersetzen Sie Dateien, wenn Sie gefragt werden. Öffnen Sie Obsidian. |

Der erste Start nach einem Update kann ein paar Sekunden länger dauern, während Marginalia seine Dateien entpackt. Ihre Einstellungen, Schlüssel, Unterhaltungen und Skills bleiben erhalten.

<details>
<summary>Warum nicht zuerst den alten Ordner löschen?</summary>

`<vault>/.obsidian/plugins/marginalia/data.json` enthält Ihre Einstellungen, Verbindungen und Ihren Lizenzschlüssel. Release-ZIPs enthalten diese Datei nicht, daher bleibt sie beim Darüberkopieren erhalten. Wenn Sie den Ordner löschen, wird sie mitgelöscht. Ist das schon passiert, fügen Sie Ihren Lizenzschlüssel erneut ein und verbinden Sie Ihren KI-Dienst und Ihre Konten neu.
</details>

<details>
<summary>Prüfen, welche Version Sie haben</summary>

Öffnen Sie **Einstellungen → Community-Plugins**. Die Version steht unter Marginalia. Geben Sie sie an, wenn Sie um Hilfe bitten.
</details>

## Marginalia auf mehreren Computern nutzen

Installieren Sie Marginalia auf jedem Computer. Wenn Ihr Vault zwischen Computern synchronisiert wird, werden die Einstellungen mitsynchronisiert, Schlüssel und Anmeldungen aber nicht: Jeder Computer bittet Sie, sich erneut anzumelden. Das schützt Ihre Schlüssel, falls eine Kopie des Vaults verloren geht.

## Marginalia entfernen

1. Öffnen Sie **Einstellungen → Community-Plugins**, schalten Sie Marginalia aus und wählen Sie dann **Deinstallieren** (oder löschen Sie `<vault>/.obsidian/plugins/marginalia`).
2. Ihre Notizen bleiben erhalten. Dateien, die Marginalia erstellt hat, bleiben in Ihrem Vault, meist im Ordner `Marginalia`. Löschen Sie diesen Ordner nur, wenn Sie die Dateien nicht mehr brauchen.

<details>
<summary>Was Marginalia außerhalb des Vaults hinzugefügt haben kann</summary>

- **Geplante Aufgaben auf diesem Computer:** Pausieren oder löschen Sie jede Aufgabe unter **Geplante Aufgaben**, bevor Sie Marginalia entfernen, damit der Zeitplaner des Computers Obsidian nicht mehr öffnet.
- **Claude Code, Codex oder OpenCode:** Hat Marginalia eines davon installiert, bleibt es installiert. Entfernen Sie es nach der Anleitung des jeweiligen Programms.
- **Gespeicherte Schlüssel:** liegen im Anmeldedatenspeicher des Computers (Schlüsselbund auf dem Mac, Windows-Datenschutz oder der Linux-Schlüsselbund). Ohne Marginalia sind sie nicht nutzbar. Entfernen Sie die Einträge dort, wenn Sie möchten.
- **Angemeldete Konten:** Um den Zugriff vollständig zu widerrufen, entfernen Sie Marginalia auf der Seite mit verbundenen Apps Ihres Google- oder Microsoft-Kontos.

</details>
