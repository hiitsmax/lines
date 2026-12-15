/** Host stand-in: no RMS copy, no network (the preview reads -Ddata as the card file). */
final class LinesNet {
    static byte[] loadCache() { return null; }
    static void saveCache(byte[] b) { }
    static byte[] fetch(String url, String token) throws java.io.IOException { throw new java.io.IOException("host preview"); }
}
