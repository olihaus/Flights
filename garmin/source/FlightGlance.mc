import Toybox.Application;
import Toybox.Graphics;
import Toybox.Lang;
import Toybox.WatchUi;

// Schnellansicht: nächster oder laufender Flug aus dem letzten Stand
(:glance)
class FlightGlance extends WatchUi.GlanceView {
    var font as Graphics.FontType = Graphics.FONT_GLANCE;

    function initialize() {
        GlanceView.initialize();
    }

    function onUpdate(dc as Graphics.Dc) as Void {
        var top = "Chair Flüge";
        var bottom = "Öffnen zum Laden";
        var c = 0xA8B2B9;
        var d = Application.Storage.getValue("d");
        if (d instanceof Lang.Dictionary) {
            bottom = "Keine Flüge geplant";
            var l = (d as Lang.Dictionary)["f"];
            if (l instanceof Lang.Array && (l as Lang.Array).size() > 0) {
                var f = pick(l as Lang.Array);
                var k = f["c"];
                c = k == 1 ? 0x3DBDEE : k == 2 ? 0x58D27F : k == 3 ? 0xFFB04A : 0xA8B2B9;
                top = f["n"] + " " + f["a"] + "-" + f["b"];
                if (k == 4) {
                    bottom = f["w"] + " annulliert";
                } else if (f["p"] instanceof Lang.Number && (f["p"] as Lang.Number) >= 0) {
                    bottom = f["s"] + ", an " + f["e"];
                } else {
                    var late = f["dd"] instanceof Lang.Number ? f["dd"] as Lang.Number : 0;
                    bottom = f["w"] + " " + f["d"] + (late > 0 ? " +" + late : "");
                }
            }
        }
        var h = dc.getHeight();
        var j = Graphics.TEXT_JUSTIFY_LEFT | Graphics.TEXT_JUSTIFY_VCENTER;
        dc.setColor(Graphics.COLOR_WHITE, Graphics.COLOR_TRANSPARENT);
        dc.drawText(0, h * 30 / 100, font, top, j);
        dc.setColor(c, Graphics.COLOR_TRANSPARENT);
        dc.drawText(0, h * 70 / 100, font, bottom, j);
    }

    // Erster noch nicht gelandeter Flug, sonst der letzte
    private function pick(l as Lang.Array) as Lang.Dictionary {
        for (var i = 0; i < l.size(); i++) {
            var f = l[i] as Lang.Dictionary;
            if (f["x"] != 1) {
                return f;
            }
        }
        return l[l.size() - 1] as Lang.Dictionary;
    }
}
