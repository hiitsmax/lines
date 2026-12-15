/* SPDX-License-Identifier: MIT */
import java.nio.file.Files;
import java.nio.file.Paths;

/** Host check: parse the export, check the places the phone shows. Run by tests/check.sh. */
public class CheckLines {
    static void ok(boolean c, String what) {
        if (!c) throw new AssertionError(what);
    }

    static String names(LinesData d, int[] ps) {
        String s = "";
        for (int p : ps) s += (s.isEmpty() ? "" : ",") + d.pName[p];
        return s;
    }

    public static void main(String[] a) throws Exception {
        LinesData d = LinesData.parse(new String(Files.readAllBytes(Paths.get(a[0])), "UTF-8"));
        ok(d.np == 19 && d.ne == 123 && d.source.equals("demo") && d.format.equals(LinesData.FORMAT), "counts " + d.np + "/" + d.ne + " " + d.source);
        ok(names(d, d.lanes(-1, null)).equals("Study,Work,People,Wellbeing,Elsewhere,Side projects"), names(d, d.lanes(-1, null)));
        int persone = 7, maya = 10;
        ok(names(d, d.lanes(persone, null)).equals("Family,Friends,Maya,Gigs and nights out"), names(d, d.lanes(persone, null)));
        ok(d.lanes(maya, null).length == 1 && d.lanes(maya, null)[0] == maya, "leaf lanes");
        ok(d.eDate[0].equals("someday") && d.eMind[0], "someday first");
        for (int e = 1; e < d.ne; e++) ok(d.eDate[e - 1].compareTo(d.eDate[e]) >= 0, "newest first at " + e);
        String today = "2026-12-13";
        int[] k = d.pcKinds;
        int[] big = d.rows(-1, 0, today, k, null), all = d.rows(-1, 2, today, k, null);
        ok(all.length == d.ne + 1, "All things = every event + today");
        int t = -1, n = 0;
        for (int i = 0; i < big.length; i++) {
            if (big[i] < 0) { t = i; n++; continue; }
            ok(d.level(big[i], k) == 1, "Big shows level 1 only");
            ok((d.eDate[big[i]].compareTo(today) > 0) == (t < 0), "today splits future/past");
        }
        ok(n == 1, "one today row");
        for (int r : d.rows(maya, 1, today, k, null)) ok(r < 0 || d.in(r, maya) && d.level(r, k) <= 2, "Maya at Main");
        int studio = 0;
        ok(d.active(studio, "2023-01-01") && !d.active(studio, "2024-01-01"), "ended path stops at its last event");
        ok(d.active(persone, "someday"), "ongoing path runs on");
        ok(LinesData.pretty("2025-11-17").equals("17 Nov 2025") && LinesData.pretty("someday").equals("someday"), "pretty");
        LinesData empty = LinesData.parse("T\t2026-12-13\n");
        ok(empty.lanes(-1, null).length == 0 && empty.rows(-1, 0, today, k, null).length == 1, "empty export: no lanes, only today");
        // The PC's settings travel with the data; the phone overrides them per setting.
        ok(k[3] == 1 && k[2] == 2 && k[1] == 3, "PC kinds");
        ok(d.slotLevel("05:00", 0) == 0 && d.slotLevel("07:00", 0) == 1 && d.slotLevel("10:00", 5) == 2
                && d.slotLevel("23:00", 2) == 3 && d.slotLevel("00:30", 0) == 3, "PC opening slots (00:30 = the day before's last)");
        LinesSettings s = new LinesSettings();
        ok(s.tag(1) == LinesSettings.PC && s.tag(4) == LinesSettings.LOCAL && s.open == 3, "defaults: kinds follow the PC, opens at Trivial");
        s.change(3, 1, d); // Routine from: PC → local Big
        ok(s.kinds(d)[1] == 1 && s.tag(3) == LinesSettings.LOCAL, "override Routine to Big");
        ok(d.rows(-1, 0, today, s.kinds(d), null).length > big.length, "Big now holds routine too");
        for (int i = 0; i < 4; i++) s.change(3, 1, d);
        ok(s.tag(3) == LinesSettings.PC && s.kinds(d)[1] == 3, "the cycle returns to the PC");
        s.change(LinesSettings.FIRST_PATH, 1, d); // hide Studio at home
        boolean[] hid = s.hidden(d);
        ok(hid[studio] && names(d, d.lanes(-1, hid)).equals("Work,People,Wellbeing,Elsewhere,Side projects"), "Studio hidden at home");
        for (int r : d.rows(-1, 3, today, k, hid)) ok(r < 0 || !d.in(r, studio) || d.ePaths[r].length > 1, "no Studio-only rows");
        s.change(LinesSettings.FIRST_PATH, 1, d);
        ok(!s.hidden(d)[studio], "Studio shown again");
        s.change(6, 1, d);
        ok(s.openPlace(d) == studio, "opens at Studio");
        ok(s.bg == 15 && s.value(8, d).equals("every 15 min"), "background sync default 15 min");
        s.change(8, 1, d);
        ok(s.bg == 60, "bg 15 -> 60");
        s.change(8, 1, d);
        ok(s.bg == 0 && s.value(8, d).equals("Off"), "bg 60 -> off");
        LinesSettings back = new LinesSettings();
        back.read(s.text());
        ok(back.text().equals(s.text()), "settings round trip: " + back.text());
        System.out.println("CheckLines PASS: " + d.np + " paths, " + d.ne + " events, home Big rows " + big.length
                + ", Maya Main rows " + d.rows(maya, 1, today, k, null).length);
    }
}
