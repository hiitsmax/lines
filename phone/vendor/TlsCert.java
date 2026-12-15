/* SPDX-License-Identifier: MIT */
import java.io.IOException;
import java.util.Hashtable;
import java.util.Vector;

/**
 * X.509 certificate parsing and chain validation for Tls. See bridge/tls.md
 * for the exact list of what is and is not checked.
 */
final class TlsCert {
    private static final byte[] OID_RSA = h("2a864886f70d010101");
    private static final byte[] OID_EC = h("2a8648ce3d0201");
    private static final byte[] OID_P256 = h("2a8648ce3d030107");
    private static final byte[] OID_P384 = h("2b81040022");
    private static final byte[] OID_RSA_SHA256 = h("2a864886f70d01010b");
    private static final byte[] OID_RSA_SHA384 = h("2a864886f70d01010c");
    private static final byte[] OID_ECDSA_SHA256 = h("2a8648ce3d040302");
    private static final byte[] OID_ECDSA_SHA384 = h("2a8648ce3d040303");
    private static final byte[] OID_SAN = h("551d11");
    private static final byte[] OID_BC = h("551d13");
    private static final byte[] OID_KU = h("551d0f");
    private static final byte[] OID_EKU = h("551d25");
    private static final byte[] OID_SERVER_AUTH = h("2b06010505070301");
    private static final byte[] OID_ANY_EKU = h("551d2500");

