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

// Erinnerungen: 5 min vorher, zum Off-Block, nicht doppelt, aber neu bei Verschiebung
(:test)
function remindsOffBlock(logger as Test.Logger) as Lang.Boolean {
    Application.Storage.deleteValue("m");
    Application.Storage.deleteValue("ad");
    Application.Storage.deleteValue("al");
    Application.Storage.deleteValue("ts");
    var t = 1799000000;
    var f = { "n" => "CS901", "a" => "ZRH", "b" => "PRN", "d" => "11:30", "ts" => t, "t" => t, "c" => 1, "x" => 0, "ob" => 0 };
    Application.Storage.setValue("d", { "o" => 1, "f" => [f] });
    var ok = Alert.fire(t - 400, 0) == null;
    // Lauf kurz vor der Erinnerung, danach genau zur Erinnerung
    ok = ok && Alert.wakeAt(t - 1200, 0) == t - 605 && Alert.wakeAt(t - 600, t - 605) == t - 295 && Alert.wakeAt(t - 7200, 0) == t - 5400;
    var a = Alert.fire(t - 295, 0);
    ok = ok && a != null && (a as Lang.Array)[2] == 0 && Alert.fire(t - 200, 0) == null;
    ok = ok && Alert.wakeAt(t - 290, t - 295) == t + 6;
    var b = Alert.fire(t + 6, 0);
    ok = ok && b != null && (b as Lang.Array)[2] == 1 && Alert.fire(t + 60, 0) == null;
    f["t"] = t + 1800;
    Application.Storage.setValue("d", { "o" => 1, "f" => [f] });
    ok = ok && Alert.fire(t + 1505, 0) != null;
    f["ob"] = 1;
    Application.Storage.setValue("d", { "o" => 1, "f" => [f] });
    ok = ok && Alert.fire(t + 1805, 0) == null;
    f["ob"] = 0;
    Application.Storage.setValue("d", { "o" => 0, "f" => [f] });
    ok = ok && Alert.fire(t + 1805, 0) == null && Buzz.pattern(1).size() == 6;
    Application.Storage.deleteValue("d");
    Application.Storage.deleteValue("ad");
    return ok;
}

// Zubringer-Seite steht direkt nach ihrem Flug
(:test)
function showsFeeder(logger as Test.Logger) as Lang.Boolean {
    var m = new Model();
    var v = new FlightView(m);
    v.fonts = [loadFont(Rez.Fonts.T0), loadFont(Rez.Fonts.T1), loadFont(Rez.Fonts.T2), loadFont(Rez.Fonts.T3), loadFont(Rez.Fonts.T4), loadFont(Rez.Fonts.T5)] as Lang.Array<Graphics.FontType>;
    var ref = Graphics.createBufferedBitmap({ :width => 416, :height => 416 });
    var dc = (ref.get() as Graphics.BufferedBitmap).getDc();
    var g = { "r" => "HB-JOK", "a" => "aus Pristina", "e" => "16:51", "s" => "Unterwegs", "h" => "Abflug wohl ab 17:26", "c" => 3 };
    m.data = { "f" => [{ "n" => "CS901", "g" => g }, { "n" => "CS902" }], "l" => [] };
    var ok = m.pages() == 4;
    for (var i = 0; i < 4; i++) {
        v.page = i;
        v.draw(dc);
    }
    v.page = 1;
    ok = ok && (v.flight() as Lang.Dictionary)["n"].equals("CS901");
    v.page = 2;
    ok = ok && (v.flight() as Lang.Dictionary)["n"].equals("CS902");
    v.page = 3;
    return ok && v.flight() == null;
}

// Ohne Netz: Fortschritt nach Zeit, danach Off-Block und On-Block von Hand
(:test)
function worksOffline(logger as Test.Logger) as Lang.Boolean {
    Application.Storage.deleteValue("m");
    var m = new Model();
    var std = 1799000000;
    var f = { "n" => "CS901", "ts" => std, "ta" => std + 7200, "t" => std, "te" => std + 7200, "sd" => "11:30", "d" => "11:30", "e" => "13:30", "dd" => 0, "da" => 0, "p" => -1, "c" => 1, "x" => 0, "s" => "Geplant" };
    m.data = { "t" => std - 3600, "z" => 3600, "f" => [f], "l" => [] };
    m.offline = true;
    var before = m.current(f, std - 60);
    var a = m.current(f, std + 1800);
    m.mark(f, 0, std + 1200);
    var b = m.current(f, std + 1200 + 3600);
    var v = new FlightView(m);
    v.fonts = [loadFont(Rez.Fonts.T0), loadFont(Rez.Fonts.T1), loadFont(Rez.Fonts.T2), loadFont(Rez.Fonts.T3), loadFont(Rez.Fonts.T4), loadFont(Rez.Fonts.T5)] as Lang.Array<Graphics.FontType>;
    var ref = Graphics.createBufferedBitmap({ :width => 416, :height => 416 });
    v.draw((ref.get() as Graphics.BufferedBitmap).getDc());
    var menu = new FlightMenu(m, f);
    m.mark(f, 1, std + 1200 + 6900);
    var c = m.current(f, std + 9000);
    logger.debug(before["s"] + " / " + a["s"] + " " + a["p"] + " / " + b["s"] + " " + b["dd"] + " " + b["da"] + " " + b["p"] + " / " + c["s"] + " " + c["da"] + " " + m.clock(0));
    var ok = before["s"].equals("Geplant") && a["p"] == 25 && a["est"] == 1 && b["dd"] == 20 && b["da"] == 20 && b["p"] == 50 && b["c"] == 3 && c["da"] == 15 && c["p"] == 100 && m.clock(0).equals("01:00");
    menu.choose(:clear);
    return ok && m.marks().size() == 0 && f["dd"] == 0 && v.flight() != null;
}
