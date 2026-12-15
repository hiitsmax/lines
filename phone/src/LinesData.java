/* SPDX-License-Identifier: MIT */
import java.util.Vector;

/**
 * The Lines export (timeline/export-mini.mjs) and the rows of one place. No LCDUI, so a host check can run it.
 * Paths form a tree (parent index, -1 = top level). Events are newest first; "someday" sorts above every date.
 */
final class LinesData {
    static final String[] LEVELS = {"Big things", "Main things", "All things", "Trivial things"};
    static final int TODAY_ROW = -1;

    static final String FORMAT = "2";
    String exported, source = "?", format = "1";
    int np;
    String[] pName, pFirst, pLast;
    int[] pParent, pColor;
    boolean[] pEnded;
    int ne;
    String[] eDate, eTitle;
    int[] eKind, eFixed;
    boolean[] eMind;
    /** The PC's settings: kind (w 1..3) → level 1..4; opening level per time slot (HH:MM, 7 days Monday first, 0..3). */
    int[] pcKinds = {0, 3, 2, 1};
    String[] slotAt = {};
    int[][] slotDays = {};
    int[][] ePaths;

    static LinesData parse(String text) {
        Vector ps = new Vector(), es = new Vector();
        LinesData d = new LinesData();
        int at = 0;
        while (at < text.length()) {
            int nl = text.indexOf('\n', at);
            if (nl < 0) {
                nl = text.length();
            }
            String line = text.substring(at, nl);
            at = nl + 1;
            if (line.endsWith("\r")) {
                line = line.substring(0, line.length() - 1);
            }
            String[] f = split(line, '\t');
            if (f[0].equals("T") && f.length >= 2) {
                d.exported = f[1];
                if (f.length >= 3) {
                    d.source = f[2];
                }
                if (f.length >= 4) {
                    d.format = f[3];
                }
            } else if (f[0].equals("S") && f.length >= 3 && f[1].equals("kinds")) {
                String[] kv = split(f[2], ',');
                for (int i = 0; i < kv.length; i++) {
                    int c = kv[i].indexOf(':');
                    int w = Integer.parseInt(kv[i].substring(0, c));
                    if (w >= 1 && w <= 3) {
                        d.pcKinds[w] = Integer.parseInt(kv[i].substring(c + 1));
                    }
                }
            } else if (f[0].equals("S") && f.length >= 3 && f[1].equals("open") && f[2].length() > 0) {
                String[] sl = split(f[2], ';');
                d.slotAt = new String[sl.length];
                d.slotDays = new int[sl.length][7];
                for (int i = 0; i < sl.length; i++) {
                    int c = sl[i].indexOf('=');
                    d.slotAt[i] = sl[i].substring(0, c);
                    String[] ds = split(sl[i].substring(c + 1), ',');
                    for (int k = 0; k < 7 && k < ds.length; k++) {
                        d.slotDays[i][k] = Integer.parseInt(ds[k]);
                    }
                }
            } else if (f[0].equals("P") && f.length >= 8) {
                ps.addElement(f);
            } else if (f[0].equals("E") && f.length >= 7) {
                es.addElement(f);
            }
        }
        d.np = ps.size();
        d.pName = new String[d.np];
        d.pFirst = new String[d.np];
        d.pLast = new String[d.np];
        d.pParent = new int[d.np];
        d.pColor = new int[d.np];
        d.pEnded = new boolean[d.np];
        for (int i = 0; i < d.np; i++) {
            String[] f = (String[]) ps.elementAt(i);
            int k = Integer.parseInt(f[1]);
            d.pParent[k] = Integer.parseInt(f[2]);
            d.pColor[k] = Integer.parseInt(f[3], 16);
            d.pFirst[k] = f[4];
            d.pLast[k] = f[5];
            d.pEnded[k] = f[6].equals("1");
            d.pName[k] = f[7];
        }
        d.ne = es.size();
        d.eDate = new String[d.ne];
        d.eTitle = new String[d.ne];
        d.eKind = new int[d.ne];
        d.eFixed = new int[d.ne];
        d.eMind = new boolean[d.ne];
        d.ePaths = new int[d.ne][];
        for (int i = 0; i < d.ne; i++) {
            String[] f = (String[]) es.elementAt(i);
            d.eDate[i] = f[1];
            d.eKind[i] = Integer.parseInt(f[2]);
            d.eFixed[i] = Integer.parseInt(f[3]);
            d.eMind[i] = f[4].equals("1");
            String[] p = split(f[5], ',');
            d.ePaths[i] = new int[p.length];
            for (int j = 0; j < p.length; j++) {
                d.ePaths[i][j] = Integer.parseInt(p[j]);
            }
            d.eTitle[i] = f[6];
        }
        return d;
    }

