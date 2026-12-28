import Toybox.Lang;
import Toybox.WatchUi;

class FlightDelegate extends WatchUi.BehaviorDelegate {
    private var _model as Model;
    private var _view as FlightView;

    function initialize(model as Model, view as FlightView) {
        BehaviorDelegate.initialize();
        _model = model;
        _view = view;
    }

    function onNextPage() as Lang.Boolean {
        return _view.turn(1);
    }

    function onPreviousPage() as Lang.Boolean {
        return _view.turn(-1);
    }

    // START oder Tippen: neu laden
    function onSelect() as Lang.Boolean {
        _model.load();
        return true;
    }
}
