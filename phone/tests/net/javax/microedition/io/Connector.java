package javax.microedition.io;
/** Host stand-in: socket://host:port only. */
public class Connector {
    public static final int READ = 1, READ_WRITE = 3;
    public static Object open(String url, int mode, boolean timeouts) throws java.io.IOException {
        String hp = url.substring("socket://".length());
        java.net.Socket s = new java.net.Socket(hp.substring(0, hp.lastIndexOf(':')), Integer.parseInt(hp.substring(hp.lastIndexOf(':') + 1)));
        s.setSoTimeout(20000);
        return new SocketConnection(s);
    }
}
