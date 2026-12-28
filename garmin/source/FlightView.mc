import Toybox.Application;
import Toybox.Graphics;
import Toybox.Lang;
import Toybox.System;
import Toybox.Time;
import Toybox.Timer;
import Toybox.WatchUi;

const RED = 0xFF3B3B;
const BLUE = 0x3DBDEE;
const GREEN = 0x58D27F;
const AMBER = 0xFFB04A;
const GREY = 0xA8B2B9;
const DARK = 0x2A3238;

class FlightView extends WatchUi.View {
    private var _model as Model;
    private var _timer as Timer.Timer = new Timer.Timer();
    private var _ticks as Lang.Number = 0;
    var page as Lang.Number = 0;
    // XTINY, TINY, SMALL, MEDIUM, LARGE, Zahlen (im Test durch eigene Schriften ersetzt)
    var fonts as Lang.Array<Graphics.FontType> = [Graphics.FONT_XTINY, Graphics.FONT_TINY, Graphics.FONT_SMALL, Graphics.FONT_MEDIUM, Graphics.FONT_LARGE, Graphics.FONT_NUMBER_MILD] as Lang.Array<Graphics.FontType>;

    function initialize(model as Model) {
        View.initialize();
        _model = model;
    }

    function onShow() as Void {
        // Über den Hinweis geöffnet: jetzt richtig vibrieren
        var wk = Application.Storage.getValue("wk");
        if (wk instanceof Lang.Array) {
            Application.Storage.deleteValue("wk");
            if (Time.now().value() - ((wk as Lang.Array)[0] as Lang.Number) < 120) {
                Buzz.play((wk as Lang.Array)[1] as Lang.Number, null);
            }
        }
        _model.load();
        _timer.start(method(:onTick), 10000, true);
    }

    function onHide() as Void {
        _timer.stop();
    }

    // Erinnerung alle 10 s prüfen, Countdown alle 30 s, Daten alle 5 Minuten
    function onTick() as Void {
        _ticks++;
        // Etwas früher als der Hintergrund, damit die offene App vibriert
        var due = _model.paired ? Alert.fire(Time.now().value(), 12) : null;
        if (due != null) {
            Buzz.play((due as Lang.Array)[2] as Lang.Number, (due as Lang.Array)[0] as Lang.String);
        }
        if (_ticks % 30 == 0) {
            _model.load();
        }
        if (_ticks % 3 == 0 || due != null) {
            WatchUi.requestUpdate();
        }
    }

    function turn(step as Lang.Number) as Lang.Boolean {
        if (!_model.paired || _model.data == null) {
            return true;
        }
        var n = _model.pages();
        page = (page + step + n) % n;
        WatchUi.requestUpdate();
        return true;
    }

    // Flug der aktuellen Seite
    function flight() as Lang.Dictionary? {
        var l = _model.list("f");
        var i = index();
        return _model.paired && i < l.size() ? l[i] as Lang.Dictionary : null;
    }

    // Seite in Flugnummer der Liste umrechnen. Der Zubringer gehört zum Flug davor.
    private function index() as Lang.Number {
        var g = _model.feed();
        return g >= 0 && page > g ? page - 1 : page;
    }

    function onUpdate(dc as Graphics.Dc) as Void {
        draw(dc);
    }

    function draw(dc as Graphics.Dc) as Void {
        dc.setColor(Graphics.COLOR_WHITE, Graphics.COLOR_BLACK);
        dc.clear();
        if (dc has :setAntiAlias) {
            dc.setAntiAlias(true);
        }
        if (!_model.paired) {
            drawPair(dc);
            return;
        }
        if (_model.data == null) {
            var note = _model.offline ? "Kein Netz" : _model.error;
            drawNote(dc, note != null ? note as Lang.String : "Lade Flüge", note != null ? "START: nochmals" : "");
            return;
        }
        var flights = _model.list("f");
        var n = _model.pages();
        if (page >= n) {
            page = 0;
        }
        if (page == n - 1) {
            drawAir(dc, _model.list("l"));
        } else if (_model.feed() >= 0 && page == _model.feed() + 1) {
            drawFeeder(dc, flights[_model.feed()] as Lang.Dictionary);
        } else if (flights.size() == 0) {
            drawNote(dc, "Keine Flüge geplant", "in den nächsten 45 Tagen");
        } else {
            drawFlight(dc, _model.current(flights[index()] as Lang.Dictionary, Time.now().value()));
        }
        drawDots(dc, n);
        drawFoot(dc);
    }

