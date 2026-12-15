/* SPDX-License-Identifier: MIT */
import java.io.InputStream;
import java.io.IOException;
import java.io.OutputStream;
import javax.microedition.io.Connector;
import javax.microedition.io.SocketConnection;
import javax.microedition.rms.RecordStore;

/**
 * Sync with the Lines relay on the PC (bridge/lines_relay.mjs) over Dot Chat's own TLS 1.2 (the 301's is too old,
 * and it blocks port 443: the URL carries :8443). The last good reply is kept in RMS (no permission prompt).
 */
final class LinesNet {
    private static final String STORE = "lines";

    private LinesNet() {
    }

    /** GET <url>/lines with the phone token; the export text as bytes. url: https://host[:port]. */
    static byte[] fetch(String url, String token) throws IOException {
        if (!url.startsWith("https://")) {
            throw new IOException("Lines-Url must be https://host[:port]");
        }
        String hostPort = url.substring(8);
        int slash = hostPort.indexOf('/');
        if (slash >= 0) {
            hostPort = hostPort.substring(0, slash);
        }
        int colon = hostPort.indexOf(':');
        String host = colon < 0 ? hostPort : hostPort.substring(0, colon);
        int port = colon < 0 ? 443 : Integer.parseInt(hostPort.substring(colon + 1));
        long t0 = System.currentTimeMillis();
        SocketConnection sock = null;
        InputStream in = null;
        OutputStream out = null;
        try {
            sock = (SocketConnection) Connector.open("socket://" + host + ":" + port, Connector.READ_WRITE, true);
            in = sock.openInputStream();
            out = sock.openOutputStream();
            TlsHttp r = TlsHttp.request(in, out, host, port, "GET", "/lines",
                    "Authorization: Bearer " + token + "\r\n", null, null);
            LinesLog.log("sync status=" + r.code + " bytes=" + (r.data == null ? 0 : r.data.length) + " ms="
                    + (System.currentTimeMillis() - t0) + " handshake_ms=" + Tls.lastHandshakeMs + " host=" + host + ":" + port);
            if (r.code != 200 || r.data == null) {
                throw new IOException("HTTP " + r.code);
            }
            return r.data;
        } catch (RuntimeException e) { // SecurityException (prompt denied, blocked port) and bad TLS data
            throw new IOException(e.toString());
        } finally {
            try {
                if (in != null) {
                    in.close();
                }
                if (out != null) {
                    out.close();
                }
                if (sock != null) {
                    sock.close();
                }
            } catch (IOException e) {
                // ignore
            }
        }
    }

    static byte[] loadCache() {
        try {
            RecordStore rs = RecordStore.openRecordStore(STORE, false);
            try {
                return rs.getNumRecords() > 0 ? rs.getRecord(1) : null;
            } finally {
                rs.closeRecordStore();
            }
        } catch (Exception e) {
            return null; // no copy yet
        }
    }

    static void saveCache(byte[] b) {
        try {
            RecordStore rs = RecordStore.openRecordStore(STORE, true);
            try {
                if (rs.getNumRecords() == 0) {
                    rs.addRecord(b, 0, b.length);
                } else {
                    rs.setRecord(1, b, 0, b.length);
                }
            } finally {
                rs.closeRecordStore();
            }
        } catch (Exception e) {
            LinesLog.log("cache save error " + e);
        }
    }
}