    static String[] split(String s, char c) {
        Vector v = new Vector();
        int at = 0;
        for (int i = s.indexOf(c); i >= 0; i = s.indexOf(c, at)) {
            v.addElement(s.substring(at, i));
            at = i + 1;
        }
        v.addElement(s.substring(at));
        String[] out = new String[v.size()];
        v.copyInto(out);
        return out;
    }

    boolean under(int p, int anc) {
        for (; p >= 0; p = pParent[p]) {
            if (p == anc) {
                return true;
            }
        }
        return false;
    }

    /** Is event e on path anc or one of its sub-paths? anc -1 = home: every event. */
    boolean in(int e, int anc) {
        if (anc < 0) {
            return true;
        }
        for (int j = 0; j < ePaths[e].length; j++) {
            if (under(ePaths[e][j], anc)) {
                return true;
            }
        }
        return false;
    }

    /** An event's level 1..4: fixed on the PC (override, category), else its kind's level (kinds[w]). */
    int level(int e, int[] kinds) {
        return eFixed[e] > 0 ? eFixed[e] : kinds[eKind[e]];
    }

    /**
     * The lines drawn in a place: home = top-level paths less the hidden ones, a path = its sub-paths
     * (or itself if it has none). hidden: by path index, may be null.
     */
    int[] lanes(int place, boolean[] hidden) {
        Vector v = new Vector();
        for (int i = 0; i < np; i++) {
            if (pParent[i] == place && !(place < 0 && hidden != null && hidden[i])) {
                v.addElement(new Integer(i));
            }
        }
        if (v.isEmpty() && place >= 0) {
            return new int[] {place};
        }
        int[] out = new int[v.size()];
        for (int i = 0; i < out.length; i++) {
            out[i] = ((Integer) v.elementAt(i)).intValue();
        }
        return out;
    }

    /** Is the event on at least one path whose top-level path is not hidden? */
    boolean shown(int e, boolean[] hidden) {
        if (hidden == null) {
            return true;
        }
        for (int j = 0; j < ePaths[e].length; j++) {
            int p = ePaths[e][j];
            while (pParent[p] >= 0) {
                p = pParent[p];
            }
            if (!hidden[p]) {
                return true;
            }
        }
        return false;
    }

    /**
     * Events of a place at a detail level (0 Big .. 3 Trivial), newest first, with TODAY_ROW before the past.
     * At home, events only on hidden paths are left out.
     */
    int[] rows(int place, int level, String today, int[] kinds, boolean[] hidden) {
        Vector v = new Vector();
        boolean marked = false;
        for (int e = 0; e < ne; e++) {
            if (level(e, kinds) > level + 1 || !in(e, place) || place < 0 && !shown(e, hidden)) {
                continue;
            }
            if (!marked && eDate[e].compareTo(today) <= 0) {
                v.addElement(new Integer(TODAY_ROW));
                marked = true;
            }
            v.addElement(new Integer(e));
        }
        if (!marked) {
            v.addElement(new Integer(TODAY_ROW));
        }
        int[] out = new int[v.size()];
        for (int i = 0; i < out.length; i++) {
            out[i] = ((Integer) v.elementAt(i)).intValue();
        }
        return out;
    }

    /** Is a path's line drawn at this date? From its first event to its last; an ongoing path runs on. */
    boolean active(int p, String date) {
        return date.compareTo(pFirst[p]) >= 0 && (!pEnded[p] || date.compareTo(pLast[p]) <= 0);
    }

    /** The PC's opening level (0..3) at hhmm "HH:MM" on weekday (0 Monday); before the first slot, the day before's last. */
    int slotLevel(String hhmm, int weekday) {
        int k = -1;
        for (int i = 0; i < slotAt.length; i++) {
            if (slotAt[i].compareTo(hhmm) <= 0) {
                k = i;
            }
        }
        if (slotAt.length == 0) {
            return 1;
        }
        if (k < 0) {
            k = slotAt.length - 1;
            weekday = (weekday + 6) % 7;
        }
        return slotDays[k][weekday];
    }

    static final String[] MONTHS = {"Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"};

    static String pretty(String date) {
        if (date.length() != 10) {
            return date; // "someday"
        }
        int m = Integer.parseInt(date.substring(5, 7));
        int d = Integer.parseInt(date.substring(8, 10));
        return d + " " + MONTHS[m - 1] + " " + date.substring(0, 4);
    }
}
