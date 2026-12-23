# Lizenzschlüssel, Pläne und Abrechnung

*Mit KI erstellte Übersetzung, noch nicht von Muttersprachlern geprüft. Maßgeblich ist die englische Fassung. Die Screenshots zeigen die englische Oberfläche.*

**Kurz gesagt:** Free braucht keinen Schlüssel. Für Pro oder Team kaufen Sie einen Plan, warten auf den Schlüssel per E-Mail (innerhalb eines Werktags) und fügen ihn unter **Einstellungen → Marginalia → Lizenz → Lizenzschlüssel → Diesen Schlüssel verwenden** ein. Der Schlüssel wird auf Ihrem Computer geprüft und funktioniert offline.

## Pro oder Team einschalten

1. Kaufen Sie einen Plan auf der [Preisseite](https://marginalia-plugin.com/pricing). Stripe wickelt den Kauf ab und schickt eine Quittung per E-Mail.
2. Warten Sie auf die E-Mail mit dem Lizenzschlüssel. Sie kommt innerhalb eines Werktags. Der Schlüssel ist eine lange Zeile, die mit `MARGINALIA-1.` beginnt.
3. Öffnen Sie in Obsidian **Einstellungen → Marginalia → Lizenz**. Fügen Sie den ganzen Schlüssel in **Lizenzschlüssel** ein und wählen Sie **Diesen Schlüssel verwenden**.
4. Prüfen Sie die Meldung unter dem Schlüssel. Sie nennt Ihren Plan und sein Enddatum, zum Beispiel *Marginalia Pro für Contoso, bis 2027-12-08.*

Starten Sie nach dem Hinzufügen eines Schlüssels einen neuen Chat, damit die neuen Werkzeuge geladen werden.

<details>
<summary>Der Schlüssel wird als ungültig gemeldet</summary>

| Meldung | Was Sie tun |
| --- | --- |
| *Dies ist kein Marginalia-Lizenzschlüssel* | Kopieren Sie den ganzen Schlüssel erneut, beginnend mit `MARGINALIA-1.` |
| *Dieser Lizenzschlüssel ist beschädigt* oder *ist ungültig* | Kopieren Sie ihn erneut exakt; E-Mail-Programme fügen manchmal Leerzeichen ein oder kürzen lange Zeilen. Leerzeichen und Zeilenumbrüche im Schlüssel werden ignoriert. |
| *mit einem Schlüssel signiert, den diese Marginalia-Version nicht kennt* | Aktualisieren Sie Marginalia und versuchen Sie es erneut. |
| *beginnt an einem späteren Datum* | Prüfen Sie Datum und Uhrzeit Ihres Computers. |

Schlägt es weiterhin fehl, schicken Sie dem Support den Text der Meldung per E-Mail. Geben Sie den Schlüssel nicht an einem öffentlichen Ort weiter.
</details>

## Was passiert, wenn ein Plan endet

- **Vor dem Enddatum:** Die Einstellungen erinnern Sie ab sieben Tagen vorher.
- **Nach dem Enddatum:** Bezahlte Funktionen funktionieren während einer Kulanzfrist weiter: 7 Tage bei einem Monatsplan, 14 Tage bei einem Jahresplan.
- **Nach der Kulanzfrist:** Marginalia wechselt zurück zu Free. **Nichts, was Sie erstellt haben, geht verloren.** Fügen Sie einen Verlängerungsschlüssel ein, um bezahlte Funktionen wieder einzuschalten.

<details>
<summary>Warum endet ein Schlüssel, obwohl ich automatisch bezahlt habe?</summary>

Schlüssel werden von Hand signiert und offline geprüft, daher fragt Marginalia nie bei einem Server nach, ob Sie verlängert haben. Mit jeder Verlängerung kommt ein neuer Schlüssel per E-Mail. Fügen Sie ihn ein, sobald er eintrifft. Wenn Sie die Uhr Ihres Computers zurückstellen, verlängert das keinen Schlüssel.
</details>

## Ändern, kündigen oder per Rechnung zahlen

Für Änderungen, Rechnungen, Erstattungen und zusätzliche Team-Mitglieder schreiben Sie an [billing@marginalia-plugin.com](mailto:billing@marginalia-plugin.com?subject=Marginalia%20Abrechnung).

- **Ändern oder kündigen:** Nutzen Sie **Abo verwalten** auf der Dankesseite, die Sie nach dem Kauf gesehen haben, oder schreiben Sie dem Support von der Adresse, mit der Sie bezahlt haben. Eine Kündigung wird zum Ende des bezahlten Zeitraums wirksam.
- **Rechnung oder Bestellung:** Schreiben Sie dem Support mit dem Plan, der Zahl der Personen und Ihrem Ansprechpartner für die Abrechnung. Stripe schickt die Rechnung.
- **Rückerstattungen:** Schreiben Sie dem Support.

<details>
<summary>Team: 5 Personen, dann mehr</summary>

Ein Team-Plan gilt für 5 Personen. Weitere Personen fügen Sie beim Kauf hinzu, für je $29.99 pro Jahr oder $3.99 pro Monat. Um später Personen hinzuzufügen, schreiben Sie dem Support von der Adresse, mit der Sie bezahlt haben. Jede Person im Team fügt den Team-Schlüssel in ihr eigenes Marginalia ein. Für eine größere Organisation fordern Sie beim Support ein Angebot an.
</details>

<details>
<summary>Einen Schlüssel entfernen oder auf einen anderen Computer übertragen</summary>

**Einstellungen → Marginalia → Lizenz → Schlüssel entfernen** schaltet bezahlte Funktionen aus. Nichts, was Sie erstellt haben, geht verloren. Um Ihren Schlüssel auf einem anderen Computer zu nutzen, den Sie verwenden, fügen Sie ihn auch dort ein. Schlüssel liegen im Anmeldedatenspeicher des jeweiligen Computers, daher fragt ein Vault, der auf einen anderen Computer synchronisiert wird, erneut nach dem Schlüssel.
</details>

<details>
<summary>Brauchen Pro und Team einen anderen Download?</summary>

Ein Schlüssel schaltet bezahlte Funktionen in dem Marginalia ein, das Sie bereits haben. Für Pro und Team gibt es zusätzlich ein Pro-Release mit der größeren Skill-Bibliothek und den mitgelieferten Python-Analysewerkzeugen. Ihre Lizenz-E-Mail sagt, wo Sie es bekommen. Installieren Sie es wie ein Update; siehe [Installieren, aktualisieren oder entfernen](install-update-remove.md).
</details>

Was jeder Plan enthält, steht unter [Free, Pro und Team](plans-and-data.md).