    private function str(f as Lang.Dictionary, k as Lang.String) as Lang.String {
        var x = f[k];
        return x == null ? "" : x.toString();
    }

    private function num(f as Lang.Dictionary, k as Lang.String) as Lang.Number {
        var x = f[k];
        return x instanceof Lang.Number ? x as Lang.Number : 0;
    }

    // Zubringer: wo ist das Flugzeug, und reicht die Zeit am Boden?
    private function drawFeeder(dc as Graphics.Dc, f as Lang.Dictionary) as Void {
        var g = f["g"] as Lang.Dictionary;
        var w = dc.getWidth();
        var h = dc.getHeight();
        var c = color(num(g, "c"));
        text(dc, w / 2, h * 13 / 100, fonts[0], "Flugzeug für " + str(f, "n"), GREY);
        text(dc, w / 2, h * 24 / 100, fonts[3], str(g, "r"), Graphics.COLOR_WHITE);
        var a = str(g, "a");
        text(dc, w / 2, h * 37 / 100, fit(dc, a, w * 78 / 100), a, Graphics.COLOR_WHITE);
        if (!str(g, "e").equals("")) {
            text(dc, w / 2, h * 52 / 100, fonts[5], str(g, "e"), Graphics.COLOR_WHITE);
        }
        text(dc, w / 2, h * 66 / 100, fonts[2], str(g, "s"), c);
        text(dc, w / 2, h * 77 / 100, fonts[0], str(g, "h"), num(g, "c") == 3 ? AMBER : Graphics.COLOR_WHITE);
    }

    private function color(c as Lang.Number) as Lang.Number {
        return c == 1 ? BLUE : c == 2 ? GREEN : c == 3 ? AMBER : GREY;
    }

    // Grösste Schrift, die in die Breite passt
    private function fit(dc as Graphics.Dc, s as Lang.String, w as Lang.Number) as Graphics.FontType {
        for (var i = 4; i > 0; i--) {
            if (dc.getTextWidthInPixels(s, fonts[i]) <= w) {
                return fonts[i];
            }
        }
        return fonts[0];
    }

    private function text(dc as Graphics.Dc, x as Lang.Number, y as Lang.Number, font as Graphics.FontType, s as Lang.String, c as Lang.Number) as Void {
        dc.setColor(c, Graphics.COLOR_TRANSPARENT);
        dc.drawText(x, y, font, s, Graphics.TEXT_JUSTIFY_CENTER | Graphics.TEXT_JUSTIFY_VCENTER);
    }

