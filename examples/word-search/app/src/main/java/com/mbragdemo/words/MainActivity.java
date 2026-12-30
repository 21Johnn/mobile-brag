package com.mbragdemo.words;
import android.app.Activity; import android.content.*; import android.content.pm.ApplicationInfo; import android.graphics.*; import android.os.*; import android.util.Log; import android.view.*; import java.util.*;

/** Word search drawn on a Canvas. Letters can only be read by looking at the screen. */
public class MainActivity extends Activity {
  static final int SIZE = 8;
  static final String[][] LEVELS = {{"BEACH", "OCEAN", "SHELL", "WAVES", "CORAL", "SAND"}, {"PARIS", "TOKYO", "CAIRO", "LISBON", "ROME", "OSLO"}, {"TIGER", "PANDA", "KOALA", "ZEBRA", "LION", "WOLF"}};
  static final String[] PLACES = {"SUNNY COAST", "BIG CITIES", "WILD SAFARI"};
  static final int[] CAPS = {0xFFFF7A59, 0xFF2EC4B6, 0xFFFFBF3F, 0xFF8E7CFF, 0xFFFF5D8F, 0xFF4CB3FF};
  Board view;
  @Override protected void onCreate(Bundle b) { super.onCreate(b); view = new Board(this); view.start(0, seed(getIntent())); setContentView(view); }
  @Override protected void onNewIntent(Intent i) { super.onNewIntent(i); view.start(0, seed(i)); }
  boolean debuggable() { return (getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0; }
  long seed(Intent i) { return debuggable() && i.hasExtra("mbrag_seed") ? i.getIntExtra("mbrag_seed", 0) : System.nanoTime(); }

  class Board extends View {
    char[][] g; int level, streak, score; long seed, lastFind, bannerAt = -9999, doneAt; String banner = ""; final List<int[]> found = new ArrayList<>(); final Set<String> foundW = new LinkedHashSet<>();
    int sr = -1, sc, er, ec; float cell, ox, oy, u; Shader bg; final Paint p = new Paint(1), t = new Paint(1);
    Board(Context c) { super(c); t.setTextAlign(Paint.Align.CENTER); }
    void start(int lv, long s) {
      level = lv % LEVELS.length; seed = s; found.clear(); foundW.clear(); doneAt = 0; sr = -1; if (lv == 0) { score = 0; streak = 0; }
      Random r = new Random(s * 31 + lv); int[][] dirs = {{0, 1}, {1, 0}, {1, 1}, {-1, 1}};
      retry: while (true) {
        g = new char[SIZE][SIZE];
        for (String w : LEVELS[level]) { boolean ok = false;
          for (int k = 0; k < 300 && !ok; k++) { int[] d = dirs[r.nextInt(4)]; int y = r.nextInt(SIZE), x = r.nextInt(SIZE), n = w.length() - 1; if (y + d[0] * n < 0 || y + d[0] * n >= SIZE || x + d[1] * n >= SIZE) continue; ok = true;
            for (int i = 0; i <= n; i++) { char q = g[y + d[0] * i][x + d[1] * i]; if (q != 0 && q != w.charAt(i)) ok = false; } if (ok) for (int i = 0; i <= n; i++) g[y + d[0] * i][x + d[1] * i] = w.charAt(i); }
          if (!ok) continue retry; }
        break; }
      for (char[] row : g) for (int c = 0; c < SIZE; c++) if (row[c] == 0) row[c] = (char) ('A' + r.nextInt(26));
      state("start"); invalidate();
    }
    void state(String ev) { if (!debuggable()) return; StringBuilder s = new StringBuilder("{\"event\":\"" + ev + "\",\"level\":" + level + ",\"score\":" + score + ",\"streak\":" + streak + ",\"found\":" + foundW.size() + ",\"total\":" + LEVELS[level].length + ",\"grid\":["); for (int i = 0; i < SIZE; i++) s.append(i > 0 ? "," : "").append('"').append(new String(g[i])).append('"'); Log.i("MBRAG", s + "]}"); }
    @Override protected void onSizeChanged(int w, int h, int a, int b) { u = w / 100f; cell = w * .112f; ox = (w - cell * SIZE) / 2; oy = h * .235f; bg = new LinearGradient(0, 0, w, h, new int[]{0xFF4A35B0, 0xFF3B2A8C, 0xFF241A5E}, null, Shader.TileMode.CLAMP); }
    void rr(Canvas k, float x, float y, float w, float h, float r, int col) { p.setStyle(Paint.Style.FILL); p.setColor(col); k.drawRoundRect(x, y, x + w, y + h, r, r, p); }
    void txt(Canvas k, String s, float x, float y, float size, int col, boolean bold) { t.setTextSize(size); t.setColor(col); t.setTypeface(Typeface.create("sans-serif", bold ? Typeface.BOLD : Typeface.NORMAL)); k.drawText(s, x, y - (t.ascent() + t.descent()) / 2, t); }
    void cap(Canvas k, int[] f, int col) { p.setStyle(Paint.Style.STROKE); p.setStrokeCap(Paint.Cap.ROUND); p.setStrokeWidth(cell * .8f); p.setColor(col); k.drawLine(ox + (f[1] + .5f) * cell, oy + (f[0] + .5f) * cell, ox + (f[3] + .5f) * cell + .1f, oy + (f[2] + .5f) * cell, p); }
    @Override protected void onDraw(Canvas k) {
      int w = getWidth(), h = getHeight(); long now = SystemClock.uptimeMillis(); boolean anim = false; p.setStyle(Paint.Style.FILL); p.setShader(bg); k.drawRect(0, 0, w, h, p); p.setShader(null);
      txt(k, PLACES[level], w / 2f, h * .07f, u * 8.5f, 0xFFFFF4E8, true); txt(k, "Level " + (level + 1), w * .22f, h * .125f, u * 4.6f, 0xFFC9BEFF, true); txt(k, "★ " + score, w * .78f, h * .125f, u * 5.2f, 0xFFFFBF3F, true);
      rr(k, w * .08f, h * .155f, w * .84f, u * 2.6f, u * 1.3f, 0x33FFFFFF); if (!foundW.isEmpty()) rr(k, w * .08f, h * .155f, w * .84f * foundW.size() / LEVELS[level].length, u * 2.6f, u * 1.3f, 0xFFFF7A59);
      rr(k, ox - u * 2.5f, oy - u * 2.5f, cell * SIZE + u * 5, cell * SIZE + u * 5, u * 5, 0xFFFFF4E8);
      for (int[] f : found) cap(k, f, CAPS[f[4]]); if (sr >= 0) cap(k, new int[]{sr, sc, er, ec}, 0x997B61FF);
      for (int r = 0; r < SIZE; r++) for (int c = 0; c < SIZE; c++) txt(k, "" + g[r][c], ox + (c + .5f) * cell, oy + (r + .5f) * cell, cell * .6f, on(r, c) ? 0xFFFFFFFF : 0xFF2B2160, true);
      float ly = h * .725f; for (int i = 0; i < LEVELS[level].length; i++) { String s = LEVELS[level][i]; boolean f = foundW.contains(s); float cx = w * (.2f + .3f * (i % 3)), cy = ly + (i / 3) * h * .075f; rr(k, cx - w * .135f, cy - h * .027f, w * .27f, h * .054f, u * 5, f ? CAPS[i] : 0xFF5A46C2); txt(k, s, cx, cy, u * 4.8f, 0xFFFFFFFF, true); }
      float a = (now - bannerAt) / 1000f; if (a < 1) { txt(k, banner, w / 2f, h * .905f, u * 9 * Math.min(1, a / .14f), ((int) (255 * Math.min(1, (1 - a) * 4)) << 24) | 0xFFBF3F, true); anim = true; }
      if (doneAt > 0) { float s = Math.min(1, (now - doneAt - 450) / 260f); if (s > 0) { s = s < 1 ? s * 1.05f : 1; rr(k, w / 2f - w * .41f * s, h * .45f - h * .13f * s, w * .82f * s, h * .26f * s, u * 7, 0xFFFFFFFF); txt(k, "★ ★ ★", w / 2f, h * .385f, u * 11 * s, 0xFFFFBF3F, true); txt(k, "LEVEL COMPLETE", w / 2f, h * .46f, u * 7.6f * s, 0xFF3B2A8C, true); txt(k, "Tap for the next destination", w / 2f, h * .52f, u * 4.2f * s, 0xFF7A6FB0, false); } if (now - doneAt < 900) anim = true; }
      if (anim) postInvalidateOnAnimation();
    }
    boolean on(int r, int c) { for (int[] f : found) if (hit(f, r, c)) return true; return sr >= 0 && hit(new int[]{sr, sc, er, ec}, r, c); }
    boolean hit(int[] f, int r, int c) { int n = Math.max(Math.abs(f[2] - f[0]), Math.abs(f[3] - f[1])), y = Integer.signum(f[2] - f[0]), x = Integer.signum(f[3] - f[1]); for (int i = 0; i <= n; i++) if (f[0] + y * i == r && f[1] + x * i == c) return true; return false; }
    @Override public boolean onTouchEvent(MotionEvent e) {
      if (doneAt > 0) { if (e.getAction() == MotionEvent.ACTION_DOWN && SystemClock.uptimeMillis() - doneAt > 900) start(level + 1, seed); return true; }
      int c = (int) Math.floor((e.getX() - ox) / cell), r = (int) Math.floor((e.getY() - oy) / cell); boolean in = r >= 0 && c >= 0 && r < SIZE && c < SIZE;
      if (e.getAction() == MotionEvent.ACTION_DOWN && in) { sr = er = r; sc = ec = c; }
      if (sr >= 0 && in) { int y = r - sr, x = c - sc; if (x == 0 || y == 0 || Math.abs(x) == Math.abs(y)) { er = r; ec = c; } }
      if (e.getAction() == MotionEvent.ACTION_UP && sr >= 0) {
        int n = Math.max(Math.abs(er - sr), Math.abs(ec - sc)); StringBuilder s = new StringBuilder(); for (int i = 0; i <= n; i++) s.append(g[sr + Integer.signum(er - sr) * i][sc + Integer.signum(ec - sc) * i]);
        String a = s.toString(), b = s.reverse().toString(); int hit = -1; for (int i = 0; i < LEVELS[level].length; i++) { String q = LEVELS[level][i]; if ((q.equals(a) || q.equals(b)) && !foundW.contains(q)) hit = i; }
        if (hit >= 0) { long now = SystemClock.uptimeMillis(); found.add(new int[]{sr, sc, er, ec, hit}); foundW.add(LEVELS[level][hit]); streak = now - lastFind < 6000 ? streak + 1 : 1; lastFind = now; score += a.length() * 10 * streak; banner = streak > 1 ? "STREAK x" + streak : "GREAT!"; bannerAt = now; if (foundW.size() == LEVELS[level].length) doneAt = now; state(doneAt > 0 ? "win" : streak > 1 ? "combo" : "found"); } else state("miss"); sr = -1;
      }
      invalidate(); return true;
    }
  }
}
