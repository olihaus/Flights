import Toybox.Application;
import Toybox.Communications;
import Toybox.Lang;
import Toybox.Math;
import Toybox.System;
import Toybox.WatchUi;

// Daten und Abfrage der geöffneten App
class Model {
    var data as Lang.Dictionary? = null;
    var paired as Lang.Boolean = true;
    var loading as Lang.Boolean = false;
    var error as Lang.String? = null;
    var offline as Lang.Boolean = false;
    var id as Lang.String = "";

    function initialize() {
        var stored = Application.Storage.getValue("id");
        id = stored instanceof Lang.String ? stored as Lang.String : newId();
        var d = Application.Storage.getValue("d");
        if (d instanceof Lang.Dictionary) {
            data = d as Lang.Dictionary;
        }
    }

    // 8 zufällige Zeichen ohne 0, O, 1 und I
    function newId() as Lang.String {
        var set = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
        var s = "";
        Math.srand(System.getTimer() + Toybox.Time.now().value());
        for (var i = 0; i < 8; i++) {
            var k = (Math.rand() >> 8) & 31;
            s += set.substring(k, k + 1);
        }
        Application.Storage.setValue("id", s);
        return s;
    }

    function load() as Void {
        if (loading) {
            return;
        }
        if (!System.getDeviceSettings().connectionAvailable) {
            offline = true;
            error = null;
            WatchUi.requestUpdate();
            return;
        }
        loading = true;
        Communications.makeWebRequest(SERVER + "/api/watch", {}, {
            :method => Communications.HTTP_REQUEST_METHOD_GET,
            :headers => { "x-watch" => id },
            :responseType => Communications.HTTP_RESPONSE_CONTENT_TYPE_JSON
        }, method(:onReceive));
        WatchUi.requestUpdate();
    }

    function onReceive(code as Lang.Number, d as Lang.Dictionary or Lang.String or Null) as Void {
        loading = false;
        if (code == 200 && d instanceof Lang.Dictionary) {
            data = d as Lang.Dictionary;
            paired = true;
            offline = false;
            error = null;
            Application.Storage.setValue("d", d as Application.Storage.ValueType);
            Alert.schedule();
        } else if (code == 401) {
            paired = false;
            data = null;
            error = null;
            Application.Storage.deleteValue("d");
        } else if (code == -104 || code == -2 || code == -300) {
            offline = true;
            error = null;
        } else {
            error = "Fehler " + code;
        }
        WatchUi.requestUpdate();
    }

    function list(key as Lang.String) as Lang.Array {
        if (data != null) {
            var x = (data as Lang.Dictionary)[key];
            if (x instanceof Lang.Array) {
                return x as Lang.Array;
            }
        }
        return [];
    }

    // Von Hand gedrückte Blockzeiten: Schlüssel Flugnummer + STD, Wert [Off-Block, On-Block] in Sekunden
    function key(f as Lang.Dictionary) as Lang.String {
        return f["n"] + "|" + f["ts"];
    }

    function marks() as Lang.Dictionary {
        var m = Application.Storage.getValue("m");
        return m instanceof Lang.Dictionary ? m as Lang.Dictionary : {};
    }

    function mark(f as Lang.Dictionary, i as Lang.Number, t as Lang.Number?) as Void {
        var all = marks();
        var k = key(f);
        var now = Toybox.Time.now().value();
        // Einträge nach 3 Tagen löschen
        var keys = all.keys();
        for (var n = 0; n < keys.size(); n++) {
            var v = all[keys[n]] as Lang.Array;
            if (now - (v[0] as Lang.Number) > 3 * 86400) {
                all.remove(keys[n]);
            }
        }
        if (t == null) {
            all.remove(k);
        } else {
            var old = all[k];
            var out = old instanceof Lang.Array ? (old as Lang.Array)[0] as Lang.Number : t;
            all[k] = i == 0 ? [t, 0] : [out, t];
        }
        Application.Storage.setValue("m", all as Application.Storage.ValueType);
        Alert.schedule();
        WatchUi.requestUpdate();
    }

