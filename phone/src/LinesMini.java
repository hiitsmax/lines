/* SPDX-License-Identifier: MIT */
import java.util.Calendar;
import javax.microedition.lcdui.Canvas;
import javax.microedition.lcdui.Display;
import javax.microedition.lcdui.Font;
import javax.microedition.lcdui.Graphics;
import javax.microedition.midlet.MIDlet;

/**
 * Lines mini: an organizer view of the owner's Lines. Paths side by side, one coloured rule each, newest first.
 * Opens at the most detailed level; D-pad left widens (toward Big things), right narrows. Keys: see GUIDE.
 * Data: GET Lines-Url/lines (bridge/lines_relay.mjs, Bearer Lines-Token); the last good copy in RMS shows
 * first; s40test/lines.txt on the card only when there is no copy yet. Read only.
 */
public final class LinesMini extends MIDlet {
    static final String VERSION = "0.5.0";
    /** LinesSec result (Broski's SecPatch): network and card set to "always" (no prompts) before any Connector.open. */
    static String secLine = "sec not run";
    private Board board;

    protected void startApp() {
        if (board != null) { // the jar opened again while this instance lives in the background
            LinesLog.life("life startApp again");
            Display.getDisplay(this).setCurrent(board);
            return;
        }
        if (board == null) {
            crumbsPrev = crumb("1");
            secLine = LinesSec.run(); // RAM only, this run only; on any surprise it changes nothing (prompts stay)
            crumb("2");
            LinesLog.noPrompt = secLine.startsWith("sec code=0 ");
            board = new Board(this);
            Display.getDisplay(this).setCurrent(board);
            crumb("3");
            new Thread(board).start();
        }
    }

    static String crumbsPrev = "";
    private static String crumbs = "";

    /**
     * Start steps in RMS (no prompt, survives a reboot): 1 start, 2 sec done, 3 shown, 4 first log line, 5 gate
     * line. Step 1 resets the trail and returns the previous run's: a launch that rebooted the phone before its
     * first card line still shows where it stopped (Broski's crumbs).
     */
    static synchronized String crumb(String step) {
        String prev = "";
        try {
            javax.microedition.rms.RecordStore rs = javax.microedition.rms.RecordStore.openRecordStore("crumbs", true);
            try {
                if (rs.getNumRecords() > 0) {
                    prev = new String(rs.getRecord(1));
                }
                crumbs = step.equals("1") ? "1" : crumbs + step;
                byte[] b = crumbs.getBytes();
                if (rs.getNumRecords() > 0) {
                    rs.setRecord(1, b, 0, b.length);
                } else {
                    rs.addRecord(b, 0, b.length);
                }
            } finally {
                rs.closeRecordStore();
            }
        } catch (Throwable t) {
            prev = prev + "!" + t;
        }
        return prev;
    }

    protected void pauseApp() {
        LinesLog.life("life pauseApp");
    }

    /**
     * Nokia-MIDlet-no-exit works only when setting 0x30 was opened (BgPeek > Sblocca) before this launch.
     * With no-exit in the jar and the gate closed, the red key reboots the 301 (Broski trip 1).
     */
    boolean resident() {
        return "true".equals(getAppProperty("Nokia-MIDlet-no-exit"));
    }

    boolean gateOpen() {
        return BgCore.open(LinesSec.pp30);
    }

    /** Red key, or Hide: the phone keeps this instance (threads, network) behind the idle screen. */
    void hide() {
        if (!resident() || !gateOpen()) {
            LinesLog.log("life hide refused, gate " + (gateOpen() ? "open" : "CLOSED") + " pp30=" + LinesSec.pp30);
            return;
        }
        LinesLog.log("life setCurrent(null)");
        Display.getDisplay(this).setCurrent(null);
    }

    protected void destroyApp(boolean unconditional) {
        LinesLog.close();
    }

    void quit() {
        LinesLog.log("exit (opening the jar again after this hung Broski: trip 3)");
        LinesLog.close();
        notifyDestroyed();
    }
}

