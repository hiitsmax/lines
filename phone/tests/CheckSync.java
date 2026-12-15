/* SPDX-License-Identifier: MIT */
import java.nio.file.Files;
import java.nio.file.Paths;

/** Host check of the phone's real sync code (LinesNet + Dot Chat's TLS) → Cloudflare :8443 → lines_relay → export. */
public class CheckSync {
    public static void main(String[] a) throws Exception {
        String url = a[0], token = a[1];
        byte[] b = LinesNet.fetch(url, token);
        if (!java.util.Arrays.equals(b, Files.readAllBytes(Paths.get(a[2])))) throw new AssertionError("bytes differ from the local export");
        LinesNet.saveCache(b);
        if (!java.util.Arrays.equals(b, LinesNet.loadCache())) throw new AssertionError("RMS copy differs");
        LinesData d = LinesData.parse(new String(b, "UTF-8"));
        try {
            LinesNet.fetch(url, "wrong");
            throw new AssertionError("bad token accepted");
        } catch (java.io.IOException e) {
            if (!e.getMessage().equals("HTTP 401")) throw new AssertionError("bad token: " + e);
        }
        System.out.println("CheckSync PASS: " + b.length + " bytes, source=" + d.source + ", " + d.np + " paths, "
                + d.ne + " events, PC kinds " + d.pcKinds[3] + d.pcKinds[2] + d.pcKinds[1] + ", " + d.slotAt.length
                + " PC slots, handshake " + Tls.lastHandshakeMs + " ms, RMS copy ok, bad token 401");
    }
}
