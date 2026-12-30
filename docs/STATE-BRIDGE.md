# State bridge (optional)

The players work from the screen alone. If your debug build also logs its state, combos, rewards and wins are timed exactly, and a fixed seed makes takes repeatable. It is off unless `allowInstrumentation` is true.

Log one JSON line for each event with the tag `MBRAG`, in debug builds only:

```java
if ((getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0)
  Log.i("MBRAG", "{\"event\":\"combo\",\"score\":420,\"combo\":3}");
```

In Unity, inside `#if DEVELOPMENT_BUILD`, call `android.util.Log` through `AndroidJavaClass`, since `Debug.Log` uses the tag `Unity`.

| `event` | Becomes |
|---|---|
| `combo` (with `combo`) | A combo, stronger the longer the chain |
| `unlock` | A reward |
| `win` | The win scene |
| anything else that raises `score` | Progress |

For a repeatable match, read an intent extra such as `mbrag_seed`, also in debug builds only, and set it in `.mobile-brag.json`: `{"launchExtras": {"mbrag_seed": 7}}`.

Before a release, check that the shipped build is silent: `adb logcat -s MBRAG`.
