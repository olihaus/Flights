# Chair Flüge live

Vollbild-Anzeige für die Flotte von Chair Airlines: Live-Karte, Flugtafel, Flotte, Tagesstatistik.

## Aufschalten (nur Browser nötig)
1. Auf GitHub ein neues **privates** Repo anlegen, z.B. `chair-flights`. ZIP entpacken und den ganzen Inhalt per «Add file, Upload files» hochladen.
2. In Netlify «Add new project, Import an existing project» und das Repo wählen. Die Einstellungen kommen aus `netlify.toml`.
3. Ab jetzt läuft die Live-Karte (ADS-B, ohne Key).
4. Für Zeiten und Verspätungen bei FlightAware einen AeroAPI-Key lösen (Stufe Personal) und in Netlify unter «Environment variables» eintragen:
   - `AEROAPI_KEY` = dein Key
   - `AEROAPI_MONTHLY_USD` = Kostengrenze pro Monat (optional, Standard 4.5)
5. Danach neu deployen, damit die Variablen gelten.

Vorschau mit erfundenen Daten: `/?demo=1`

## Eigene Flüge hervorheben (Dienstplan)
Quelle ist der iPhone-Kalender, in den die AIMS-eCrew-App den Dienstplan schreibt.
1. iPhone: Kalender-App, unten «Kalender», beim Dienstplan-Kalender auf (i), «Öffentlicher Kalender» einschalten, «Link teilen», kopieren.
2. Netlify, Environment variables: `ROSTER_ICS_URL` = dieser Link, `ROSTER_CODE` = eigener Code mit mindestens 8 Zeichen.
3. Neu deployen, in der App «Dienstplan» antippen und den Code einmal pro Gerät eingeben.

**Nur meine Flüge:** Im gleichen Fenster einschaltbar. Karte, Tafel und Flotte zeigen dann nur eigene Flüge (Tafel: alle kommenden). Positionen werden nur rund um diese Flüge abgefragt, auch im Hintergrund. Die Anzeige gilt pro Gerät, die Hintergrundprüfung für die ganze App (es zählt die zuletzt gespeicherte Einstellung).

**Gäste:** `ROSTER_GUEST_CODE` (mindestens 8 Zeichen, anders als `ROSTER_CODE`) und `ROSTER_NAME` (angezeigter Name) setzen und neu deployen. Gäste sehen dieselben Flüge, können aber keine Einstellungen der App ändern. Zum Sperren den Gäste-Code ändern oder löschen und neu deployen; bereits geladene Flüge verschwinden beim nächsten Abruf.

Der Kalenderlink ist ohne Passwort lesbar: nur in Netlify eintragen, nie ins Repo. Zum Widerrufen «Öffentlicher Kalender» wieder ausschalten.
Übernommen werden nur Flüge. Standby, SIM, Kurse und verfügbare Tage bleiben weg.

## Planzeiten über AeroDataBox (gratis)
`AERODATABOX_KEY` = Key von RapidAPI (Plan Basic). Abgefragt werden Zürich täglich, Stuttgart (Enter Air Stuttgart–Pristina) und Basel nur in Tageshälften mit Chair-Flügen, sonst alle 4 Tage.
Feste Grenze: 12 Einheiten pro Tag, das sind höchstens 372 im Monat. Mit `AERODATABOX_UNITS` (Einheiten pro Monat, Standard 380) änderbar.
Funktioniert `AEROAPI_KEY`, gilt FlightAware. AeroDataBox ist dann freiwillig: Reserve, und Quelle für Enter Air Stuttgart, falls FlightAware diese Flüge nicht kennt. Der Gratisplan verlangt die Quellenangabe in der App.

## Garmin-Uhr (D2 Mach 1)
Quellcode in `garmin/`. GitHub baut die App selbst (Actions, «Garmin-App bauen»), Ergebnis ist `ChairFluege.prg` unter «Artifacts».
1. In `garmin/server.txt` steht die Adresse der Webapp.
2. Uhr per USB an den Computer, `ChairFluege.prg` in den Ordner `GARMIN/Apps` kopieren, Uhr trennen.
3. App auf der Uhr öffnen, angezeigten Code in der Webapp unter Einstellungen, Garmin-Uhr eingeben, auf der Uhr START drücken.

START auf einer Flugseite öffnet das Menü: Off-Block jetzt, On-Block jetzt, Zeiten löschen, Aktualisieren. Das geht ohne Netz, die Zeiten bleiben auf der Uhr. Ohne Netz rechnet die Uhr Fortschritt und Restzeit nach Zeit weiter («ca.»).

Zubringer: eigene Seite direkt nach dem nächsten Flug. Wird es knapp, steht auf der Flugseite «Zubringer spät».

Erinnerung 5 Minuten vor und zum erwarteten Off-Block (geplante oder verschobene Zeit). Bei offener App vibriert die Uhr. Bei geschlossener App erlaubt Garmin nur einen Hinweis; ob die Uhr dabei vibriert, zeigt «Alarm testen» im Menü. Dort lässt sich die Vibration auch ausschalten. Bei Gästen ist sie zuerst aus.

Abfrage: beim Öffnen, offen alle 5 Minuten, im Hintergrund alle 30 Minuten. Ein geänderter Code sperrt alle Uhren, die damit verbunden wurden.

## Kosten
FlightAware verrechnet 0.005 USD pro Abfrageseite. Die Anzeige verteilt die Abfragen über den Tag und stoppt an der Monatsgrenze.
Der Zähler erfasst nur Abfragen dieser App. Die Preise können ändern, Konstante `PRICE` in `netlify/lib/plan.mjs`.
## Verspätung und Blockzeiten
Verspätung = Off-Block gegen STD und On-Block gegen STA. Quelle in dieser Reihenfolge:
1. Off-/On-Block von FlightAware
2. ADS-B am Boden: erste Bewegung weg vom Standplatz, letzter Halt nach der Landung (mit ≈ markiert)
3. Runway-Zeit und geplante Rollzeit (mit ≈ markiert)

`watch.mjs` erfasst das auch bei geschlossener Anzeige: alle 5 Minuten, rund um fällige Abflüge alle 2 Minuten (3 bis 24 Uhr UTC). Die Abflugfenster kommen aus dem Flugplan, der dafür einmal pro Tag bei FlightAware geholt wird. Ohne FlightAware-Key: ↗ Start, ↘ Landung (Runway-Zeiten).

## Nutzungsrechte
adsb.fi und FlightAware Personal sind nur für private Nutzung. Für eine Anzeige im Betrieb braucht es andere Verträge.

## Flotte ändern
`netlify/lib/fleet.mjs` (Registration, Mode-S-Hex, Typ) und `public/config.js`. Gemietete Flugzeuge fremder Betreiber erscheinen auf der Karte erst, wenn sie dort eingetragen sind.

## Quellen
Karte: Natural Earth. Bibliothek: Leaflet. Schrift: B612. Strecken ohne Flugplan-Key: adsbdb.com.
