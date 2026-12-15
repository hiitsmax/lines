/* SPDX-License-Identifier: MIT */
/**
 * Pure logic of BgPeek "Sblocca" (RM-840 02.51, static analysis, see the
 * broski_resident note). Product setting 0x30 lives in a RAM table of 0x90
 * entries of 8 bytes at *(0x602839e4 + 4) (loader 0x6358d518, reader 0x6358d692):
 * u16 id, u16 default, u16 max, u16 value. 0x8089e98c returns the value if it is
 * 2, 3, 4, 6 or 7, else 1; a result other than 1 lets the Java background gate
 * 0x80759a46 pass for every suite. Default 1 (ROM table 0x63a74658: 0x30, 1, 7, 1).
 * 7 is the value 0x801517a0 treats like 0 and 1. RAM only: a reboot reloads 1.
 * Every check must pass before one word is written. No allocation (view is open).
 */
final class BgCore {
    private BgCore() {}

    interface Mem {
        int read(int address);

        void write(int address, int value);
    }

    static final int PP_G = 0x602839e4, PP_ID = 0x30, PP_COUNT = 0x90, PP_DEFAULT = 1, PP_MAX = 7, PP_SET = 7;

    static boolean ram(int a, int bytes) {
        return (a & 3) == 0 && a >= 0x60000000 && a < 0x64000000 - bytes;
    }

    /** Address of the setting 0x30 entry, or an error: -1 table, -2 none, -3 many, -4 fields. */
    static int find(Mem m) {
        int t = m.read(PP_G + 4);
        if (!ram(t, PP_COUNT * 8))
            return -1;
        int hit = 0, n = 0;
        for (int i = 0; i < PP_COUNT; i++)
            if ((m.read(t + 8 * i) & 0xffff) == PP_ID) {
                hit = t + 8 * i;
                n++;
            }
        if (n != 1)
            return n == 0 ? -2 : -3;
        int w0 = m.read(hit), w1 = m.read(hit + 4);
        if ((w0 >>> 16) != PP_DEFAULT || (w1 & 0xffff) != PP_MAX || (w1 >>> 16) > PP_MAX)
            return -4;
        return hit;
    }

    static int value(Mem m, int entry) {
        return m.read(entry + 4) >>> 16;
    }

    /** True if 0x8089e98c already returns a value other than 1 for this setting. */
    static boolean open(int v) {
        return v == 2 || v == 3 || v == 4 || v == 6 || v == 7;
    }

    /** Writes value 7 if the value is 0 or 1. Returns the value read back, or -5 for another value. */
    static int unlock(Mem m, int entry) {
        int w = m.read(entry + 4), v = w >>> 16;
        if (open(v))
            return v;
        if (v > 1)
            return -5;
        m.write(entry + 4, (w & 0xffff) | (PP_SET << 16));
        return value(m, entry);
    }
}
