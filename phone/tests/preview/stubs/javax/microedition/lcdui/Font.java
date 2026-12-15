package javax.microedition.lcdui;
/** Host stand-in: Java2D fonts at the 301's (guessed) pixel sizes. */
public class Font {
    public static final int FACE_PROPORTIONAL = 64, STYLE_PLAIN = 0, STYLE_BOLD = 1, SIZE_SMALL = 8, SIZE_MEDIUM = 0, SIZE_LARGE = 16;
    static final java.awt.image.BufferedImage IMG = new java.awt.image.BufferedImage(1, 1, 1);
    final java.awt.Font awt;
    final java.awt.FontMetrics fm;
    Font(java.awt.Font f) { awt = f; fm = IMG.getGraphics().getFontMetrics(f); }
    public static Font getFont(int face, int style, int size) {
        int px = size == SIZE_SMALL ? Integer.getInteger("small", 13) : size == SIZE_LARGE ? Integer.getInteger("large", 22) : Integer.getInteger("medium", 16);
        return new Font(new java.awt.Font("Helvetica", style == STYLE_BOLD ? java.awt.Font.BOLD : java.awt.Font.PLAIN, px));
    }
    public int getHeight() { return fm.getHeight(); }
    public int getBaselinePosition() { return fm.getAscent(); }
    public int stringWidth(String s) { return fm.stringWidth(s); }
}
