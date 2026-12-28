import Toybox.Application;
import Toybox.Lang;
import Toybox.Time;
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

    // START oder Tippen: auf einer Flugseite das Menü, sonst neu laden
    function onSelect() as Lang.Boolean {
        var f = _view.flight();
        if (f == null) {
            _model.load();
            return true;
        }
        var g = _model.current(f, Time.now().value());
        var m = _model.marks()[_model.key(f)];
        var menu = new WatchUi.Menu2({ :title => "" + f["n"] });
        if (!(m instanceof Lang.Array)) {
            menu.addItem(new WatchUi.MenuItem("Off-Block jetzt", "Plan " + f["sd"], :out, {}));
        } else {
            if ((m as Lang.Array)[1] == 0) {
                menu.addItem(new WatchUi.MenuItem("On-Block jetzt", "Erwartet " + g["e"], :in, {}));
            }
            menu.addItem(new WatchUi.MenuItem("Zeiten löschen", "Off-Block " + g["d"], :clear, {}));
        }
        menu.addItem(new WatchUi.MenuItem("Vibration", Alert.enabled() ? "Ein: -5 min und Off-Block" : "Aus", :vibe, {}));
        menu.addItem(new WatchUi.MenuItem("Alarm testen", "Danach App schliessen", :test, {}));
        menu.addItem(new WatchUi.MenuItem("Aktualisieren", null, :load, {}));
        WatchUi.pushView(menu, new FlightMenu(_model, f), WatchUi.SLIDE_UP);
        return true;
    }
}

class FlightMenu extends WatchUi.Menu2InputDelegate {
    private var _model as Model;
    private var _flight as Lang.Dictionary;

    function initialize(model as Model, flight as Lang.Dictionary) {
        Menu2InputDelegate.initialize();
        _model = model;
        _flight = flight;
    }

    function onSelect(item as WatchUi.MenuItem) as Void {
        choose(item.getId() as Lang.Symbol);
        WatchUi.popView(WatchUi.SLIDE_DOWN);
    }

    function choose(id as Lang.Symbol) as Void {
        var now = Time.now().value();
        if (id == :out) {
            _model.mark(_flight, 0, now);
        } else if (id == :in) {
            _model.mark(_flight, 1, now);
        } else if (id == :clear) {
            _model.mark(_flight, 0, null);
        } else if (id == :vibe) {
            var on = !Alert.enabled();
            Application.Storage.setValue("al", on ? 1 : 0);
            Alert.schedule();
            Buzz.play(0, on ? "Vibration ein" : "Vibration aus");
        } else if (id == :test) {
            // Sofort vibrieren und den Hintergrund-Hinweis in höchstens 5 Minuten auslösen
            Application.Storage.setValue("ts", 1);
            Alert.schedule();
            Buzz.play(1, "Hinweis folgt in max. 5 min");
        } else {
            _model.load();
        }
    }
}
