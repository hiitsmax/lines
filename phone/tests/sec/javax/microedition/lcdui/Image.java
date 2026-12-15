package javax.microedition.lcdui;

/** Compile-only stand-in: the memory view exists only on the phone. */
public class Image {
    public static Image createRGBImage(int[] rgb, int w, int h, boolean alpha) {
        throw new UnsupportedOperationException();
    }

    public void getRGB(int[] rgb, int off, int scan, int x, int y, int w, int h) {
        throw new UnsupportedOperationException();
    }
}
