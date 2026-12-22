# Fehlerbehebung

*Mit KI erstellte Übersetzung, noch nicht von Muttersprachlern geprüft. Maßgeblich ist die englische Fassung. Die Screenshots zeigen die englische Oberfläche.*

**Kurz gesagt:** Die meisten Probleme haben eine von drei Ursachen: Der KI-Dienst ist nicht verbunden, ein Konto muss neu angemeldet werden, oder eine Einstellung hat sich geändert und Sie brauchen einen **neuen Chat**. Prüfen Sie das zuerst und suchen Sie dann Ihr Problem unten. Kommen Sie nicht weiter, speichern Sie einen Fehlerbericht und schreiben Sie dem Support.

## Marginalia erscheint nicht in Obsidian

Öffnen Sie **Einstellungen → Community-Plugins** und prüfen Sie, ob Marginalia aktiviert ist. Bei einer manuellen ZIP-Installation prüfen Sie, ob `manifest.json` direkt in `<vault>/.obsidian/plugins/marginalia/` liegt, und starten Sie Obsidian neu. Ein Quellcode-ZIP oder eine zusätzliche Ordnerebene wird nicht als Plugin installiert.

## Der Chat öffnet sich, aber keine Antwort kommt

Öffnen Sie **Einstellungen → Marginalia → Chat-Laufzeit**. Prüfen Sie das gewählte Programm, den Anmeldestatus und **Verbindung testen**. Fehlt ein Programm, wählen Sie **Herunterladen**, installieren Sie es über die geöffnete Herstellerseite und wählen Sie danach **Erneut prüfen**. Ist es bereits installiert, geben Sie unter **Programmpfad** den vollständigen Pfad der ausführbaren Datei ein. Nutzen Sie die integrierte Engine, prüfen Sie unter **API-Anbieter**, ob ein Dienst und ein Modell verbunden sind. Ein bezahltes Claude- oder ChatGPT-Abo ist nicht dasselbe wie ein API-Schlüssel.

## Ein verbundenes Konto ist im Chat nicht verfügbar

Öffnen Sie **Einstellungen → Marginalia → Konnektoren → Konnektoren prüfen**. Ist die Anmeldung abgelaufen, verbinden Sie neu. Starten Sie nach einer Änderung der Verbindung eine neue Unterhaltung. Blockiert Ihre Organisation die Berechtigung, fragen Sie den Administrator nach dem angeforderten Dienstzugriff. Siehe [Konten und Verbindungen](connections.md).

## Eine geplante Aufgabe läuft nicht

Öffnen Sie **Geplante Aufgaben** über **…** unter dem Eingabefeld. Prüfen Sie, ob die Aufgabe eingeschaltet ist und **Auf diesem Computer** anzeigt, falls Sie den Computerzeitplan gewählt haben. **Jetzt ausführen** testet die Anfrage; **Computerzeitplan testen** testet die Übergabe durch das Betriebssystem. Bleiben Sie in einer Desktop-Sitzung angemeldet. Ruhezustand und ausgeschalteter Computer verhindern einen pünktlichen Lauf. Unter Linux muss Obsidian einen registrierten Link-Handler für `obsidian://` haben. Siehe [Geplante Aufgaben](scheduled-jobs.md).

## Eine Datei fehlt oder liegt am falschen Ort

Suchen Sie unter **Artefakte** nach Dateien, die Marginalia erstellt hat. Prüfen Sie unter **Einstellungen → Marginalia → Zugriffsstufe** die Optionen **Originale behalten** und die Ablage von Dateien sowie **Fehlerbehebung → Testen, wo Arbeitsdateien landen**. Nennen Sie in der nächsten Anfrage den gewünschten Ordner und Dateinamen.

## Bezahlte Funktionen bleiben nach dem Hinzufügen eines Schlüssels aus

Prüfen Sie die Meldung unter **Einstellungen → Marginalia → Lizenz**. Sie sollte Ihren Plan und das Enddatum nennen. Starten Sie einen **neuen Chat**, damit die neuen Werkzeuge geladen werden. Ist der Schlüssel abgelaufen, wechselt Marginalia nach der Kulanzfrist zurück zu Free; fügen Sie Ihren Verlängerungsschlüssel ein. Siehe [Lizenzschlüssel und Abrechnung](license-and-billing.md).

## Einstellungen sind nach einem Update verschwunden

