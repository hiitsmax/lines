/** Host stand-in for the card: data from -Ddata, log to stdout. */
final class LinesLog {
    static volatile boolean noPrompt;
    static void life(String line) { log(line); }
    static final String DATA = "s40test/lines.txt";
    static byte[] readData() throws java.io.IOException { return java.nio.file.Files.readAllBytes(java.nio.file.Paths.get(System.getProperty("data"))); }
    static void log(String s) { System.out.println(s); }
    static void close() { }
}
