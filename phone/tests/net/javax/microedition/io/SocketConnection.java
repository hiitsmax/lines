package javax.microedition.io;
/** Host stand-in over java.net.Socket. */
public class SocketConnection {
    final java.net.Socket s;
    SocketConnection(java.net.Socket s) { this.s = s; }
    public java.io.InputStream openInputStream() throws java.io.IOException { return s.getInputStream(); }
    public java.io.OutputStream openOutputStream() throws java.io.IOException { return s.getOutputStream(); }
    public void close() throws java.io.IOException { s.close(); }
}
