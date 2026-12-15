package javax.microedition.midlet;
public abstract class MIDlet {
    protected abstract void startApp();
    protected abstract void pauseApp();
    protected abstract void destroyApp(boolean u);
    public final void notifyDestroyed() { System.out.println("[notifyDestroyed]"); }
    public final String getAppProperty(String k) { return System.getProperty("app." + k); }
}
