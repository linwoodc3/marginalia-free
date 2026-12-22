# Eigene Modelle, Firmennetzwerke und geschlossene Netzwerke

*Mit KI erstellte Übersetzung, noch nicht von Muttersprachlern geprüft. Maßgeblich ist die englische Fassung. Die Screenshots zeigen die englische Oberfläche.*

**Kurz gesagt:** Marginalia funktioniert in jedem Plan ohne Anthropic- oder OpenAI-Konto. Fügen Sie Ihren Dienst unter **Einstellungen → Marginalia → API-Anbieter** hinzu. Hinter einem Proxy am Arbeitsplatz findet Marginalia den Proxy und die Zertifikate Ihrer Organisation meist selbst. Falls nicht, legen Sie sie unter **Netzwerk und Websuche** fest.

## Ihr eigenes Modell verbinden

Öffnen Sie **Einstellungen → Marginalia → API-Anbieter → Anbieter hinzufügen** oder **Modell auf diesem Computer hinzufügen**. Wählen Sie eine passende Vorlage, falls vorhanden, geben Sie die Adresse und den Schlüssel ein, die Ihr Anbieter oder Ihre Organisation Ihnen gegeben hat, und testen Sie dann. Senden Sie vor echter Arbeit ein kurzes Hallo in einem neuen Chat.

| Sie haben | Wählen Sie | Schlüssel nötig |
| --- | --- | --- |
| Azure OpenAI | Vorlage Azure OpenAI | Ja |
| Amazon Bedrock | Vorlage Amazon Bedrock | Ja |
| Mistral | Vorlage Mistral | Ja |
| Ollama, LM Studio oder llama.cpp auf diesem Computer | **Modell auf diesem Computer hinzufügen** | Nein |
| Einen internen Modellserver am Arbeitsplatz | **Anbieter hinzufügen** mit seiner Adresse | Nur wenn Ihr Server einen verlangt |
| Einen beliebigen Dienst, der das Chat-Format von OpenAI akzeptiert | **Anbieter hinzufügen** | Meistens |

Für ein Modell auf Ihrem Computer sucht die Auswahl **KI läuft auf diesem Computer** beim ersten Start nach Ollama oder LM Studio und prüft weiter, bis ein Modell bereit ist.

![Die Einrichtung beim ersten Start sucht nach einem Modell auf diesem Computer](../../images/setup-local-model.png)

<details>
<summary>Interne Server mit einfachem http://</summary>

Marginalia nutzt für das Internet HTTPS. Für einen Modellserver im eigenen Netzwerk Ihrer Organisation, der einfaches `http://` nutzt, schalten Sie den Zugriff auf private Netzwerke unter **Netzwerk und Websuche** ein. Tun Sie das nur in einem Netzwerk, dem Sie vertrauen.
</details>

<details>
<summary>Eine Modellliste wurde geladen, aber der Chat schlägt fehl</summary>

Eine Modellliste beweist, dass Adresse und Schlüssel funktionieren, nicht dass ein Modell antworten kann. Nutzen Sie die Testschaltfläche und dann ein kurzes Hallo. Häufige Ursachen: Die Modell-ID ist falsch (404), der Schlüssel hat keinen Zugriff (401 oder 403) oder Sie haben ein Nutzungslimit erreicht (429).
</details>

## Firmennetzwerke: Proxy und Zertifikate

Beim Start liest Marginalia Ihren Proxy aus den Netzwerkeinstellungen des Computers und die Zertifikate Ihrer Organisation aus dem Mac-Schlüsselbund, dem Windows-Zertifikatspeicher oder dem Linux-Zertifikatsbündel. Scheitert eine Anfrage mit einem Zertifikatsfehler, liest es sie erneut und versucht es noch einmal.

Scheitert sie weiterhin, öffnen Sie **Einstellungen → Marginalia → Netzwerk und Websuche** und legen fest:

- **Proxy:** die Proxy-Adresse von Ihrem IT-Team. Dateien für die automatische Proxy-Konfiguration (PAC) werden nicht unterstützt; bitten Sie die IT um die einfache Adresse.
- **Proxy umgehen für:** interne Adressen, die nicht über den Proxy gehen sollen.
- **Den Zertifikaten dieses Computers vertrauen** oder **Zusätzliche Zertifikatsdatei:** für Netzwerke, die verschlüsselten Datenverkehr prüfen.
- **Adresse testen:** prüft eine Adresse mit diesen Einstellungen.

