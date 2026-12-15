/* SPDX-License-Identifier: MIT */

/**
 * Public-key signature verification for Tls: RSA PKCS#1 v1.5 and ECDSA on
 * P-256 / P-384. Only public data is processed, so the code is variable-time.
 * An instance is a Montgomery context for one odd modulus. Numbers are int[]
 * little-endian 32-bit limbs, all of the modulus length.
 */
final class TlsPk {
    private static final long M = 0xffffffffL;

    private final int[] m;
    private final int minv;
    private final int[] r2;
    private final int[] oneM;

    TlsPk(int[] modulus) {
        m = modulus;
        int k = m.length;
        int x = m[0];
        for (int i = 0; i < 4; i++) {
            x *= 2 - m[0] * x;
        }
        minv = -x;
        // R^2 mod m by doubling 1 64k times.
        // ponytail: O(k^2 * 64) doublings; precompute or use a division if RSA-4096 setup shows up in profiles.
        int[] r = new int[k];
        r[0] = 1;
        for (int i = 0; i < 64 * k; i++) {
            int carry = 0;
            for (int j = 0; j < k; j++) {
                int v = r[j];
                r[j] = (v << 1) | carry;
                carry = v >>> 31;
            }
            if (carry != 0 || cmp(r, m) >= 0) {
                sub(r, m, r);
            }
        }
        r2 = r;
        int[] one = new int[k];
        one[0] = 1;
        oneM = mul(r2, one);
    }

    /** Montgomery product a * b / R mod m, for a, b < m. */
    int[] mul(int[] a, int[] b) {
        int k = m.length;
        int[] t = new int[k + 2];
        for (int i = 0; i < k; i++) {
            long bi = b[i] & M;
            long c = 0;
            for (int j = 0; j < k; j++) {
                c += (t[j] & M) + (a[j] & M) * bi;
                t[j] = (int) c;
                c >>>= 32;
            }
            c += t[k] & M;
            t[k] = (int) c;
            t[k + 1] = (int) (c >>> 32);
            long q = (t[0] * minv) & M;
            c = ((t[0] & M) + q * (m[0] & M)) >>> 32;
            for (int j = 1; j < k; j++) {
                c += (t[j] & M) + q * (m[j] & M);
                t[j - 1] = (int) c;
                c >>>= 32;
            }
            c += t[k] & M;
            t[k - 1] = (int) c;
            t[k] = t[k + 1] + (int) (c >>> 32);
        }
        int[] r = new int[k];
        System.arraycopy(t, 0, r, 0, k);
        if (t[k] != 0 || cmp(r, m) >= 0) {
            sub(r, m, r);
        }
        return r;
    }

    int[] to(int[] a) {
        return mul(a, r2);
    }

    int[] from(int[] a) {
        int[] one = new int[m.length];
        one[0] = 1;
        return mul(a, one);
    }

    /** aM^e in the Montgomery domain (aM and the result are Montgomery form). */
    int[] pow(int[] aM, int[] e) {
        int[] r = oneM;
        int i = e.length * 32 - 1;
        while (i >= 0 && ((e[i >>> 5] >>> (i & 31)) & 1) == 0) {
            i--;
        }
        for (; i >= 0; i--) {
            r = mul(r, r);
            if (((e[i >>> 5] >>> (i & 31)) & 1) != 0) {
                r = mul(r, aM);
            }
        }
        return r;
    }

    int[] add(int[] a, int[] b) {
        int[] r = new int[m.length];
        if (addTo(a, b, r) != 0 || cmp(r, m) >= 0) {
            sub(r, m, r);
        }
        return r;
    }

    int[] sub(int[] a, int[] b) {
        int[] r = new int[m.length];
        if (sub(a, b, r) != 0) {
            addTo(r, m, r);
        }
        return r;
    }

    // ------------------------------------------------------------------ limbs

    static int cmp(int[] a, int[] b) {
        for (int i = a.length - 1; i >= 0; i--) {
            if (a[i] != b[i]) {
                return (a[i] & M) < (b[i] & M) ? -1 : 1;
            }
        }
        return 0;
    }

