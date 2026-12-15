/* SPDX-License-Identifier: MIT */
import java.util.Calendar;
import javax.microedition.rms.RecordStore;

/**
 * Settings, as on the desktop page. Some come from the PC (kind → level, opening level by time slot): each can
 * follow the PC or be overridden on this phone. The rest is the phone's own (where it opens, lines at home,
 * sync at start, guide seen). Kept in RMS as key=value lines. The list rows are built here for the Board.
 */
final class LinesSettings {
    static final int PC = 1, LOCAL = 2;
    /** Row of the guide (fire opens it) and of the first top-level path. */
    static final int GUIDE_ROW = 9, FIRST_PATH = 11;
    /** Background sync choices in minutes (0 = off); only while hidden with the gate open. */
    static final int[] BG = {0, 5, 15, 60};
    private static final String STORE = "settings";
    private static final String[] KIND = {"", "Routine", "Events", "Milestones"};

    int[] kindOver = {-1, -1, -1, -1}; // by w; -1 = the PC's
    int open = 3;                       // opening level 0..3, -1 = the PC's time slots; default: most detailed
    String place = "";                  // opening place: "" = home, else a top-level path's name
    String hide = "|";                  // top-level paths hidden at home: |name|name|
    boolean syncAtStart = true, guideSeen;
    int bg = 15;                        // minutes between syncs while hidden, 0 = off

    int[] kinds(LinesData d) {
        int[] k = new int[4];
        for (int w = 1; w <= 3; w++) {
            k[w] = kindOver[w] > 0 ? kindOver[w] : d.pcKinds[w];
        }
        return k;
    }

    boolean[] hidden(LinesData d) {
        boolean[] h = new boolean[d.np];
        for (int i = 0; i < d.np; i++) {
            h[i] = d.pParent[i] < 0 && hide.indexOf("|" + d.pName[i] + "|") >= 0;
        }
        return h;
    }

    /** Level now: this phone's choice, or the PC's slot for this hour and weekday. */
    int openLevel(LinesData d) {
        if (open >= 0) {
            return open;
        }
        Calendar c = Calendar.getInstance();
        int h = c.get(Calendar.HOUR_OF_DAY), m = c.get(Calendar.MINUTE);
        int weekday = (c.get(Calendar.DAY_OF_WEEK) + 5) % 7; // Calendar: Sunday 1 → Monday first
        return d.slotLevel((h < 10 ? "0" : "") + h + ":" + (m < 10 ? "0" : "") + m, weekday);
    }

    int openPlace(LinesData d) {
        for (int i = 0; i < d.np; i++) {
            if (d.pParent[i] < 0 && d.pName[i].equals(place)) {
                return i;
            }
        }
        return -1;
    }

    // ---- the list: section headers (value null) and rows ----

    private int[] tops(LinesData d) {
        int n = 0;
        for (int i = 0; i < d.np; i++) {
            n += d.pParent[i] < 0 ? 1 : 0;
        }
        int[] t = new int[n];
        n = 0;
        for (int i = 0; i < d.np; i++) {
            if (d.pParent[i] < 0) {
                t[n++] = i;
            }
        }
        return t;
    }

    int count(LinesData d) {
        return FIRST_PATH + tops(d).length;
    }

    String label(int i, LinesData d) {
        switch (i) {
            case 0: return "From the PC";
            case 1: case 2: case 3: return KIND[4 - i] + " from";
            case 4: return "Start level";
            case 5: return "This phone";
            case 6: return "Opens at";
            case 7: return "Sync at start";
            case 8: return "Sync hidden";
            case 9: return "Guide";
            case 10: return "Lines at home";
            default: return d.pName[tops(d)[i - FIRST_PATH]];
        }
    }

    /** null for a section header. */
    String value(int i, LinesData d) {
        switch (i) {
            case 0: case 5: case 10: return null;
            case 1: case 2: case 3: return LinesData.LEVELS[kinds(d)[4 - i] - 1];
            case 4: return open < 0 ? "now " + LinesData.LEVELS[openLevel(d)] : LinesData.LEVELS[open];
            case 6: return openPlace(d) < 0 ? "home" : place;
            case 7: return syncAtStart ? "On" : "Off";
            case 8: return bg == 0 ? "Off" : "every " + bg + " min";
            case 9: return "Show";
            default: return hide.indexOf("|" + label(i, d) + "|") >= 0 ? "Hidden" : "Shown";
        }
    }

