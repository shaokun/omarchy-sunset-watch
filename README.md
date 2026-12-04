<div align="center">

# Sunset Watch

**An 8-bit sunset forecast for your Omarchy bar.**

Scores tonight's sunset from the actual cloud structure, draws the evening as pixel art that follows the score, and reminds you before it happens.

`omarchy plugin add https://github.com/shaokun/omarchy-sunset-watch.git --enable`

English · [简体中文](README.zh-CN.md)

<img src="preview.png" alt="A 94-point fire-cloud night next to a 32-point clear-sky night — same widget, very different pictures" width="720" />

</div>

---

## How it scores

A good sunset is not a clear sunset — it needs the right cloud structure **at the sunset hour**:

| Factor | Ideal | Why |
| --- | --- | --- |
| High cloud | 20–65% | The canvas. Too much becomes a grey lid, so it falls off faster above the band |
| Mid cloud | 10–55% | Adds depth and layers |
| Low cloud | < 15% | Sits on the light |
| Low cloud **to the west** | < 15% | The decisive one: measured ~70 km west of you, where the light comes from |
| Visibility / humidity / rain | — | Small bonuses; rain probability deducts |

The numbers are read for the sunset hour blended with the hour before it (0.35 / 0.65 — the light starts working an hour early). Weather data comes from [Open-Meteo](https://open-meteo.com/), free, no API key, one request for both points.

### Multi-model consensus and uncertainty

A single model's cloud cover can be wildly wrong — for the same hour, GFS/ECMWF/ICON will say overcast while another says clear. The score never trusts one source: one request fetches 8 models at once (best_match, ECMWF, GFS, ICON, GEM, JMA, UKMO, Météo-France); the median of their cloud and rain values drives the score, and their spread becomes a penalty (up to 20 points). When at least 3 models disagree by a spread of 30 or more, the panel says so: "models disagree — take this score lightly".

Score is 0–99: **≥80 legendary · ≥65 worth it · ≥45 meh · below, skip**.

## The picture follows the score

Same widget, same city — a different score draws a different evening:

| Tonight | The popup |
| --- | --- |
| **≥80 Legendary** — violet dusk into burning orange, cream-white sun, golden reflection | <img src="screenshots/legendary.png" width="300" /> |
| **≥65 Worth it** — warm, one step down, no white highlights | <img src="screenshots/worth.png" width="300" /> |
| **≥45 Meh** — dusty warm grey with a dithered haze band, small pale sun | <img src="screenshots/meh.png" width="300" /> |
| **< 45 Skip** — cold blue-grey, near monochrome, tiny dim disc | <img src="screenshots/low-blocked.png" width="300" /> |
| **Clean sky** — its own palette: deep blue, warm only at the horizon line | <img src="screenshots/clear-sky.png" width="300" /> |
| **Rain** — cold palette plus pixel rain streaks | <img src="screenshots/rain.png" width="300" /> |
| **West blocked** — a dark bank slides over the sun, red warning line | <img src="screenshots/west-blocked.png" width="300" /> |
| **No data** — the screen is off, skyline only | <img src="screenshots/no-data.png" width="300" /> |

One colour drives the whole widget — score digits, popup frame, header dot, divider highlights and the bar glyph: **gold ≥80 · coral ≥65 · lavender ≥45 · dim violet below**.

## Skylines (opt-in)

The renderer can draw a hand-drawn pixel skyline of where you are: the
location's city name first (Guangzhou, Shanghai, Beijing, Shenzhen, Hong Kong,
Tokyo, New York and London so far), then the country code (CN, JP, US, GB, KR,
SG — a generic metropolis of that country), with the procedural skyline as the
last resort. The art is impressionistic rather than accurate, so the feature
ships **disabled**: set the `skyline` setting to `Auto` to turn it on
(`Generic`, the default, keeps the procedural skyline everywhere).

## Install

```bash
omarchy plugin add https://github.com/shaokun/omarchy-sunset-watch.git --enable
omarchy bar put shaokun.sunset --section right
```

Optionally pin the weather location to exact coordinates (a city name alone works too):

```bash
omarchy-weather-location --set Guangzhou 23.1167,113.25
```

## Uninstall

```bash
omarchy plugin remove shaokun.sunset
```

Cached forecasts live outside the plugin; remove them too if you want:

```bash
rm -rf ~/.local/state/omarchy/sunset
```

## Interaction

- **Left click** — open the panel (no refetch if data is under 3 minutes old)
- **Middle click** — refetch now
- **R** — refetch from the panel
- **Esc / click away** — close
- **Hover** — score and best window in the tooltip

The bar shows a pixel sun over the horizon plus the sunset time; at ≥65 it turns coral, at ≥80 gold with a slow pulse.

<img src="screenshots/bar-icons.png" alt="Bar glyph per score band" width="480" />


> **Note:** JS libraries are cached by the shell's QML engine, so after `omarchy plugin update` run `omarchy restart shell` once to pick up code changes.

## Location

The widget uses the same location file as Omarchy's weather panel
(`~/.local/state/omarchy/settings/weather.json`). A name-only entry is geocoded once
via Open-Meteo and cached in `~/.local/state/omarchy/sunset/location.json`.

## Settings

| Key | Default | What it does |
| --- | --- | --- |
| `refreshMinutes` | 20 | Poll interval near a sunset (±6 h); stretches to 1 h otherwise |
| `notifyEnabled` | true | Desktop notification on a good sunset |
| `notifyMinutes` | 45 | How long before sunset the reminder fires |
| `notifyScore` | 65 | Minimum score to remind |
| `skyline` | Generic | Opt-in hand-drawn city/country skyline (set to `Auto` to enable) |

At most one reminder per day, scheduled as a single one-shot timer — no polling while idle.

## Dependencies

- Runtime: `python3` (stdlib only, no pip), Quickshell (ships with Omarchy)
- Network: `api.open-meteo.com`, `geocoding-api.open-meteo.com`, and `geo.omarchy.org` (only when no location is set)
- Font: Ark Pixel 12 px (OFL, bundled in `fonts/`)
- Notifications go through an argv vector (no shell interpolation); all external data is clamped and truncated before display

## Tests

```bash
python3 -I tests/test_sunset.py    # scoring, windows, west-point sampling, sunset epoch
node tests/model-test.js           # untrusted-input parsing, day selection, formatting
node tests/scene-test.js           # the renderer must not throw; brightness must follow the score
node tests/render-previews.js /tmp/x && bash tests/render-previews.sh /tmp/x   # regenerate screenshots
```

## Limitations

- Cloud cover and visibility only — no aerosol/dust data, so dusty evenings score high
- The west point is a fixed 0.7° longitude shift; most accurate at low-to-mid latitudes
- Heuristic thresholds; a few evenings of "was it actually good?" notes will calibrate
  `score_entry` to your city faster than any formula

## License

[MIT](LICENSE) · Pixel font: [Ark Pixel](https://github.com/TakWolf/ark-pixel-font) ([OFL](fonts/OFL.txt))
