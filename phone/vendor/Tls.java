/* SPDX-License-Identifier: MIT */
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.Vector;

/**
 * Minimal TLS 1.2 client over any stream pair (CLDC 1.1, no platform TLS).
 * Offers only ECDHE-ECDSA/RSA-CHACHA20-POLY1305 with X25519, sends SNI and
 * extended_master_secret, validates the server chain with TlsCert.
 * No resumption, no renegotiation, no client certificates. See bridge/tls.md.
 */
final class Tls {
    private static final int HANDSHAKE = 22, CCS = 20, ALERT = 21, APP = 23;
    private static final int SUITE_ECDSA = 0xCCA9, SUITE_RSA = 0xCCA8;

    /** Duration of the last handshake in ms (for the SD log). */
    static long lastHandshakeMs;

    private final InputStream in;
    private final OutputStream out;
    private final ByteArrayOutputStream transcript = new ByteArrayOutputStream();
    private byte[] hs = new byte[0];
    private int hsPos;
    private byte[] wKey, rKey, wIv, rIv;
    private long wSeq, rSeq;
    private byte[] app = new byte[0];
    private int appPos;
    private boolean closed;

    Tls(InputStream in, OutputStream out) {
        this.in = in;
        this.out = out;
    }

    /** Runs the full handshake. anchors: DER roots, null = the pinned roots. */
    void handshake(String host, byte[][] anchors) throws IOException {
        long t0 = System.currentTimeMillis();
        byte[] cr = new byte[32];
        TlsCrypto.random(cr);
        sendHandshake(1, clientHello(host, cr), 0x0301);

        // ServerHello
        byte[] m = readHandshake(2);
        if (m.length < 38 || m[0] != 3 || m[1] != 3) {
            throw new IOException("TLS: server does not speak TLS 1.2");
        }
        byte[] sr = TlsCert.copy(m, 2, 34);
        int p = 35 + (m[34] & 0xff);
        if (p + 3 > m.length) {
            throw new IOException("TLS: bad ServerHello");
        }
        int suite = u16(m, p);
        if ((suite != SUITE_ECDSA && suite != SUITE_RSA) || m[p + 2] != 0) {
            throw new IOException("TLS: server chose unsupported suite " + Integer.toHexString(suite));
        }
        boolean ems = false;
        p += 3;
        if (p + 2 <= m.length) {
            int end = p + 2 + u16(m, p);
            for (p += 2; p + 4 <= end && end <= m.length; p += 4 + u16(m, p + 2)) {
                if (u16(m, p) == 0x0017) {
                    ems = true;
                }
            }
        }

        // Certificate
        m = readHandshake(11);
        Vector chain = new Vector();
        int end = 3 + u24(m, 0);
        for (p = 3; p + 3 <= end && end <= m.length; p += 3 + u24(m, p)) {
            int n = u24(m, p);
            if (p + 3 + n > end) {
                throw new IOException("TLS: bad Certificate");
            }
            chain.addElement(TlsCert.copy(m, p + 3, p + 3 + n));
        }
        TlsCert leaf = TlsCert.verify(chain, host, System.currentTimeMillis(), anchors);
        if ((suite == SUITE_ECDSA) != (leaf.keyType != 1)) {
            throw new IOException("TLS: certificate key does not match the suite");
        }

        // ServerKeyExchange: named curve x25519, then the signature
        m = readHandshake(12);
        if (m.length < 40 || m[0] != 3 || u16(m, 1) != 0x001d || m[3] != 32) {
            throw new IOException("TLS: server did not choose X25519");
        }
        byte[] serverPub = TlsCert.copy(m, 4, 36);
        int hashId = m[36] & 0xff, sigId = m[37] & 0xff;
        int sigLen = u16(m, 38);
        if (40 + sigLen != m.length || (hashId != 4 && hashId != 5)
                || sigId != (suite == SUITE_ECDSA ? 3 : 1)) {
            throw new IOException("TLS: bad ServerKeyExchange");
        }
        byte[] signed = TlsCrypto.cat(TlsCrypto.cat(cr, sr), TlsCert.copy(m, 0, 36));
        byte[] hash = hashId == 4 ? TlsCrypto.sha256(signed) : TlsCrypto.sha384(signed);
        if (!leaf.checkSignature(sigId == 3, hash, TlsCert.copy(m, 40, m.length))) {
            throw new IOException("TLS: bad ServerKeyExchange signature");
        }
        m = readHandshake(-1);
        if (m != null) {
            throw new IOException("TLS: unexpected handshake message (client certificates are unsupported)");
        }

        // ClientKeyExchange, keys
        byte[] priv = new byte[32];
        TlsCrypto.random(priv);
        byte[] nine = new byte[32];
        nine[0] = 9;
        byte[] pub = new byte[32];
        TlsX25519.scalarMult(priv, nine, pub);
        byte[] pms = new byte[32];
        if (!TlsX25519.scalarMult(priv, serverPub, pms)) {
            throw new IOException("TLS: bad server key share");
        }
        byte[] cke = new byte[33];
        cke[0] = 32;
        System.arraycopy(pub, 0, cke, 1, 32);
        sendHandshake(16, cke, 0x0303);
        byte[] ms = ems
                ? TlsCrypto.prf(pms, "extended master secret", TlsCrypto.sha256(transcript.toByteArray()), 48)
                : TlsCrypto.prf(pms, "master secret", TlsCrypto.cat(cr, sr), 48);
        byte[] kb = TlsCrypto.prf(ms, "key expansion", TlsCrypto.cat(sr, cr), 88);
        wKey = TlsCert.copy(kb, 0, 32);
        rKey = TlsCert.copy(kb, 32, 64);
        wIv = TlsCert.copy(kb, 64, 76);
        rIv = TlsCert.copy(kb, 76, 88);

        // ChangeCipherSpec + Finished, both directions
        writeRecord(CCS, new byte[] {1}, 0, 1, 0x0303);
        wSeq = 0;
        byte[] fin = TlsCrypto.prf(ms, "client finished", TlsCrypto.sha256(transcript.toByteArray()), 12);
        sendHandshake(20, fin, 0x0303);
        byte[] want = TlsCrypto.prf(ms, "server finished", TlsCrypto.sha256(transcript.toByteArray()), 12);
        byte[] rec = readRecord();
        if (recType != CCS || rec.length != 1 || rec[0] != 1 || hsPos < hs.length) {
            throw new IOException("TLS: expected ChangeCipherSpec");
        }
        rSeq = 0;
        readKeys = true;
        m = readHandshake(20);
        int d = m.length ^ 12;
        for (int i = 0; i < 12 && i < m.length; i++) {
            d |= m[i] ^ want[i];
        }
        if (d != 0) {
            throw new IOException("TLS: bad server Finished");
        }
        lastHandshakeMs = System.currentTimeMillis() - t0;
        TlsCrypto.addEntropy(lastHandshakeMs);
    }

