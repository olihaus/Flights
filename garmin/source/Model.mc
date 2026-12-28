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
            error = "Keine Verbindung";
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
            error = null;
            Application.Storage.setValue("d", d as Application.Storage.ValueType);
        } else if (code == 401) {
            paired = false;
            data = null;
            error = null;
            Application.Storage.deleteValue("d");
        } else if (code == -104 || code == -2 || code == -300) {
            error = "Handy nicht erreichbar";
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

    // Seiten: jeder eigene Flug, danach «In der Luft»
    function pages() as Lang.Number {
        var n = list("f").size();
        return (n > 0 ? n : 1) + 1;
    }
}
