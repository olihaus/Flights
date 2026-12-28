import Toybox.Attention;
import Toybox.Lang;
import Toybox.WatchUi;

// Vibration der offenen App: zweimal kurz vorher, dreimal lang beim Off-Block
module Buzz {
    function pattern(kind as Lang.Number) as Lang.Array<Attention.VibeProfile> {
        var ms = kind == 1 ? 900 : 300;
        var out = [] as Lang.Array<Attention.VibeProfile>;
        for (var i = 0; i < (kind == 1 ? 3 : 2); i++) {
            out.add(new Attention.VibeProfile(100, ms));
            out.add(new Attention.VibeProfile(0, 250));
        }
        return out;
    }

    function play(kind as Lang.Number, text as Lang.String?) as Void {
        if (Attention has :vibrate) {
            Attention.vibrate(pattern(kind));
        }
        if (text != null && (WatchUi has :showToast)) {
            WatchUi.showToast(text as Lang.String, null);
        }
    }
}