    private static byte[] clientHello(String host, byte[] cr) {
        byte[] name = TlsCrypto.ascii(host);
        ByteArrayOutputStream b = new ByteArrayOutputStream();
        b.write(3);
        b.write(3);
        b.write(cr, 0, 32);
        b.write(0); // no session id
        put16(b, 6);
        put16(b, SUITE_ECDSA);
        put16(b, SUITE_RSA);
        put16(b, 0x00FF); // renegotiation SCSV
        b.write(1);
        b.write(0); // null compression
        ByteArrayOutputStream x = new ByteArrayOutputStream();
        put16(x, 0x0000); // server_name
        put16(x, name.length + 5);
        put16(x, name.length + 3);
        x.write(0);
        put16(x, name.length);
        x.write(name, 0, name.length);
        // supported_groups: x25519 for ECDHE; P-256 / P-384 only so that the
        // server knows we verify ECDSA certificates on those curves.
        x.write(new byte[] {0, 10, 0, 8, 0, 6, 0, 0x1d, 0, 0x17, 0, 0x18}, 0, 12);
        x.write(new byte[] {0, 11, 0, 2, 1, 0}, 0, 6); // ec_point_formats: uncompressed
        // signature_algorithms: ecdsa_secp256r1_sha256, ecdsa_secp384r1_sha384, rsa_pkcs1_sha256, rsa_pkcs1_sha384
        x.write(new byte[] {0, 13, 0, 10, 0, 8, 4, 3, 5, 3, 4, 1, 5, 1}, 0, 14);
        x.write(new byte[] {0, 0x17, 0, 0}, 0, 4); // extended_master_secret
        put16(b, x.size());
        byte[] ext = x.toByteArray();
        b.write(ext, 0, ext.length);
        return b.toByteArray();
    }

    // ------------------------------------------------------------ application

    void write(byte[] b, int off, int len) throws IOException {
        while (len > 0) {
            int n = Math.min(len, 16384);
            writeRecord(APP, b, off, n, 0x0303);
            off += n;
            len -= n;
        }
        out.flush();
    }

    /** Reads application data. Returns -1 at close_notify or end of stream. */
    int read(byte[] b, int off, int len) throws IOException {
        while (appPos >= app.length) {
            if (closed) {
                return -1;
            }
            byte[] rec = readRecord();
            if (rec == null) {
                closed = true;
            } else if (recType == APP) {
                app = rec;
                appPos = 0;
            }
            // Post-handshake records (tickets, HelloRequest) are ignored: no renegotiation.
        }
        int n = Math.min(len, app.length - appPos);
        System.arraycopy(app, appPos, b, off, n);
        appPos += n;
        return n;
    }

    /** Sends close_notify (best effort). The caller closes the socket. */
    void close() {
        try {
            writeRecord(ALERT, new byte[] {1, 0}, 0, 2, 0x0303);
            out.flush();
        } catch (IOException e) {
            // ignore
        }
    }

    // ----------------------------------------------------------------- records

    private int recType;
    private boolean readKeys;

