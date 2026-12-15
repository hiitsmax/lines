/* SPDX-License-Identifier: MIT */
/**
 * Pure logic of SecPatch: find this MIDlet's security record and set the
 * prompt level of network, recording, read and write to 8 ("always").
 * Layout from firmware/security/findings.md (RM-840 02.51). Every pointer is
 * checked before it is read; any surprise means "change nothing".
 * No allocation: SecPatch runs this while the memory view is open.
 */
final class SecCore {
    private SecCore() {}

    interface Mem {
        int read(int address);

        void write(int address, int value);
    }

    static final int G_PTR = 0x603391ec, CMP_FN = 0x80759b97, NEXT_OFF = 0x1c;
    static final int[] GROUPS = {0, 3, 4, 5}; // network, recording, read data, write data
    static final int ALWAYS = 8;
    /** out[] layout. */
    static final int O_CODE = 0, O_G = 1, O_COUNT = 2, O_REC = 3, O_TABLE = 4, O_BEFORE = 5, O_AFTER = 9, O_LIST = 13, O_DUMP = 14, DUMP = 8, O_LEN = 14 + 3 * 8;

    static boolean ram(int a) {
        return (a & 3) == 0 && a >= 0x60000000 && a < 0x64000000 - 0x40;
    }

    private static boolean domainOk(int d) {
        return d == 1 || d == 2 || d == 4 || d == 8 || d == 0x10 || d == 0x20;
    }

    private static boolean levelOk(int l) {
        return l == 1 || l == 2 || l == 4 || l == 8 || l == 0x20;
    }

    /**
     * Returns out[O_CODE]: 0 patched (or would patch when write is false),
     * otherwise the first failed check: 1 G, 2 compare fn, 3 next offset,
     * 4 count, 5 node pointer, 6 domain value, 7 ring not closed or count
     * mismatch, 8 not exactly one unpatched untrusted record, 9 table pointer,
     * 10 level value, 11 read-back.
     */
    static int patch(Mem m, int[] out, boolean write) {
        for (int i = 0; i < O_LEN; i++) {
            out[i] = 0;
        }
        int g = m.read(G_PTR);
        out[O_G] = g;
        if (!ram(g)) {
            return out[O_CODE] = 1;
        }
        dump(m, out, 0, g);
        int list = m.read(g + 0x1c); // 0x8075b480: ldr r0,[G,#0x1c] - the list is a heap object
        out[O_LIST] = list;
        if (!ram(list)) {
            return out[O_CODE] = 1;
        }
        dump(m, out, 1, list);
        dump(m, out, 2, m.read(list));
        if (m.read(list + 4) != CMP_FN) {
            return out[O_CODE] = 2;
        }
        int w = m.read(list + 8);
        int count = w & 0xffff;
        out[O_COUNT] = count;
        if ((w >>> 16) != NEXT_OFF) {
            return out[O_CODE] = 3;
        }
        if (count < 1 || count > 8) {
            return out[O_CODE] = 4;
        }
        int head = m.read(list), node = head, seen = 0, rec = 0, untrusted = 0;
        do {
            if (!ram(node)) {
                return out[O_CODE] = 5;
            }
            int d = m.read(node + 8) & 0xff;
            if (!domainOk(d)) {
                return out[O_CODE] = 6;
            }
            if (d == 1) {
                int t = m.read(node + 0x0c);
                if (!ram(t)) {
                    return out[O_CODE] = 9;
                }
                // Untrusted network is never 8 by policy: a record at 8 is another MIDlet
                // already patched (resident Lines mini, LinesSec does the same), not ours.
                if ((m.read(t) & 0xff) != ALWAYS) {
                    untrusted++;
                    rec = node;
                }
            }
            node = m.read(node + NEXT_OFF);
            seen++;
        } while (node != head && seen <= 8);
        if (node != head || seen != count) {
            return out[O_CODE] = 7;
        }
        out[O_REC] = rec;
        if (untrusted != 1) {
            return out[O_CODE] = 8;
        }
        int table = m.read(rec + 0x0c);
        out[O_TABLE] = table;
        if (!ram(table)) {
            return out[O_CODE] = 9;
        }
        for (int i = 0; i < GROUPS.length; i++) {
            int l = m.read(table + 12 * GROUPS[i]) & 0xff;
            out[O_BEFORE + i] = l;
            if (!levelOk(l)) {
                return out[O_CODE] = 10;
            }
        }
        for (int i = 0; i < GROUPS.length; i++) {
            int a = table + 12 * GROUPS[i];
            int v = m.read(a);
            if (write && (v & 0xff) != ALWAYS) {
                m.write(a, (v & ~0xff) | ALWAYS); // level is the low byte (little-endian)
                v = m.read(a);
            }
            out[O_AFTER + i] = v & 0xff;
        }
        if (write) {
            for (int i = 0; i < GROUPS.length; i++) {
                if (out[O_AFTER + i] != ALWAYS) {
                    return out[O_CODE] = 11;
                }
            }
        }
        return out[O_CODE] = 0;
    }

    /** Copies DUMP words at a (when it is RAM) into dump slot i, for the log. */
    private static void dump(Mem m, int[] out, int slot, int a) {
        if (ram(a)) {
            for (int i = 0; i < DUMP; i++) {
                out[O_DUMP + slot * DUMP + i] = m.read(a + 4 * i);
            }
        }
    }

    static String describe(int[] o) {
        StringBuffer b = new StringBuffer("sec code=").append(o[O_CODE]).append(" G=")
                .append(Integer.toHexString(o[O_G])).append(" list=").append(Integer.toHexString(o[O_LIST]))
                .append(" n=").append(o[O_COUNT]).append(" rec=")
                .append(Integer.toHexString(o[O_REC])).append(" table=").append(Integer.toHexString(o[O_TABLE]))
                .append(" levels");
        for (int i = 0; i < GROUPS.length; i++) {
            b.append(' ').append(GROUPS[i]).append(':').append(o[O_BEFORE + i]).append("->").append(o[O_AFTER + i]);
        }
        if (o[O_CODE] != 0) {
            for (int s = 0; s < 3; s++) {
                b.append(s == 0 ? "\nsec G:" : s == 1 ? "\nsec list:" : "\nsec head:");
                for (int i = 0; i < DUMP; i++) {
                    b.append(' ').append(Integer.toHexString(o[O_DUMP + s * DUMP + i]));
                }
            }
        }
        return b.toString();
    }
}