final class Board extends Canvas implements Runnable {
    static final int GROUND = 0x0E1012, PLATE = 0x1E2226, ENAMEL = 0xF1EEE6, MUTED = 0xA1A6AB, DIM = 0x7D8389,
            WORD = 0x3A4047, LOCAL = 0xE8A33D;
    static final int LX = 8, LP = 9, LW = 3;
    static final int TIMELINE = 0, MENU = 1, SETTINGS = 2, GUIDE = 3;
    static final String[] MENU_ITEMS = {"Sync now  3", "Today  1", "Settings  #", "Guide  *", "Hide", "Exit"};
    static final String[][] PAGES = {
        {"Lines", "Your paths side by side, one coloured line each. Newest at the top; the Today line splits what is coming from what was."},
        {"Time", "Up and down move through time. 7 and 9 jump a page. 1 goes back to Today."},
        {"Zoom", "Left widens the view: Trivial, All, Main, Big things. Right narrows it again. Lines opens at the most detailed level."},
        {"Paths", "4 and 6 light a path. 5 or the centre key opens it; with no path lit it opens the event. 0 goes back."},
        {"Menu", "Left soft key: menu. 3 syncs with Lines on your PC. # settings: what comes from the PC and what this phone overrides. * this guide."},
        {"Background", "After BgPeek > Sblocca, Lines stays alive behind the idle screen: red key or Hide. It syncs every 15 minutes there (Settings: Sync hidden). Open Lines again to come back."},
    };

    private final LinesMini midlet;
    private final Font big = Font.getFont(Font.FACE_PROPORTIONAL, Font.STYLE_BOLD, Font.SIZE_LARGE);
    private final Font med = Font.getFont(Font.FACE_PROPORTIONAL, Font.STYLE_PLAIN, Font.SIZE_MEDIUM);
    private final Font medB = Font.getFont(Font.FACE_PROPORTIONAL, Font.STYLE_BOLD, Font.SIZE_MEDIUM);
    private final Font small = Font.getFont(Font.FACE_PROPORTIONAL, Font.STYLE_PLAIN, Font.SIZE_SMALL);
    private final int rh = med.getHeight() + small.getHeight() + 6;
    private final LinesSettings set = new LinesSettings();

    private volatile LinesData d;
    private volatile String status = "Loading";
    private String today;
    private int place = -1, level = 3, lane = -1, cur, top;
    private int[] lanes, rows, kinds;
    private boolean[] hidden;
    private int mode = TIMELINE, menuSel, setSel = 1, setTop, page;
    private boolean detail, painted, paintFailed, booted;
    private volatile boolean syncing, offline, shown = true, warn;
    private volatile long lastSync, hiddenAt;

    Board(LinesMini midlet) {
        this.midlet = midlet;
        setFullScreenMode(true);
    }

    /** First call: settings, the last copy (RMS, else the card), the guide once, then sync. Later calls: sync. */
    public void run() {
        if (!booted) {
            booted = true;
            LinesLog.log("lines_mini " + LinesMini.VERSION + " start " + System.currentTimeMillis());
            LinesLog.log(LinesMini.secLine);
            LinesMini.crumb("4");
            LinesLog.log("crumbs last run=" + LinesMini.crumbsPrev + " (12345 = reached the gate line)");
            LinesLog.log("canvas " + getWidth() + "x" + getHeight() + " font big=" + big.getHeight() + " med="
                    + med.getHeight() + " small=" + small.getHeight() + " row=" + rh);
            set.load();
            LinesLog.log("settings " + set.text().replace('\n', ' '));
            warn = midlet.resident() && !midlet.gateOpen();
            LinesLog.log("life gate " + (midlet.gateOpen() ? "open" : "CLOSED") + " pp30=" + LinesSec.pp30 + " no-exit="
                    + midlet.resident() + (warn ? " (red key reboots: Exit only)" : ""));
            LinesMini.crumb("5");
            new Thread(new Runnable() {
                public void run() {
                    background();
                }
            }).start();
            byte[] b = LinesNet.loadCache();
            String from = "cache";
            if (b == null) {
                try {
                    b = LinesLog.readData();
                    from = "card";
                } catch (Throwable t) {
                    LinesLog.log("card " + t);
                }
            }
            if (b != null) {
                use(b, from);
            }
            if (!set.guideSeen) {
                mode = GUIDE;
                LinesLog.log("guide page 1 (first start)");
            }
            repaint();
            if (!set.syncAtStart) {
                LinesLog.log("sync at start: off");
                syncing = false;
                finish();
                return;
            }
        }
        String url = midlet.getAppProperty("Lines-Url"), token = midlet.getAppProperty("Lines-Token");
        if (url == null || token == null) {
            LinesLog.log("sync skipped: no Lines-Url / Lines-Token in the jar");
        } else {
            syncing = true;
            repaint();
            try {
                byte[] b = LinesNet.fetch(url, token);
                use(b, "net");
                LinesNet.saveCache(b);
                offline = false;
            } catch (Throwable t) {
                offline = true;
                LinesLog.log("sync error " + t);
            }
        }
        syncing = false;
        lastSync = System.currentTimeMillis();
        finish();
    }

