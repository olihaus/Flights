import Toybox.Application;
import Toybox.Background;
import Toybox.Lang;
import Toybox.System;
import Toybox.Time;
import Toybox.WatchUi;

(:background :glance)
class ChairApp extends Application.AppBase {
    function initialize() {
        AppBase.initialize();
    }

    function getInitialView() {
        schedule();
        var model = new Model();
        var view = new FlightView(model);
        return [view, new FlightDelegate(model, view)];
    }

    (:glance)
    function getGlanceView() {
        schedule();
        return [new FlightGlance()];
    }

    function getServiceDelegate() {
        return [new Service()];
    }

    // Alle 30 Minuten im Hintergrund aktualisieren
    function schedule() as Void {
        try {
            Background.registerForTemporalEvent(new Time.Duration(30 * 60));
        } catch (e) {
            // Zeitplan besteht schon oder ist gerade nicht erlaubt
        }
    }

    function onBackgroundData(data) {
        if (data instanceof Lang.Dictionary) {
            Application.Storage.setValue("d", data);
        }
        WatchUi.requestUpdate();
    }
}
