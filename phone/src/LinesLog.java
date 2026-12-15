/* SPDX-License-Identifier: MIT */
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.Enumeration;
import javax.microedition.io.Connector;
import javax.microedition.io.file.FileConnection;
import javax.microedition.io.file.FileSystemRegistry;

/**
 * The card side: reads s40test/lines.txt once, appends the session log to s40test/lines_mini.txt.
 * Each Connector.open is one permission prompt, so each file is opened once, unless LinesSec set card access
 * to "always" (noPrompt): then the log is closed after every line, so a reboot keeps it (FAT size is written
 * on close only) and USB can take the card while Lines lives in the background. Logging never breaks the app.
 */
final class LinesLog {
    static final String DATA = "s40test/lines.txt";
    static final String LOG = "s40test/lines_mini.txt";
    private static FileConnection fc;
    private static OutputStream os;
    private static boolean failed;
    /** LinesSec gave "always": a line may reopen the file without a prompt. */
    static volatile boolean noPrompt;
    /** The file was opened once (its one prompt is behind us). */
    private static volatile boolean opened;

    /**
     * A line from a system callback (showNotify, hideNotify, pauseApp, startApp again): only when it cannot
     * prompt, so an event callback never blocks on a permission question.
     */
    static void life(String line) {
        if (noPrompt || opened) {
            log(line);
        }
    }

    private LinesLog() {
    }

    /** E:/ (the card on the 301) if the phone lists it, else the first root. */
    static String root() throws IOException {
        String root = null;
        Enumeration roots = FileSystemRegistry.listRoots();
        while (roots.hasMoreElements()) {
            String r = (String) roots.nextElement();
            if (root == null || "E:/".equals(r)) {
                root = r;
            }
        }
        if (root == null) {
            throw new IOException("no file roots");
        }
        return "file:///" + root;
    }

    static byte[] readData() throws IOException {
        FileConnection f = (FileConnection) Connector.open(root() + DATA, Connector.READ);
        try {
            if (!f.exists()) {
                throw new IOException("missing " + DATA);
            }
            byte[] b = new byte[(int) f.fileSize()];
            InputStream in = f.openInputStream();
            try {
                int n = 0;
                while (n < b.length) {
                    int r = in.read(b, n, b.length - n);
                    if (r < 0) {
                        throw new IOException("short read " + n + "/" + b.length);
                    }
                    n += r;
                }
            } finally {
                in.close();
            }
            return b;
        } finally {
            f.close();
        }
    }

    static synchronized void log(String line) {
        if (failed) {
            return;
        }
        try {
            if (os == null) {
                fc = (FileConnection) Connector.open(root() + LOG, Connector.READ_WRITE);
                if (!fc.exists()) {
                    fc.create();
                }
                os = fc.openOutputStream(fc.fileSize());
                opened = true;
            }
            os.write((line + "\n").getBytes("UTF-8"));
            os.flush();
            if (noPrompt) {
                shut();
            }
        } catch (Throwable t) {
            failed = !noPrompt; // with "always" a busy card (USB) costs one line, not the session
            shut();
        }
    }

    static synchronized void close() {
        failed = true;
        shut();
    }

    private static void shut() {
        try {
            if (os != null) {
                os.close();
            }
            if (fc != null) {
                fc.close();
            }
        } catch (IOException e) {
            // ignore
        }
        os = null;
        fc = null;
    }
}