    /**
     * Once a minute: while hidden, a beat line (same instance, no gap = resident) and a sync every set.bg
     * minutes. Nothing while shown: key 3 syncs then.
     */
    private void background() {
        while (true) {
            try {
                Thread.sleep(60000);
            } catch (InterruptedException e) {
                return;
            }
            if (shown) {
                continue;
            }
            long now = System.currentTimeMillis();
            LinesLog.log("beat t=" + now + " hidden_ms=" + (now - hiddenAt) + " bg=" + set.bg + " syncing=" + syncing);
            if (set.bg > 0 && now - lastSync >= set.bg * 60000L) {
                LinesLog.log("sync hidden");
                sync();
            }
        }
    }

    protected void showNotify() {
        shown = true;
        LinesLog.life("life showNotify hidden_ms=" + (hiddenAt == 0 ? 0 : System.currentTimeMillis() - hiddenAt));
    }

    protected void hideNotify() {
        shown = false;
        hiddenAt = System.currentTimeMillis();
        LinesLog.life("life hideNotify lastkey=" + lastKey);
    }

    private void finish() {
        if (d == null && status.equals("Loading")) {
            status = offline ? "Offline, and no saved copy yet. Left soft key: menu, Sync now."
                    : "No data yet. Left soft key: menu, Sync now.";
        }
        repaint();
    }

    /** New data in: the opening place and level the first time; later the same place if the paths did not change. */
    private synchronized void use(byte[] b, String from) {
        try {
            LinesData x = LinesData.parse(new String(b, "UTF-8"));
            if (!LinesData.FORMAT.equals(x.format)) {
                throw new IllegalArgumentException("data format " + x.format + ", this app reads " + LinesData.FORMAT
                        + ": update the app or the PC export");
            }
            Calendar c = Calendar.getInstance();
            int y = c.get(Calendar.YEAR);
            String phone = y + "-" + two(c.get(Calendar.MONTH) + 1) + "-" + two(c.get(Calendar.DAY_OF_MONTH));
            today = y >= 2024 ? phone : x.exported; // a phone clock never set says 1980 or so
            LinesLog.log("data from=" + from + " source=" + x.source + " bytes=" + b.length + " paths=" + x.np
                    + " events=" + x.ne + " exported=" + x.exported + " phone_date=" + phone + " today=" + today);
            boolean first = d == null;
            if (first) {
                place = set.openPlace(x);
                level = set.openLevel(x);
            } else if (x.np != d.np) {
                place = -1;
                lane = -1;
            }
            detail = false;
            build(x, LinesData.TODAY_ROW);
            d = x;
            cur = Math.min(rows.length - 1, indexOf(LinesData.TODAY_ROW) + 1);
            top = Math.max(0, cur - 2);
            logView("view");
            for (int i = 0; first && i < rows.length && i < 40; i++) {
                LinesLog.log("  row " + i + " " + (rows[i] < 0 ? "TODAY " + today : x.eDate[rows[i]] + " " + x.eTitle[rows[i]]));
            }
        } catch (Throwable t) {
            LinesLog.log("data error from=" + from + " " + t);
            if (d == null) {
                status = "Data error (" + from + "): " + t.getMessage();
            }
        }
    }

    private static String two(int n) {
        return n < 10 ? "0" + n : "" + n;
    }

    // ---- timeline ----

    private String dateOf(int r) {
        return r < 0 ? today : d.eDate[r];
    }

    private int indexOf(int r) {
        for (int i = 0; i < rows.length; i++) {
            if (rows[i] == r) {
                return i;
            }
        }
        return -1;
    }

    /** Rebuild lanes and rows with the settings; the cursor stays on the same event, or the nearest older row. */
    private void build(LinesData x, int keep) {
        String keepDate = keep < 0 ? today : x.eDate[keep];
        kinds = set.kinds(x);
        hidden = set.hidden(x);
        lanes = x.lanes(place, hidden);
        rows = x.rows(place, level, today, kinds, hidden);
        if (lane >= lanes.length) {
            lane = -1;
        }
        cur = rows.length - 1;
        for (int i = 0; i < rows.length; i++) {
            if (rows[i] == keep) {
                cur = i;
                break;
            }
            String dt = rows[i] < 0 ? today : x.eDate[rows[i]];
            if (dt.compareTo(keepDate) < 0) {
                cur = i;
                break;
            }
        }
        top = Math.max(0, cur - 2);
    }

    private int barH() {
        return small.getHeight() + 4 + (warn ? small.getHeight() + 2 : 0);
    }

    private int visible() {
        return Math.max(1, (getHeight() - headH() - barH()) / rh);
    }

