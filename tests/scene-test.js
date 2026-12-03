#!/usr/bin/env node
// Scene.js tests: the pixel renderer must not throw on any forecast shape,
// and the picture must follow the score, not just the cloud count — a 20-point
// night has to look worse than an 90-point one.
// Run: node tests/scene-test.js

const fs = require("fs")
const path = require("path")
const vm = require("vm")
const assert = require("assert")

const source = fs.readFileSync(path.join(__dirname, "..", "Scene.js"), "utf8")
const body = source.replace(/^\s*\.pragma\s+library\s*$/m, "")
const context = { console }
vm.createContext(context)
vm.runInContext(body, context)
const Scene = context

// A canvas 2D stand-in that rasterises fillRect calls into a pixel map, so the
// test can ask "how bright is this screen" instead of trusting the code.
function raster(width, height) {
  const pixels = new Map()
  const ctx = {
    _fill: "#000000",
    clearRect() { pixels.clear() },
    fillRect(x, y, w, h) {
      for (let py = Math.round(y); py < Math.round(y + h); py++) {
        for (let px = Math.round(x); px < Math.round(x + w); px++) {
          pixels.set(px + "," + py, ctx._fill)
        }
      }
    },
    get fillStyle() { return ctx._fill },
    set fillStyle(value) { ctx._fill = value }
  }
  return {
    ctx,
    count(color) {
      let n = 0
      for (const value of pixels.values()) if (value === color) n++
      return n
    },
    colors() { return new Set(pixels.values()) },
    // Mean luma of everything drawn, 0..255. This is what "looks dull" means
    // when reduced to a number.
    brightness() {
      let sum = 0, n = 0
      for (const value of pixels.values()) {
        const luma = lumaOf(value)
        if (luma === null) continue
        sum += luma
        n++
      }
      return n === 0 ? 0 : sum / n
    },
    brightest() {
      let best = 0
      for (const value of pixels.values()) {
        const luma = lumaOf(value)
        if (luma !== null && luma > best) best = luma
      }
      return best
    }
  }
}

