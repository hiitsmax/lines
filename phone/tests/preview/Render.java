import java.awt.image.BufferedImage;
import java.io.File;
import javax.imageio.ImageIO;
import javax.microedition.lcdui.Graphics;

/** Host preview: drives the real Board with key codes, writes PNGs (2x) of each step. */
public class Render {
    static Board b;
    static void shot(String name) throws Exception {
        BufferedImage img = new BufferedImage(240, 320, BufferedImage.TYPE_INT_RGB);
        b.paint(new Graphics(img.createGraphics()));
        BufferedImage big = new BufferedImage(480, 640, BufferedImage.TYPE_INT_RGB);
        big.createGraphics().drawImage(img, 0, 0, 480, 640, null);
        ImageIO.write(big, "png", new File(System.getProperty("out"), name + ".png"));
    }
    static void keys(int... cs) { for (int c : cs) b.keyPressed(c); }
    public static void main(String[] a) throws Exception {
        b = new Board(new LinesMini());
        b.run();
        shot("0-guide");            // first start: the guide
        keys(49, 49, 49, 49, 49, 49); // through its 6 pages
        shot("1-home-trivial");     // opens at the most detailed level
        keys(-3, -3, -3);           // left x3: widen to Big things
        shot("2-home-big");
        keys(54, 54, 54);           // 6 x3: light People
        shot("3-home-lit");
        keys(-5);                   // open People
        shot("4-persone");
        keys(-2, -2, -5);           // an event, open it
        shot("5-event");
        keys(-7, -6);               // close; menu
        shot("6-menu");
        keys(-1, -1, -1, -1, -5);   // up x4 → Settings
        shot("7-settings");
        keys(-2, -2, -4);           // Routine from: PC → local Big
        shot("8-settings-local");
        keys(-7);                   // done
        shot("9-persone-after");
        // The longest path name as the place word: cut before the level label, not over it.
        LinesData d = (LinesData) field("d").get(b);
        int longest = 0;
        for (int i = 1; i < d.pName.length; i++) if (d.pName[i].length() > d.pName[longest].length()) longest = i;
        field("place").setInt(b, longest);
        field("offline").setBoolean(b, true);
        shot("10-long-name");
        // Gate closed with no-exit in the jar: the warning line over the soft keys.
        field("place").setInt(b, -1);
        field("offline").setBoolean(b, false);
        field("warn").setBoolean(b, true);
        LinesSec.pp30 = 1;
        shot("11-gate-closed");
        System.exit(0); // the background thread sleeps a minute
    }
    static java.lang.reflect.Field field(String n) throws Exception {
        java.lang.reflect.Field f = Board.class.getDeclaredField(n);
        f.setAccessible(true);
        return f;
    }
}
