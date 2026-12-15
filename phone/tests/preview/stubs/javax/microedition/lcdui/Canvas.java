package javax.microedition.lcdui;
public abstract class Canvas {
    public static final int UP = 1, DOWN = 6, LEFT = 2, RIGHT = 5, FIRE = 8, KEY_NUM0 = 48, KEY_NUM1 = 49, KEY_NUM3 = 51, KEY_NUM4 = 52, KEY_NUM6 = 54, KEY_NUM7 = 55, KEY_NUM9 = 57, KEY_STAR = 42, KEY_POUND = 35;
    public void setFullScreenMode(boolean b) { }
    public int getWidth() { return 240; }
    public int getHeight() { return 320; }
    public void repaint() { }
    public int getGameAction(int c) {
        switch (c) { case -1: case 50: return UP; case -2: case 56: return DOWN; case -3: case 52: return LEFT; case -4: case 54: return RIGHT; case -5: case 53: return FIRE; }
        return 0;
    }
    protected abstract void paint(Graphics g);
    protected void keyPressed(int c) { }
    protected void keyRepeated(int c) { }
}