    private int headH() {
        return big.getHeight() + 6;
    }

    private void move(int by) {
        cur = Math.max(0, Math.min(rows.length - 1, cur + by));
        if (cur < top) {
            top = cur;
        } else if (cur >= top + visible()) {
            top = cur - visible() + 1;
        }
    }

    private void setLevel(int l) {
        l = Math.max(0, Math.min(3, l));
        if (l != level) {
            level = l;
            build(d, rows[cur]);
        }
    }

    private void enter(int p) {
        if (lanes.length == 1 && lanes[0] == place) {
            return; // a path without sub-paths: nothing deeper
        }
        int keep = rows[cur];
        place = p;
        lane = -1;
        build(d, keep >= 0 && d.in(keep, p) ? keep : LinesData.TODAY_ROW);
    }

    private void back() {
        if (detail) {
            detail = false;
        } else if (lane >= 0) {
            lane = -1;
        } else if (place >= 0) {
            int was = place;
            place = d.pParent[place];
            build(d, rows[cur]);
            for (int k = 0; k < lanes.length; k++) {
                if (lanes[k] == was) {
                    lane = k; // the path you leave stays lit
                }
            }
        } else if (midlet.resident() && midlet.gateOpen()) {
            midlet.hide(); // Exit then reopen hung Broski (trip 3): at home the right key hides
        } else {
            midlet.quit();
        }
    }

    private void sync() {
        if (!syncing) {
            syncing = true;
            new Thread(this).start();
        }
    }

    // ---- keys ----

    private int lastKey;

    protected void keyPressed(int c) {
        lastKey = c;
        key(c, false);
    }

    protected void keyRepeated(int c) {
        key(c, true);
    }

    private synchronized void key(int c, boolean repeat) {
        int ga = 0;
        try {
            ga = getGameAction(c);
        } catch (IllegalArgumentException e) {
            // soft keys on some phones
        }
        if (!repeat) {
            LinesLog.log("key " + c + " ga=" + ga + " mode=" + mode);
        }
        try {
            if (mode == GUIDE) {
                guideKey(c);
            } else if (mode == MENU) {
                menuKey(c, ga);
            } else if (d == null) {
                if (c == -6) {
                    mode = MENU;
                    menuSel = 0;
                } else if (c == -7 || c == KEY_NUM0) {
                    midlet.quit();
                } else if (c == KEY_NUM3) {
                    sync();
                } else if (c == KEY_STAR) {
                    mode = GUIDE;
                    page = 0;
                }
            } else if (mode == SETTINGS) {
                settingsKey(c, ga);
            } else {
                timelineKey(c, ga);
                if (!repeat) {
                    logView(detail ? "detail" : "view");
                }
            }
        } catch (Throwable t) {
            LinesLog.log("key error " + t);
        }
        repaint();
    }

    private void timelineKey(int c, int ga) {
        if (detail && c != -6 && c != KEY_NUM3) {
            detail = false; // any key closes the open event
            return;
        }
        switch (c) {
            case -6: mode = MENU; menuSel = 0; return;
            case -7: case -8: case KEY_NUM0: back(); return;
            case KEY_NUM1: build(d, LinesData.TODAY_ROW); return;
            case KEY_NUM3: sync(); return;
            case KEY_NUM4: lane = lane < 0 ? lanes.length - 1 : lane - 1; return;
            case KEY_NUM6: lane = lane + 1 >= lanes.length ? -1 : lane + 1; return;
            case KEY_NUM7: move(-visible()); return;
            case KEY_NUM9: move(visible()); return;
            case KEY_STAR: mode = GUIDE; page = 0; return;
            case KEY_POUND: openSettings(); return;
            default: break;
        }
        if (ga == UP) {
            move(-1);
        } else if (ga == DOWN) {
            move(1);
        } else if (ga == LEFT) {
            setLevel(level - 1); // wider
        } else if (ga == RIGHT) {
            setLevel(level + 1); // more detail
        } else if (ga == FIRE || c == -5) {
            if (lane >= 0) {
                enter(lanes[lane]);
            } else if (rows[cur] >= 0) {
                detail = true;
            }
        }
    }

