import Toybox.Application;
import Toybox.Background;
import Toybox.Lang;
import Toybox.Time;

// Erinnerung 5 Minuten vor und zum erwarteten Off-Block
(:background :glance)
module Alert {
    const LEAD = 300;

    // Ohne eigene Wahl nur beim eigenen Dienstplan, nicht bei Gästen
    function enabled() as Lang.Boolean {
        var v = Application.Storage.getValue("al");
        if (v instanceof Lang.Number) {
            return v == 1;
        }
        var d = Application.Storage.getValue("d");
        return d instanceof Lang.Dictionary && (d as Lang.Dictionary)["o"] == 1;
    }

    // Nächste offene Erinnerung: [Flug, 0 = vorher / 1 = Off-Block, Zeitpunkt, Schlüssel]
    function upcoming(now as Lang.Number) as Lang.Array? {
        var d = Application.Storage.getValue("d");
        if (!(d instanceof Lang.Dictionary) || !enabled()) {
            return null;
        }
        var l = (d as Lang.Dictionary)["f"];
        if (!(l instanceof Lang.Array)) {
            return null;
        }
        var marks = Application.Storage.getValue("m");
        var told = Application.Storage.getValue("ad");
        var best = null as Lang.Array?;
        for (var i = 0; i < (l as Lang.Array).size(); i++) {
            var f = (l as Lang.Array)[i] as Lang.Dictionary;
            var t = f["t"];
            if (!(t instanceof Lang.Number) || f["x"] == 1 || f["c"] == 4 || f["ob"] == 1) {
                continue;
            }
            var key = f["n"] + "|" + f["ts"];
            if (marks instanceof Lang.Dictionary && (marks as Lang.Dictionary)[key] != null) {
                continue;
            }
            for (var p = 0; p < 2; p++) {
                var at = (t as Lang.Number) - (p == 0 ? LEAD : 0);
                if (now >= at + 240) {
                    continue;
                }
                // Schon gemeldet, ausser die Zeit hat sich seither deutlich verschoben
                var old = told instanceof Lang.Dictionary ? (told as Lang.Dictionary)[key + "|" + p] : null;
                if (old instanceof Lang.Number && ((old as Lang.Number) - at).abs() < 180) {
                    continue;
                }
                if (best == null || at < ((best as Lang.Array)[2] as Lang.Number)) {
                    best = [f, p, at, key + "|" + p] as Lang.Array;
                }
            }
        }
        return best;
    }

    // Fällige Erinnerung als [Titel, Text, Art] und als erledigt merken
    function fire(now as Lang.Number, early as Lang.Number) as Lang.Array? {
        var u = upcoming(now);
        if (u == null || now < (u[2] as Lang.Number) - early) {
            return null;
        }
        var s = Application.Storage.getValue("ad");
        var told = s instanceof Lang.Dictionary && (s as Lang.Dictionary).size() < 8 ? s as Lang.Dictionary : {};
        told[u[3]] = u[2];
        Application.Storage.setValue("ad", told as Application.Storage.ValueType);
        var f = u[0] as Lang.Dictionary;
        return [u[1] == 0 ? "Off-Block in 5 min" : "Off-Block jetzt", f["n"] + " " + f["a"] + "-" + f["b"] + ", " + f["d"], u[1]] as Lang.Array;
    }

    // Nächsten Hintergrundlauf festlegen. Garmin verlangt mindestens 5 Minuten Abstand.
    function wakeAt(now as Lang.Number, last as Lang.Number) as Lang.Number {
        var base = last + 301 > now ? last + 301 : now + 1;
        if (Application.Storage.getValue("ts") != null) {
            return base > now + 20 ? base : now + 20;
        }
        var next = now + 1800;
        var u = upcoming(now);
        if (u != null) {
            var at = (u[2] as Lang.Number) + 5;
            if (at - 310 >= base) {
                // Kurz vorher nochmals die aktuelle Zeit holen
                next = at - 310 < next ? at - 310 : next;
            } else {
                next = at;
            }
        }
        return next > base ? next : base;
    }

    function schedule() as Void {
        try {
            var last = Background.getLastTemporalEventTime();
            var l = last instanceof Time.Moment ? (last as Time.Moment).value() : 0;
            Background.registerForTemporalEvent(new Time.Moment(wakeAt(Time.now().value(), l)));
        } catch (e) {
            try {
                Background.registerForTemporalEvent(new Time.Duration(30 * 60));
            } catch (e2) {
                // Gerade nicht erlaubt, beim nächsten Öffnen wieder
            }
        }
    }
}