    /** Trust anchors (from the macOS system root store, 2026-12-09). */
    private static final String[] ROOTS = {
        // ISRG Root X1 SHA-256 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"
        + "m+kXQ99b21/+jh5Xos1AnX5iItreGCc=",
        // ISRG Root X2 SHA-256 69729B8E15A86EFC177A57AFB7171DFC64ADD28C2FCA8CF1507E34453CCB1470
        "MIICGzCCAaGgAwIBAgIQQdKd0XLq7qeAwSxs6S+HUjAKBggqhkjOPQQDAzBPMQswCQYDVQQGEwJVUzEpMCcGA1UEChMgSW50"
        + "ZXJuZXQgU2VjdXJpdHkgUmVzZWFyY2ggR3JvdXAxFTATBgNVBAMTDElTUkcgUm9vdCBYMjAeFw0yMDA5MDQwMDAwMDBaFw00"
        + "MDA5MTcxNjAwMDBaME8xCzAJBgNVBAYTAlVTMSkwJwYDVQQKEyBJbnRlcm5ldCBTZWN1cml0eSBSZXNlYXJjaCBHcm91cDEV"
        + "MBMGA1UEAxMMSVNSRyBSb290IFgyMHYwEAYHKoZIzj0CAQYFK4EEACIDYgAEzZvVn4CDCuwJSvMWSj5cz3es3mcFDR0HttwW"
        + "+1qLFNvicWDEukWVEYmO6gbf9yoWHKS5xcUy4APgHoIYOIvXRdgKam7mAHf7AlF9ItgKbppbd9/w+kHsOdx1ymgHDB/qo0Iw"
        + "QDAOBgNVHQ8BAf8EBAMCAQYwDwYDVR0TAQH/BAUwAwEB/zAdBgNVHQ4EFgQUfEKWrt5LSDv6kviejM9ti6lyN5UwCgYIKoZI"
        + "zj0EAwMDaAAwZQIwe3lORlCEwkSHRhtFcP9Ymd70/aTSVaYgLXTWNLxBo1BfASdWtL4ndQavEi51mI38AjEAi/V3bNTIZarg"
        + "CyzuFJ0nN6T5U6VR5CmD1/iQMVtCnwr1/q4AaOeMSQ+2b1tbFfLn",
        // GTS Root R1 SHA-256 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"
        + "gm3c",
        // GTS Root R4 SHA-256 349DFA4058C5E263123B398AE795573C4E1313C83FE68F93556CD5E8031B3C7D
        "MIICCTCCAY6gAwIBAgINAgPlwGjvYxqccpBQUjAKBggqhkjOPQQDAzBHMQswCQYDVQQGEwJVUzEiMCAGA1UEChMZR29vZ2xl"
        + "IFRydXN0IFNlcnZpY2VzIExMQzEUMBIGA1UEAxMLR1RTIFJvb3QgUjQwHhcNMTYwNjIyMDAwMDAwWhcNMzYwNjIyMDAwMDAw"
        + "WjBHMQswCQYDVQQGEwJVUzEiMCAGA1UEChMZR29vZ2xlIFRydXN0IFNlcnZpY2VzIExMQzEUMBIGA1UEAxMLR1RTIFJvb3Qg"
        + "UjQwdjAQBgcqhkjOPQIBBgUrgQQAIgNiAATzdHOnaItgrkO4NcWBMHtLSZ37wWHO5t5GvWvVYRg1rkDdc/eJkTBa6zzuhXyi"
        + "QHY7qca4R9gq55KRanPpsXI5nymfopjTX15YhmUPoYRlBtHci8nHc8iMai/lxKvRHYqjQjBAMA4GA1UdDwEB/wQEAwIBhjAP"
        + "BgNVHRMBAf8EBTADAQH/MB0GA1UdDgQWBBSATNbrdP9JNqPV2Py1PsVq8JQdjDAKBggqhkjOPQQDAwNpADBmAjEA6ED/g94D"
        + "9J+uHXqnLrmvT/aDHQ4thQEd0dlq7A/Cr8deVl5c1RxYIigL9zC2L7F8AjEA8GE8p/SgguMh1YQdc4acLa/KNJvxn7kjNuK8"
        + "YAOdgLOaVsjh4rsUecrNIdSUtUlD",
        // SSL com TLS RSA Root CA 2022 SHA-256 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",
        // SSL com TLS ECC Root CA 2022 SHA-256 C32FFD9F46F936D16C3673990959434B9AD60AAFBB9E7CF33654F144CC1BA143
        "MIICOjCCAcCgAwIBAgIQFAP1q/s3ixdAW+JDsqXRxDAKBggqhkjOPQQDAzBOMQswCQYDVQQGEwJVUzEYMBYGA1UECgwPU1NM"
        + "IENvcnBvcmF0aW9uMSUwIwYDVQQDDBxTU0wuY29tIFRMUyBFQ0MgUm9vdCBDQSAyMDIyMB4XDTIyMDgyNTE2MzM0OFoXDTQ2"
        + "MDgxOTE2MzM0N1owTjELMAkGA1UEBhMCVVMxGDAWBgNVBAoMD1NTTCBDb3Jwb3JhdGlvbjElMCMGA1UEAwwcU1NMLmNvbSBU"
        + "TFMgRUNDIFJvb3QgQ0EgMjAyMjB2MBAGByqGSM49AgEGBSuBBAAiA2IABEUpNXP6wrgjzhR9qLFNoFs27iosU8NgCTWyJGYm"
        + "acCzldZdkkAZDsalE3D07xJRKF3nzL35PIXBz5SQySvOkkJYWWf9lCcQZIxPBLFNSeR7T5v15wj4A4j3p8OSSxlUgaNjMGEw"
        + "DwYDVR0TAQH/BAUwAwEB/zAfBgNVHSMEGDAWgBSJjy+j6CugFFR781a4Jl9nOAuc0DAdBgNVHQ4EFgQUiY8vo+groBRUe/NW"
        + "uCZfZzgLnNAwDgYDVR0PAQH/BAQDAgGGMAoGCCqGSM49BAMDA2gAMGUCMFXjIlbp15IkWE8elDIPDAI2wv2sdDJO4fscgIij"
        + "zPvX6yv/N33w7deedWo1dlJF4AIxAMeNb0Igj762TVntd00pxCAgRWSGOlDGxK0tk/UYfXLtqc/ErFc2KAhl3zx5Zn6g6g==",
        // SSL com Root Certification Authority RSA SHA-256 85666A562EE0BE5CE925C1D8890A6F76A87EC16D4D7D5F29EA7419CF20123B69
        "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",
        // SSL com Root Certification Authority ECC SHA-256 3417BB06CC6007DA1B961C920B8AB4CE3FAD820E4AA30B9ACBC4A74EBDCEBC65
        "MIICjTCCAhSgAwIBAgIIdebfy8FoW6gwCgYIKoZIzj0EAwIwfDELMAkGA1UEBhMCVVMxDjAMBgNVBAgMBVRleGFzMRAwDgYD"
        + "VQQHDAdIb3VzdG9uMRgwFgYDVQQKDA9TU0wgQ29ycG9yYXRpb24xMTAvBgNVBAMMKFNTTC5jb20gUm9vdCBDZXJ0aWZpY2F0"
        + "aW9uIEF1dGhvcml0eSBFQ0MwHhcNMTYwMjEyMTgxNDAzWhcNNDEwMjEyMTgxNDAzWjB8MQswCQYDVQQGEwJVUzEOMAwGA1UE"
        + "CAwFVGV4YXMxEDAOBgNVBAcMB0hvdXN0b24xGDAWBgNVBAoMD1NTTCBDb3Jwb3JhdGlvbjExMC8GA1UEAwwoU1NMLmNvbSBS"
        + "b290IENlcnRpZmljYXRpb24gQXV0aG9yaXR5IEVDQzB2MBAGByqGSM49AgEGBSuBBAAiA2IABEVuqVDEpiM2nl8ojRfLliJk"
        + "P9x6jh3MCLOicSS6jkm5BBtHllirLZXI7Z4INcgn64mMU1jrYor+8FsPazFSY0E7ic3s7LaNGdM0B9y7xgZ/wkWV7Mt/qCPg"
        + "CemB+vNH06NjMGEwHQYDVR0OBBYEFILRhXMw5zUE044CkvvlpNHEIejNMA8GA1UdEwEB/wQFMAMBAf8wHwYDVR0jBBgwFoAU"
        + "gtGFczDnNQTTjgKS++Wk0cQh6M0wDgYDVR0PAQH/BAQDAgGGMAoGCCqGSM49BAMCA2cAMGQCMG/n61kRpGDPYbCWe+0F+S8T"
        + "kdzt5fxQaxFGRrMcIQBiu77D5+jNB5n5DQtdcj7EqgIwH7y6C+IwJPt8bYBVCpk+gA0z5Wajs6O7pdWLjwkspl1+4vAHCGht"
        + "0nxpbl/f5Wpl"
    };

