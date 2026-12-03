#!/usr/bin/env python3
"""Write a synthetic forecast into the widget's cache, for screenshots.

The panel watches ~/.local/state/omarchy/sunset/forecast.json, so writing one
of these scenarios there makes the open panel render that evening without
touching the network. The real collector overwrites it on the next refresh.

    python3 -I tests/demo-states.py legendary
    python3 -I tests/demo-states.py --list
"""

import importlib.util
import json
import os
import sys

# Importing the extensionless collector would otherwise drop a __pycache__
# into the plugin folder, which the shell treats as a plugin change.
sys.dont_write_bytecode = True
import time
from datetime import datetime, timedelta, timezone
from importlib.machinery import SourceFileLoader

HERE = os.path.dirname(os.path.abspath(__file__))
SCRIPT = os.path.join(HERE, "..", "scripts", "sunset-forecast")

loader = SourceFileLoader("sunset_forecast", SCRIPT)
spec = importlib.util.spec_from_loader("sunset_forecast", loader)
mod = importlib.util.module_from_spec(spec)
loader.exec_module(mod)

TZ_OFFSET = 28800  # Asia/Shanghai


def make_day(date, sunset_delta_minutes, high, mid, low, west, vis, hum, rain,
             temp=24.0, offset=TZ_OFFSET):
    sunset = datetime.now().replace(second=0, microsecond=0) + timedelta(minutes=sunset_delta_minutes)
    sunset = sunset.replace(year=int(date[:4]), month=int(date[5:7]), day=int(date[8:10]))
    epoch = int(sunset.replace(tzinfo=timezone.utc).timestamp()) - offset

    score = mod.score_entry(high, mid, low, west, vis, hum, rain)
    clouds = {"high": high, "mid": mid, "low": low, "westLow": west,
              "total": round((high + mid + low) / 3)}
    weather = {"visibilityKm": vis, "humidity": hum, "rainChance": rain, "temperature": temp}

    return {
        "date": date,
        "sunrise": date + "T06:52",
        "sunset": sunset.strftime("%Y-%m-%dT%H:%M"),
        "sunsetEpoch": epoch,
        "window": {
            "start": (sunset - timedelta(minutes=30)).strftime("%H:%M"),
            "end": (sunset + timedelta(minutes=20)).strftime("%H:%M"),
            "startEpoch": epoch - 1800,
            "endEpoch": epoch + 1200,
        },
        "score": score,
        "verdict": mod.verdict_of(score),
        "clouds": clouds,
        "weather": weather,
        "factors": [
            {"key": "high", "value": high, "status": mod.status_of("high", high)},
            {"key": "mid", "value": mid, "status": mod.status_of("mid", mid)},
            {"key": "low", "value": low, "status": mod.status_of("low", low)},
            {"key": "west", "value": west, "status": mod.status_of("west", west)},
        ],
        "note": mod.note_of(score, clouds, weather),
    }


def payload(days):
    return {
        "ok": True,
        "generatedAt": int(time.time()),
        "stale": False,
        "source": "demo",
        "location": {"name": "广州", "region": "广东", "latitude": 23.1167,
                     "longitude": 113.25, "timezone": "Asia/Shanghai",
                     "detectedBy": "demo"},
        "days": days,
    }


def today():
    return datetime.now().strftime("%Y-%m-%d")


def tomorrow():
    return (datetime.now() + timedelta(days=1)).strftime("%Y-%m-%d")


SCENARIOS = {
    # name: (days, note)
    "legendary": (
        [make_day(today(), 132, 52, 34, 6, 8, 26, 55, 0, 24.5)],
        "史诗晚霞：高云 52 / 中云 34，西侧通透",
    ),
    "worth": (
        [make_day(today(), 96, 38, 22, 14, 12, 18, 66, 10, 25.5)],
        "值得一看：云层刚好，能见度一般",
    ),
    "meh": (
        [make_day(today(), 64, 18, 12, 26, 22, 14, 72, 15, 26.0)],
        "一般般：云少且有低云",
    ),
    "skip": (
        [make_day(today(), 220, 0, 0, 12, 1, 17, 64, 0, 27.5)],
        "别抱期望：万里无云",
    ),
    "west-blocked": (
        [make_day(today(), 110, 40, 28, 20, 78, 12, 75, 5, 23.0)],
        "西边低云挡光",
    ),
    "rain": (
        [make_day(today(), 78, 30, 25, 40, 35, 8, 88, 85, 22.0)],
        "有雨，光路不通",
    ),
    "passed": (
        [
            make_day(today(), -52, 30, 18, 12, 6, 17, 66, 0, 26.0),
            make_day(tomorrow(), 1390, 44, 28, 10, 10, 22, 58, 5, 25.0),
        ],
        "今晚已经过去，面板转向明天",
    ),
    "legendary-tomorrow": (
        [
            make_day(today(), -40, 24, 14, 30, 18, 12, 78, 30, 22.5),
            make_day(tomorrow(), 1402, 58, 36, 4, 5, 28, 50, 0, 26.5),
        ],
        "明天才是大戏",
    ),
}


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("-")]
    if "--list" in sys.argv or not args:
        for name, (_, note) in SCENARIOS.items():
            print("%-20s %s" % (name, note))
        return 0
    name = args[0]
    if name not in SCENARIOS:
        sys.stderr.write("unknown scenario %r\n" % name)
        return 2
    days, _ = SCENARIOS[name]
    path = mod.cache_path()
    os.makedirs(os.path.dirname(path), exist_ok=True)
    data = payload(days)
    # Write in place: replacing the inode can slip past the panel's watcher.
    with open(path, "w", encoding="utf-8") as handle:
        json.dump(data, handle, ensure_ascii=False, separators=(",", ":"))
    print(name)
    return 0


if __name__ == "__main__":
    sys.exit(main())