    private void menuKey(int c, int ga) {
        if (c == -7 || c == KEY_NUM0) {
            mode = TIMELINE;
        } else if (ga == UP) {
            menuSel = (menuSel + MENU_ITEMS.length - 1) % MENU_ITEMS.length;
        } else if (ga == DOWN) {
            menuSel = (menuSel + 1) % MENU_ITEMS.length;
        } else if (ga == FIRE || c == -5 || c == -6) {
            mode = TIMELINE;
            LinesLog.log("menu " + MENU_ITEMS[menuSel]);
            switch (menuSel) {
                case 0: sync(); break;
                case 1: if (d != null) { build(d, LinesData.TODAY_ROW); } break;
                case 2: if (d != null) { openSettings(); } break;
                case 3: mode = GUIDE; page = 0; break;
                case 4: midlet.hide(); break;
                default: midlet.quit();
            }
        }
    }

    private void openSettings() {
        mode = SETTINGS;
        setSel = 1;
        setTop = 0;
        LinesLog.log("settings open");
    }

    private void settingsKey(int c, int ga) {
        int n = set.count(d);
        if (c == -7 || c == -8 || c == KEY_NUM0 || c == -6) {
            build(d, rows[cur]);
            mode = TIMELINE;
            LinesLog.log("settings saved " + set.text().replace('\n', ' '));
            logView("view");
        } else if (ga == UP || ga == DOWN) {
            int s = setSel;
            do {
                s = (s + (ga == UP ? n - 1 : 1)) % n;
            } while (set.value(s, d) == null);
            setSel = s;
        } else if (ga == LEFT || ga == RIGHT || ga == FIRE || c == -5) {
            if (setSel == LinesSettings.GUIDE_ROW) {
                if (ga == FIRE || c == -5) {
                    mode = GUIDE;
                    page = 0;
                }
                return;
            }
            set.change(setSel, ga == LEFT ? -1 : 1, d);
            set.save();
            LinesLog.log("settings " + set.label(setSel, d) + " = " + set.value(setSel, d)
                    + (set.tag(setSel) == LinesSettings.LOCAL ? " (local)" : set.tag(setSel) == LinesSettings.PC ? " (PC)" : ""));
        }
    }

    private void guideKey(int c) {
        if (c == -7 || c == KEY_NUM0 || ++page >= PAGES.length) {
            mode = TIMELINE;
            if (d != null) {
                build(d, rows[cur]); // the guide may come from Settings
            }
            if (!set.guideSeen) {
                set.guideSeen = true;
                set.save();
            }
            LinesLog.log("guide closed at page " + Math.min(page + 1, PAGES.length));
        } else {
            LinesLog.log("guide page " + (page + 1));
        }
    }

    private void logView(String what) {
        StringBuffer s = new StringBuffer(what).append(' ').append(place < 0 ? "home" : d.pName[place]);
        s.append(" level=").append(LinesData.LEVELS[level]).append(" rows=").append(rows.length).append(" lanes=");
        for (int k = 0; k < lanes.length; k++) {
            s.append(k > 0 ? "," : "").append(d.pName[lanes[k]]);
        }
        s.append(" lit=").append(lane < 0 ? "-" : d.pName[lanes[lane]]);
        int r = rows[cur];
        s.append(" cur=").append(cur).append(' ').append(r < 0 ? "TODAY" : d.eDate[r] + " " + d.eTitle[r]);
        s.append(" shown=").append(top).append("..").append(Math.min(rows.length, top + visible()) - 1);
        LinesLog.log(s.toString());
    }

    // ---- paint ----

    protected void paint(Graphics g) {
        try {
            draw(g);
        } catch (Throwable t) {
            if (!paintFailed) {
                LinesLog.log("paint error " + t);
            }
            paintFailed = true;
            g.setClip(0, 0, getWidth(), getHeight());
            g.setColor(GROUND);
            g.fillRect(0, 0, getWidth(), getHeight());
            g.setColor(ENAMEL);
            g.setFont(small);
            g.drawString(t.toString(), 4, 4, Graphics.TOP | Graphics.LEFT);
        }
    }

    private synchronized void draw(Graphics g) {
        int w = getWidth(), h = getHeight();
        g.setClip(0, 0, w, h);
        g.setColor(GROUND);
        g.fillRect(0, 0, w, h);
        if (mode == GUIDE) {
            drawGuide(g, w, h);
            return;
        }
        if (d == null) {
            word(g, "lines", WORD);
            g.setColor(MUTED);
            wrap(g, syncing ? "Syncing with Lines on your PC..." : status, 6, headH() + 6, w - 12, small);
            bar(g, w, h, "Menu", "", "Exit");
            if (mode == MENU) {
                drawMenu(g, w, h);
            }
            return;
        }
        if (mode == SETTINGS) {
            drawSettings(g, w, h);
            return;
        }
        drawTimeline(g, w, h);
        String mid = detail ? "" : lane >= 0 ? "Open path" : rows[cur] >= 0 ? "Open" : "";
        bar(g, w, h, "Menu", mid, place < 0 && lane < 0 && !detail
                ? (midlet.resident() && midlet.gateOpen() ? "Hide" : "Exit") : "Back");
        if (mode == MENU) {
            drawMenu(g, w, h);
        }
        if (!painted) {
            painted = true; // the first frame with data reached the end of draw()
            int last = Math.min(rows.length, top + visible()) - 1;
            LinesLog.log("painted " + (place < 0 ? "home" : d.pName[place]) + " level=" + LinesData.LEVELS[level]
                    + " rows " + top + ".." + last + " first=" + title(rows[top]) + " last=" + title(rows[last]));
        }
    }