    // Flug so, wie er jetzt gilt: eigene Tastenzeiten und ohne Netz weitergerechnete Werte
    function current(f as Lang.Dictionary, now as Lang.Number) as Lang.Dictionary {
        if (!(f["ts"] instanceof Lang.Number) || !(f["te"] instanceof Lang.Number) || !(f["t"] instanceof Lang.Number)) {
            return f;
        }
        var g = {} as Lang.Dictionary;
        var keys = f.keys();
        for (var i = 0; i < keys.size(); i++) {
            g[keys[i]] = f[keys[i]];
        }
        var ts = f["ts"] as Lang.Number;
        var ta = f["ta"] as Lang.Number;
        var dep = f["t"] as Lang.Number;
        var arr = f["te"] as Lang.Number;
        var m = marks()[key(f)];
        var man = m instanceof Lang.Array ? m as Lang.Array : [0, 0];
        var out = man[0] as Lang.Number;
        var inn = man[1] as Lang.Number;
        if (out > 0) {
            // Erwartete Ankunft: gedrücktes Off-Block plus geplante Blockzeit
            var block = ta > ts ? ta - ts : arr - dep;
            dep = out;
            arr = inn > 0 ? inn : out + block;
            g["de"] = 0;
            g["ae"] = inn > 0 ? 0 : 1;
            g["d"] = clock(dep);
            g["e"] = clock(arr);
            g["dd"] = Math.round((dep - ts) / 60.0).toNumber();
            g["da"] = ta > 0 ? Math.round((arr - ta) / 60.0).toNumber() : 0;
            g["t"] = dep;
            g["te"] = arr;
            g["hand"] = 1;
        }
        var age = data != null && (data as Lang.Dictionary)["t"] instanceof Lang.Number ? now - ((data as Lang.Dictionary)["t"] as Lang.Number) : 0;
        var late = g["da"] instanceof Lang.Number && (g["da"] as Lang.Number) > 15;
        if (inn > 0) {
            g["s"] = "On-Block";
            g["c"] = late ? 3 : 2;
            g["p"] = 100;
            g["x"] = 1;
        } else if (f["x"] != 1 && f["c"] != 4 && (out > 0 || age > 600) && now > dep && arr > dep) {
            // Kein frischer Stand: Fortschritt nach Zeit
            var p = (now - dep) * 100 / (arr - dep);
            g["p"] = p > 99 ? 99 : p;
            g["s"] = out > 0 ? "Off-Block" : "Unterwegs";
            g["c"] = late ? 3 : 2;
            g["est"] = 1;
        }
        return g;
    }

    // Uhrzeit in Zürich, wie in der Webapp
    function clock(t as Lang.Number) as Lang.String {
        var z = data != null && (data as Lang.Dictionary)["z"] instanceof Lang.Number ? (data as Lang.Dictionary)["z"] as Lang.Number : 3600;
        var i = Toybox.Time.Gregorian.utcInfo(new Toybox.Time.Moment(t + z), Toybox.Time.FORMAT_SHORT);
        return i.hour.format("%02d") + ":" + i.min.format("%02d");
    }

    // Flug mit Zubringer-Angabe, -1 = keiner
    function feed() as Lang.Number {
        var l = list("f");
        for (var i = 0; i < l.size(); i++) {
            if ((l[i] as Lang.Dictionary)["g"] instanceof Lang.Dictionary) {
                return i;
            }
        }
        return -1;
    }

    // Seiten: jeder eigene Flug, nach dem nächsten sein Zubringer, zuletzt «In der Luft»
    function pages() as Lang.Number {
        var n = list("f").size();
        return (n > 0 ? n : 1) + 1 + (feed() >= 0 ? 1 : 0);
    }
}
