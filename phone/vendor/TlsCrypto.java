/*
 * SPDX-License-Identifier: MIT
 * Symmetric crypto for Tls: SHA-256, SHA-384, HMAC-SHA256, the TLS 1.2 PRF,
 * ChaCha20-Poly1305 (RFC 8439) and the random generator.
 * The SHA-2 compression functions, the ChaCha20 core and Poly1305 are ported
 * from Bouncy Castle 1.80 (SHA256Digest, LongDigest, ChaChaEngine.chachaCore,
 * macs.Poly1305), Bouncy Castle License (MIT), see licenses/LICENSE.BouncyCastle.txt.
 * Port changes: one-shot static functions, no BC framework classes, Java 1.3 syntax.
 */
import java.io.IOException;

final class TlsCrypto {
    private TlsCrypto() {
    }

    // ---------------------------------------------------------------- SHA-256

    private static final int[] K256 = {
        0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
        0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
        0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
        0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
        0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
        0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
        0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
        0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
    };

    static byte[] sha256(byte[] m) {
        return sha256(m, 0, m.length);
    }

    static byte[] sha256(byte[] m, int off, int len) {
        int[] h = {0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19};
        byte[] p = pad(m, off, len, 64, 8);
        int[] x = new int[64];
        for (int blk = 0; blk < p.length; blk += 64) {
            for (int t = 0; t < 16; t++) {
                x[t] = be32(p, blk + t * 4);
            }
            for (int t = 16; t <= 63; t++) {
                x[t] = theta1(x[t - 2]) + x[t - 7] + theta0(x[t - 15]) + x[t - 16];
            }
            int a = h[0], b = h[1], c = h[2], d = h[3], e = h[4], f = h[5], g = h[6], hh = h[7];
            for (int t = 0; t < 64; t++) {
                int t1 = hh + sum1(e) + ((e & f) ^ ((~e) & g)) + K256[t] + x[t];
                int t2 = sum0(a) + ((a & b) | (c & (a ^ b)));
                hh = g; g = f; f = e; e = d + t1; d = c; c = b; b = a; a = t1 + t2;
            }
            h[0] += a; h[1] += b; h[2] += c; h[3] += d; h[4] += e; h[5] += f; h[6] += g; h[7] += hh;
        }
        byte[] out = new byte[32];
        for (int i = 0; i < 8; i++) {
            put32(out, i * 4, h[i]);
        }
        return out;
    }

    private static int sum0(int x) {
        return ((x >>> 2) | (x << 30)) ^ ((x >>> 13) | (x << 19)) ^ ((x >>> 22) | (x << 10));
    }

    private static int sum1(int x) {
        return ((x >>> 6) | (x << 26)) ^ ((x >>> 11) | (x << 21)) ^ ((x >>> 25) | (x << 7));
    }