    private static byte[][] roots;
    private static final Hashtable VERIFIED = new Hashtable();

    byte[] der;
    private int tbsOff, tbsEnd;
    private byte[] sigAlg, sig, issuer, subject, spki;
    long notBefore, notAfter;
    /** 1 = RSA, 256 / 384 = EC curve size. */
    int keyType;
    private byte[] rsaN, rsaE, ecPoint;
    private boolean ca;
    private int keyUsage = -1;
    private boolean ekuServer = true;
    private final Vector dns = new Vector();

    private TlsCert() {
    }

    /** The pinned roots as DER. */
    static synchronized byte[][] roots() {
        if (roots == null) {
            byte[][] r = new byte[ROOTS.length][];
            for (int i = 0; i < r.length; i++) {
                r[i] = b64(ROOTS[i]);
            }
            roots = r;
        }
        return roots;
    }

    /**
     * Validates the server chain (DER certificates, leaf first) for host at
     * time now (ms since 1970) against anchors (DER; null = the pinned roots).
     * Returns the parsed leaf. Throws IOException with the reason on failure.
     */
    static TlsCert verify(Vector chain, String host, long now, byte[][] anchors) throws IOException {
        if (chain.size() == 0) {
            throw new IOException("TLS: no server certificate");
        }
        if (anchors == null) {
            anchors = roots();
        }
        TlsCert[] an = new TlsCert[anchors.length];
        for (int a = 0; a < an.length; a++) {
            an[a] = parse(anchors[a]);
        }
        TlsCert leaf = parse((byte[]) chain.elementAt(0));
        checkTime(leaf, now);
        if (!leaf.matches(host)) {
            throw new IOException("TLS: certificate is not for " + host);
        }
        if ((leaf.keyUsage >= 0 && (leaf.keyUsage & 0x80) == 0) || !leaf.ekuServer) {
            throw new IOException("TLS: certificate is not for TLS servers");
        }
        TlsCert cur = leaf;
        for (int i = 1; i <= 5; i++) {
            for (int a = 0; a < an.length; a++) {
                if (eq(an[a].subject, cur.issuer) && signedBy(cur, an[a])) {
                    return leaf;
                }
            }
            if (i >= chain.size()) {
                throw new IOException("TLS: certificate not trusted (no pinned root)");
            }
            TlsCert next = parse((byte[]) chain.elementAt(i));
            if (!eq(next.subject, cur.issuer)) {
                throw new IOException("TLS: certificate chain out of order");
            }
            if (!next.ca || (next.keyUsage >= 0 && (next.keyUsage & 0x04) == 0)) {
                throw new IOException("TLS: issuer is not a CA");
            }
            checkTime(next, now);
            if (!signedBy(cur, next)) {
                throw new IOException("TLS: bad certificate signature");
            }
            cur = next;
        }
        throw new IOException("TLS: certificate chain too long");
    }