    private String title(int r) {
        return r < 0 ? "TODAY" : d.eTitle[r];
    }

    private void word(Graphics g, String s, int color) {
        word(g, s, color, getWidth() - 4);
    }

    /** The place word, cut with a dot when it would reach right (the level label or the lit path). */
    private void word(Graphics g, String s, int color, int right) {
        if (big.stringWidth(s) > right - WORD_X) {
            while (s.length() > 1 && big.stringWidth(s + ".") > right - WORD_X) {
                s = s.substring(0, s.length() - 1);
            }
            s = s.trim() + ".";
        }
        g.setFont(big);
        g.setColor(color);
        g.drawString(s, WORD_X, 2, Graphics.TOP | Graphics.LEFT);
    }

    /**
     * The phone draws its packet-data mark ("H", "3G") over the top-left corner of a full-screen
     * Canvas while the connection is up; the place word starts after it.
     * ponytail: width guessed from the 301 status icons, set it from a photo if the mark is wider.
     */
    private static final int WORD_X = 22;

    /** The soft-key bar: left, centre (fire), right. */
    private void bar(Graphics g, int w, int h, String left, String mid, String right) {
        int y = h - barH();
        g.setClip(0, 0, w, h);
        g.setColor(GROUND);
        g.fillRect(0, y, w, barH());
        g.setColor(PLATE);
        g.fillRect(0, y, w, 1);
        g.setFont(small);
        if (warn) { // no-exit in the jar, gate closed: the red key would reboot the phone
            g.setColor(LOCAL);
            g.drawString("Red key restarts the phone: use Exit", w / 2, y + 3, Graphics.TOP | Graphics.HCENTER);
            y += small.getHeight() + 2;
        }
        g.setColor(ENAMEL);
        g.drawString(left, 4, y + 3, Graphics.TOP | Graphics.LEFT);
        g.drawString(right, w - 4, y + 3, Graphics.TOP | Graphics.RIGHT);
        g.setColor(MUTED);
        g.drawString(mid, w / 2, y + 3, Graphics.TOP | Graphics.HCENTER);
    }

