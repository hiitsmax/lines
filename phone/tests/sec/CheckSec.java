import java.util.HashMap;

/** LinesSec.patch on a fake record list: finds its own record next to a patched Broski. */
public class CheckSec implements SecCore.Mem {
    final HashMap<Integer, Integer> mem = new HashMap<Integer, Integer>();

    public int read(int a) {
        Integer v = mem.get(a);
        return v == null ? 0 : v;
    }

    public void write(int a, int v) {
        mem.put(a, v);
    }

    static final int G = 0x60001000, LIST = 0x60002000;

    /** Records at 0x60010000 + i*0x1000: domain and network level; tables after them. */
    static CheckSec list(int[] domain, int[] net) {
        CheckSec m = new CheckSec();
        m.write(SecCore.G_PTR, G);
        m.write(G + 0x1c, LIST);
        m.write(LIST, 0x60010000);
        m.write(LIST + 4, SecCore.CMP_FN);
        m.write(LIST + 8, (SecCore.NEXT_OFF << 16) | domain.length);
        for (int i = 0; i < domain.length; i++) {
            int r = 0x60010000 + i * 0x1000, t = r + 0x100;
            m.write(r + 8, domain[i]);
            m.write(r + 0x0c, t);
            m.write(r + SecCore.NEXT_OFF, 0x60010000 + ((i + 1) % domain.length) * 0x1000);
            m.write(t, 0x1200 | net[i]);
            m.write(t + 36, 2);
            m.write(t + 48, 2);
            m.write(t + 60, 2);
        }
        return m;
    }

    static void check(boolean ok, String what) {
        if (!ok) {
            throw new AssertionError(what);
        }
    }

    public static void main(String[] a) {
        int[] out = new int[SecCore.O_LEN], others = new int[9];
        // Two Nokia (trusted) apps, Broski already patched, Lines fresh.
        CheckSec m = list(new int[] {2, 1, 8, 1}, new int[] {8, 8, 8, 4});
        check(LinesSec.patch(m, out, others) == 0, "patch with Broski: " + SecCore.describe(out));
        check(out[SecCore.O_REC] == 0x60013000 && others[0] == 1, "own record");
        check(m.read(0x60013100) == 0x1208 && m.read(0x60013100 + 60) == 8, "levels 8, other bytes kept");
        check(m.read(0x60011100) == 0x1208, "Broski untouched");
        check(LinesSec.running(others).equals("running records: 2 1* 8 1 other_untrusted=1 (another homebrew MIDlet, e.g. Broski, is running)"),
                LinesSec.running(others));
        // Lines alone (the case dot_chat SecCore covers).
        others = new int[9];
        check(LinesSec.patch(list(new int[] {2, 1}, new int[] {8, 4}), out, others) == 0 && others[0] == 0, "alone");
        // Two fresh untrusted records: no way to tell, change nothing.
        CheckSec two = list(new int[] {1, 1}, new int[] {4, 4});
        check(LinesSec.patch(two, out, others) == 8, "two fresh -> 8");
        check(two.read(0x60010100) == 0x1204 && two.read(0x60011100) == 0x1204, "nothing written");
        // A 9-record ring (count 9 > 8): refused (code 4), and nothing is indexed out of range.
        check(LinesSec.patch(list(new int[] {1, 2, 2, 2, 2, 2, 2, 2, 1}, new int[] {8, 8, 8, 8, 8, 8, 8, 8, 4}), out,
                new int[9]) == 4, "9 records -> 4");
        System.out.println("CheckSec PASS");
    }
}
