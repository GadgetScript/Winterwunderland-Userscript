# ❄ Winterwunderland Overlay

Ein Userscript für Tampermonkey, das jede Website in eine kleine Winterlandschaft verwandelt. Das Overlay liegt über der Seite, Klicks gehen hindurch, die Website bleibt normal bedienbar.

## Funktionen

- **Schneefall** in drei Tiefenebenen mit realistischen, taumelnden Schneekristallen
- **Schneedecke mit Verwehungen**, die der Wind formt und umlagert
- **Eiszapfen** am oberen Rand, die wachsen und gelegentlich abbrechen (Tropfen über `eiszapfen.tropfen` zuschaltbar)
- **Tannen** mit Lichterketten, Lametta und leuchtendem Stern
- **Schneemänner** (bis zu 5), die nach und nach gebaut werden und sich Schneeballschlachten liefern
- **Weihnachtsmann-Schlitten** mit Rentieren, Glitzerschweif und verlorenen Geschenken
- **Tiere und Gäste:** Hase, Rotkehlchen, rodelnde Kinder und ab und zu ein Pinguin
- **Kinderchor:** Manchmal stellen sich die Kinder an eine Tanne und singen eine oder zwei Strophen „O Tannenbaum“. Die Lichter blinken im Takt, Rotkehlchen und Hase hören zu
- **Kinder-Schneeballschlacht:** Manchmal stellen die Kinder ihren Schlitten als Deckung auf und bewerfen einen Schneemann. Er wirft zurück, zum Schluss mit einem großen Ball, und die Kinder rennen lachend davon
- **Countdown-Schilder** bis Heiligabend und nach Weihnachten bis Silvester
- **Pause bei Videos:** Der Schnee blendet sich aus, solange ein Video läuft
- **Nachtmodus** mit Mond, funkelnden Sternen, goldenen Sternschnuppen und gelegentlichem Polarlicht
- **Schneesturm** auf Knopfdruck, ein zweiter Klick beendet ihn
- **Radialmenü** oben rechts für alle Schalter

## Bedienung

| Taste | Wirkung |
|---|---|
| `ESC` | Overlay aus- und einblenden. Der Zustand wird pro Website gemerkt. |
| `STRG` gedrückt halten + Maus | Schneeschieber: Schnee schieben und werfen, Eiszapfen abschlagen, Schnee von Tannen und Schildern klopfen, Geschenke ausgraben |

Oben rechts sitzt ein blasser Schneeflocken-Knopf. Fährt man mit der Maus darüber, klappt das Menü auf:

| Knopf | Wirkung |
|---|---|
| Auge | Overlay aus- und einblenden (wie ESC) |
| Wolke | Schneefall stoppen oder starten. Vorhandene Flocken fallen noch zu Ende, beim Starten rieselt es langsam wieder los |
| Wind | 20 Sekunden Schneesturm, nochmal klicken beendet ihn |
| Vorspulen | Gedrückt halten: der Schnee am Boden wächst schneller |
| Schieber | Schneeschieber dauerhaft an, ohne STRG. Der Mauszeiger bleibt sichtbar |
| Mond/Sonne | Zwischen Tag und Nacht wechseln |
| Pfeil | Szene zurücksetzen |

Den Knopf kann man mit gedrückter Maustaste verschieben. Position, Tag/Nacht und Schneefall werden für alle Seiten gemerkt.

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
| `rodeln.singen.aktiv` | Kinder singen an der Tanne, `anteil` = wie oft statt nur Rodeln (Standard `0.33`), `strophen` = `[1, 2]` |
| `rodeln.schlacht.aktiv` | Kinder machen eine Schneeballschlacht gegen einen Schneemann, `anteil` = wie oft (Standard `0.33`), `wuerfe` = Würfe der Kinder |
| `hase.max` | Wie viele Hasen gleichzeitig herumhüpfen (Standard `2`) |
| `hase.schneehase` | Jeder zweite Hase ist ein weißer Schneehase (Standard `true`) |
| `menue.aktiv` | Radialmenü ein/aus, `menue.ruhe` = Deckkraft im Ruhezustand |
| `nacht.himmel` | Wie dunkel der Nachthimmel oben ist (Standard `0.55`) |
| `nacht.mond` | Deckkraft des Mondes (Standard `0.55`) |
| `sturm.dauer` | Länge eines Schneesturms in Sekunden |
| `boden.zielHoehe` | Wie hoch der Schnee im Mittel liegt |
| `schneemann.max` | Maximale Anzahl Schneemänner |
| `schild.silvesterAb` | Ab welchem Dezembertag das Silvester-Schild erscheint |

## Hinweise

- Nutzer mit der Systemeinstellung „Bewegung reduzieren“ sehen kein Overlay.
- In eingebetteten Frames läuft nur ein kleiner Weiterleiter für Tasten und Videostatus, dort wird kein Schnee gezeichnet.