    static int addTo(int[] a, int[] b, int[] r) {
        long c = 0;
        for (int i = 0; i < r.length; i++) {
            c += (a[i] & M) + (b[i] & M);
            r[i] = (int) c;
            c >>>= 32;
        }
        return (int) c;
    }

    static int sub(int[] a, int[] b, int[] r) {
        long c = 0;
        for (int i = 0; i < r.length; i++) {
            c = (a[i] & M) - (b[i] & M) + c;
            r[i] = (int) c;
            c >>= 32;
        }
        return (int) c;
    }

    static boolean isZero(int[] a) {
        int d = 0;
        for (int i = 0; i < a.length; i++) {
            d |= a[i];
        }
        return d == 0;
    }

    /** Big-endian bytes to k limbs. Returns null if the value needs more than k limbs. */
    static int[] limbs(byte[] b, int off, int len, int k) {
        while (len > 0 && b[off] == 0) {
            off++;
            len--;
        }
        if (len > 4 * k) {
            return null;
        }
        int[] r = new int[k];
        for (int i = 0; i < len; i++) {
            int bit = (len - 1 - i) * 8;
            r[bit >>> 5] |= (b[off + i] & 0xff) << (bit & 31);
        }
        return r;
    }

    static byte[] bytes(int[] a, int n) {
        byte[] r = new byte[n];
        for (int i = 0; i < n; i++) {
            int bit = (n - 1 - i) * 8;
            if ((bit >>> 5) < a.length) {
                r[i] = (byte) (a[bit >>> 5] >>> (bit & 31));
            }
        }
        return r;
    }

    private static int[] hex(String s) {
        byte[] b = new byte[s.length() / 2];
        for (int i = 0; i < b.length; i++) {
            b[i] = (byte) Integer.parseInt(s.substring(2 * i, 2 * i + 2), 16);
        }
        return limbs(b, 0, b.length, b.length / 4);
    }

    // -------------------------------------------------------------------- RSA

    private static final byte[] DI_SHA256 = {0x30, 0x31, 0x30, 0x0d, 0x06, 0x09, 0x60, (byte) 0x86, 0x48, 0x01,
        0x65, 0x03, 0x04, 0x02, 0x01, 0x05, 0x00, 0x04, 0x20};
    private static final byte[] DI_SHA384 = {0x30, 0x41, 0x30, 0x0d, 0x06, 0x09, 0x60, (byte) 0x86, 0x48, 0x01,
        0x65, 0x03, 0x04, 0x02, 0x02, 0x05, 0x00, 0x04, 0x30};

    /**
     * RSASSA-PKCS1-v1_5 verify. hash is a SHA-256 or SHA-384 digest. The whole
     * expected encoded block is rebuilt and compared; nothing is parsed out of
     * the decrypted signature. Modulus 2048..4096 bits, public exponent < 2^31.
     */
    static boolean rsaVerify(byte[] n, byte[] e, byte[] sig, byte[] hash) {
        int nOff = 0;
        while (nOff < n.length && n[nOff] == 0) {
            nOff++;
        }
        int nLen = n.length - nOff;
        if (nLen < 256 || nLen > 512 || (n[n.length - 1] & 1) == 0 || sig.length > nLen) {
            return false;
        }
        int[] ev = limbs(e, 0, e.length, 1);
        if (ev == null || ev[0] < 3 || (ev[0] & 1) == 0) {
            return false;
        }
        int k = (nLen + 3) / 4;
        int[] nv = limbs(n, nOff, nLen, k);
        int[] s = limbs(sig, 0, sig.length, k);
        if (cmp(s, nv) >= 0) {
            return false;
        }
        TlsPk ctx = new TlsPk(nv);
        byte[] em = bytes(ctx.from(ctx.pow(ctx.to(s), ev)), nLen);
        byte[] di = hash.length == 32 ? DI_SHA256 : DI_SHA384;
        byte[] want = new byte[nLen];
        want[1] = 1;
        int ps = nLen - 3 - di.length - hash.length;
        for (int i = 0; i < ps; i++) {
            want[2 + i] = (byte) 0xff;
        }
        System.arraycopy(di, 0, want, 3 + ps, di.length);
        System.arraycopy(hash, 0, want, 3 + ps + di.length, hash.length);
        int d = 0;
        for (int i = 0; i < nLen; i++) {
            d |= em[i] ^ want[i];
        }
        return d == 0;
    }