    private function drawFlight(dc as Graphics.Dc, f as Lang.Dictionary) as Void {
        var w = dc.getWidth();
        var h = dc.getHeight();
        var cx = w / 2;
        var p = f["p"] instanceof Lang.Number ? f["p"] as Lang.Number : -1;
        var c = color(num(f, "c"));

        // Ring: Fortschritt des Fluges
        dc.setPenWidth(10);
        dc.setColor(DARK, Graphics.COLOR_TRANSPARENT);
        dc.drawCircle(cx, h / 2, cx - 8);
        if (p > 0) {
            dc.setColor(RED, Graphics.COLOR_TRANSPARENT);
            if (p >= 100) {
                dc.drawCircle(cx, h / 2, cx - 8);
            } else {
                dc.drawArc(cx, h / 2, cx - 8, Graphics.ARC_CLOCKWISE, 90, (450 - p * 360 / 100) % 360);
            }
        }
        dc.setPenWidth(1);

        text(dc, cx, h * 13 / 100, fonts[0], str(f, "w") + "  " + str(f, "n"), GREY);
        var to = str(f, "z");
        text(dc, cx, h * 24 / 100, fit(dc, to, w * 66 / 100), to, Graphics.COLOR_WHITE);

        // Abflug links, Ankunft rechts
        var xl = w * 29 / 100;
        var xr = w * 71 / 100;
        text(dc, xl, h * 37 / 100, fonts[0], str(f, "a"), GREY);
        text(dc, xr, h * 37 / 100, fonts[0], str(f, "b"), GREY);
        text(dc, xl, h * 49 / 100, fonts[5], str(f, "d"), num(f, "dd") > 15 ? AMBER : Graphics.COLOR_WHITE);
        text(dc, xr, h * 49 / 100, fonts[5], str(f, "e"), num(f, "da") > 15 ? AMBER : Graphics.COLOR_WHITE);
        dc.setColor(DARK, Graphics.COLOR_TRANSPARENT);
        dc.drawLine(cx, h * 35 / 100, cx, h * 64 / 100);
        text(dc, xl, h * 60 / 100, fonts[0], plan(f, "sd", "d", "de"), GREY);
        text(dc, xr, h * 60 / 100, fonts[0], plan(f, "sa", "e", "ae"), GREY);

        var g = f["g"];
        if (g instanceof Lang.Dictionary && (g as Lang.Dictionary)["c"] == 3 && p < 0) {
            text(dc, cx, h * 71 / 100, fonts[2], "Zubringer spät", AMBER);
        } else {
            text(dc, cx, h * 71 / 100, fonts[2], str(f, "s") + delay(f), c);
        }
        var last = countdown(f);
        text(dc, cx, h * 81 / 100, fonts[0], last.equals("") ? str(f, "r") : last, Graphics.COLOR_WHITE);
    }

    // Planzeit nur zeigen, wenn sie abweicht. ≈ = geschätzt
    private function plan(f as Lang.Dictionary, planned as Lang.String, actual as Lang.String, est as Lang.String) as Lang.String {
        var s = str(f, planned);
        if (num(f, est) == 1) {
            return "Plan " + s + " ca.";
        }
        return s.equals("") || s.equals(str(f, actual)) ? "" : "Plan " + s;
    }

    private function delay(f as Lang.Dictionary) as Lang.String {
        var c = num(f, "c");
        if (c == 0 || c == 4) {
            return "";
        }
        var p = f["p"] instanceof Lang.Number ? f["p"] as Lang.Number : -1;
        var d = p >= 0 || num(f, "x") == 1 ? num(f, "da") : num(f, "dd");
        return d == 0 ? "" : (d > 0 ? " +" : " ") + d;
    }

    private function countdown(f as Lang.Dictionary) as Lang.String {
        var c = num(f, "c");
        var p = f["p"] instanceof Lang.Number ? f["p"] as Lang.Number : -1;
        var left = num(f, "t") - Time.now().value();
        if (c == 4 || num(f, "x") == 1) {
            return "";
        }
        if (p >= 0) {
            // Unterwegs: Zeit bis On-Block, ohne Netz als geschätzt markiert
            left = num(f, "te") - Time.now().value();
            return left < 60 ? "" : (num(f, "est") == 1 ? "ca. " : "") + "noch " + span(left);
        }
        if (left < 60 || left > 48 * 3600) {
            return "";
        }
        return "in " + span(left);
    }

    private function span(sec as Lang.Number) as Lang.String {
        var min = sec / 60;
        return min < 60 ? min + " min" : (min / 60) + " h " + (min % 60).format("%02d");
    }