    private static int theta0(int x) {
        return ((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3);
    }

    private static int theta1(int x) {
        return ((x >>> 17) | (x << 15)) ^ ((x >>> 19) | (x << 13)) ^ (x >>> 10);
    }

    /** Message + 0x80 + zeros + big-endian bit length, to a multiple of the block size. */
    private static byte[] pad(byte[] m, int off, int len, int block, int lenBytes) {
        int n = (len + 1 + lenBytes + block - 1) / block * block;
        byte[] p = new byte[n];
        System.arraycopy(m, off, p, 0, len);
        p[len] = (byte) 0x80;
        long bits = (long) len * 8;
        for (int i = 0; i < 8; i++) {
            p[n - 1 - i] = (byte) (bits >>> (8 * i));
        }
        return p;
    }

    // ---------------------------------------------------------------- SHA-384

    private static final long[] K512 = {
        0x428a2f98d728ae22L, 0x7137449123ef65cdL, 0xb5c0fbcfec4d3b2fL, 0xe9b5dba58189dbbcL,
        0x3956c25bf348b538L, 0x59f111f1b605d019L, 0x923f82a4af194f9bL, 0xab1c5ed5da6d8118L,
        0xd807aa98a3030242L, 0x12835b0145706fbeL, 0x243185be4ee4b28cL, 0x550c7dc3d5ffb4e2L,
        0x72be5d74f27b896fL, 0x80deb1fe3b1696b1L, 0x9bdc06a725c71235L, 0xc19bf174cf692694L,
        0xe49b69c19ef14ad2L, 0xefbe4786384f25e3L, 0x0fc19dc68b8cd5b5L, 0x240ca1cc77ac9c65L,
        0x2de92c6f592b0275L, 0x4a7484aa6ea6e483L, 0x5cb0a9dcbd41fbd4L, 0x76f988da831153b5L,
        0x983e5152ee66dfabL, 0xa831c66d2db43210L, 0xb00327c898fb213fL, 0xbf597fc7beef0ee4L,
        0xc6e00bf33da88fc2L, 0xd5a79147930aa725L, 0x06ca6351e003826fL, 0x142929670a0e6e70L,
        0x27b70a8546d22ffcL, 0x2e1b21385c26c926L, 0x4d2c6dfc5ac42aedL, 0x53380d139d95b3dfL,
        0x650a73548baf63deL, 0x766a0abb3c77b2a8L, 0x81c2c92e47edaee6L, 0x92722c851482353bL,
        0xa2bfe8a14cf10364L, 0xa81a664bbc423001L, 0xc24b8b70d0f89791L, 0xc76c51a30654be30L,
        0xd192e819d6ef5218L, 0xd69906245565a910L, 0xf40e35855771202aL, 0x106aa07032bbd1b8L,
        0x19a4c116b8d2d0c8L, 0x1e376c085141ab53L, 0x2748774cdf8eeb99L, 0x34b0bcb5e19b48a8L,
        0x391c0cb3c5c95a63L, 0x4ed8aa4ae3418acbL, 0x5b9cca4f7763e373L, 0x682e6ff3d6b2b8a3L,
        0x748f82ee5defb2fcL, 0x78a5636f43172f60L, 0x84c87814a1f0ab72L, 0x8cc702081a6439ecL,
        0x90befffa23631e28L, 0xa4506cebde82bde9L, 0xbef9a3f7b2c67915L, 0xc67178f2e372532bL,
        0xca273eceea26619cL, 0xd186b8c721c0c207L, 0xeada7dd6cde0eb1eL, 0xf57d4f7fee6ed178L,
        0x06f067aa72176fbaL, 0x0a637dc5a2c898a6L, 0x113f9804bef90daeL, 0x1b710b35131c471bL,
        0x28db77f523047d84L, 0x32caab7b40c72493L, 0x3c9ebe0a15c9bebcL, 0x431d67c49c100d4cL,
        0x4cc5d4becb3e42b6L, 0x597f299cfc657e2aL, 0x5fcb6fab3ad6faecL, 0x6c44198c4a475817L
    };

    static byte[] sha384(byte[] m) {
        return sha384(m, 0, m.length);
    }

    static byte[] sha384(byte[] m, int off, int len) {
        long[] h = {0xcbbb9d5dc1059ed8L, 0x629a292a367cd507L, 0x9159015a3070dd17L, 0x152fecd8f70e5939L,
            0x67332667ffc00b31L, 0x8eb44a8768581511L, 0xdb0c2e0d64f98fa7L, 0x47b5481dbefa4fa4L};
        byte[] p = pad(m, off, len, 128, 16);
        long[] w = new long[80];
        for (int blk = 0; blk < p.length; blk += 128) {
            for (int t = 0; t < 16; t++) {
                w[t] = ((long) be32(p, blk + t * 8) << 32) | (be32(p, blk + t * 8 + 4) & 0xffffffffL);
            }
            for (int t = 16; t <= 79; t++) {
                long x2 = w[t - 2], x15 = w[t - 15];
                w[t] = (((x2 << 45) | (x2 >>> 19)) ^ ((x2 << 3) | (x2 >>> 61)) ^ (x2 >>> 6)) + w[t - 7]
                        + (((x15 << 63) | (x15 >>> 1)) ^ ((x15 << 56) | (x15 >>> 8)) ^ (x15 >>> 7)) + w[t - 16];
            }
            long a = h[0], b = h[1], c = h[2], d = h[3], e = h[4], f = h[5], g = h[6], hh = h[7];
            for (int t = 0; t < 80; t++) {
                long t1 = hh + (((e << 50) | (e >>> 14)) ^ ((e << 46) | (e >>> 18)) ^ ((e << 23) | (e >>> 41)))
                        + ((e & f) ^ ((~e) & g)) + K512[t] + w[t];
                long t2 = (((a << 36) | (a >>> 28)) ^ ((a << 30) | (a >>> 34)) ^ ((a << 25) | (a >>> 39)))
                        + ((a & b) ^ (a & c) ^ (b & c));
                hh = g; g = f; f = e; e = d + t1; d = c; c = b; b = a; a = t1 + t2;
            }
            h[0] += a; h[1] += b; h[2] += c; h[3] += d; h[4] += e; h[5] += f; h[6] += g; h[7] += hh;
        }
        byte[] out = new byte[48];
        for (int i = 0; i < 6; i++) {
            put32(out, i * 8, (int) (h[i] >>> 32));
            put32(out, i * 8 + 4, (int) h[i]);
        }
        return out;
    }

    // ---------------------------------------------------------- HMAC and PRF

    static byte[] hmac(byte[] key, byte[] msg) {
        if (key.length > 64) {
            key = sha256(key);
        }
        byte[] in = new byte[64 + msg.length];
        byte[] outer = new byte[64 + 32];
        for (int i = 0; i < 64; i++) {
            byte k = i < key.length ? key[i] : 0;
            in[i] = (byte) (k ^ 0x36);
            outer[i] = (byte) (k ^ 0x5c);
        }
        System.arraycopy(msg, 0, in, 64, msg.length);
        System.arraycopy(sha256(in), 0, outer, 64, 32);
        return sha256(outer);
    }

    /** TLS 1.2 PRF with SHA-256 (RFC 5246 section 5). */
    static byte[] prf(byte[] secret, String label, byte[] seed, int len) {
        byte[] ls = cat(ascii(label), seed);
        byte[] out = new byte[len];
        byte[] a = ls;
        for (int pos = 0; pos < len; pos += 32) {
            a = hmac(secret, a);
            byte[] blk = hmac(secret, cat(a, ls));
            System.arraycopy(blk, 0, out, pos, Math.min(32, len - pos));
        }
        return out;
    }

    // ------------------------------------------------------ ChaCha20-Poly1305

    /** XORs buf[off..off+len) with the ChaCha20 key stream (RFC 8439 section 2.4). */
    static void chacha20(byte[] key, int counter, byte[] nonce, byte[] buf, int off, int len) {
        int[] in = new int[16];
        int[] x = new int[16];
        in[0] = 0x61707865;
        in[1] = 0x3320646e;
        in[2] = 0x79622d32;
        in[3] = 0x6b206574;
        for (int i = 0; i < 8; i++) {
            in[4 + i] = le32(key, i * 4);
        }
        in[12] = counter;
        in[13] = le32(nonce, 0);
        in[14] = le32(nonce, 4);
        in[15] = le32(nonce, 8);
        for (int p = 0; p < len; p += 64) {
            chachaCore(in, x);
            for (int j = 0; j < 64 && p + j < len; j++) {
                buf[off + p + j] ^= (byte) (x[j >> 2] >>> ((j & 3) * 8));
            }
            in[12]++;
        }
    }

    private static int rotl(int x, int n) {
        return (x << n) | (x >>> (32 - n));
    }

    private static void chachaCore(int[] input, int[] x) {
        int x00 = input[0], x01 = input[1], x02 = input[2], x03 = input[3];
        int x04 = input[4], x05 = input[5], x06 = input[6], x07 = input[7];
        int x08 = input[8], x09 = input[9], x10 = input[10], x11 = input[11];
        int x12 = input[12], x13 = input[13], x14 = input[14], x15 = input[15];
        for (int i = 20; i > 0; i -= 2) {
            x00 += x04; x12 = rotl(x12 ^ x00, 16);
            x08 += x12; x04 = rotl(x04 ^ x08, 12);
            x00 += x04; x12 = rotl(x12 ^ x00, 8);
            x08 += x12; x04 = rotl(x04 ^ x08, 7);
            x01 += x05; x13 = rotl(x13 ^ x01, 16);
            x09 += x13; x05 = rotl(x05 ^ x09, 12);
            x01 += x05; x13 = rotl(x13 ^ x01, 8);
            x09 += x13; x05 = rotl(x05 ^ x09, 7);
            x02 += x06; x14 = rotl(x14 ^ x02, 16);
            x10 += x14; x06 = rotl(x06 ^ x10, 12);
            x02 += x06; x14 = rotl(x14 ^ x02, 8);
            x10 += x14; x06 = rotl(x06 ^ x10, 7);
            x03 += x07; x15 = rotl(x15 ^ x03, 16);
            x11 += x15; x07 = rotl(x07 ^ x11, 12);
            x03 += x07; x15 = rotl(x15 ^ x03, 8);
            x11 += x15; x07 = rotl(x07 ^ x11, 7);
            x00 += x05; x15 = rotl(x15 ^ x00, 16);
            x10 += x15; x05 = rotl(x05 ^ x10, 12);
            x00 += x05; x15 = rotl(x15 ^ x00, 8);
            x10 += x15; x05 = rotl(x05 ^ x10, 7);
            x01 += x06; x12 = rotl(x12 ^ x01, 16);
            x11 += x12; x06 = rotl(x06 ^ x11, 12);
            x01 += x06; x12 = rotl(x12 ^ x01, 8);
            x11 += x12; x06 = rotl(x06 ^ x11, 7);
            x02 += x07; x13 = rotl(x13 ^ x02, 16);
            x08 += x13; x07 = rotl(x07 ^ x08, 12);
            x02 += x07; x13 = rotl(x13 ^ x02, 8);
            x08 += x13; x07 = rotl(x07 ^ x08, 7);
            x03 += x04; x14 = rotl(x14 ^ x03, 16);
            x09 += x14; x04 = rotl(x04 ^ x09, 12);
            x03 += x04; x14 = rotl(x14 ^ x03, 8);
            x09 += x14; x04 = rotl(x04 ^ x09, 7);
        }
        x[0] = x00 + input[0]; x[1] = x01 + input[1]; x[2] = x02 + input[2]; x[3] = x03 + input[3];
        x[4] = x04 + input[4]; x[5] = x05 + input[5]; x[6] = x06 + input[6]; x[7] = x07 + input[7];
        x[8] = x08 + input[8]; x[9] = x09 + input[9]; x[10] = x10 + input[10]; x[11] = x11 + input[11];
        x[12] = x12 + input[12]; x[13] = x13 + input[13]; x[14] = x14 + input[14]; x[15] = x15 + input[15];
    }

    /** Poly1305 tag of m[0..len) with a 32-byte one-time key (RFC 8439 section 2.5). */
    static byte[] poly1305(byte[] key, byte[] m, int len) {
        int t0 = le32(key, 0), t1 = le32(key, 4), t2 = le32(key, 8), t3 = le32(key, 12);
        int r0 = t0 & 0x03FFFFFF;
        int r1 = ((t0 >>> 26) | (t1 << 6)) & 0x03FFFF03;
        int r2 = ((t1 >>> 20) | (t2 << 12)) & 0x03FFC0FF;
        int r3 = ((t2 >>> 14) | (t3 << 18)) & 0x03F03FFF;
        int r4 = (t3 >>> 8) & 0x000FFFFF;
        int s1 = r1 * 5, s2 = r2 * 5, s3 = r3 * 5, s4 = r4 * 5;
        int h0 = 0, h1 = 0, h2 = 0, h3 = 0, h4 = 0;
        byte[] blk = new byte[16];
        for (int off = 0; off < len; off += 16) {
            int n = Math.min(16, len - off);
            System.arraycopy(m, off, blk, 0, n);
            if (n < 16) {
                blk[n] = 1;
                for (int i = n + 1; i < 16; i++) {
                    blk[i] = 0;
                }
            }
            long u0 = 0xffffffffL & le32(blk, 0);
            long u1 = 0xffffffffL & le32(blk, 4);
            long u2 = 0xffffffffL & le32(blk, 8);
            long u3 = 0xffffffffL & le32(blk, 12);
            h0 += (int) (u0 & 0x3ffffff);
            h1 += (int) ((((u1 << 32) | u0) >>> 26) & 0x3ffffff);
            h2 += (int) ((((u2 << 32) | u1) >>> 20) & 0x3ffffff);
            h3 += (int) ((((u3 << 32) | u2) >>> 14) & 0x3ffffff);
            h4 += (int) (u3 >>> 8);
            if (n == 16) {
                h4 += (1 << 24);
            }
            long tp0 = m32(h0, r0) + m32(h1, s4) + m32(h2, s3) + m32(h3, s2) + m32(h4, s1);
            long tp1 = m32(h0, r1) + m32(h1, r0) + m32(h2, s4) + m32(h3, s3) + m32(h4, s2);
            long tp2 = m32(h0, r2) + m32(h1, r1) + m32(h2, r0) + m32(h3, s4) + m32(h4, s3);
            long tp3 = m32(h0, r3) + m32(h1, r2) + m32(h2, r1) + m32(h3, r0) + m32(h4, s4);
            long tp4 = m32(h0, r4) + m32(h1, r3) + m32(h2, r2) + m32(h3, r1) + m32(h4, r0);
            h0 = (int) tp0 & 0x3ffffff; tp1 += (tp0 >>> 26);
            h1 = (int) tp1 & 0x3ffffff; tp2 += (tp1 >>> 26);
            h2 = (int) tp2 & 0x3ffffff; tp3 += (tp2 >>> 26);
            h3 = (int) tp3 & 0x3ffffff; tp4 += (tp3 >>> 26);
            h4 = (int) tp4 & 0x3ffffff;
            h0 += (int) (tp4 >>> 26) * 5;
            h1 += (h0 >>> 26); h0 &= 0x3ffffff;
        }
        h1 += (h0 >>> 26); h0 &= 0x3ffffff;
        h2 += (h1 >>> 26); h1 &= 0x3ffffff;
        h3 += (h2 >>> 26); h2 &= 0x3ffffff;
        h4 += (h3 >>> 26); h3 &= 0x3ffffff;
        h0 += (h4 >>> 26) * 5; h4 &= 0x3ffffff;
        h1 += (h0 >>> 26); h0 &= 0x3ffffff;
        int g0, g1, g2, g3, g4, b;
        g0 = h0 + 5; b = g0 >>> 26; g0 &= 0x3ffffff;
        g1 = h1 + b; b = g1 >>> 26; g1 &= 0x3ffffff;
        g2 = h2 + b; b = g2 >>> 26; g2 &= 0x3ffffff;
        g3 = h3 + b; b = g3 >>> 26; g3 &= 0x3ffffff;
        g4 = h4 + b - (1 << 26);
        b = (g4 >>> 31) - 1;
        int nb = ~b;
        h0 = (h0 & nb) | (g0 & b);
        h1 = (h1 & nb) | (g1 & b);
        h2 = (h2 & nb) | (g2 & b);
        h3 = (h3 & nb) | (g3 & b);
        h4 = (h4 & nb) | (g4 & b);
        long f0 = ((h0 | (h1 << 26)) & 0xffffffffL) + (0xffffffffL & le32(key, 16));
        long f1 = (((h1 >>> 6) | (h2 << 20)) & 0xffffffffL) + (0xffffffffL & le32(key, 20));
        long f2 = (((h2 >>> 12) | (h3 << 14)) & 0xffffffffL) + (0xffffffffL & le32(key, 24));
        long f3 = (((h3 >>> 18) | (h4 << 8)) & 0xffffffffL) + (0xffffffffL & le32(key, 28));
        byte[] out = new byte[16];
        putLe32(out, 0, (int) f0);
        f1 += (f0 >>> 32);
        putLe32(out, 4, (int) f1);
        f2 += (f1 >>> 32);
        putLe32(out, 8, (int) f2);
        f3 += (f2 >>> 32);
        putLe32(out, 12, (int) f3);
        return out;
    }

    private static long m32(int i1, int i2) {
        return (i1 & 0xFFFFFFFFL) * i2;
    }

    /** AEAD_CHACHA20_POLY1305 encrypt (RFC 8439 section 2.8). Returns ciphertext || tag. */
    static byte[] seal(byte[] key, byte[] nonce, byte[] aad, byte[] pt, int off, int len) {
        byte[] out = new byte[len + 16];
        System.arraycopy(pt, off, out, 0, len);
        chacha20(key, 1, nonce, out, 0, len);
        System.arraycopy(tag(key, nonce, aad, out, 0, len), 0, out, len, 16);
        return out;
    }

    /** AEAD_CHACHA20_POLY1305 decrypt of ct[off..off+len) (tag included). Throws on a bad tag. */
    static byte[] open(byte[] key, byte[] nonce, byte[] aad, byte[] ct, int off, int len) throws IOException {
        int n = len - 16;
        if (n < 0) {
            throw new IOException("TLS: short record");
        }
        byte[] t = tag(key, nonce, aad, ct, off, n);
        int d = 0;
        for (int i = 0; i < 16; i++) {
            d |= t[i] ^ ct[off + n + i];
        }
        if (d != 0) {
            throw new IOException("TLS: bad record MAC");
        }
        byte[] out = new byte[n];
        System.arraycopy(ct, off, out, 0, n);
        chacha20(key, 1, nonce, out, 0, n);
        return out;
    }

    private static byte[] tag(byte[] key, byte[] nonce, byte[] aad, byte[] ct, int off, int len) {
        byte[] otk = new byte[32];
        chacha20(key, 0, nonce, otk, 0, 32);
        int a16 = (aad.length + 15) / 16 * 16;
        int c16 = (len + 15) / 16 * 16;
        byte[] mac = new byte[a16 + c16 + 16];
        System.arraycopy(aad, 0, mac, 0, aad.length);
        System.arraycopy(ct, off, mac, a16, len);
        putLe32(mac, a16 + c16, aad.length);
        putLe32(mac, a16 + c16 + 8, len);
        return poly1305(otk, mac, mac.length);
    }

    // ------------------------------------------------------------------ random

    private static byte[] pool = new byte[32];
    private static long counter;
    private static boolean seeded;

    /** Mixes a value into the pool. Call it with anything unpredictable (key timings, RTTs). */
    static synchronized void addEntropy(long v) {
        byte[] b = new byte[40];
        System.arraycopy(pool, 0, b, 0, 32);
        put32(b, 32, (int) (v >>> 32));
        put32(b, 36, (int) v);
        pool = sha256(b);
    }

    /**
     * Fills out with pseudo-random bytes: SHA-256 over a pool seeded from clock
     * jitter, memory state and object hashes, ratcheted after each call.
     * ponytail: CLDC has no SecureRandom; the seed quality depends on timer jitter.
     * Upgrade: feed key-press timings via addEntropy, or a native entropy source.
     */
    static synchronized void random(byte[] out) {
        if (!seeded) {
            seed();
            seeded = true;
        }
        addEntropy(System.currentTimeMillis());
        byte[] b = new byte[41];
        for (int pos = 0; pos < out.length; pos += 32) {
            counter++;
            System.arraycopy(pool, 0, b, 0, 32);
            put32(b, 32, (int) (counter >>> 32));
            put32(b, 36, (int) counter);
            b[40] = 1;
            byte[] r = sha256(b);
            System.arraycopy(r, 0, out, pos, Math.min(32, out.length - pos));
        }
        b[40] = 2;
        pool = sha256(b);
    }

    private static void seed() {
        Runtime rt = Runtime.getRuntime();
        addEntropy(System.currentTimeMillis());
        addEntropy(rt.freeMemory() ^ (rt.totalMemory() << 32));
        for (int i = 0; i < 16; i++) {
            addEntropy(new Object().hashCode() ^ ((long) System.identityHashCode(pool) << 32));
        }
        // Count loop turns until the clock ticks: the counts jitter with
        // interrupts, cache and scheduler state.
        for (int i = 0; i < 48; i++) {
            long t = System.currentTimeMillis();
            long n = 0;
            while (System.currentTimeMillis() == t && n < 2000000) {
                n++;
            }
            addEntropy((n << 16) ^ i ^ ((long) new Object().hashCode() << 40));
        }
        addEntropy(rt.freeMemory());
    }

    // ----------------------------------------------------------------- helpers

    static int be32(byte[] b, int o) {
        return (b[o] << 24) | ((b[o + 1] & 0xff) << 16) | ((b[o + 2] & 0xff) << 8) | (b[o + 3] & 0xff);
    }

    static void put32(byte[] b, int o, int v) {
        b[o] = (byte) (v >>> 24);
        b[o + 1] = (byte) (v >>> 16);
        b[o + 2] = (byte) (v >>> 8);
        b[o + 3] = (byte) v;
    }

    private static int le32(byte[] b, int o) {
        return (b[o] & 0xff) | ((b[o + 1] & 0xff) << 8) | ((b[o + 2] & 0xff) << 16) | (b[o + 3] << 24);
    }

    private static void putLe32(byte[] b, int o, int v) {
        b[o] = (byte) v;
        b[o + 1] = (byte) (v >>> 8);
        b[o + 2] = (byte) (v >>> 16);
        b[o + 3] = (byte) (v >>> 24);
    }

    static byte[] cat(byte[] a, byte[] b) {
        byte[] r = new byte[a.length + b.length];
        System.arraycopy(a, 0, r, 0, a.length);
        System.arraycopy(b, 0, r, a.length, b.length);
        return r;
    }

    static byte[] ascii(String s) {
        byte[] b = new byte[s.length()];
        for (int i = 0; i < b.length; i++) {
            b[i] = (byte) s.charAt(i);
        }
        return b;
    }
}
