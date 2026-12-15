package javax.microedition.lcdui;
public class Graphics {
    public static final int TOP = 16, LEFT = 4, RIGHT = 8, BASELINE = 64, HCENTER = 1;
    final java.awt.Graphics2D g;
    Font f;
    public Graphics(java.awt.Graphics2D g) { this.g = g; g.setRenderingHint(java.awt.RenderingHints.KEY_TEXT_ANTIALIASING, java.awt.RenderingHints.VALUE_TEXT_ANTIALIAS_ON); }
    public void setColor(int c) { g.setColor(new java.awt.Color(c)); }
    public void setFont(Font f) { this.f = f; g.setFont(f.awt); }
    public void fillRect(int x, int y, int w, int h) { g.fillRect(x, y, w, h); }
    public void fillRoundRect(int x, int y, int w, int h, int aw, int ah) { g.fillRoundRect(x, y, w, h, aw, ah); }
    public void setClip(int x, int y, int w, int h) { g.setClip(x, y, w, h); }
    public void drawString(String s, int x, int y, int a) {
        if ((a & RIGHT) != 0) x -= f.stringWidth(s);
        if ((a & HCENTER) != 0) x -= f.stringWidth(s) / 2;
        if ((a & TOP) != 0) y += f.getBaselinePosition();
        g.drawString(s, x, y);
    }
}