    private void drawTimeline(Graphics g, int w, int h) {
        // The place's name, large, the way the desktop shows "home"; on the right the zoom or the lit path.
        String lv = syncing ? "sync..." : (offline ? "offline \u00B7 " : "") + LinesData.LEVELS[level];
        int rightW = lane >= 0 ? small.stringWidth(d.pName[lanes[lane]]) + 10 : Math.max(small.stringWidth(lv), 28);
        word(g, place < 0 ? "home" : d.pName[place], place < 0 ? WORD : d.pColor[place], w - 4 - rightW - 6);
        g.setFont(small);
        int base = 2 + big.getBaselinePosition();
        if (lane >= 0) {
            int p = lanes[lane];
            String s = d.pName[p];
            int cw = small.stringWidth(s) + 10, ch = small.getHeight() + 2;
            g.setColor(d.pColor[p]);
            g.fillRoundRect(w - 4 - cw, base - small.getBaselinePosition() - 1, cw, ch, ch, ch);
            g.setColor(GROUND);
            g.drawString(s, w - 9, base, Graphics.BASELINE | Graphics.RIGHT);
        } else {
            g.setColor(offline ? LOCAL : MUTED);
            g.drawString(lv, w - 4, base, Graphics.BASELINE | Graphics.RIGHT);
            // Four steps of zoom under the label: the lit ones up to this level (wide → detailed).
            for (int k = 0; k < 4; k++) {
                g.setColor(k <= level ? MUTED : WORD);
                g.fillRect(w - 4 - (4 - k) * 7, base + 3, 5, 2);
            }
        }

        int hy = headH(), by = h - barH(), tx = LX + lanes.length * LP + 6;
        g.setClip(0, hy, w, by - hy);
        for (int i = top, y = hy; i < rows.length && y < by; i++, y += rh) {
            int r = rows[i];
            String date = dateOf(r);
            boolean future = date.compareTo(today) > 0;
            if (i == cur) {
                g.setColor(PLATE);
                g.fillRect(tx - 4, y, w - tx + 4, rh);
            }
            for (int k = 0; k < lanes.length; k++) {
                int p = lanes[k], x = LX + k * LP;
                g.setColor(lane >= 0 && k != lane ? fade(d.pColor[p]) : d.pColor[p]);
                if (d.active(p, date)) {
                    if (future) {
                        for (int yy = y; yy < y + rh; yy += 6) {
                            g.fillRect(x, yy, LW, 3);
                        }
                    } else {
                        g.fillRect(x, y, LW, rh);
                    }
                }
                if (r >= 0 && d.in(r, p)) {
                    g.fillRect(x - 3, y + rh / 2 - 2, LW + 6, 5);
                }
            }
            if (r < 0) {
                g.setFont(small);
                g.setColor(ENAMEL);
                String s = "Today  " + LinesData.pretty(today);
                g.drawString(s, tx, y + rh / 2, Graphics.BASELINE | Graphics.LEFT);
                g.fillRect(tx + small.stringWidth(s) + 6, y + rh / 2 - 1, w, 1);
                continue;
            }
            Font f = i == cur ? medB : med;
            g.setFont(f);
            g.setColor(future || d.eMind[r] ? MUTED : ENAMEL);
            g.drawString(fit(d.eTitle[r], f, w - tx - 4), tx, y + 3, Graphics.TOP | Graphics.LEFT);
            g.setFont(small);
            g.setColor(DIM);
            g.drawString(LinesData.pretty(date), tx, y + 3 + f.getHeight(), Graphics.TOP | Graphics.LEFT);
        }
        if (d.ne == 0) {
            g.setColor(MUTED);
            wrap(g, "No events on the PC yet. 3: sync again.", tx, hy + rh + 8, w - tx - 6, small);
        } else if (rows.length == 1) {
            g.setColor(MUTED);
            wrap(g, "Nothing at this level. Right: more detail.", tx, hy + rh + 8, w - tx - 6, small);
        }
        if (detail && rows[cur] >= 0) {
            sheet(g, rows[cur], w, by);
        }
    }

    /** The open event: whole title, date, level, and its paths with their parents. */
    private void sheet(Graphics g, int e, int w, int h) {
        int y = h * 2 / 5;
        g.setClip(0, 0, w, h);
        g.setColor(PLATE);
        g.fillRect(0, y, w, h - y);
        g.setColor(d.pColor[d.ePaths[e][0]]);
        g.fillRect(0, y, w, 3);
        g.setColor(ENAMEL);
        y = wrap(g, d.eTitle[e], 8, y + 8, w - 16, medB) + 4;
        g.setFont(small);
        g.setColor(MUTED);
        g.drawString(LinesData.pretty(d.eDate[e]) + "  \u00B7  " + LinesData.LEVELS[d.level(e, kinds) - 1], 8, y,
                Graphics.TOP | Graphics.LEFT);
        y += small.getHeight() + 6;
        for (int j = 0; j < d.ePaths[e].length; j++) {
            int p = d.ePaths[e][j];
            String name = d.pParent[p] >= 0 ? d.pName[d.pParent[p]] + " / " + d.pName[p] : d.pName[p];
            g.setColor(d.pColor[p]);
            g.fillRect(8, y + 2, LW, small.getHeight() - 4);
            g.setColor(ENAMEL);
            g.drawString(fit(name, small, w - 24), 16, y, Graphics.TOP | Graphics.LEFT);
            y += small.getHeight() + 2;
        }
    }

    private void drawMenu(Graphics g, int w, int h) {
        int ih = med.getHeight() + 6, mh = ih * MENU_ITEMS.length + 6, mw = w * 3 / 5, y0 = h - barH() - mh;
        g.setClip(0, 0, w, h);
        g.setColor(PLATE);
        g.fillRect(0, y0, mw, mh);
        g.setColor(WORD);
        g.fillRect(mw, y0, 1, mh);
        g.fillRect(0, y0, mw, 1);
        for (int i = 0; i < MENU_ITEMS.length; i++) {
            int y = y0 + 3 + i * ih;
            if (i == menuSel) {
                g.setColor(WORD);
                g.fillRect(0, y, mw, ih);
            }
            g.setFont(i == menuSel ? medB : med);
            g.setColor(ENAMEL);
            g.drawString(MENU_ITEMS[i], 8, y + 3, Graphics.TOP | Graphics.LEFT);
        }
        bar(g, w, h, "Select", "", "Close");
    }

