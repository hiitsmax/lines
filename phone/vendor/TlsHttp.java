/* SPDX-License-Identifier: MIT */
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;

/**
 * HTTP/1.1 client on one connection that stays open between requests
 * (keep-alive). The connection is our Tls, or a plain stream pair (host
 * tests). Reads Content-Length, chunked and read-to-close bodies.
 */
final class TlsHttp {
    private static final int MAX_BODY = 256 * 1024;

    /** Result of the last exchange. */
    int code;
    String body;
    /** The same body as raw bytes (images). */
    byte[] data;
    /** False when the server closes the connection after this response. */
    boolean keepAlive = true;
    /** True once a byte of the current response arrived (a failed request may then have run). */
    boolean answered;
    /** Number of finished exchanges on this connection. */
    int used;

    private final Tls tls;
    private final InputStream in;
    private final OutputStream out;
    private final String host;
    private final byte[] buf = new byte[512];
    private int pos, lim;

    private TlsHttp(Tls tls, InputStream in, OutputStream out, String host, int port) {
        this.tls = tls;
        this.in = in;
        this.out = out;
        this.host = port == 443 ? host : host + ":" + port;
    }

    /** TLS handshake on the stream pair. anchors: DER roots, null = the pinned roots. */
    static TlsHttp open(InputStream in, OutputStream out, String host, int port, byte[][] anchors)
            throws IOException {
        Tls tls = new Tls(in, out);
        tls.handshake(host, anchors);
        return new TlsHttp(tls, null, null, host, port);
    }

    /** Plain HTTP on the stream pair (host tests). */
    static TlsHttp plain(InputStream in, OutputStream out, String host, int port) {
        return new TlsHttp(null, in, out, host, port);
    }

    /**
     * One-shot: handshake, one request with Connection: close, read the response.
     * headers: extra header lines, each ending in CRLF (may be empty).
     */
    static TlsHttp request(InputStream in, OutputStream out, String host, int port, String method,
            String path, String headers, byte[] body, byte[][] anchors) throws IOException {
        TlsHttp r = open(in, out, host, port, anchors);
        r.exchange(method, path, "Connection: close\r\n" + headers, body);
        r.close();
        return r;
    }

    /** Sends one request on the open connection and reads the whole response. Returns the status code. */
    int exchange(String method, String path, String headers, byte[] body) throws IOException {
        if (!keepAlive) {
            throw new IOException("HTTP: connection closed");
        }
        answered = false;
        StringBuffer sb = new StringBuffer();
        sb.append(method).append(' ').append(path).append(" HTTP/1.1\r\nHost: ").append(host)
                .append("\r\nUser-Agent: MIDP-2.0\r\n").append(headers);
        if (body != null) {
            sb.append("Content-Length: ").append(body.length).append("\r\n");
        }
        sb.append("\r\n");
        byte[] head = TlsCrypto.ascii(sb.toString());
        if (body != null && head.length + body.length <= 4096) { // one record, one TCP write
            byte[] all = new byte[head.length + body.length];
            System.arraycopy(head, 0, all, 0, head.length);
            System.arraycopy(body, 0, all, head.length, body.length);
            write(all);
        } else {
            write(head);
            if (body != null) {
                write(body);
            }
        }
        readResponse("HEAD".equals(method));
        used++;
        return code;
    }

    /** Sends close_notify (TLS). The caller closes the socket. */
    void close() {
        keepAlive = false;
        if (tls != null) {
            tls.close();
        }
    }

    private void write(byte[] b) throws IOException {
        if (tls != null) {
            tls.write(b, 0, b.length);
        } else {
            out.write(b);
            out.flush();
        }
    }

    private void readResponse(boolean head) throws IOException {
        String status = line();
        if (!status.startsWith("HTTP/1.") || status.length() < 12) {
            throw new IOException("HTTP: bad status line");
        }
        code = Integer.parseInt(status.substring(9, 12));
        boolean alive = status.startsWith("HTTP/1.1");
        int length = -1;
        boolean chunked = false;
        for (String h = line(); h.length() > 0; h = line()) {
            int c = h.indexOf(':');
            if (c < 0) {
                continue;
            }
            String name = h.substring(0, c).trim().toLowerCase();
            String value = h.substring(c + 1).trim().toLowerCase();
            if (name.equals("content-length")) {
                length = Integer.parseInt(value);
            } else if (name.equals("transfer-encoding") && value.indexOf("chunked") >= 0) {
                chunked = true;
            } else if (name.equals("connection")) {
                if (value.indexOf("close") >= 0) {
                    alive = false;
                } else if (value.indexOf("keep-alive") >= 0) {
                    alive = true;
                }
            }
        }
        ByteArrayOutputStream b = new ByteArrayOutputStream();
        if (head || code == 204 || code == 304 || code / 100 == 1) {
            // no body
        } else if (chunked) {
            for (int n = chunk(); n > 0; n = chunk()) {
                copy(b, n);
                line(); // CRLF after the chunk data
            }
            while (line().length() > 0) {
                // trailer fields, then the empty line that ends the message
            }
        } else if (length >= 0) {
            copy(b, length);
        } else {
            copy(b, MAX_BODY + 1); // body ends when the server closes
            alive = false;
        }
        keepAlive = alive;
        data = b.toByteArray();
        body = new String(data, "UTF-8");
    }

    private int chunk() throws IOException {
        String s = line();
        int semi = s.indexOf(';');
        return Integer.parseInt((semi >= 0 ? s.substring(0, semi) : s).trim(), 16);
    }

    /** Copies n bytes, or until end of stream if n > MAX_BODY. */
    private void copy(ByteArrayOutputStream b, int n) throws IOException {
        boolean toEof = n > MAX_BODY;
        while (n > 0) {
            if (pos == lim && !fill()) {
                if (toEof) {
                    return;
                }
                throw new IOException("HTTP: response truncated");
            }
            int k = Math.min(n, lim - pos);
            b.write(buf, pos, k);
            pos += k;
            n -= k;
            if (b.size() > MAX_BODY) {
                throw new IOException("HTTP: response too large");
            }
        }
    }

    private String line() throws IOException {
        StringBuffer sb = new StringBuffer();
        while (true) {
            if (pos == lim && !fill()) {
                throw new IOException("HTTP: connection closed in headers");
            }
            char c = (char) (buf[pos++] & 0xff);
            if (c == '\n') {
                break;
            }
            if (c != '\r') {
                sb.append(c);
            }
            if (sb.length() > 8192) {
                throw new IOException("HTTP: header line too long");
            }
        }
        return sb.toString();
    }

    private boolean fill() throws IOException {
        int n = tls != null ? tls.read(buf, 0, buf.length) : in.read(buf, 0, buf.length);
        if (n < 0) {
            keepAlive = false;
            return false;
        }
        answered = true;
        pos = 0;
        lim = n;
        return true;
    }
}