    private static void checkTime(TlsCert c, long now) throws IOException {
        if (now < c.notBefore || now > c.notAfter) {
            throw new IOException("TLS: certificate expired or not yet valid (check phone clock)");
        }
    }

    /** DNS name match: exact, or one leftmost wildcard label. No CN fallback, no IP names. */
    boolean matches(String host) {
        host = host.toLowerCase();
        for (int i = 0; i < dns.size(); i++) {
            String n = (String) dns.elementAt(i);
            if (n.equals(host)) {
                return true;
            }
            if (n.startsWith("*.") && n.indexOf('.', 2) > 0) {
                String suffix = n.substring(1);
                int dot = host.indexOf('.');
                if (dot > 0 && host.substring(dot).equals(suffix)) {
                    return true;
                }
            }
        }
        return false;
    }

    /** True if child's signature verifies with issuer's key. Results are cached per (child, issuer key). */
    private static boolean signedBy(TlsCert child, TlsCert issuer) {
        String key = hex(TlsCrypto.sha256(TlsCrypto.cat(child.der, issuer.spki)));
        if (VERIFIED.containsKey(key)) {
            return true;
        }
        byte[] hash;
        boolean ecdsa;
        if (eq(child.sigAlg, OID_RSA_SHA256) || eq(child.sigAlg, OID_ECDSA_SHA256)) {
            hash = TlsCrypto.sha256(child.der, child.tbsOff, child.tbsEnd - child.tbsOff);
            ecdsa = eq(child.sigAlg, OID_ECDSA_SHA256);
        } else if (eq(child.sigAlg, OID_RSA_SHA384) || eq(child.sigAlg, OID_ECDSA_SHA384)) {
            hash = TlsCrypto.sha384(child.der, child.tbsOff, child.tbsEnd - child.tbsOff);
            ecdsa = eq(child.sigAlg, OID_ECDSA_SHA384);
        } else {
            return false;
        }
        if (!issuer.checkSignature(ecdsa, hash, child.sig)) {
            return false;
        }
        if (VERIFIED.size() > 32) {
            VERIFIED.clear();
        }
        VERIFIED.put(key, key);
        return true;
    }

    /** Verifies sig over hash with this certificate's key. ECDSA sig is DER, RSA sig is raw. */
    boolean checkSignature(boolean ecdsa, byte[] hash, byte[] s) {
        try {
            if (!ecdsa) {
                return keyType == 1 && TlsPk.rsaVerify(rsaN, rsaE, s, hash);
            }
            if (keyType == 1) {
                return false;
            }
            int[] seq = tlv(s, 0, s.length, 0x30);
            int[] r = tlv(s, seq[1], seq[2], 0x02);
            int[] sv = tlv(s, r[2], seq[2], 0x02);
            if (seq[2] != s.length || sv[2] != seq[2]) {
                return false;
            }
            return TlsPk.ecdsaVerify(keyType, ecPoint, hash, copy(s, r[1], r[2]), copy(s, sv[1], sv[2]));
        } catch (IOException e) {
            return false;
        }
    }

    // ---------------------------------------------------------------- parsing

    static TlsCert parse(byte[] d) throws IOException {
        TlsCert c = new TlsCert();
        c.der = d;
        int[] cert = tlv(d, 0, d.length, 0x30);
        int[] tbs = tlv(d, cert[1], cert[2], 0x30);
        c.tbsOff = cert[1];
        c.tbsEnd = tbs[2];
        int[] alg = tlv(d, tbs[2], cert[2], 0x30);
        c.sigAlg = oid(d, alg);
        int[] bits = tlv(d, alg[2], cert[2], 0x03);
        if (cert[2] != d.length || bits[2] != cert[2] || bits[2] - bits[1] < 2 || d[bits[1]] != 0) {
            throw bad();
        }
        c.sig = copy(d, bits[1] + 1, bits[2]);

        int end = tbs[2];
        int[] t = tlv(d, tbs[1], end, -1);
        if (t[0] == 0xA0) {
            t = tlv(d, t[2], end, 0x02);
        } else if (t[0] != 0x02) {
            throw bad();
        }
        int[] inner = tlv(d, t[2], end, 0x30);
        if (!eq(copy(d, t[2], inner[2]), copy(d, tbs[2], alg[2]))) {
            throw bad();
        }
        int[] iss = tlv(d, inner[2], end, 0x30);
        c.issuer = copy(d, inner[2], iss[2]);
        int[] val = tlv(d, iss[2], end, 0x30);
        int[] nb = tlv(d, val[1], val[2], -1);
        int[] na = tlv(d, nb[2], val[2], -1);
        c.notBefore = time(d, nb);
        c.notAfter = time(d, na);
        int[] sub = tlv(d, val[2], end, 0x30);
        c.subject = copy(d, val[2], sub[2]);
        int[] spki = tlv(d, sub[2], end, 0x30);
        c.spki = copy(d, sub[2], spki[2]);
        c.parseKey(d, spki);

        int p = spki[2];
        while (p < end) {
            t = tlv(d, p, end, -1);
            if (t[0] == 0xA3) {
                c.parseExtensions(d, tlv(d, t[1], t[2], 0x30));
            }
            p = t[2];
        }
        return c;
    }