    /** Settings: section headers, then rows; a synced row says PC or, when this phone overrides it, local. */
    private void drawSettings(Graphics g, int w, int h) {
        word(g, "settings", WORD);
        int n = set.count(d), hy = headH(), by = h - barH(), ih = med.getHeight() + 6;
        int vis = (by - hy) / ih;
        if (setSel < setTop + 1) {
            setTop = Math.max(0, setSel - 1);
        } else if (setSel >= setTop + vis) {
            setTop = setSel - vis + 1;
        }
        g.setClip(0, hy, w, by - hy);
        for (int i = setTop, y = hy; i < n && y < by; i++, y += ih) {
            String label = set.label(i, d), value = set.value(i, d);
            if (value == null) {
                g.setFont(small);
                g.setColor(DIM);
                g.drawString(label.toUpperCase(), 6, y + ih - 4, Graphics.BASELINE | Graphics.LEFT);
                continue;
            }
            if (i == setSel) {
                g.setColor(PLATE);
                g.fillRect(0, y, w, ih);
            }
            int tag = set.tag(i), vx = w - 6;
            if (tag != 0) {
                g.setFont(small);
                String t = tag == LinesSettings.LOCAL ? "local" : "PC";
                g.setColor(tag == LinesSettings.LOCAL ? LOCAL : DIM);
                g.drawString(t, vx, y + 3 + med.getBaselinePosition(), Graphics.BASELINE | Graphics.RIGHT);
                vx -= small.stringWidth(t) + 6;
            }
            if (i >= LinesSettings.FIRST_PATH) { // a line at home: its colour
                for (int p = 0; p < d.np; p++) {
                    if (d.pParent[p] < 0 && d.pName[p].equals(label)) {
                        g.setColor(d.pColor[p]);
                        g.fillRect(6, y + 4, LW, ih - 8);
                    }
                }
            }
            Font vf = i == setSel ? medB : med;
            g.setFont(vf);
            g.setColor(tag == LinesSettings.LOCAL ? LOCAL : i == setSel ? ENAMEL : MUTED);
            g.drawString(value, vx, y + 3, Graphics.TOP | Graphics.RIGHT);
            g.setFont(med);
            g.setColor(ENAMEL);
            int lx = i >= LinesSettings.FIRST_PATH ? 14 : 6;
            g.drawString(fit(label, med, vx - vf.stringWidth(value) - 8 - lx), lx, y + 3, Graphics.TOP | Graphics.LEFT);
        }
        bar(g, w, h, "Done", setSel == LinesSettings.GUIDE_ROW ? "Show" : "Change", "Back");
    }

    private void drawGuide(Graphics g, int w, int h) {
        String[] p = PAGES[Math.min(page, PAGES.length - 1)];
        word(g, p[0].toLowerCase(), WORD);
        g.setColor(ENAMEL);
        wrap(g, p[1], 8, headH() + 10, w - 16, med);
        g.setFont(small);
        g.setColor(DIM);
        g.drawString((page + 1) + " / " + PAGES.length, w - 6, 2 + big.getBaselinePosition(), Graphics.BASELINE | Graphics.RIGHT);
        bar(g, w, h, "", page + 1 < PAGES.length ? "Next: any key" : "Start", "Skip");
    }

    private static int fade(int c) {
        int r = (c >> 16) & 255, gg = (c >> 8) & 255, b = c & 255;
        return ((r * 3 + 0x0E * 7) / 10 << 16) | ((gg * 3 + 0x10 * 7) / 10 << 8) | (b * 3 + 0x12 * 7) / 10;
    }

    private static String fit(String s, Font f, int w) {
        if (f.stringWidth(s) <= w) {
            return s;
        }
        int n = s.length();
        while (n > 0 && f.stringWidth(s.substring(0, n)) + f.stringWidth("...") > w) {
            n--;
        }
        return s.substring(0, n).trim() + "...";
    }

    /** Word wrap; returns the y under the last line. */
    private static int wrap(Graphics g, String s, int x, int y, int w, Font f) {
        g.setFont(f);
        String[] words = LinesData.split(s, ' ');
        String line = "";
        for (int i = 0; i < words.length; i++) {
            String next = line.length() == 0 ? words[i] : line + " " + words[i];
            if (line.length() > 0 && f.stringWidth(next) > w) {
                g.drawString(line, x, y, Graphics.TOP | Graphics.LEFT);
                y += f.getHeight();
                line = words[i];
            } else {
                line = next;
            }
        }
        g.drawString(fit(line, f, w), x, y, Graphics.TOP | Graphics.LEFT);
        return y + f.getHeight();
    }
}
