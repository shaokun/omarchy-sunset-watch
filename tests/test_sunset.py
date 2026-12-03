#!/usr/bin/env python3
"""Scoring and parsing tests for the Sunset Watch collector.

Run: python3 -I tests/test_sunset.py
"""

import importlib.util
import os
import sys

# Importing the extensionless collector would otherwise drop a __pycache__
# into the plugin folder, which the shell treats as a plugin change.
sys.dont_write_bytecode = True
import unittest
from datetime import datetime, timezone
from importlib.machinery import SourceFileLoader

HERE = os.path.dirname(os.path.abspath(__file__))
SCRIPT = os.path.join(HERE, "..", "scripts", "sunset-forecast")

# The collector has no .py suffix, so it needs an explicit loader.
loader = SourceFileLoader("sunset_forecast", SCRIPT)
spec = importlib.util.spec_from_loader("sunset_forecast", loader)
mod = importlib.util.module_from_spec(spec)
loader.exec_module(mod)


class ScoreTest(unittest.TestCase):
    def test_textbook_fire_cloud_scores_high(self):
        score = mod.score_entry(
            high=45, mid=30, low=5, west_low=5,
            visibility_km=25, humidity=55, rain=0,
        )
        self.assertGreaterEqual(score, 80)
        self.assertEqual(mod.verdict_of(score), "legendary")

    def test_image_hopeful_day_is_worth_it(self):
        score = mod.score_entry(
            high=30, mid=20, low=10, west_low=12,
            visibility_km=18, humidity=65, rain=5,
        )
        self.assertGreaterEqual(score, 65)

    def test_clear_sky_is_boring(self):
        score = mod.score_entry(
            high=0, mid=0, low=5, west_low=0,
            visibility_km=25, humidity=60, rain=0,
        )
        self.assertLess(score, 45)
        self.assertEqual(mod.verdict_of(score), "skip")

    def test_low_cloud_bank_kills_it(self):
        score = mod.score_entry(
            high=40, mid=30, low=80, west_low=75,
            visibility_km=10, humidity=80, rain=20,
        )
        self.assertLessEqual(score, 20)

    def test_rain_penalty_is_bounded(self):
        score = mod.score_entry(
            high=40, mid=30, low=5, west_low=5,
            visibility_km=25, humidity=60, rain=100,
        )
        self.assertGreaterEqual(score, 0)
        self.assertLessEqual(score, 99)


class DayTest(unittest.TestCase):
    def hourly(self):
        times = ["2026-12-03T16:00", "2026-12-03T17:00", "2026-12-03T18:00"]
        return {
            "time": times,
            "cloud_cover": [10, 20, 30],
            "cloud_cover_low": [5, 6, 7],
            "cloud_cover_mid": [10, 20, 30],
            "cloud_cover_high": [40, 50, 60],
            "visibility": [20000, 22000, 24000],
            "relative_humidity_2m": [60, 62, 64],
            "precipitation_probability": [0, 5, 10],
            "temperature_2m": [25, 24, 23],
        }

    def test_build_day_uses_the_sunset_hour(self):
        day = mod.build_day(self.hourly(), self.hourly(), "2026-12-03T06:50",
                            "2026-12-03T17:40", 28800)
        self.assertEqual(day["date"], "2026-12-03")
        self.assertEqual(day["window"]["start"], "17:10")
        self.assertEqual(day["window"]["end"], "18:00")
        self.assertGreater(day["clouds"]["high"], 40)
        self.assertEqual(len(day["factors"]), 4)

    def test_sunset_epoch_respects_the_offset(self):
        day = mod.build_day(self.hourly(), self.hourly(), "", "2026-12-03T17:40", 28800)
        expected = int(datetime(2026, 12, 3, 17, 40, tzinfo=timezone.utc).timestamp()) - 28800
        self.assertEqual(day["sunsetEpoch"], expected)

    def test_west_cloud_is_read_from_the_west_point(self):
        west = self.hourly()
        west["cloud_cover_low"] = [60, 70, 80]
        day = mod.build_day(self.hourly(), west, "", "2026-12-03T17:40", 28800)
        self.assertGreaterEqual(day["clouds"]["westLow"], 60)
        self.assertLess(day["clouds"]["low"], 20)

    def test_missing_sunset_hour_is_an_error(self):
        with self.assertRaises(ValueError):
            mod.build_day(self.hourly(), self.hourly(), "", "2026-12-03T20:00", 28800)

    def test_band_fit_is_full_inside_the_band(self):
        self.assertEqual(mod.band_fit(40, 20, 65, 35), 35)
        self.assertEqual(mod.band_fit(95, 20, 65, 35, above=20.0), 0)
        self.assertGreater(mod.band_fit(15, 20, 65, 35), 0)

    def test_solid_overcast_is_not_meh(self):
        # A full high-cloud lid: nothing to paint, nothing to light.
        score = mod.score_entry(
            high=95, mid=0, low=5, west_low=5,
            visibility_km=20, humidity=70, rain=0,
        )
        self.assertLess(score, 45)


class VerdictTest(unittest.TestCase):
    def test_thresholds(self):
        self.assertEqual(mod.verdict_of(95), "legendary")
        self.assertEqual(mod.verdict_of(80), "legendary")
        self.assertEqual(mod.verdict_of(79), "worth")
        self.assertEqual(mod.verdict_of(65), "worth")
        self.assertEqual(mod.verdict_of(64), "meh")
        self.assertEqual(mod.verdict_of(45), "meh")
        self.assertEqual(mod.verdict_of(44), "skip")


class SecureCacheTest(unittest.TestCase):
    def setUp(self):
        import shutil
        import tempfile
        self.base = tempfile.mkdtemp(prefix="sunset-secure-test-")
        self.addCleanup(shutil.rmtree, self.base, ignore_errors=True)

    def path(self, name="cache.json"):
        return os.path.join(self.base, name)

    def test_missing_cache_reports_ok(self):
        # Absent caches have nothing to secure and must not block loading.
        self.assertTrue(mod.secure_cache(self.path()))

    def test_world_readable_cache_is_tightened_and_verified(self):
        os.makedirs(self.base, mode=0o755, exist_ok=True)
        with open(self.path(), "w") as handle:
            handle.write("{}")
        os.chmod(self.path(), 0o644)
        self.assertTrue(mod.secure_cache(self.path()))
        self.assertEqual(os.stat(self.path()).st_mode & 0o777, 0o600)
        self.assertEqual(os.stat(self.base).st_mode & 0o777, 0o700)

    def test_unrepairable_cache_is_refused(self):
        # A chmod failure (e.g. a cache owned by another account) must be
        # reported, not swallowed: the caller refuses to read the file.
        import shutil
        from unittest import mock
        os.makedirs(self.base, mode=0o755, exist_ok=True)
        with open(self.path(), "w") as handle:
            handle.write("{}")
        os.chmod(self.path(), 0o644)
        with mock.patch("os.chmod", side_effect=PermissionError(1, "denied")):
            self.assertFalse(mod.secure_cache(self.path()))


if __name__ == "__main__":
    unittest.main(verbosity=2)
