package com.mbragdemo.match3;
import android.app.Activity; import android.content.*; import android.content.pm.ApplicationInfo; import android.graphics.*; import android.os.*; import android.util.Log; import android.view.*; import java.util.*;

/** Match-3 on a Canvas with animated swaps, falls and cascades. */
public class MainActivity extends Activity {
  static final int ROWS = 8, COLS = 7, KINDS = 6, TARGET = 2500;
  static final int[] COL = {0xFFFF3B6B, 0xFF3FA7FF, 0xFFFFC52E, 0xFF35D07F, 0xFFB45CFF, 0xFFFF8A2B};
  Board view;
  @Override protected void onCreate(Bundle b) { super.onCreate(b); view = new Board(this, seed(getIntent())); setContentView(view); }
  @Override protected void onNewIntent(Intent i) { super.onNewIntent(i); view.reset(seed(i)); }
  boolean debuggable() { return (getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0; }
  long seed(Intent i) { return debuggable() && i.hasExtra("mbrag_seed") ? i.getIntExtra("mbrag_seed", 0) : System.nanoTime(); }

  class Board extends View {
    int[][] g = new int[ROWS][COLS]; float[][] fy = new float[ROWS][COLS], fx = new float[ROWS][COLS], dying = new float[ROWS][COLS]; Random rnd; int score, chain, phase; long bannerAt = -9999, phaseAt; String banner = ""; boolean won; int[] back;
    float cell, ox, oy, u, downX, downY; int sr = -1, sc; Shader bg; final Paint p = new Paint(1), t = new Paint(1); final List<float[]> parts = new ArrayList<>();
    Board(Context c, long s) { super(c); t.setTextAlign(Paint.Align.CENTER); reset(s); }
    void reset(long s) { rnd = new Random(s); score = chain = phase = 0; won = false; do for (int r = 0; r < ROWS; r++) for (int c = 0; c < COLS; c++) { g[r][c] = rnd.nextInt(KINDS); fy[r][c] = fx[r][c] = dying[r][c] = 0; } while (!matches().isEmpty()); state("start"); invalidate(); }
    void state(String ev) { if (!debuggable()) return; StringBuilder s = new StringBuilder("{\"event\":\"" + ev + "\",\"score\":" + score + ",\"combo\":" + chain + ",\"won\":" + won + ",\"grid\":["); for (int r = 0; r < ROWS; r++) { s.append(r > 0 ? ",[" : "["); for (int c = 0; c < COLS; c++) s.append(c > 0 ? "," : "").append(g[r][c]); s.append("]"); } Log.i("MBRAG", s + "]}"); }
    Set<Integer> matches() { Set<Integer> m = new TreeSet<>(); for (int r = 0; r < ROWS; r++) for (int c = 0; c < COLS; c++) { int k = g[r][c]; if (c + 2 < COLS && g[r][c + 1] == k && g[r][c + 2] == k) for (int i = 0; i < 3; i++) m.add(r * COLS + c + i); if (r + 2 < ROWS && g[r + 1][c] == k && g[r + 2][c] == k) for (int i = 0; i < 3; i++) m.add((r + i) * COLS + c); } return m; }
    @Override protected void onSizeChanged(int w, int h, int a, int b) { u = w / 100f; cell = w * .13f; ox = (w - cell * COLS) / 2; oy = h * .28f; bg = new RadialGradient(w / 2f, h * .45f, h * .7f, new int[]{0xFF4A14B8, 0xFF240046, 0xFF10002B}, null, Shader.TileMode.CLAMP); }
    void rr(Canvas k, float x, float y, float w, float h, float r, int col) { p.setColor(col); k.drawRoundRect(x, y, x + w, y + h, r, r, p); }
    void txt(Canvas k, String s, float x, float y, float size, int col) { t.setTextSize(size); t.setColor(col); t.setTypeface(Typeface.DEFAULT_BOLD); k.drawText(s, x, y - (t.ascent() + t.descent()) / 2, t); }
    void gem(Canvas k, int kind, float cx, float cy, float s) {
      float r = cell * .4f * s; Path q = new Path(); int n = new int[]{0, 4, 5, 6, 3, 8}[kind]; if (n == 0) q.addCircle(cx, cy, r * .95f, Path.Direction.CW); else { double o = kind == 5 ? Math.PI / 8 : -Math.PI / 2; for (int i = 0; i < n; i++) { float x = cx + (float) Math.cos(o + i * 2 * Math.PI / n) * r * 1.06f, y = cy + (float) Math.sin(o + i * 2 * Math.PI / n) * r * 1.06f; if (i == 0) q.moveTo(x, y); else q.lineTo(x, y); } q.close(); }
      p.setPathEffect(new CornerPathEffect(cell * .12f)); p.setColor(COL[kind]); k.drawPath(q, p); k.save(); k.scale(.6f, .6f, cx, cy - r * .1f); p.setColor(0x55FFFFFF); k.drawPath(q, p); k.restore(); p.setPathEffect(null); p.setColor(0xAAFFFFFF); k.drawCircle(cx - r * .3f, cy - r * .35f, r * .14f, p);
    }
    @Override protected void onDraw(Canvas k) {
      int w = getWidth(), h = getHeight(); long now = SystemClock.uptimeMillis(); p.setShader(bg); k.drawRect(0, 0, w, h, p); p.setShader(null);
      txt(k, "GEM RUSH", w / 2f, h * .07f, u * 10, 0xFFFFFFFF); txt(k, score + " / " + TARGET, w / 2f, h * .125f, u * 6, 0xFF4CC9F0); rr(k, w * .1f, h * .155f, w * .8f, u * 3, u * 1.5f, 0x33FFFFFF); rr(k, w * .1f, h * .155f, Math.max(u * 3, w * .8f * Math.min(1, score / (float) TARGET)), u * 3, u * 1.5f, 0xFFF72585);
      rr(k, ox - u * 2, oy - u * 2, cell * COLS + u * 4, cell * ROWS + u * 4, u * 5, 0xAA0B0020); boolean moving = false; k.save(); k.clipRect(ox, oy - u, ox + cell * COLS, oy + cell * ROWS + u);
      for (int r = 0; r < ROWS; r++) for (int c = 0; c < COLS; c++) { rr(k, ox + c * cell + u * .5f, oy + r * cell + u * .5f, cell - u, cell - u, u * 2.4f, 0xFF2B1160); }
      for (int r = 0; r < ROWS; r++) for (int c = 0; c < COLS; c++) { if (fy[r][c] != 0) { fy[r][c] = Math.min(0, fy[r][c] + .17f); moving = true; } if (fx[r][c] != 0) { float d = .14f; fx[r][c] = Math.abs(fx[r][c]) <= d ? 0 : fx[r][c] - Math.signum(fx[r][c]) * d; moving = true; } if (vy[r][c] != 0) { float d = .14f; vy[r][c] = Math.abs(vy[r][c]) <= d ? 0 : vy[r][c] - Math.signum(vy[r][c]) * d; moving = true; } float s = 1; if (dying[r][c] > 0) { dying[r][c] += .08f; s = Math.max(0, 1.25f - dying[r][c] * 1.25f); if (dying[r][c] < 1) moving = true; } if (g[r][c] >= 0 && s > 0) gem(k, g[r][c], ox + (c + .5f + fx[r][c]) * cell, oy + (r + .5f + fy[r][c] + vy[r][c]) * cell, s); }
      k.restore();
      for (Iterator<float[]> it = parts.iterator(); it.hasNext(); ) { float[] q = it.next(); q[0] += q[2]; q[1] += q[3]; q[4] -= .03f; if (q[4] <= 0) { it.remove(); continue; } p.setColor(((int) (q[4] * 255) << 24) | ((int) q[5] & 0xFFFFFF)); k.drawCircle(q[0], q[1], u * 1.5f * q[4], p); }
      float a = (now - bannerAt) / 1000f; if (a < 1) txt(k, banner, w / 2f, h * .225f, u * 10 * Math.min(1, a / .12f), ((int) (255 * Math.min(1, (1 - a) * 4)) << 24) | 0xFFC52E);
      if (won && phase == 0) { rr(k, w * .1f, h * .4f, w * .8f, h * .2f, u * 7, 0xFFFFFFFF); txt(k, "VICTORY!", w / 2f, h * .475f, u * 13, 0xFFF72585); txt(k, "Score " + score, w / 2f, h * .55f, u * 6, 0xFF3A0CA3); }
      if (!moving && phase > 0) step(); if (moving || phase > 0 || !parts.isEmpty() || a < 1) postInvalidateOnAnimation();
    }
    final float[][] vy = new float[ROWS][COLS];
    void step() {
      if (phase == 1) { Set<Integer> m = matches(); if (m.isEmpty()) { if (back != null && chain == 0) { swap(back[0], back[1], back[2], back[3]); state("invalid"); } back = null; phase = 0; if (!won && score >= TARGET) { won = true; state("win"); } else if (chain > 0) state("settled"); return; }
        chain++; score += m.size() * 10 * chain; if (chain > 1) { banner = "COMBO x" + chain; bannerAt = SystemClock.uptimeMillis(); state("combo"); } else { if (m.size() > 3) { banner = "AWESOME!"; bannerAt = SystemClock.uptimeMillis(); } state("match"); }
        for (int i : m) { int r = i / COLS, c = i % COLS; dying[r][c] = .01f; for (int j = 0; j < 7; j++) { double q = Math.random() * 6.283; float v = u * (.4f + (float) Math.random()); parts.add(new float[]{ox + (c + .5f) * cell, oy + (r + .5f) * cell, (float) Math.cos(q) * v, (float) Math.sin(q) * v, 1, COL[g[r][c]] & 0xFFFFFF}); } } phase = 2; }
      else if (phase == 2) { for (int c = 0; c < COLS; c++) { int to = ROWS - 1; for (int r = ROWS - 1; r >= 0; r--) if (dying[r][c] == 0) { g[to][c] = g[r][c]; fy[to][c] = r - to; to--; } int gap = to + 1; for (int r = to; r >= 0; r--) { g[r][c] = rnd.nextInt(KINDS); fy[r][c] = -gap; } for (int r = 0; r < ROWS; r++) dying[r][c] = 0; } phase = 1; }
    }
    void swap(int a, int b, int c, int d) { int k = g[a][b]; g[a][b] = g[c][d]; g[c][d] = k; fx[a][b] = d - b; vy[a][b] = c - a; fx[c][d] = b - d; vy[c][d] = a - c; }
    @Override public boolean onTouchEvent(MotionEvent e) {
      if (phase > 0 || won) return true; float x = e.getX(), y = e.getY(); int c = (int) Math.floor((x - ox) / cell), r = (int) Math.floor((y - oy) / cell);
      if (e.getAction() == MotionEvent.ACTION_DOWN) { sr = -1; if (r >= 0 && c >= 0 && r < ROWS && c < COLS) { sr = r; sc = c; downX = x; downY = y; } }
      else if (sr >= 0 && Math.hypot(x - downX, y - downY) > cell * .45f) { boolean hz = Math.abs(x - downX) > Math.abs(y - downY); int nr = sr + (hz ? 0 : (int) Math.signum(y - downY)), nc = sc + (hz ? (int) Math.signum(x - downX) : 0); if (nr >= 0 && nc >= 0 && nr < ROWS && nc < COLS) { chain = 0; swap(sr, sc, nr, nc); back = new int[]{sr, sc, nr, nc}; phase = 1; } sr = -1; }
      invalidate(); return true;
    }
  }
}
