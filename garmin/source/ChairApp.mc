import Toybox.Application;
import Toybox.Lang;
import Toybox.System;
import Toybox.WatchUi;

(:background :glance)
class ChairApp extends Application.AppBase {
    function initialize() {
        AppBase.initialize();
    }

    function getInitialView() {
        Alert.schedule();
        var model = new Model();
        var view = new FlightView(model);
        return [view, new FlightDelegate(model, view)];
    }

    (:glance)
    function getGlanceView() {
        Alert.schedule();
        return [new FlightGlance()];
    }

    function getServiceDelegate() {
        return [new Service()];
    }

    function onBackgroundData(data) {
        if (data instanceof Lang.Dictionary) {
            Application.Storage.setValue("d", data);
        }
        WatchUi.requestUpdate();
    }
}
