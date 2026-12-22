# KI auswählen und verbinden

*Mit KI erstellte Übersetzung, noch nicht von Muttersprachlern geprüft. Maßgeblich ist die englische Fassung. Die Screenshots zeigen die englische Oberfläche.*

**Kurz gesagt:** Wählen Sie beim ersten Start die Option, die dazu passt, wie Sie heute für KI bezahlen. Abos melden sich über einen Browser an; Schlüssel gehören in **Einstellungen → Marginalia → API-Anbieter**, niemals in den Chat.

Marginalia braucht ein Modell, um Ihnen zu antworten. Die Frage beim ersten Start, **Wie nutzen Sie KI heute?**, legt den Einrichtungsweg fest. Sie öffnen sie erneut über **… oben rechts im Chat → Einführung**. Den Weg können Sie später unter **Einstellungen → Marginalia → Chat-Laufzeit** ändern.

![Die Einrichtungsfrage beim ersten Start](../../images/first-run.png)

| Auswahl beim ersten Start | Was Marginalia tut | Was Sie tun |
| --- | --- | --- |
| **Ich zahle für Claude** | Sucht nach Claude Code und bietet bei Bedarf **Claude Code herunterladen** an | Installieren Sie es über die geöffnete Herstellerseite, wählen Sie **Erneut prüfen** und melden Sie sich an |
| **Ich zahle für ChatGPT** | Sucht nach Codex und bietet bei Bedarf **Codex herunterladen** an | Installieren Sie es über die geöffnete Herstellerseite, wählen Sie **Erneut prüfen** und melden Sie sich an |
| **Ich zahle nicht für KI** | Bietet einen Google-Gemini-Schlüssel mit der integrierten Engine an | Nutzen Sie **Kostenlosen Schlüssel holen**, geben Sie ihn im Einrichtungsformular ein und wählen Sie dann **Verbinden**; lesen Sie den Datenschutzhinweis auf dem Bildschirm |
| **KI läuft auf diesem Computer** | Sucht nach einem laufenden Ollama- oder LM-Studio-Modell | Starten Sie das Programm für lokale Modelle und laden Sie dort ein Modell herunter; kehren Sie zurück und wählen Sie **Erneut prüfen** |
| **Meine Organisation hat mir Zugang gegeben** oder **Ich habe einen Schlüssel** | Öffnet **API-Anbieter**; kann **OpenCode herunterladen** anbieten | Geben Sie die Dienstadresse und den Schlüssel ein, die Ihre Organisation oder Ihr Anbieter Ihnen gegeben hat, und testen Sie dann das Modell |

Ein **API-Schlüssel** ist ein geheimer Schlüssel, den ein KI-Anbieter für die nutzungsabhängig abgerechnete API vergibt. Er ist unabhängig von einem Claude- oder ChatGPT-Abo. Bewahren Sie Schlüssel im Einstellungsformular auf, nicht in einer Chatnachricht oder Notiz. Ein **lokales Modell** läuft in einem Programm auf Ihrem eigenen Computer; Marginalia braucht dieses Programm weiterhin in laufendem Zustand.

## Claude Code, Codex und OpenCode

Für diese drei Programme erkennt das kostenlose Plugin eine vorhandene Installation und zeigt bei Bedarf eine Schaltfläche zum Herunterladen. Diese öffnet die Herstellerseite; folgen Sie dort der Installationsanleitung. Marginalia installiert das Programm nicht selbst. Der separate Marginalia-Installer für Intel-Macs enthält OpenCode.

Wenn Installation oder Erkennung fehlschlagen, folgen Sie der offiziellen Seite, die Marginalia öffnet. Kehren Sie dann zu **Chat-Laufzeit → Erneut prüfen** zurück. Ist das Programm an einem eigenen Ort installiert, geben Sie den vollständigen Pfad unter **Programmpfad** (oder **Speicherort von OpenCode**) ein. Eine Anmeldung bei Claude Code oder Codex öffnet den eigenen Browser-Ablauf des Programms; OpenCode nutzt den KI-Dienst, der unter **API-Anbieter** eingerichtet ist.

Die **integrierte** Chat-Engine braucht kein eigenes Laufzeitprogramm. Sie braucht trotzdem einen verbundenen KI-Anbieter oder ein lokales Modell. Prüfen Sie, ob die Einrichtung ein funktionierendes Modell meldet, und senden Sie vor Ihrer ersten echten Aufgabe ein kurzes Hallo. Ein Wechsel der Laufzeit startet einen neuen Chat; frühere Unterhaltungen bleiben in der Liste der Unterhaltungen.

Sie nutzen Azure, Amazon Bedrock, Mistral, einen internen Server oder einen Proxy am Arbeitsplatz? Siehe [Eigene Modelle und Netzwerke](own-models-and-network.md).

<details>
<summary>Technische Details für Fortgeschrittene</summary>

Wie die Laufzeiten Marginalia-Werkzeuge und Berechtigungen gemeinsam nutzen, steht unter [Chat-Laufzeiten](../../../CHAT_RUNTIMES.md).
</details>
