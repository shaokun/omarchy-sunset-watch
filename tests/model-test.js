#!/usr/bin/env node
// Model.js tests: the collector's JSON is untrusted, so parsing must clamp,
// truncate and never throw. Run: node tests/model-test.js

const fs = require("fs")
const path = require("path")
const vm = require("vm")
const assert = require("assert")

const source = fs.readFileSync(path.join(__dirname, "..", "Model.js"), "utf8")
// QML's `.pragma library` line is not JavaScript; drop it and evaluate the rest.
const body = source.replace(/^\s*\.pragma\s+library\s*$/m, "")
const context = { console }
vm.createContext(context)
vm.runInContext(body, context)
const Model = context

const now = Date.parse("2026-12-03T12:00:00Z") / 1000

function day(overrides) {
  return Object.assign({
    date: "2026-12-03",
    sunset: "2026-12-03T17:40",
    sunsetEpoch: now + 3600 * 5,
    window: { start: "17:10", end: "18:00", startEpoch: now + 3600 * 4, endEpoch: now + 3600 * 6 },
    score: 72,
    verdict: "worth",
    clouds: { high: 40, mid: 20, low: 10, westLow: 5, total: 23 },
    weather: { visibilityKm: 20, humidity: 60, rainChance: 5, temperature: 24 },
    factors: [
      { key: "high", value: 40, status: "good" },
      { key: "mid", value: 20, status: "good" },
      { key: "low", value: 10, status: "good" },
      { key: "west", value: 5, status: "good" }
    ],
    note: ""
  }, overrides || {})
}

function payload(days) {
  return JSON.stringify({
    ok: true,
    generatedAt: now,
    stale: false,
    location: { name: "广州", region: "广东", latitude: 23.1, longitude: 113.2, timezone: "Asia/Shanghai" },
    days: days || [day()]
  })
}

// ---------------------------------------------------------------- parsing

assert.deepStrictEqual(Model.parse(""), Model.blank(), "empty input is blank")
assert.deepStrictEqual(Model.parse("not json"), Model.blank(), "garbage is blank")
assert.deepStrictEqual(Model.parse(null), Model.blank(), "null is blank")
assert.deepStrictEqual(Model.parse("[1,2,3]"), Model.blank(), "an array is not a forecast")

let state = Model.parse(payload())
assert.strictEqual(state.ok, true)
assert.strictEqual(state.days.length, 1)
assert.strictEqual(state.location.name, "广州")
assert.strictEqual(state.days[0].score, 72)

// A day without a usable sunset epoch is dropped, and with it the whole feed.
state = Model.parse(payload([day({ sunsetEpoch: "later" })]))
assert.strictEqual(state.days.length, 0)
assert.strictEqual(state.ok, false, "no usable day means not ok")

// Only three days are kept, however many arrive.
state = Model.parse(payload([day(), day(), day(), day(), day()]))
assert.strictEqual(state.days.length, Model.MAX_DAYS)

// Out-of-range numbers are clamped, not passed through.
state = Model.parse(payload([day({
  score: 900,
  clouds: { high: -50, mid: 400, low: 12.7, westLow: 5, total: 1 },
  weather: { visibilityKm: -3, humidity: 250, rainChance: -10, temperature: 300 }
})]))
assert.strictEqual(state.days[0].score, 99)
assert.strictEqual(state.days[0].clouds.high, 0)
assert.strictEqual(state.days[0].clouds.mid, 100)
assert.strictEqual(state.days[0].clouds.low, 13)
assert.strictEqual(state.days[0].weather.visibilityKm, 0)
assert.strictEqual(state.days[0].weather.humidity, 100)
assert.strictEqual(state.days[0].weather.rainChance, 0)
assert.strictEqual(state.days[0].weather.temperature, 60)

// Markup-shaped text survives as text (the QML renders it as PlainText) but
// control characters are scrubbed and long strings capped.
state = Model.parse(payload([day({ note: "<img src=x>\u0000\u001b" + "A".repeat(500) })]))
assert.ok(state.days[0].note.indexOf("<img src=x>") === 0, "markup kept as plain text")
assert.ok(!/[\u0000-\u001f]/.test(state.days[0].note), "control characters removed")
assert.ok(state.days[0].note.length <= 24, "note truncated")

