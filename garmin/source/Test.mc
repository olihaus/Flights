import Toybox.Graphics;
import Toybox.Lang;
import Toybox.Test;

// Zeichnet alle Seiten mit Beispieldaten, damit Abstürze schon beim Bauen auffallen
(:test)
function drawsAllPages(logger as Test.Logger) as Lang.Boolean {
    var m = new Model();
    var v = new FlightView(m);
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
    return m.id.length() == 8;
}