    private function drawAir(dc as Graphics.Dc, rows as Lang.Array) as Void {
        var w = dc.getWidth();
        var h = dc.getHeight();
        text(dc, w / 2, h * 15 / 100, fonts[2], "In der Luft", Graphics.COLOR_WHITE);
        if (rows.size() == 0) {
            text(dc, w / 2, h / 2, fonts[1], "Gerade kein Flug", GREY);
            return;
        }
        var n = rows.size() < 5 ? rows.size() : 5;
        var gap = h * 12 / 100;
        var y = h * 52 / 100 - gap * (n - 1) / 2;
        for (var i = 0; i < n; i++) {
            var r = rows[i] as Lang.Dictionary;
            var from = str(r, "a");
            var to = str(r, "b");
            var route = from.equals("") && to.equals("") ? "" : (from.equals("") ? "?" : from) + "-" + (to.equals("") ? "?" : to);
            var c = num(r, "m") == 1 ? RED : BLUE;
            dc.setColor(c, Graphics.COLOR_TRANSPARENT);
            dc.drawText(w * 14 / 100, y, fonts[0], str(r, "n"), Graphics.TEXT_JUSTIFY_LEFT | Graphics.TEXT_JUSTIFY_VCENTER);
            text(dc, w * 53 / 100, y, fonts[0], route, Graphics.COLOR_WHITE);
            dc.setColor(GREY, Graphics.COLOR_TRANSPARENT);
            dc.drawText(w * 87 / 100, y, fonts[0], str(r, "f"), Graphics.TEXT_JUSTIFY_RIGHT | Graphics.TEXT_JUSTIFY_VCENTER);
            y += gap;
        }
    }

    // Seitenpunkte am linken Rand
    private function drawDots(dc as Graphics.Dc, n as Lang.Number) as Void {
        var y = dc.getHeight() / 2 - (n - 1) * 9;
        for (var i = 0; i < n; i++) {
            dc.setColor(i == page ? Graphics.COLOR_WHITE : 0x59646B, Graphics.COLOR_TRANSPARENT);
            dc.fillCircle(26, y + i * 18, i == page ? 5 : 3);
        }
    }

    private function drawFoot(dc as Graphics.Dc) as Void {
        var s = "Stand " + str(_model.data as Lang.Dictionary, "u");
        var c = GREY;
        if (_model.loading) {
            s = "Lade";
        } else if (_model.offline) {
            s = "Offline, " + s;
        } else if (_model.error != null) {
            s = _model.error as Lang.String;
            c = AMBER;
        }
        text(dc, dc.getWidth() / 2, dc.getHeight() * 90 / 100, fonts[0], s, c);
    }

    private function drawNote(dc as Graphics.Dc, a as Lang.String, b as Lang.String) as Void {
        var w = dc.getWidth();
        var h = dc.getHeight();
        text(dc, w / 2, h * 45 / 100, fit(dc, a, w * 80 / 100), a, Graphics.COLOR_WHITE);
        text(dc, w / 2, h * 58 / 100, fonts[0], b, GREY);
    }

    private function drawPair(dc as Graphics.Dc) as Void {
        var w = dc.getWidth();
        var h = dc.getHeight();
        text(dc, w / 2, h * 20 / 100, fonts[2], "Uhr verbinden", Graphics.COLOR_WHITE);
        text(dc, w / 2, h * 33 / 100, fonts[0], "In der Webapp unter", GREY);
        text(dc, w / 2, h * 42 / 100, fonts[0], "Einstellungen eingeben:", GREY);
        text(dc, w / 2, h * 57 / 100, fonts[4], _model.id.substring(0, 4) + " " + _model.id.substring(4, 8), RED);
        text(dc, w / 2, h * 73 / 100, fonts[0], _model.loading ? "Prüfe" : "Dann START drücken", Graphics.COLOR_WHITE);
        if (_model.error != null) {
            text(dc, w / 2, h * 84 / 100, fonts[0], _model.error as Lang.String, AMBER);
        }
    }
}