    // ------------------------------------------------------------------ ECDSA

    private static TlsPk p256, n256, p384, n384;
    private static int[][] curve256, curve384; // {b, Gx, Gy} in Montgomery form

    private static synchronized void init(int bits) {
        if (bits == 256 && p256 == null) {
            p256 = new TlsPk(hex("ffffffff00000001000000000000000000000000ffffffffffffffffffffffff"));
            n256 = new TlsPk(hex("ffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551"));
            curve256 = new int[][] {
                p256.to(hex("5ac635d8aa3a93e7b3ebbd55769886bc651d06b0cc53b0f63bce3c3e27d2604b")),
                p256.to(hex("6b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c296")),
                p256.to(hex("4fe342e2fe1a7f9b8ee7eb4a7c0f9e162bce33576b315ececbb6406837bf51f5"))};
        }
        if (bits == 384 && p384 == null) {
            p384 = new TlsPk(hex("fffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffe"
                    + "ffffffff0000000000000000ffffffff"));
            n384 = new TlsPk(hex("ffffffffffffffffffffffffffffffffffffffffffffffffc7634d81f4372ddf"
                    + "581a0db248b0a77aecec196accc52973"));
            curve384 = new int[][] {
                p384.to(hex("b3312fa7e23ee7e4988e056be3f82d19181d9c6efe8141120314088f5013875a"
                        + "c656398d8a2ed19d2a85c8edd3ec2aef")),
                p384.to(hex("aa87ca22be8b05378eb1c71ef320ad746e1d3b628ba79b9859f741e082542a38"
                        + "5502f25dbf55296c3a545e3872760ab7")),
                p384.to(hex("3617de4a96262c6f5d9e98bf9292dc29f8f41dbd289a147ce9da3113b5f0b8c0"
                        + "0a60b1ce1d7e819d7a431d7c90ea0e5f"))};
        }
    }

    /**
     * ECDSA verify. bits is 256 or 384. q is the public point 04||X||Y. hash is
     * the message digest (truncated to the order size if longer). r, s are the
     * signature integers as big-endian bytes.
     */
    static boolean ecdsaVerify(int bits, byte[] q, byte[] hash, byte[] r, byte[] s) {
        if (bits != 256 && bits != 384) {
            return false;
        }
        init(bits);
        TlsPk f = bits == 256 ? p256 : p384;
        TlsPk o = bits == 256 ? n256 : n384;
        int[][] c = bits == 256 ? curve256 : curve384;
        int len = bits / 8, k = len / 4;
        if (q.length != 1 + 2 * len || q[0] != 4) {
            return false;
        }
        int[] qx = limbs(q, 1, len, k);
        int[] qy = limbs(q, 1 + len, len, k);
        int[] rv = limbs(r, 0, r.length, k);
        int[] sv = limbs(s, 0, s.length, k);
        if (rv == null || sv == null || cmp(qx, f.m) >= 0 || cmp(qy, f.m) >= 0
                || isZero(rv) || isZero(sv) || cmp(rv, o.m) >= 0 || cmp(sv, o.m) >= 0) {
            return false;
        }
        int[] xM = f.to(qx);
        int[] yM = f.to(qy);
        // y^2 == x^3 - 3x + b
        int[] rhs = f.mul(f.mul(xM, xM), xM);
        rhs = f.sub(rhs, f.add(f.add(xM, xM), xM));
        rhs = f.add(rhs, c[0]);
        if (cmp(f.mul(yM, yM), rhs) != 0) {
            return false;
        }
        int[] e = limbs(hash, 0, Math.min(hash.length, len), k);
        if (cmp(e, o.m) >= 0) {
            sub(e, o.m, e);
        }
        int[] two = new int[k];
        two[0] = 2;
        int[] nm2 = new int[k];
        sub(o.m, two, nm2);
        int[] wM = o.pow(o.to(sv), nm2);
        int[] u1 = o.mul(e, wM);
        int[] u2 = o.mul(rv, wM);

        int[][] g = {c[1], c[2], f.oneM};
        int[][] pq = {xM, yM, f.oneM};
        int[][] gq = f.padd(g, pq);
        int[][] acc = {f.oneM, f.oneM, new int[k]};
        for (int i = bits - 1; i >= 0; i--) {
            acc = f.pdbl(acc);
            int b1 = (u1[i >>> 5] >>> (i & 31)) & 1;
            int b2 = (u2[i >>> 5] >>> (i & 31)) & 1;
            if (b1 + b2 != 0) {
                acc = f.padd(acc, b1 == 0 ? pq : b2 == 0 ? g : gq);
            }
        }
        if (isZero(acc[2])) {
            return false;
        }
        int[] pm2 = new int[k];
        sub(f.m, two, pm2);
        int[] zi = f.pow(acc[2], pm2);
        int[] x = f.from(f.mul(acc[0], f.mul(zi, zi)));
        if (cmp(x, o.m) >= 0) {
            sub(x, o.m, x);
        }
        return cmp(x, rv) == 0;
    }

