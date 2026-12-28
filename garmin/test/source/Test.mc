import Toybox.Application;
import Toybox.Graphics;
import Toybox.Lang;
import Toybox.Test;
import Toybox.WatchUi;

// Zeichnet alle Seiten mit Beispieldaten, damit Abstürze schon beim Bauen auffallen
(:test)
function drawsAllPages(logger as Test.Logger) as Lang.Boolean {
    var m = new Model();
    var v = new FlightView(m);
    v.fonts = [loadFont(Rez.Fonts.T0), loadFont(Rez.Fonts.T1), loadFont(Rez.Fonts.T2), loadFont(Rez.Fonts.T3), loadFont(Rez.Fonts.T4), loadFont(Rez.Fonts.T5)] as Lang.Array<Graphics.FontType>;
    var ref = Graphics.createBufferedBitmap({ :width => 416, :height => 416 });
    var dc = (ref.get() as Graphics.BufferedBitmap).getDc();
    m.data = null;
    v.draw(dc);
    m.paired = false;
    v.draw(dc);
    m.paired = true;
    var f = { "n" => "CS901", "a" => "ZRH", "b" => "PRN", "z" => "Pristina", "r" => "HB-JOK", "w" => "Heute", "sd" => "11:30", "sa" => "13:35", "d" => "11:42", "e" => "13:47", "de" => 1, "ae" => 0, "dd" => 12, "da" => 12, "s" => "In der Luft", "c" => 2, "p" => 47, "t" => 1800000000, "x" => 0 };
    var a = { "n" => "CS901", "a" => "ZRH", "b" => "", "f" => "FL350", "m" => 1 };
    m.data = { "v" => 1, "u" => "12:30", "f" => [f, { "n" => "XX9777", "p" => null }], "l" => [a, a, a, a, a, a] };
    for (var i = 0; i < 3; i++) {
        v.page = i;
        v.draw(dc);
    }
    m.data = { "u" => "12:30", "f" => [], "l" => [] };
    v.page = 0;
    v.draw(dc);
    v.page = 1;
    v.draw(dc);
    var g = new FlightGlance();
    g.font = loadFont(Rez.Fonts.T0);
    Application.Storage.setValue("d", { "f" => [f, a] });
    g.onUpdate(dc);
    Application.Storage.setValue("d", { "f" => [] });
    g.onUpdate(dc);
    Application.Storage.deleteValue("d");
    g.onUpdate(dc);
    logger.debug("Uhr-Code " + m.id);
    return m.id.length() == 8;
}

(:test)
function turnsPages(logger as Test.Logger) as Lang.Boolean {
    var m = new Model();
    var v = new FlightView(m);
    m.data = { "f" => [{}, {}], "l" => [] };
    v.turn(-1);
    var last = v.page;
    v.turn(1);
    return last == 2 && v.page == 0 && m.pages() == 3;
}

(:debug)
function loadFont(id as Lang.ResourceId) as Graphics.FontType {
    return WatchUi.loadResource(id) as Graphics.FontType;
}