// A missing fine-grained field falls back instead of becoming undefined.
// (Objects come from the vm realm, so compare their JSON, not their prototype.)
const sameJson = (a, b) => assert.strictEqual(JSON.stringify(a), JSON.stringify(b))
state = Model.parse(JSON.stringify({ ok: true, days: [{ sunsetEpoch: now + 60 }] }))
sameJson(state.days[0].clouds, { high: 0, mid: 0, low: 0, westLow: 0, total: 0 })
assert.strictEqual(state.days[0].window.start, "")

// ---------------------------------------------------------------- choosing

const tonight = Model.parse(payload([day()]))
assert.strictEqual(Model.activeDay(tonight, now * 1000).date, "2026-12-03")
assert.strictEqual(Model.isPassed(tonight.days[0], now * 1000), false)
assert.strictEqual(Model.isPassed(tonight.days[0], (now + 3600 * 6) * 1000), true)
assert.strictEqual(Model.minutesUntil(tonight.days[0], now * 1000), 300)

// After a sunset has passed, the day stays current until its window closes;
// then the next one is chosen.
const twoDays = Model.parse(payload([
  day({
    date: "2026-12-03", sunsetEpoch: now + 600,
    window: { start: "x", end: "y", startEpoch: now - 1800, endEpoch: now + 900 }
  }),
  day({
    date: "2026-12-04", sunsetEpoch: now + 86400,
    window: { start: "x", end: "y", startEpoch: now + 84600, endEpoch: now + 87600 }
  })
]))
assert.strictEqual(Model.activeDay(twoDays, (now + 500) * 1000).date, "2026-12-03",
  "still tonight before sunset")
assert.strictEqual(Model.activeDay(twoDays, (now + 800) * 1000).date, "2026-12-03",
  "still tonight inside the window")
assert.strictEqual(Model.activeDay(twoDays, (now + 1200) * 1000).date, "2026-12-04",
  "tomorrow once the window has closed")
// With both behind us, the last one stands.
assert.strictEqual(Model.activeDay(twoDays, (now + 90000) * 1000).date, "2026-12-04")
assert.strictEqual(Model.activeDay(Model.blank(), now * 1000), null)

// ---------------------------------------------------------------- formatting

assert.strictEqual(Model.fmtScore(7), "0007")
assert.strictEqual(Model.fmtScore(87), "0087")
assert.strictEqual(Model.fmtScore(100), "0100")
assert.strictEqual(Model.fmtTime("2026-12-03T17:40"), "17:40")
assert.strictEqual(Model.fmtTime("bad"), "")
assert.strictEqual(Model.fmtDate("2026-12-03T17:40"), "12.03")
assert.strictEqual(Model.pad(5, 2), "05")
assert.strictEqual(Model.pad(-5, 2), "05")

assert.strictEqual(Model.band(90), "legendary")
assert.strictEqual(Model.band(80), "legendary")
assert.strictEqual(Model.band(79), "worth")
assert.strictEqual(Model.band(65), "worth")
assert.strictEqual(Model.band(64), "meh")
assert.strictEqual(Model.band(45), "meh")
assert.strictEqual(Model.band(44), "skip")

assert.strictEqual(Model.meter(0), 0)
assert.strictEqual(Model.meter(50), 0.5)
assert.strictEqual(Model.meter(100), 1)
assert.strictEqual(Model.meter(500), 1, "meter is bounded above")
assert.strictEqual(Model.meter(-20), 0, "meter is bounded below")
assert.strictEqual(Model.meter("x"), 0)

assert.strictEqual(Model.factorStatus("bad"), "bad")
assert.strictEqual(Model.factorStatus("soft"), "soft")
assert.strictEqual(Model.factorStatus("anything"), "good")

// ---------------------------------------------------------------- staleness

assert.strictEqual(Model.isStale(Model.blank(), now * 1000, 3600), false, "no data is not stale")
assert.strictEqual(Model.isStale(tonight, now * 1000, 3600), false)
assert.strictEqual(Model.isStale(tonight, (now + 7200) * 1000, 3600), true)
const flagged = Model.parse(JSON.stringify({ ok: true, stale: true, generatedAt: now, days: [day()] }))
assert.strictEqual(Model.isStale(flagged, now * 1000, 99999), true, "the collector's own flag wins")
assert.strictEqual(Model.ageMinutes(tonight, (now + 600) * 1000), 10)

assert.strictEqual(Model.locationLabel({ name: "广州", region: "" }), "广州")
assert.strictEqual(Model.locationLabel({ name: "广州", region: "广东" }), "广州 · 广东")
assert.strictEqual(Model.locationLabel(null), "")

console.log("model tests: OK")
