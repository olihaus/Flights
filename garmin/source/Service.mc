import Toybox.Application;
import Toybox.Background;
import Toybox.Communications;
import Toybox.Lang;
import Toybox.Notifications;
import Toybox.System;
import Toybox.Time;

(:background)
class Service extends System.ServiceDelegate {
    function initialize() {
        ServiceDelegate.initialize();
    }

    function onTemporalEvent() as Void {
        var due = Application.Storage.getValue("ts") != null ? ["Alarm-Test", "Der Hintergrund funktioniert", 1] as Lang.Array : Alert.fire(Time.now().value(), 0);
        Application.Storage.deleteValue("ts");
        Alert.schedule();
        if (due != null) {
            notify(due as Lang.Array);
            return;
        }
        var id = Application.Storage.getValue("id");
        // Ohne verbundene Uhr oder ohne Handy gar nicht erst abfragen
        if (id == null || Application.Storage.getValue("d") == null || !System.getDeviceSettings().connectionAvailable) {
            Background.exit(null);
            return;
        }
        Communications.makeWebRequest(SERVER + "/api/watch", {}, {
            :method => Communications.HTTP_REQUEST_METHOD_GET,
            :headers => { "x-watch" => id, "x-background" => "1" },
            :responseType => Communications.HTTP_RESPONSE_CONTENT_TYPE_JSON
        }, method(:onReceive));
    }

    // Im Hintergrund darf keine App selbst vibrieren. Hinweis und Öffnen-Frage, die Uhr meldet sie nach ihren Einstellungen.
    function notify(due as Lang.Array) as Void {
        Application.Storage.setValue("wk", [Time.now().value(), due[2]] as Application.Storage.ValueType);
        if (Toybox has :Notifications) {
            try {
                Notifications.showNotification(due[0] as Lang.String, due[1] as Lang.String, {});
            } catch (e) {
                // Hinweise auf dieser Uhr nicht verfügbar
            }
        }
        Background.requestApplicationWake(due[0] + "\n" + due[1]);
        Background.exit(null);
    }

    function onReceive(code as Lang.Number, data as Lang.Dictionary or Lang.String or Null) as Void {
        if (code == 200 && data instanceof Lang.Dictionary) {
            try {
                Application.Storage.setValue("d", data as Application.Storage.ValueType);
                Alert.schedule();
                Background.exit(data as Lang.Dictionary);
            } catch (e) {
                Background.exit(null); // Antwort zu gross für den Hintergrund
            }
        } else {
            Background.exit(null);
        }
    }
}