    /** Jacobian doubling for a = -3 (dbl-2001-b). Z = 0 is the point at infinity. */
    private int[][] pdbl(int[][] p) {
        if (isZero(p[2])) {
            return p;
        }
        int[] delta = mul(p[2], p[2]);
        int[] gamma = mul(p[1], p[1]);
        int[] beta = mul(p[0], gamma);
        int[] alpha = mul(sub(p[0], delta), add(p[0], delta));
        alpha = add(add(alpha, alpha), alpha);
        int[] beta4 = add(beta, beta);
        beta4 = add(beta4, beta4);
        int[] x3 = sub(mul(alpha, alpha), add(beta4, beta4));
        int[] yz = add(p[1], p[2]);
        int[] z3 = sub(sub(mul(yz, yz), gamma), delta);
        int[] g2 = mul(gamma, gamma);
        g2 = add(g2, g2);
        g2 = add(g2, g2);
        g2 = add(g2, g2);
        int[] y3 = sub(mul(alpha, sub(beta4, x3)), g2);
        return new int[][] {x3, y3, z3};
    }

    /** Jacobian addition (add-2007-bl). */
    private int[][] padd(int[][] p, int[][] q) {
        if (isZero(p[2])) {
            return q;
        }
        if (isZero(q[2])) {
            return p;
        }
        int[] z1z1 = mul(p[2], p[2]);
        int[] z2z2 = mul(q[2], q[2]);
        int[] u1 = mul(p[0], z2z2);
        int[] u2 = mul(q[0], z1z1);
        int[] s1 = mul(mul(p[1], q[2]), z2z2);
        int[] s2 = mul(mul(q[1], p[2]), z1z1);
        int[] h = sub(u2, u1);
        int[] rr = sub(s2, s1);
        if (isZero(h)) {
            if (isZero(rr)) {
                return pdbl(p);
            }
            return new int[][] {oneM, oneM, new int[m.length]};
        }
        int[] h2 = add(h, h);
        int[] i = mul(h2, h2);
        int[] j = mul(h, i);
        rr = add(rr, rr);
        int[] v = mul(u1, i);
        int[] x3 = sub(sub(mul(rr, rr), j), add(v, v));
        int[] s1j = mul(s1, j);
        int[] y3 = sub(mul(rr, sub(v, x3)), add(s1j, s1j));
        int[] zz = add(p[2], q[2]);
        int[] z3 = mul(sub(sub(mul(zz, zz), z1z1), z2z2), h);
        return new int[][] {x3, y3, z3};
    }
}
