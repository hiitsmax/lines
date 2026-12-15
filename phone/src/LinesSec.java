/* SPDX-License-Identifier: MIT */
import javax.microedition.lcdui.Image;

/**
 * Broski's SecPatch for Lines: network and card access to "always" (RAM only, this run only), so
 * no prompts. Same memory view and record layout as dot_chat SecPatch/SecCore (firmware/security/
 * findings.md); one difference: it finds its own record when Broski runs too. Every untrusted
 * MIDlet has domain 1, but untrusted network can never be "always" (8) by policy, so a domain-1
 * record with network 8 is one Broski already patched. Ours is the only domain-1 record with
 * network below 8; anything else (none, two) changes nothing. While the view is open: no
 * allocation, UI, logging or GC.
 */
final class LinesSec implements SecCore.Mem, BgCore.Mem {
    /**
     * Product setting 0x30 read at start (BgCore, read only), a BgCore error (< 0), or -100 not read.
     * Only 2,3,4,6,7 (BgPeek > Sblocca) let Nokia-MIDlet-no-exit work; otherwise the red key reboots the 301.
     */
    static volatile int pp30 = -100;
    private static final int LENGTH = 0x40000000;
    private static final int RAM_START = 0x60000000, RAM_LIMIT = 0x64000000;
    private static final int BACKUP_WORDS = 12288 / 4; // same layout as RAM Booster: the canary depends on it

    private final int[] out = new int[SecCore.O_LEN];
    private final Object owner = getClass();
    private int[] codeBackup, canary, target;
    private Object[] box;
    private int base;

    public int read(int a) {
        return target[(((a - base) >>> 2)) & 0x3FFFFFFF];
    }

    public void write(int a, int v) {
        target[(((a - base) >>> 2)) & 0x3FFFFFFF] = v;
    }

    /** One line for the log. Never throws. */
    static String run() {
        try {
            return new LinesSec().apply();
        } catch (Throwable t) {
            return "sec failed " + t.toString();
        }
    }

    private String apply() {
        int error;
        int[] others = new int[9];
        boolean restored;
        try {
            error = openView();
            if (error == 0) {
                patch(this, out, others);
                int e = BgCore.find(this);
                pp30 = e > 0 ? BgCore.value(this, e) : e;
            }
        } finally {
            restored = closeView();
        }
        if (!restored) {
            return "sec view restore failed";
        }
        return error != 0 ? "sec view error " + error : SecCore.describe(out) + " pp30=" + pp30 + "\n" + running(others);
    }

    /** What else runs: the domain of every security record (1 = untrusted, 1* = untrusted already patched). */
    static String running(int[] info) {
        StringBuffer b = new StringBuffer("running records:");
        for (int i = 1; i < info.length && info[i] != 0; i++) {
            b.append(' ').append(info[i] & 0xff).append((info[i] & 0x100) != 0 ? "*" : "");
        }
        return b.append(" other_untrusted=").append(info[0])
                .append(info[0] > 0 ? " (another homebrew MIDlet, e.g. Broski, is running)" : "").toString();
    }