## Websuche

Wählen Sie unter **Netzwerk und Websuche** einen **Suchdienst**: SearXNG (ein Suchserver, den Sie oder Ihre Organisation betreiben; kein Schlüssel), Brave Search oder Tavily (jeweils mit Ihrem eigenen Schlüssel). Zum Lesen einer Webseite brauchen Sie keinen Suchdienst. Die integrierte wissenschaftliche Suche funktioniert ohne einen davon.

<details>
<summary>Was eine Suche sendet</summary>

Eine Suche sendet nur die Suchanfrage, daher ist sie auf jeder Zugriffsstufe erlaubt. Beim Lesen einer Seite kann Text in der Adresse stehen, daher richtet es sich nach Ihrer Zugriffsstufe: Unter **Mich zuerst fragen** wird vorher gefragt, unter **Vollzugriff** ist es erlaubt.
</details>

## Transkription

Marginalia kann Aufnahmen mit einem Sprache-zu-Text-Modell in Text umwandeln. Das ist in jedem Plan kostenlos und ausgeschaltet, bis Sie ein Modell wählen.

1. Fügen Sie den Anbieter unter **Einstellungen → Marginalia → API-Anbieter** hinzu, falls er noch nicht da ist.
2. Öffnen Sie **Einstellungen → Marginalia → Transkription**. Wählen Sie den Anbieter und geben Sie den Modellnamen ein, zum Beispiel `whisper-1`, `gpt-4o-transcribe` oder `whisper-large-v3`.
3. Bitten Sie im Chat: „Transcribe Interviews/ana.m4a and save the transcript.“

Aufnahmen können mp3, m4a, wav, webm, mp4, mpeg, ogg oder flac sein, bis 25 MB. Gespeicherte Transkripte kommen nach `Marginalia/Transcripts` und sind als maschinelle Transkripte gekennzeichnet.

<details>
<summary>Welche Dienste funktionieren und wohin die Aufnahme geht</summary>

Jeder Dienst, der das Transkriptionsformat von OpenAI (`POST …/audio/transcriptions`) akzeptiert, funktioniert: OpenAI, Azure OpenAI über ein kompatibles Gateway, Groq und lokale Whisper-Server wie faster-whisper-server oder ein whisper.cpp-Server. Ein gehosteter Dienst erhält die ganze Aufnahme zu seinen Bedingungen. Ein Server auf Ihrem Computer oder in Ihrem Netzwerk behält sie dort.

Teilen Sie eine längere Aufnahme in Teile unter 25 MB oder speichern Sie sie mit niedrigerer Bitrate. Maschinelle Transkripte verhören sich bei Namen, Zahlen, Akzenten und überlappendem Sprechen; prüfen Sie Zitate anhand der Aufnahme.
</details>

## Geschlossene (Air-Gap-)Netzwerke

Marginalia kann mit einem internen Modellserver vollständig offline laufen:

- Lizenzschlüssel werden auf Ihrem Computer geprüft und kontaktieren nie einen Server.
- Die Free- und Pro-Builds enthalten alles, was sie brauchen; beim ersten Start wird nichts heruntergeladen.
- Die Websuche braucht einen Suchdienst. In einem Netzwerk mit Internetzugang über einen Proxy funktionieren Brave Search oder Tavily mit Ihrem eigenen Schlüssel und den Zertifikaten, die Marginalia findet. In einem vollständig geschlossenen Netzwerk funktioniert nur ein interner SearXNG-Server, und er durchsucht nur, was in Ihrem Netzwerk liegt. Zum Lesen einer Seite, deren Adresse Sie kennen, brauchen Sie keinen Suchdienst.
- Wissenschaftliche Suche, Kontoverbindungen und Bilderstellung brauchen Dienste, die Ihr Netzwerk erreichen kann. Die Transkription funktioniert mit einem Whisper-Server in Ihrem Netzwerk.

Ihr IT-Team kann Einstellungen für alle sperren; siehe [Für IT und Administratoren](for-it-admins.md).