    private void parseKey(byte[] d, int[] spki) throws IOException {
        int[] alg = tlv(d, spki[1], spki[2], 0x30);
        int[] algOid = tlv(d, alg[1], alg[2], 0x06);
        int[] bits = tlv(d, alg[2], spki[2], 0x03);
        if (d[bits[1]] != 0) {
            throw bad();
        }
        byte[] id = copy(d, algOid[1], algOid[2]);
        if (eq(id, OID_RSA)) {
            int[] seq = tlv(d, bits[1] + 1, bits[2], 0x30);
            int[] n = tlv(d, seq[1], seq[2], 0x02);
            int[] e = tlv(d, n[2], seq[2], 0x02);
            keyType = 1;
            rsaN = copy(d, n[1], n[2]);
            rsaE = copy(d, e[1], e[2]);
        } else if (eq(id, OID_EC)) {
            int[] curve = tlv(d, algOid[2], alg[2], 0x06);
            byte[] cid = copy(d, curve[1], curve[2]);
            keyType = eq(cid, OID_P256) ? 256 : eq(cid, OID_P384) ? 384 : 0;
            ecPoint = copy(d, bits[1] + 1, bits[2]);
        }
    }

    private void parseExtensions(byte[] d, int[] exts) throws IOException {
        int p = exts[1];
        while (p < exts[2]) {
            int[] ext = tlv(d, p, exts[2], 0x30);
            p = ext[2];
            int[] o = tlv(d, ext[1], ext[2], 0x06);
            byte[] id = copy(d, o[1], o[2]);
            int[] v = tlv(d, o[2], ext[2], -1);
            boolean critical = false;
            if (v[0] == 0x01) {
                critical = v[2] > v[1] && d[v[1]] != 0;
                v = tlv(d, v[2], ext[2], 0x04);
            } else if (v[0] != 0x04) {
                throw bad();
            }
            if (eq(id, OID_SAN)) {
                int[] seq = tlv(d, v[1], v[2], 0x30);
                int q = seq[1];
                while (q < seq[2]) {
                    int[] gn = tlv(d, q, seq[2], -1);
                    if (gn[0] == 0x82) {
                        StringBuffer sb = new StringBuffer();
                        for (int i = gn[1]; i < gn[2]; i++) {
                            sb.append(Character.toLowerCase((char) (d[i] & 0xff)));
                        }
                        dns.addElement(sb.toString());
                    }
                    q = gn[2];
                }
            } else if (eq(id, OID_BC)) {
                int[] seq = tlv(d, v[1], v[2], 0x30);
                if (seq[2] > seq[1]) {
                    int[] b = tlv(d, seq[1], seq[2], -1);
                    ca = b[0] == 0x01 && b[2] > b[1] && d[b[1]] != 0;
                }
            } else if (eq(id, OID_KU)) {
                int[] b = tlv(d, v[1], v[2], 0x03);
                keyUsage = b[2] - b[1] > 1 ? d[b[1] + 1] & 0xff : 0;
            } else if (eq(id, OID_EKU)) {
                int[] seq = tlv(d, v[1], v[2], 0x30);
                ekuServer = false;
                int q = seq[1];
                while (q < seq[2]) {
                    int[] e = tlv(d, q, seq[2], 0x06);
                    byte[] eo = copy(d, e[1], e[2]);
                    if (eq(eo, OID_SERVER_AUTH) || eq(eo, OID_ANY_EKU)) {
                        ekuServer = true;
                    }
                    q = e[2];
                }
            } else if (critical) {
                throw new IOException("TLS: unsupported critical certificate extension");
            }
        }
    }