function lumaOf(hex) {
  const m = /^#([0-9a-f]{6})$/i.exec(String(hex))
  if (!m) return null
  const r = parseInt(m[1].slice(0, 2), 16)
  const g = parseInt(m[1].slice(2, 4), 16)
  const b = parseInt(m[1].slice(4, 6), 16)
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function scene(data, width, height) {
  const canvas = raster(width || 424, height || 140)
  Scene.paintScene(canvas.ctx, width || 424, height || 140, data)
  return canvas
}

// ---------------------------------------------------------------- robustness

const edgeCases = [
  {},
  { clouds: {} },
  { clouds: { high: 0, mid: 0, low: 0, westLow: 0, total: 0 } },
  { clouds: { high: 100, mid: 100, low: 100, westLow: 100, total: 100 } },
  { clouds: { high: -20, mid: 500, low: "x", westLow: null } },
  { date: "2026-12-03", clouds: { high: 40, mid: 20, low: 5, westLow: 5 } },
  { date: "", clouds: { high: 40 } },
  { band: "legendary", clouds: { high: 45 } },
  { band: "nonsense", score: 70, clouds: { high: 30 } },
  null
]
for (const data of edgeCases) {
  assert.doesNotThrow(() => scene(data), "paints " + JSON.stringify(data))
}

// Degenerate sizes must not divide by zero or loop forever.
for (const [w, h] of [[1, 1], [4, 4], [12, 8]]) {
  assert.doesNotThrow(() => {
    const canvas = raster(w, h)
    Scene.paintScene(canvas.ctx, w, h, { clouds: { high: 30 } })
  }, "paints at " + w + "x" + h)
}
for (const band of ["legendary", "worth", "meh", "skip", "none", undefined]) {
  assert.doesNotThrow(() => {
    const canvas = raster(20, 20)
    Scene.paintIcon(canvas.ctx, 20, 20, band ? { band: band } : null)
  }, "icon for " + band)
}

// ---------------------------------------------------------------- the mood

const clouds = { high: 45, mid: 30, low: 5, westLow: 5 }
const legendary = scene({ date: "d", score: 90, band: "legendary", clouds: clouds })
const worth = scene({ date: "d", score: 70, band: "worth", clouds: clouds })
const meh = scene({ date: "d", score: 50, band: "meh", clouds: clouds })
const skip = scene({ date: "d", score: 20, band: "skip", clouds: clouds })

// Same sky, different score: the picture has to get darker and duller.
assert.ok(legendary.brightness() > worth.brightness(),
  "legendary must be brighter than worth")
assert.ok(worth.brightness() > meh.brightness(),
  "worth must be brighter than meh")
assert.ok(meh.brightness() > skip.brightness(),
  "meh must be brighter than skip")
assert.ok(legendary.brightest() > meh.brightest() + 40,
  "a skip night has no bright core anywhere")
assert.ok(legendary.brightest() >= 240, "a legendary night has near-white fire")

// The band alone decides the ramp, so two different scores in one band agree
// and the same score in another band does not.
const legendaryLow = scene({ date: "d", band: "legendary", clouds: clouds })
assert.strictEqual(legendary.brightness(), legendaryLow.brightness(),
  "the band, not the raw score, picks the palette")
assert.notStrictEqual(skip.brightness(), legendary.brightness())

// A clean sky has its own look: brighter than a murky one, darker than fire.
const clearSky = scene({ date: "d", score: 32, band: "skip", note: "clear-sky", clouds: { high: 0, mid: 0, low: 5, westLow: 0 } })
const murk = scene({ date: "d", score: 32, band: "skip", note: "low-blocked", clouds: { high: 5, mid: 5, low: 55, westLow: 20 } })
assert.ok(clearSky.brightness() > murk.brightness(),
  "a clean sky is cleaner than an overcast one")
assert.ok(clearSky.brightness() < legendary.brightness(),
  "a clean sky is still not a fire-cloud night")

// A night with no data is a dark screen, not a sunset.
const blank = scene({ date: "", clouds: {} })
assert.ok(blank.brightness() < 40, "an empty screen stays dark")

// ---------------------------------------------------------------- the data

// More high cloud means more chips in the sky band, on any mood.
const few = scene({ date: "d2", band: "worth", clouds: { high: 10, mid: 0, low: 0, westLow: 0 } })
const many = scene({ date: "d2", band: "worth", clouds: { high: 90, mid: 0, low: 0, westLow: 0 } })
assert.ok(many.count("#fcfcfc") > few.count("#fcfcfc"),
  "high cloud count follows the data")

// A western bank over the sun dims it and shows up as a dark mass.
const open = scene({ date: "d3", band: "legendary", clouds: { high: 40, mid: 20, low: 0, westLow: 0 } })
const blocked = scene({ date: "d3", band: "legendary", clouds: { high: 40, mid: 20, low: 0, westLow: 100 } })
assert.ok(blocked.count("#fcfcfc") < open.count("#fcfcfc"), "the bank covers the disc")
assert.ok(blocked.count("#150a24") > 0, "the bank itself is drawn dark")

// Rain is drawn as streaks, and only when the note says so.
const dry = scene({ date: "d5", band: "skip", clouds: { high: 30, mid: 30, low: 40, westLow: 40 } })
const wet = scene({ date: "d5", band: "skip", note: "rain", clouds: { high: 30, mid: 30, low: 40, westLow: 40 } })
assert.ok(wet.colors().has("rgba(150, 165, 190, 0.55)"), "rain streaks are drawn")
assert.ok(!dry.colors().has("rgba(150, 165, 190, 0.55)"), "no rain without the note")

// Same data, same picture: the scene must be stable between repaints.
const a = scene({ date: "d4", band: "worth", clouds: { high: 50, mid: 30, low: 10, westLow: 5 } })
const b = scene({ date: "d4", band: "worth", clouds: { high: 50, mid: 30, low: 10, westLow: 5 } })
assert.strictEqual(a.brightness(), b.brightness(), "deterministic for a given date")

// Every fill is one of the declared palette entries.
const declared = new Set([].concat(
  ...Object.values(Scene.RAMPS), ...Object.values(Scene.SUN),
  ["#0a0514", "#2b1740", "#3c28a0", "#d82800", "#f8b800", "#f87858", "#fcfcfc",
   "#8a8496", "#5c6070", "#7a6a70", "#4a4e58", "#22242c", "#2e313a", "#241531",
   "#150a24", "#333844", "#5a4a4e", "#160b26", "#0c0e16", "#1b0f3a", "#141824",
   "#6a5a48", "#4a3f40", "#e45c10", "rgba(150, 165, 190, 0.55)", "rgba(0, 0, 0, 0.10)"]
))
for (const mood of [legendary, worth, meh, skip, blank]) {
  for (const color of mood.colors()) {
    assert.ok(declared.has(color), "unexpected colour in the scene: " + color)
  }
}

// ---------------------------------------------------------------- the icon

const legendIcon = raster(20, 20)
Scene.paintIcon(legendIcon.ctx, 20, 20, { band: "legendary" })
const skipIcon = raster(20, 20)
Scene.paintIcon(skipIcon.ctx, 20, 20, { band: "skip" })
assert.ok(legendIcon.brightest() > 240, "a legendary night lights the icon")
assert.ok(skipIcon.brightest() < 160, "a skip night is a grey disc")

// ---------------------------------------------------------------- skylines

// Data integrity: every bitmap is a clean 105×13 grid over the small charset;
// city entries match by alias, country entries by ISO code.
for (const list of [Scene.SKYLINES.cities, Scene.SKYLINES.countries]) {
  for (const entry of list) {
    assert.strictEqual(entry.rows.length, 16, entry.name + " has 16 rows")
    for (const row of entry.rows) {
      assert.strictEqual(row.length, 105, entry.name + " rows are 105 wide")
      assert.ok(/^[.#wor]*$/.test(row), entry.name + " uses only . # w o r")
    }
    // Every art is bottom-anchored: its ground row must sit on the horizon.
    assert.strictEqual(entry.rows[15][0], "#", entry.name + " ground row filled")
  }
}
for (const city of Scene.SKYLINES.cities) {
  assert.ok(city.aliases.length > 0, city.name + " has aliases")
  assert.strictEqual(city.code, null, city.name + " is a city entry")
}
for (const country of Scene.SKYLINES.countries) {
  assert.ok(/^[A-Z]{2}$/.test(country.code), country.code + " is an ISO code")
  assert.strictEqual(country.aliases.length, 0, country.name + " has no aliases")
}

// The fallback chain: city name (any casing, whitespace ignored), then country
// code, then null.
assert.strictEqual(Scene.pickSkyline("广州", "").name, Scene.SKYLINES.cities[0].name)
assert.ok(Scene.pickSkyline("guangzhou", ""), "english alias matches")
assert.ok(Scene.pickSkyline("  GuangZhou  ", ""), "casing and whitespace ignored")
assert.strictEqual(Scene.pickSkyline("佛山", "cn").code, "CN")
assert.strictEqual(Scene.pickSkyline("佛山", "CN").code, "CN")
assert.strictEqual(Scene.pickSkyline("", "CN").code, "CN")
assert.strictEqual(Scene.pickSkyline("nowhere", "ZZ"), null)
assert.strictEqual(Scene.pickSkyline("", ""), null)
assert.strictEqual(Scene.pickSkyline(null, null), null)

// The popup renders the matched art deterministically, and "Generic" keeps the
// procedural skyline even for a known city.
const gzData = { date: "d9", score: 90, band: "legendary", note: "fire",
  location: "广州", countryCode: "CN", clouds: { high: 50, mid: 30, low: 5, westLow: 5 } }
const gz1 = scene(gzData)
const gz2 = scene(gzData)
assert.strictEqual(gz1.brightness(), gz2.brightness(), "city skyline is deterministic")
const gzGeneric = scene(Object.assign({}, gzData, { skylineMode: "Generic" }))
assert.notStrictEqual(gz1.brightness(), gzGeneric.brightness(),
  "the hand-drawn skyline differs from the procedural one")

console.log("scene tests: OK")
