# ❄ Winterwunderland Overlay

Ein Userscript für Tampermonkey, das jede Website in eine kleine Winterlandschaft verwandelt. Das Overlay liegt über der Seite, Klicks gehen hindurch, die Website bleibt normal bedienbar.

## Funktionen

- **Schneefall** in drei Tiefenebenen mit realistischen, taumelnden Schneekristallen
- **Schneedecke mit Verwehungen**, die der Wind formt und umlagert
- **Eiszapfen** am oberen Rand, die wachsen, tropfen und gelegentlich abbrechen
- **Tannen** mit Lichterketten, Lametta und leuchtendem Stern
- **Schneemänner** (bis zu 5), die nach und nach gebaut werden und sich Schneeballschlachten liefern
- **Weihnachtsmann-Schlitten** mit Rentieren, Glitzerschweif und verlorenen Geschenken
- **Tiere und Gäste:** Hase, Rotkehlchen, rodelnde Kinder und ab und zu ein Pinguin
- **Countdown-Schilder** bis Heiligabend und nach Weihnachten bis Silvester
- **Pause bei Videos:** Der Schnee blendet sich aus, solange ein Video läuft

## Bedienung

| Taste | Wirkung |
|---|---|
| `ESC` | Overlay aus- und einblenden. Der Zustand wird pro Website gemerkt. |
| `STRG` gedrückt halten + Maus | Schneeschieber: Schnee schieben und werfen, Eiszapfen abschlagen, Schnee von Tannen und Schildern klopfen, Geschenke ausgraben |

Im Tampermonkey-Menü kann das Overlay für alle Seiten abgeschaltet oder die Szene zurückgesetzt werden.

## Installation

1. [Tampermonkey](https://www.tampermonkey.net/) in Chrome installieren.
2. Unter `chrome://extensions` in den Details von Tampermonkey **„Nutzerskripts zulassen“** aktivieren.
3. **[Hier klicken zum Installieren](https://raw.githubusercontent.com/GadgetScript/Winterwunderland-Userscript/main/winterwunderland.user.js)** und im Tampermonkey-Dialog auf **Installieren** klicken.

## Updates

Das Skript aktualisiert sich über `@updateURL` und `@downloadURL` im Kopf selbst. Damit ein Update ankommt:

1. Änderungen machen und `@version` erhöhen (z. B. `2.5.0` → `2.5.1`)
2. Committen und pushen

Tampermonkey prüft regelmäßig auf neue Versionen. Sofort geht es im Dashboard über „Nach Updates suchen“.

> Einstellungen bitte im Repository ändern, nicht im Tampermonkey-Editor. Lokale Änderungen werden beim nächsten Update überschrieben.

## Einstellungen

Alle Optionen stehen oben im Skript im Block `CONFIG`. Jede Funktion lässt sich einzeln abschalten oder anpassen, zum Beispiel:

| Option | Bedeutung |
|---|---|
| `maxDPR` | Renderauflösung, `1` spart Leistung |
| `esc.modus` | `'doppelt'`: erst zweimal ESC kurz hintereinander blendet um |
| `esc.merken` | `'seite'`, `'global'` oder `'nie'` |
| `videoPause.aktiv` | Pause bei Videos ein/aus |
| `boden.zielHoehe` | Wie hoch der Schnee im Mittel liegt |
| `schneemann.max` | Maximale Anzahl Schneemänner |
| `schild.silvesterAb` | Ab welchem Dezembertag das Silvester-Schild erscheint |

## Hinweise

- Nutzer mit der Systemeinstellung „Bewegung reduzieren“ sehen kein Overlay.
- In eingebetteten Frames läuft nur ein kleiner Weiterleiter für Tasten und Videostatus, dort wird kein Schnee gezeichnet.