    /** UTCTime / GeneralizedTime (UTC, "Z") to ms since 1970. */
    private static long time(byte[] d, int[] t) throws IOException {
        int p = t[1], len = t[2] - t[1];
        int year;
        if (t[0] == 0x17 && len == 13) {
            year = num(d, p, 2);
            year += year < 50 ? 2000 : 1900;
            p += 2;
        } else if (t[0] == 0x18 && len == 15) {
            year = num(d, p, 4);
            p += 4;
        } else {
            throw bad();
        }
        if (d[t[2] - 1] != 'Z') {
            throw bad();
        }
        int mon = num(d, p, 2), day = num(d, p + 2, 2);
        long secs = num(d, p + 4, 2) * 3600L + num(d, p + 6, 2) * 60L + num(d, p + 8, 2);
        return (days(year, mon, day) * 86400L + secs) * 1000L;
    }

    /** Days from 1970-01-01 to y-m-d (proleptic Gregorian, y >= 1). */
    static long days(int y, int m, int d) {
        if (m <= 2) {
            y--;
        }
        int era = y / 400;
        int yoe = y - era * 400;
        int doy = (153 * (m + (m > 2 ? -3 : 9)) + 2) / 5 + d - 1;
        int doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
        return era * 146097L + doe - 719468;
    }

    private static int num(byte[] d, int p, int n) throws IOException {
        int v = 0;
        for (int i = 0; i < n; i++) {
            int c = d[p + i] - '0';
            if (c < 0 || c > 9) {
                throw bad();
            }
            v = v * 10 + c;
        }
        return v;
    }

    // ------------------------------------------------------------------- DER

    /** One DER TLV at off: {tag, valueStart, valueEnd}. want = expected tag or -1. */
    static int[] tlv(byte[] b, int off, int end, int want) throws IOException {
        if (off + 2 > end) {
            throw bad();
        }
        int tag = b[off] & 0xff;
        int len = b[off + 1] & 0xff;
        int p = off + 2;
        if (len >= 0x80) {
            int n = len & 0x7f;
            if (n == 0 || n > 3) {
                throw bad();
            }
            len = 0;
            for (int i = 0; i < n; i++) {
                if (p >= end) {
                    throw bad();
                }
                len = (len << 8) | (b[p++] & 0xff);
            }
        }
        if (len > end - p || (want >= 0 && tag != want)) {
            throw bad();
        }
        return new int[] {tag, p, p + len};
    }

    private static byte[] oid(byte[] d, int[] algSeq) throws IOException {
        int[] o = tlv(d, algSeq[1], algSeq[2], 0x06);
        return copy(d, o[1], o[2]);
    }

    private static IOException bad() {
        return new IOException("TLS: bad certificate encoding");
    }

    static byte[] copy(byte[] b, int from, int to) {
        byte[] r = new byte[to - from];
        System.arraycopy(b, from, r, 0, r.length);
        return r;
    }

    static boolean eq(byte[] a, byte[] b) {
        if (a == null || b == null || a.length != b.length) {
            return false;
        }
        for (int i = 0; i < a.length; i++) {
            if (a[i] != b[i]) {
                return false;
            }
        }
        return true;
    }

    private static byte[] h(String s) {
        byte[] b = new byte[s.length() / 2];
        for (int i = 0; i < b.length; i++) {
            b[i] = (byte) Integer.parseInt(s.substring(2 * i, 2 * i + 2), 16);
        }
        return b;
    }

    private static String hex(byte[] b) {
        StringBuffer sb = new StringBuffer();
        for (int i = 0; i < b.length; i++) {
            sb.append("0123456789abcdef".charAt((b[i] >> 4) & 15)).append("0123456789abcdef".charAt(b[i] & 15));
        }
        return sb.toString();
    }

    static byte[] b64(String s) {
        byte[] out = new byte[s.length() * 3 / 4];
        int o = 0, acc = 0, bits = 0;
        for (int i = 0; i < s.length(); i++) {
            char ch = s.charAt(i);
            int v;
            if (ch >= 'A' && ch <= 'Z') {
                v = ch - 'A';
            } else if (ch >= 'a' && ch <= 'z') {
                v = ch - 'a' + 26;
            } else if (ch >= '0' && ch <= '9') {
                v = ch - '0' + 52;
            } else if (ch == '+') {
                v = 62;
            } else if (ch == '/') {
                v = 63;
            } else {
                continue;
            }
            acc = (acc << 6) | v;
            bits += 6;
            if (bits >= 8) {
                bits -= 8;
                out[o++] = (byte) (acc >> bits);
            }
        }
        return copy(out, 0, o);
    }
}