    /** PC = follows the PC, LOCAL = this phone overrides the PC, 0 = the phone's own setting. */
    int tag(int i) {
        if (i >= 1 && i <= 3) {
            return kindOver[4 - i] > 0 ? LOCAL : PC;
        }
        return i == 4 ? (open < 0 ? PC : LOCAL) : 0;
    }

    /** Next (dir 1) or previous (-1) value. The PC's own value comes first in the cycle of a synced row. */
    void change(int i, int dir, LinesData d) {
        if (i >= 1 && i <= 3) {
            kindOver[4 - i] = cycle(kindOver[4 - i] <= 0 ? 0 : kindOver[4 - i], dir, 0, 4);
            if (kindOver[4 - i] == 0) {
                kindOver[4 - i] = -1;
            }
        } else if (i == 4) {
            open = cycle(open, dir, -1, 3);
        } else if (i == 6) {
            int[] t = tops(d);
            int k = cycle(openPlace(d) < 0 ? -1 : indexIn(t, openPlace(d)), dir, -1, t.length - 1);
            place = k < 0 ? "" : d.pName[t[k]];
        } else if (i == 7) {
            syncAtStart = !syncAtStart;
        } else if (i == 8) {
            int k = indexIn(BG, bg);
            bg = BG[cycle(k < 0 ? 2 : k, dir, 0, BG.length - 1)];
        } else if (i >= FIRST_PATH) {
            String key = "|" + label(i, d) + "|";
            int at = hide.indexOf(key);
            hide = at >= 0 ? hide.substring(0, at) + hide.substring(at + key.length() - 1) : hide + key.substring(1);
        }
    }

    private static int cycle(int v, int dir, int lo, int hi) {
        v += dir;
        return v > hi ? lo : v < lo ? hi : v;
    }

    private static int indexIn(int[] a, int v) {
        for (int i = 0; i < a.length; i++) {
            if (a[i] == v) {
                return i;
            }
        }
        return -1;
    }

    // ---- RMS ----

    String text() {
        return "k1=" + kindOver[1] + "\nk2=" + kindOver[2] + "\nk3=" + kindOver[3] + "\nopen=" + open + "\nplace=" + place
                + "\nhide=" + hide + "\nsync=" + (syncAtStart ? 1 : 0) + "\nguide=" + (guideSeen ? 1 : 0) + "\nbg=" + bg + "\n";
    }

    void read(String t) {
        String[] lines = LinesData.split(t, '\n');
        for (int i = 0; i < lines.length; i++) {
            int c = lines[i].indexOf('=');
            if (c < 0) {
                continue;
            }
            String k = lines[i].substring(0, c), v = lines[i].substring(c + 1);
            if (k.length() == 2 && k.charAt(0) == 'k') {
                kindOver[k.charAt(1) - '0'] = Integer.parseInt(v);
            } else if (k.equals("open")) {
                open = Integer.parseInt(v);
            } else if (k.equals("place")) {
                place = v;
            } else if (k.equals("hide")) {
                hide = v.startsWith("|") ? v : "|";
            } else if (k.equals("sync")) {
                syncAtStart = v.equals("1");
            } else if (k.equals("guide")) {
                guideSeen = v.equals("1");
            } else if (k.equals("bg")) {
                bg = Integer.parseInt(v);
            }
        }
    }

    void load() {
        try {
            RecordStore rs = RecordStore.openRecordStore(STORE, false);
            try {
                read(new String(rs.getRecord(1), "UTF-8"));
            } finally {
                rs.closeRecordStore();
            }
        } catch (Exception e) {
            // first start: defaults
        }
    }

    void save() {
        try {
            byte[] b = text().getBytes("UTF-8");
            RecordStore rs = RecordStore.openRecordStore(STORE, true);
            try {
                if (rs.getNumRecords() == 0) {
                    rs.addRecord(b, 0, b.length);
                } else {
                    rs.setRecord(1, b, 0, b.length);
                }
            } finally {
                rs.closeRecordStore();
            }
        } catch (Exception e) {
            LinesLog.log("settings save error " + e);
        }
    }
}