Der Ordner wurde wahrscheinlich gelöscht und ersetzt. Ihre Einstellungen lagen in `data.json` darin. Fügen Sie Ihren Lizenzschlüssel erneut ein und verbinden Sie Ihre KI und Ihre Konten neu. Kopieren Sie beim nächsten Mal das neue Release über den alten Ordner. Siehe [Installieren, aktualisieren oder entfernen](install-update-remove.md).

## Zertifikats- oder Proxyfehler am Arbeitsplatz

Meldungen wie *Zertifikat nicht vertrauenswürdig* oder Anfragen, die eine Zeitüberschreitung haben, deuten meist auf einen Proxy am Arbeitsplatz hin. Öffnen Sie **Einstellungen → Marginalia → Netzwerk und Websuche**, prüfen Sie, was Marginalia gefunden hat, und setzen Sie dann **Proxy** oder **Zusätzliche Zertifikatsdatei** nach Angaben Ihres IT-Teams. Nutzen Sie **Adresse testen**. Siehe [Eigene Modelle und Netzwerke](own-models-and-network.md).

## Antworten sind langsam, brechen ab oder melden ein erreichtes Limit

Das Nutzungslimit Ihres KI-Dienstes oder die Kontextgröße des Modells wurde erreicht. Starten Sie einen neuen Chat, hängen Sie weniger oder kleinere Dateien an oder wählen Sie über den Modellnamen neben **+** ein anderes Modell. Ein Fehler 429 bedeutet ein Ratenlimit des Anbieters; warten Sie oder prüfen Sie Ihren Plan beim Anbieter.

## Claude Code oder Codex meldet, dass Sie nicht angemeldet sind

Nutzen Sie die Schaltfläche **Anmelden**, die Marginalia anzeigt, oder öffnen Sie **Einstellungen → Marginalia → Chat-Laufzeit** und folgen Sie der Anmeldung für dieses Programm. Eine Anmeldung in einer anderen App auf dem Computer wird nicht immer übernommen. Wählen Sie dann **Erneut prüfen**.

<details>
<summary>Fehler bei der Microsoft-Anmeldung</summary>

- *Need admin approval*: Ihre Organisation muss Marginalia in Microsoft Entra genehmigen. Fragen Sie Ihr IT-Team.
- *AADSTS50020* oder *account does not exist in tenant*: Wählen Sie die richtige Kontoart (Geschäfts- oder Schulkonto oder persönliches Konto) und versuchen Sie es erneut.
- Nachrichten in Teams-Kanälen und Besprechungstranskripte brauchen auch nach der Anmeldung die Genehmigung eines Administrators.

</details>

<details>
<summary>Ein PDF wird leer oder unleserlich gelesen</summary>

Gescannte PDFs enthalten keinen Text. Wählen Sie ein Modell, das Bilder verarbeiten kann; dann sendet Marginalia stattdessen Seitenbilder. Marginalia kann ein vorhandenes PDF nicht direkt bearbeiten; bitten Sie um eine Word-Kopie zum Bearbeiten oder um ein neues PDF.
</details>

<details>
<summary>Eine Excel- oder PowerPoint-Kopie hat ihre Formatierung verloren</summary>

Die Tabellen- und Folieneditoren von Marginalia speichern vereinfachte Kopien. Diagramme, Makros, komplexe Layouts und Medien bleiben eventuell nicht erhalten. Ihr Original bleibt unverändert. Nutzen Sie Excel oder PowerPoint für das endgültige Layout.
</details>

## Einen nützlichen Fehlerbericht speichern

Klicken Sie im Chat auf **… oben rechts** und dann auf **Fehlerbericht speichern**. Sie können auch **Marginalia: Fehlerbericht speichern** über die Befehlspalette von Obsidian ausführen. Marginalia schreibt eine Notiz unter `Marginalia/Exports` in Ihrem Vault mit den letzten Fehlern und Einrichtungsdetails, ohne Schlüssel. Lesen Sie sie, bevor Sie sie weitergeben. **Einstellungen → Marginalia → Fehlerbehebung** bietet außerdem eine Debug-Protokollierung. Debug-Protokolle können Ihre Anfragen und Dokumenttext enthalten; schalten Sie die Protokollierung danach aus und lesen Sie das Protokoll, bevor Sie es weitergeben.

## Hilfe erhalten

Schreiben Sie dem Support mit Ihrer Obsidian- und Marginalia-Version, dem, was Sie versucht haben, dem genauen Fehlertext und, falls vorhanden, dem Fehlerbericht. Senden Sie keine API-Schlüssel, Lizenzschlüssel oder privaten Dokumente.