    /**
     * SecCore.patch with the record choice above; codes as there (8: not exactly one unpatched
     * untrusted record). others[0] = untrusted records already at network 8 (Broski); others[1 + i] =
     * domain of record i, | 0x100 when patched (others has 9 slots: at most 8 records).
     */
    static int patch(SecCore.Mem m, int[] out, int[] others) {
        for (int i = 0; i < SecCore.O_LEN; i++) {
            out[i] = 0;
        }
        int g = m.read(SecCore.G_PTR);
        out[SecCore.O_G] = g;
        if (!SecCore.ram(g)) {
            return out[SecCore.O_CODE] = 1;
        }
        int list = m.read(g + 0x1c);
        out[SecCore.O_LIST] = list;
        if (!SecCore.ram(list)) {
            return out[SecCore.O_CODE] = 1;
        }
        if (m.read(list + 4) != SecCore.CMP_FN) {
            return out[SecCore.O_CODE] = 2;
        }
        int w = m.read(list + 8);
        int count = w & 0xffff;
        out[SecCore.O_COUNT] = count;
        if ((w >>> 16) != SecCore.NEXT_OFF) {
            return out[SecCore.O_CODE] = 3;
        }
        if (count < 1 || count > 8) {
            return out[SecCore.O_CODE] = 4;
        }
        int head = m.read(list), node = head, seen = 0, rec = 0, mine = 0;
        do {
            if (!SecCore.ram(node)) {
                return out[SecCore.O_CODE] = 5;
            }
            int d = m.read(node + 8) & 0xff;
            if (!domainOk(d)) {
                return out[SecCore.O_CODE] = 6;
            }
            if (seen < 8) {
                others[1 + seen] = d;
            }
            if (d == 1) {
                int t = m.read(node + 0x0c);
                if (!SecCore.ram(t)) {
                    return out[SecCore.O_CODE] = 9;
                }
                if ((m.read(t) & 0xff) == SecCore.ALWAYS) { // group 0, network
                    others[0]++;
                    if (seen < 8) {
                        others[1 + seen] |= 0x100;
                    }
                } else {
                    mine++;
                    rec = node;
                }
            }
            node = m.read(node + SecCore.NEXT_OFF);
            seen++;
        } while (node != head && seen <= 8);
        if (node != head || seen != count) {
            return out[SecCore.O_CODE] = 7;
        }
        out[SecCore.O_REC] = rec;
        if (mine != 1) {
            return out[SecCore.O_CODE] = 8;
        }
        int table = m.read(rec + 0x0c);
        out[SecCore.O_TABLE] = table;
        for (int i = 0; i < SecCore.GROUPS.length; i++) {
            int l = m.read(table + 12 * SecCore.GROUPS[i]) & 0xff;
            out[SecCore.O_BEFORE + i] = l;
            if (!levelOk(l)) {
                return out[SecCore.O_CODE] = 10;
            }
        }
        for (int i = 0; i < SecCore.GROUPS.length; i++) {
            int a = table + 12 * SecCore.GROUPS[i];
            int v = m.read(a);
            if ((v & 0xff) != SecCore.ALWAYS) {
                m.write(a, (v & ~0xff) | SecCore.ALWAYS); // level is the low byte (little-endian)
                v = m.read(a);
            }
            out[SecCore.O_AFTER + i] = v & 0xff;
            if ((v & 0xff) != SecCore.ALWAYS) {
                return out[SecCore.O_CODE] = 11;
            }
        }
        return out[SecCore.O_CODE] = 0;
    }

    private static boolean domainOk(int d) {
        return d == 1 || d == 2 || d == 4 || d == 8 || d == 0x10 || d == 0x20;
    }

    private static boolean levelOk(int l) {
        return l == 1 || l == 2 || l == 4 || l == 8 || l == 0x20;
    }

    /** dot_chat SecPatch.openView (S40RomDump), unchanged. */
    private int openView() {
        int[] rgb = {LENGTH};
        Image source = Image.createRGBImage(rgb, 1, 1, true);
        int[] measured = new int[1];
        source.getRGB(measured, 0, 1, 0, 0, 1, 1);
        if (measured[0] != LENGTH) {
            return 5;
        }
        codeBackup = canary = target = null;
        box = null;
        System.gc();
        codeBackup = new int[BACKUP_WORDS];
        canary = new int[2];
        box = new Object[4];
        target = new int[1];
        canary[0] = 0x13579BDF;
        canary[1] = 0x2468ACE0;
        box[0] = codeBackup;
        box[1] = owner;
        box[2] = target;
        box[3] = out;
        source.getRGB(target, 0x3FFFFFFF, 0x40000001, 0x40000000, 0, 0x40000001, 1);
        if (target.length != LENGTH) {
            return 6;
        }
        if (target[13] != 0x13579BDF || target[14] != 0x2468ACE0) {
            return 7;
        }
        int targetObject = target[7];
        if ((targetObject & 3) != 0 || targetObject < RAM_START || targetObject >= RAM_LIMIT - 16) {
            return 9;
        }
        base = targetObject + 12;
        return 0;
    }

    private boolean closeView() {
        if (target == null || target.length == 1) {
            return true;
        }
        target[0x3FFFFFFF] = 1; // base + 4*0x3fffffff wraps to the array length word
        return target.length == 1;
    }
}