    /** Next record payload (decrypted), or null at end of stream / close_notify. Fatal alerts throw. */
    private byte[] readRecord() throws IOException {
        byte[] h = new byte[5];
        if (!readFully(h, true)) {
            return null;
        }
        int len = u16(h, 3);
        if (h[1] != 3 || len > 16384 + 256) {
            throw new IOException("TLS: bad record header");
        }
        byte[] body = new byte[len];
        readFully(body, false);
        recType = h[0] & 0xff;
        if (readKeys) {
            byte[] aad = new byte[13];
            seq(aad, rSeq);
            aad[8] = h[0];
            aad[9] = 3;
            aad[10] = 3;
            aad[11] = (byte) ((len - 16) >> 8);
            aad[12] = (byte) (len - 16);
            body = TlsCrypto.open(rKey, nonce(rIv, rSeq), aad, body, 0, len);
            rSeq++;
        }
        if (recType == ALERT) {
            if (body.length >= 2 && body[1] == 0) {
                closed = true;
                return null;
            }
            throw new IOException("TLS: alert " + (body.length >= 2 ? body[1] & 0xff : -1) + " from server");
        }
        return body;
    }

    private void writeRecord(int type, byte[] b, int off, int len, int version) throws IOException {
        byte[] body;
        if (wKey != null && type != CCS) {
            byte[] aad = new byte[13];
            seq(aad, wSeq);
            aad[8] = (byte) type;
            aad[9] = 3;
            aad[10] = 3;
            aad[11] = (byte) (len >> 8);
            aad[12] = (byte) len;
            body = TlsCrypto.seal(wKey, nonce(wIv, wSeq), aad, b, off, len);
            wSeq++;
        } else {
            body = TlsCert.copy(b, off, off + len);
        }
        byte[] r = new byte[5 + body.length];
        r[0] = (byte) type;
        r[1] = (byte) (version >> 8);
        r[2] = (byte) version;
        r[3] = (byte) (body.length >> 8);
        r[4] = (byte) body.length;
        System.arraycopy(body, 0, r, 5, body.length);
        out.write(r);
    }

    private void sendHandshake(int type, byte[] body, int version) throws IOException {
        byte[] m = new byte[4 + body.length];
        m[0] = (byte) type;
        m[1] = (byte) (body.length >> 16);
        m[2] = (byte) (body.length >> 8);
        m[3] = (byte) body.length;
        System.arraycopy(body, 0, m, 4, body.length);
        transcript.write(m, 0, m.length);
        writeRecord(HANDSHAKE, m, 0, m.length, version);
        out.flush();
    }

    /**
     * Next handshake message body. type -1 means "ServerHelloDone (14) or
     * anything else": returns null for ServerHelloDone, the body otherwise.
     */
    private byte[] readHandshake(int type) throws IOException {
        while (hs.length - hsPos < 4 || hs.length - hsPos < 4 + u24(hs, hsPos + 1)) {
            byte[] rec = readRecord();
            if (rec == null) {
                throw new IOException("TLS: connection closed during handshake");
            }
            if (recType != HANDSHAKE) {
                throw new IOException("TLS: unexpected record " + recType);
            }
            byte[] n = new byte[hs.length - hsPos + rec.length];
            System.arraycopy(hs, hsPos, n, 0, hs.length - hsPos);
            System.arraycopy(rec, 0, n, hs.length - hsPos, rec.length);
            hs = n;
            hsPos = 0;
            if (hs.length > 65536) {
                throw new IOException("TLS: handshake message too large");
            }
        }
        int t = hs[hsPos] & 0xff;
        int len = u24(hs, hsPos + 1);
        transcript.write(hs, hsPos, 4 + len);
        byte[] body = TlsCert.copy(hs, hsPos + 4, hsPos + 4 + len);
        hsPos += 4 + len;
        if (type == -1) {
            return t == 14 ? null : body;
        }
        if (t != type) {
            throw new IOException("TLS: expected handshake " + type + ", got " + t);
        }
        return body;
    }

    private boolean readFully(byte[] b, boolean eofOk) throws IOException {
        int off = 0;
        while (off < b.length) {
            int n = in.read(b, off, b.length - off);
            if (n < 0) {
                if (eofOk && off == 0) {
                    return false;
                }
                throw new IOException("TLS: connection closed");
            }
            off += n;
        }
        return true;
    }

    private static byte[] nonce(byte[] iv, long seq) {
        byte[] n = TlsCert.copy(iv, 0, 12);
        for (int i = 0; i < 8; i++) {
            n[11 - i] ^= (byte) (seq >>> (8 * i));
        }
        return n;
    }

    private static void seq(byte[] b, long s) {
        for (int i = 0; i < 8; i++) {
            b[7 - i] = (byte) (s >>> (8 * i));
        }
    }

    private static void put16(ByteArrayOutputStream b, int v) {
        b.write(v >> 8);
        b.write(v);
    }

    private static int u16(byte[] b, int p) {
        return ((b[p] & 0xff) << 8) | (b[p + 1] & 0xff);
    }

    private static int u24(byte[] b, int p) {
        return ((b[p] & 0xff) << 16) | ((b[p + 1] & 0xff) << 8) | (b[p + 2] & 0xff);
    }
}
