package com.mbragdemo.merge;
import android.app.Activity; import android.content.*; import android.content.pm.ApplicationInfo; import android.graphics.*; import android.os.*; import android.util.Log; import android.view.*; import java.util.*;

/** Merge game drawn entirely on a Canvas: it exposes no view hierarchy to automation. */
public class MainActivity extends Activity {
  static final int ROWS = 6, COLS = 5, MAX_LEVEL = 7;
  static final String[] ITEMS = {"", "🌱", "🌿", "🌷", "🌻", "🍄", "🍎", "🌳"};
  static final int[] TINT = {0, 0xFFDDF3C8, 0xFFB5E3A1, 0xFFFFC9DD, 0xFFFFE59A, 0xFFFFB9A3, 0xFFFF8F8F, 0xFFFFD54F};
  Garden view;
  @Override protected void onCreate(Bundle b) { super.onCreate(b); view = new Garden(this, seed(getIntent())); setContentView(view); }
  @Override protected void onNewIntent(Intent i) { super.onNewIntent(i); view.reset(seed(i)); }
  boolean debuggable() { return (getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0; }
  long seed(Intent i) { return debuggable() && i.hasExtra("mbrag_seed") ? i.getIntExtra("mbrag_seed", 0) : System.nanoTime(); }

  class Garden extends View {
    final int[][] g = new int[ROWS][COLS]; final float[][] pop = new float[ROWS][COLS];
    Random rnd; int score, best = 1, combo, coins; long lastMerge, bannerAt = -9999; String banner = ""; boolean won;
    int dr = -1, dc; float dx, dy, cell, ox, oy, u; RectF btn = new RectF();
    final Paint p = new Paint(Paint.ANTI_ALIAS_FLAG), t = new Paint(Paint.ANTI_ALIAS_FLAG); final List<float[]> parts = new ArrayList<>();
    Garden(Context c, long s) { super(c); t.setTextAlign(Paint.Align.CENTER); reset(s); }
    void reset(long s) { rnd = new Random(s); for (int[] r : g) Arrays.fill(r, 0); score = coins = combo = 0; best = 1; won = false; dr = -1; parts.clear(); for (int i = 0; i < 12; i++) spawn(); state("start"); invalidate(); }
    boolean spawn() {
      List<int[]> e = new ArrayList<>(); for (int r = 0; r < ROWS; r++) for (int c = 0; c < COLS; c++) if (g[r][c] == 0) e.add(new int[]{r, c});
      if (e.isEmpty()) return false; int[] q = e.get(rnd.nextInt(e.size())); g[q[0]][q[1]] = rnd.nextInt(4) == 0 ? 2 : 1; pop[q[0]][q[1]] = 0.01f; return true;
    }
    void state(String ev) {
      if (!debuggable()) return; StringBuilder s = new StringBuilder("{\"event\":\"" + ev + "\",\"score\":" + score + ",\"combo\":" + combo + ",\"best\":" + best + ",\"won\":" + won + ",\"grid\":[");
      for (int r = 0; r < ROWS; r++) { s.append(r > 0 ? ",[" : "["); for (int c = 0; c < COLS; c++) s.append(c > 0 ? "," : "").append(g[r][c]); s.append("]"); } Log.i("MBRAG", s + "]}");
    }
    @Override protected void onSizeChanged(int w, int h, int a, int b) { u = w / 100f; cell = w * 0.176f; ox = (w - cell * COLS) / 2; oy = h * 0.27f; btn.set(w * .28f, h * .855f, w * .72f, h * .93f);
      p.setShader(null); bg = new LinearGradient(0, 0, 0, h, new int[]{0xFF1E5B4A, 0xFF2E7D4F, 0xFF173F35}, null, Shader.TileMode.CLAMP); }
    Shader bg;
    void rr(Canvas k, float x, float y, float w, float h, float r, int col) { p.setColor(col); k.drawRoundRect(x, y, x + w, y + h, r, r, p); }
    void txt(Canvas k, String s, float x, float y, float size, int col, boolean bold) { t.setTextSize(size); t.setColor(col); t.setTypeface(Typeface.create("sans-serif-medium", bold ? Typeface.BOLD : Typeface.NORMAL)); k.drawText(s, x, y - (t.ascent() + t.descent()) / 2, t); }
    void item(Canvas k, int lv, float cx, float cy, float s) {
      float r = cell * .43f * s; rr(k, cx - r, cy - r + u * .9f, 2 * r, 2 * r, r * .42f, 0x44000000); rr(k, cx - r, cy - r, 2 * r, 2 * r, r * .42f, TINT[lv]);
      txt(k, ITEMS[lv], cx, cy, cell * .52f * s, 0xFF000000, false);
    }
    @Override protected void onDraw(Canvas k) {
      int w = getWidth(), h = getHeight(); boolean anim = false; long now = SystemClock.uptimeMillis();
      p.setShader(bg); k.drawRect(0, 0, w, h, p); p.setShader(null);
      txt(k, "Merge Garden", w / 2f, h * .075f, u * 8.5f, 0xFFF6FFF2, true);
      rr(k, w * .08f, h * .12f, w * .38f, h * .075f, u * 4, 0x33000000); txt(k, "SCORE", w * .27f, h * .138f, u * 3, 0xFFB9E4C4, true); txt(k, "" + score, w * .27f, h * .17f, u * 6.5f, 0xFFFFFFFF, true);
      rr(k, w * .54f, h * .12f, w * .38f, h * .075f, u * 4, 0x33000000); txt(k, "COINS", w * .73f, h * .138f, u * 3, 0xFFFFE08A, true); txt(k, "" + coins, w * .73f, h * .17f, u * 6.5f, 0xFFFFD54F, true);
      rr(k, ox - u * 2, oy - u * 2, cell * COLS + u * 4, cell * ROWS + u * 4, u * 5, 0xFF10382C);
      for (int r = 0; r < ROWS; r++) for (int c = 0; c < COLS; c++) rr(k, ox + c * cell + u * .9f, oy + r * cell + u * .9f, cell - u * 1.8f, cell - u * 1.8f, u * 3, 0xFF1C5342);
      for (int r = 0; r < ROWS; r++) for (int c = 0; c < COLS; c++) if (g[r][c] > 0 && !(r == dr && c == dc)) {
        float s = 1; if (pop[r][c] > 0) { pop[r][c] += .075f; float q = pop[r][c]; if (q >= 1) pop[r][c] = 0; else { s = 1 + (float) Math.sin(q * Math.PI) * .32f * (q < .35f ? q / .35f : 1); if (q < .2f) s = q * 5; } anim = true; }
        item(k, g[r][c], ox + (c + .5f) * cell, oy + (r + .5f) * cell, s);
      }
      rr(k, btn.left, btn.top + u, btn.width(), btn.height(), u * 7, 0xFFB98A12); rr(k, btn.left, btn.top, btn.width(), btn.height(), u * 7, 0xFFFFD54F); txt(k, "PLANT SEED", w / 2f, btn.centerY(), u * 5.2f, 0xFF3B2A00, true);
      for (Iterator<float[]> it = parts.iterator(); it.hasNext(); ) { float[] q = it.next(); q[0] += q[2]; q[1] += q[3]; q[3] += u * .06f; q[4] -= .028f; if (q[4] <= 0) { it.remove(); continue; } p.setColor(((int) (q[4] * 255) << 24) | ((int) q[5] & 0xFFFFFF)); k.drawCircle(q[0], q[1], u * 1.6f * q[4], p); anim = true; }
      float ba = (now - bannerAt) / 900f; if (ba < 1) { float s = ba < .15f ? ba / .15f : 1; txt(k, banner, w / 2f, oy - u * 8 - ba * u * 3, u * 9.5f * s, ((int) (255 * Math.min(1, (1 - ba) * 3)) << 24) | 0xFFD54F, true); anim = true; }
      if (dr >= 0) item(k, g[dr][dc], dx, dy, 1.18f);
      if (won) { rr(k, w * .1f, h * .36f, w * .8f, h * .26f, u * 7, 0xF2FFFFFF); txt(k, "🌳", w / 2f, h * .42f, u * 18, 0xFF000000, false); txt(k, "YOU WIN!", w / 2f, h * .51f, u * 11, 0xFF2E7D4F, true); txt(k, "Golden Tree unlocked", w / 2f, h * .565f, u * 5, 0xFF557766, false); }
      if (anim) postInvalidateOnAnimation();
    }
    @Override public boolean onTouchEvent(MotionEvent e) {
      float x = e.getX(), y = e.getY(); int c = (int) Math.floor((x - ox) / cell), r = (int) Math.floor((y - oy) / cell); boolean in = r >= 0 && c >= 0 && r < ROWS && c < COLS;
      if (won) return true;
      switch (e.getAction()) {
        case MotionEvent.ACTION_DOWN: if (btn.contains(x, y)) { if (spawn()) state("spawn"); } else if (in && g[r][c] > 0) { dr = r; dc = c; dx = x; dy = y; } break;
        case MotionEvent.ACTION_MOVE: dx = x; dy = y; break;
        case MotionEvent.ACTION_UP: if (dr >= 0) {
          int a = dr, b = dc; dr = -1;
          if (in && !(r == a && c == b)) {
            if (g[r][c] == 0) { g[r][c] = g[a][b]; g[a][b] = 0; state("move"); }
            else if (g[r][c] == g[a][b] && g[r][c] < MAX_LEVEL) {
              int lv = ++g[r][c]; g[a][b] = 0; pop[r][c] = .2f; long n = SystemClock.uptimeMillis(); combo = n - lastMerge < 2600 ? combo + 1 : 1; lastMerge = n; score += lv * 10 * combo;
              if (combo > 1) { banner = "COMBO x" + combo; bannerAt = n; }
              boolean rec = lv > best; if (rec) { best = lv; coins += lv * 5; if (combo < 2) { banner = "NEW! " + ITEMS[lv]; bannerAt = n; } }
              for (int i = 0; i < 16 + lv * 5; i++) { double q = rnd2.nextDouble() * 6.283; float v = u * (.4f + rnd2.nextFloat() * 1.5f); parts.add(new float[]{ox + (c + .5f) * cell, oy + (r + .5f) * cell, (float) Math.cos(q) * v, (float) Math.sin(q) * v - u * .5f, 1, TINT[lv] & 0xFFFFFF}); }
              if (lv == MAX_LEVEL) won = true; state(won ? "win" : combo > 1 ? "combo" : rec ? "unlock" : "merge");
            }
          }
        }
      }
      invalidate(); return true;
    }
    final Random rnd2 = new Random();
  }
}
