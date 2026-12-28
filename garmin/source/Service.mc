import Toybox.Application;
import Toybox.Background;
import Toybox.Communications;
import Toybox.Lang;
import Toybox.System;

(:background)
class Service extends System.ServiceDelegate {
    function initialize() {
        ServiceDelegate.initialize();
    }

    function onTemporalEvent() as Void {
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

    function onReceive(code as Lang.Number, data as Lang.Dictionary or Lang.String or Null) as Void {
        if (code == 200 && data instanceof Lang.Dictionary) {
            try {
                Background.exit(data as Lang.Dictionary);
            } catch (e) {
                Background.exit(null); // Antwort zu gross für den Hintergrund
            }
        } else {
            Background.exit(null);
        }
    }
}
