#!/usr/bin/env node
// Renders the Sunset Watch popup for each forecast scenario straight from the
// plugin's own renderer (Scene.js + Model.js + zh-CN strings) — no shell, no
// screenshots, no demo hooks, no changes to the plugin itself.
//
//   node tests/render-previews.js <out-dir>
//
// Writes <out-dir>/base-<name>.png (every rectangle) plus texts-<name>.json
// (the strings, positioned). Composing text needs a font rasteriser, so
// tests/render-previews.sh finishes the job with ImageMagick.

const fs = require("fs")
const path = require("path")
const vm = require("vm")
const zlib = require("zlib")

const PLUGIN = path.join(__dirname, "..")

function loadJs(file) {
  const src = fs.readFileSync(file, "utf8").replace(/^\s*\.pragma\s+library\s*$/m, "")
  const ctx = { console }
  vm.createContext(ctx)
  vm.runInContext(src, ctx)
  return ctx
}

const Scene = loadJs(path.join(PLUGIN, "Scene.js"))
const Model = loadJs(path.join(PLUGIN, "Model.js"))
const zh = JSON.parse(fs.readFileSync(path.join(PLUGIN, "i18n", "zh-CN.json"), "utf8"))
const t = (key, ...args) => {
  let s = zh[key] || key
  args.forEach((v, i) => { s = s.replace("%" + (i + 1), String(v)) })
  return s
}

// ---------------------------------------------------------------- palette
// Mirrors Panel.qml; keep the two in step.
const P = {
  card: "#191926",
  ink: "#090414",
  cream: "#fcfcfc",
  gold: "#f8b800",
  orange: "#e45c10",
  red: "#d82800",
  coral: "#f87858",
  violet: "#3c28a0",
  muted: "#8b7aa8",
  edge: "#2b1740",
  shadow: "#5c0a00",
  dim: "#6b5a7a"
}
const bandColor = (score) => score >= 80 ? P.gold : score >= 65 ? P.coral : score >= 45 ? P.muted : P.dim
const factorTone = (status) => status === "bad" ? P.red : status === "soft" ? P.orange : P.gold

// ---------------------------------------------------------------- raster

function parseColor(c) {
  const hex = /^#([0-9a-f]{6})$/i.exec(c)
  if (hex) return [parseInt(hex[1].slice(0, 2), 16), parseInt(hex[1].slice(2, 4), 16), parseInt(hex[1].slice(4, 6), 16), 1]
  const rgba = /^rgba?\(([\d.]+)[, ]+([\d.]+)[, ]+([\d.]+)(?:[, ]+([\d.]+))?\)$/i.exec(c)
  if (rgba) return [Number(rgba[1]), Number(rgba[2]), Number(rgba[3]), rgba[4] === undefined ? 1 : Number(rgba[4])]
  throw new Error("bad colour " + c)
}

function Raster(width, height) {
  const px = Buffer.alloc(width * height * 4, 0)
  const inside = (x, y) => x >= 0 && y >= 0 && x < width && y < height
  return {
    width, height, px,
    blend(x, y, rgba) {
      if (!inside(x, y)) return
      const i = (y * width + x) * 4
      const a = rgba[3]
      const oldA = px[i + 3] / 255
      const outA = a + oldA * (1 - a)
      if (outA <= 0) return
      for (let c = 0; c < 3; c++) {
        px[i + c] = Math.round((rgba[c] * a + px[i + c] * oldA * (1 - a)) / outA)
      }
      px[i + 3] = Math.round(outA * 255)
    },
    fillRect(x, y, w, h, color) {
      const rgba = parseColor(color)
      const x0 = Math.max(0, Math.round(x)), y0 = Math.max(0, Math.round(y))
      const x1 = Math.min(width, Math.round(x + w)), y1 = Math.min(height, Math.round(y + h))
      for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) this.blend(xx, yy, rgba)
    },
    clearRect(x, y, w, h) {
      const x0 = Math.max(0, Math.round(x)), y0 = Math.max(0, Math.round(y))
      const x1 = Math.min(width, Math.round(x + w)), y1 = Math.min(height, Math.round(y + h))
      for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) {
        const i = (yy * width + xx) * 4
        px[i] = px[i + 1] = px[i + 2] = px[i + 3] = 0
      }
    },
    // A translated 2D-context shim, so Scene.js can paint at an offset.
    ctxAt(ox, oy) {
      const r = this
      return {
        _fill: "#000000",
        get fillStyle() { return r._fill },
        set fillStyle(v) { r._fill = v },
        clearRect(x, y, w, h) { r.fillRect(ox + x, oy + y, w, h, P.ink) },
        fillRect(x, y, w, h) { r.fillRect(ox + x, oy + y, w, h, r._fill) }
      }
    },
    toPNG() { return encodePNG(this) }
  }
}

function crc32(buf) {
  if (typeof zlib.crc32 === "function") return zlib.crc32(buf) >>> 0
  let table = crc32.table
  if (!table) {
    table = crc32.table = []
    for (let n = 0; n < 256; n++) {
      let c = n
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
      table[n] = c >>> 0
    }
  }
  let c = 0xffffffff
  for (let i = 0; i < buf.length; i++) c = table[(c ^ buf[i]) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

function chunk(type, data) {
  const head = Buffer.alloc(4)
  head.writeUInt32BE(data.length)
  const body = Buffer.concat([Buffer.from(type, "ascii"), data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(body))
  return Buffer.concat([head, body, crc])
}

function encodePNG(raster) {
  const { width, height, px } = raster
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8   // bit depth
  ihdr[9] = 6   // RGBA
  const raw = Buffer.alloc((width * 4 + 1) * height)
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0 // filter: none
    px.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4)
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", zlib.deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0))
  ])
}

// ---------------------------------------------------------------- scenarios
// Cloud numbers were fed through scripts/sunset-forecast's own scorer; the
// score/verdict/note here are its answers, not invented ones.
const TODAY = "2026-12-03"
const SC = 2 // preview scale: 2 device px per logical px

const scenarios = [
  {
    name: "legendary", sunset: "17:40", inMinutes: 150, score: 94, note: "fire",
    location: "广州", countryCode: "CN",
    clouds: { high: 52, mid: 34, low: 6, westLow: 8 },
    weather: { visibilityKm: 26, humidity: 55, rainChance: 0 }
  },
  {
    name: "worth", sunset: "17:40", inMinutes: 130, score: 77, note: "",
    location: "广州", countryCode: "CN",
    clouds: { high: 15, mid: 42, low: 14, westLow: 18 },
    weather: { visibilityKm: 19, humidity: 62, rainChance: 8 }
  },
  {
    name: "meh", sunset: "17:40", inMinutes: 95, score: 48, note: "",
    location: "广州", countryCode: "CN",
    clouds: { high: 20, mid: 25, low: 28, westLow: 25 },
    weather: { visibilityKm: 15, humidity: 72, rainChance: 15 }
  },
  {
    name: "clear", sunset: "17:40", inMinutes: 150, score: 32, note: "clear-sky",
    location: "广州", countryCode: "CN",
    clouds: { high: 0, mid: 0, low: 12, westLow: 1 },
    weather: { visibilityKm: 17.3, humidity: 64, rainChance: 0 }
  },
  {
    name: "lowblocked", sunset: "17:40", inMinutes: 140, score: 24, note: "low-blocked",
    location: "广州", countryCode: "CN",
    clouds: { high: 22, mid: 22, low: 53, westLow: 26 },
    weather: { visibilityKm: 11.5, humidity: 73, rainChance: 6 }
  },
  {
    name: "westblocked", sunset: "17:40", inMinutes: 110, score: 0, note: "west-blocked",
    location: "广州", countryCode: "CN",
    clouds: { high: 40, mid: 28, low: 20, westLow: 78 },
    weather: { visibilityKm: 12, humidity: 75, rainChance: 5 }
  },
  {
    name: "rain", sunset: "17:40", inMinutes: 78, score: 0, note: "rain",
    location: "广州", countryCode: "CN",
    clouds: { high: 30, mid: 25, low: 40, westLow: 35 },
    weather: { visibilityKm: 8, humidity: 88, rainChance: 85 }
  },
  {
    name: "nodata", sunset: "", inMinutes: 0, score: 0, note: "",
    location: "", countryCode: "",
    clouds: {}, weather: null, empty: true
  }
]

function factorsOf(clouds) {
  const status = (kind, v) => {
    if (kind === "high") return v >= 20 && v <= 65 ? "good" : v >= 10 && v <= 80 ? "soft" : "bad"
    if (kind === "mid") return v >= 10 && v <= 55 ? "good" : v <= 75 ? "soft" : "bad"
    return v < 15 ? "good" : v < 30 ? "soft" : "bad"
  }
  return [
    { key: "high", value: clouds.high || 0, status: status("high", clouds.high || 0) },
    { key: "mid", value: clouds.mid || 0, status: status("mid", clouds.mid || 0) },
    { key: "low", value: clouds.low || 0, status: status("low", clouds.low || 0) },
    { key: "west", value: clouds.westLow || 0, status: status("west", clouds.westLow || 0) }
  ]
}

// ---------------------------------------------------------------- card

const CONTENT_W = 424 * SC
const SCENE_H = 140 * SC
const PAD = 14 * SC
const GAP = 10 * SC

function buildCard(scenario) {
  const band = scenario.empty ? "none" : Model.band(scenario.score)
  const frame = scenario.empty ? P.violet : bandColor(scenario.score)
  const verdict = scenario.empty ? "" : t("panel.verdict." + band)
  const factors = factorsOf(scenario.clouds)

  const borderWidth = 2 * SC
  const width = CONTENT_W + PAD * 2 + borderWidth * 2
  const headH = 16 * SC
  const scoreboardH = 78 * SC
  // The empty screen has no meters, weather or note rows to reserve.
  const metersH = scenario.empty ? 0 : factors.length * (7 * SC) + (factors.length - 1) * (5 * SC)
  const hasNote = !scenario.empty && !!scenario.note
  const weatherH = scenario.empty ? 0 : SC + GAP * 2
  const noteH = hasNote ? SC + GAP : 0
  const height = PAD + headH + GAP + (SCENE_H + borderWidth * 2) + GAP + scoreboardH + GAP +
    metersH + (scenario.empty ? 0 : GAP) + weatherH + noteH + 2 + GAP + (12 * SC) + PAD

  const r = Raster(width, height)
  r.fillRect(0, 0, width, height, P.card)
  // The frame: Border.flat(frameColor, 2) on the real panel.
  r.fillRect(0, 0, width, borderWidth, frame)
  r.fillRect(0, height - borderWidth, width, borderWidth, frame)
  r.fillRect(0, 0, borderWidth, height, frame)
  r.fillRect(width - borderWidth, 0, borderWidth, height, frame)

  const left = PAD + borderWidth
  const right = width - PAD - borderWidth
  const texts = []
  // Pointsize is stored logical and emitted device, like every coordinate.
  const text = (x, y, ps, color, str, align) => texts.push({ x, y, ps: ps * SC, color, text: str, align: align || "left" })
  const px = (n) => n * SC
  let y = PAD + borderWidth

  // ---- header ----
  r.fillRect(left, y + px(5), 6 * SC, 6 * SC, frame)
  text(left + px(14), y, 12, P.cream, t("panel.title"))
  const loc = (scenario.empty ? "" : "广州") + (scenario.empty ? "" : " · ") + Model.fmtDate(TODAY)
  if (!scenario.empty) text(right, y, 12, P.muted, loc, "right")
  y += headH + GAP

  // ---- screen ----
  r.fillRect(left, y, CONTENT_W, SCENE_H + borderWidth * 2, P.ink)
  r.fillRect(left, y, CONTENT_W, borderWidth, P.violet)
  r.fillRect(left, y + SCENE_H + borderWidth, CONTENT_W, borderWidth, P.violet)
  r.fillRect(left, y, borderWidth, SCENE_H + borderWidth * 2, P.violet)
  r.fillRect(left + CONTENT_W - borderWidth, y, borderWidth, SCENE_H + borderWidth * 2, P.violet)
  const sceneData = {
    date: scenario.empty ? "" : TODAY,
    clouds: scenario.clouds,
    score: scenario.score,
    band: scenario.empty ? "none" : band,
    note: scenario.note || "",
    location: scenario.location || "",
    countryCode: scenario.countryCode || ""
  }
  Scene.paintScene(r.ctxAt(left + borderWidth, y + borderWidth), CONTENT_W, SCENE_H, sceneData)
  if (scenario.empty) text(left + CONTENT_W / 2, y + SCENE_H / 2 - px(6), 12, P.coral, t("panel.waiting"), "center")
  y += SCENE_H + borderWidth * 2 + GAP

  // ---- scoreboard ----
  text(left, y, 12, P.muted, t("panel.score"))
  const digits = scenario.empty ? "----" : Model.fmtScore(scenario.score)
  const digitsY = y + px(18)
  if (!scenario.empty) text(left + px(2), digitsY + px(2), 36, P.shadow, digits)
  text(left, digitsY, 36, scenario.empty ? P.muted : bandColor(scenario.score), digits)
  // /100 sits at the digits' baseline, right after their last glyph
  // (4 monospaced glyphs at half-em advance).
  text(left + px(74), digitsY + px(38), 12, P.muted, "/100")
  if (!scenario.empty) {
    const minutes = scenario.inMinutes
    const countdown = minutes >= 90
      ? Math.floor(minutes / 60) + "h" + Model.pad(minutes % 60, 2)
      : t("panel.in", minutes)
    text(right, y + px(6), 24, bandColor(scenario.score), verdict, "right")
    text(right, y + px(46), 12, P.cream,
      t("panel.sunsetLabel") + " " + scenario.sunset + "   " + countdown, "right")
    text(right, y + px(66), 12, P.muted,
      t("panel.window", scenario.sunset === "17:40" ? "17:10" : "--:--", "18:00"), "right")
  }
  y += scoreboardH + GAP

  // ---- cloud meters ----
  if (!scenario.empty) {
    for (const factor of factors) {
      const valueRight = right
      text(right - px(40), y - px(1), 12, factorTone(factor.status),
        factor.value + "%", "right")
      const cells = 14
      const filled = Math.round(Model.meter(factor.value) * cells)
      const meterW = right - px(50) - (left + px(62))
      const cellW = Math.floor((meterW - (cells - 1) * 2 * SC) / cells)
      for (let i = 0; i < cells; i++) {
        r.fillRect(left + px(62) + i * (cellW + 2 * SC), y, cellW, 7 * SC,
          i < filled ? factorTone(factor.status) : P.edge)
      }
      text(left, y - px(1), 12, P.muted, t("panel.factor." + factor.key))
      void valueRight
      y += 7 * SC + 5 * SC
    }
    y += GAP - 5 * SC

    // ---- weather + note ----
    text(left, y, 12, P.muted, t("panel.weather",
      scenario.weather.visibilityKm, scenario.weather.humidity, scenario.weather.rainChance))
    y += SC + GAP * 2
    if (hasNote) {
      const alarming = scenario.note === "rain" || scenario.note === "west-blocked" || scenario.note === "low-blocked"
      text(left, y, 12, alarming ? P.coral : P.gold, (alarming ? "! " : "> ") + t("panel.note." + scenario.note))
      y += SC + GAP
    }
  }

  // ---- divider ----
  const dashes = 44
  const dashW = Math.max(1, Math.floor((CONTENT_W - (dashes - 1) * 3 * SC) / dashes))
  for (let i = 0; i < dashes; i++) {
    r.fillRect(left + i * (dashW + 3 * SC), y, dashW, 2, i % 4 === 0 ? frame : P.edge)
  }
  y += 2 + GAP

  // ---- footer ----
  const footer = scenario.empty
    ? t("panel.hint")
    : t("panel.hint")
  text(left, y, 12, P.muted, footer)
  text(right, y, 12, P.muted, "R")

  return { raster: r, texts }
}

// ---------------------------------------------------------------- main

const outDir = process.argv[2] || "/tmp/sunset-previews"
fs.mkdirSync(outDir, { recursive: true })

for (const scenario of scenarios) {
  const { raster, texts } = buildCard(scenario)
  const base = path.join(outDir, "base-" + scenario.name + ".png")
  fs.writeFileSync(base, raster.toPNG())
  fs.writeFileSync(path.join(outDir, "texts-" + scenario.name + ".json"),
    JSON.stringify({ base, font: path.join(PLUGIN, "fonts", "ark-pixel-12px-monospaced-zh_hans.ttf"), texts }, null, 2))
  console.log("rendered", scenario.name, raster.width + "x" + raster.height)
}

// Bar icon strip: the glyph at 3x, one per band, drawn by paintIcon itself.
{
  const bands = ["legendary", "worth", "meh", "skip", "clear"]
  const cell = 3, icon = 14, pad = 6
  const strip = Raster((icon * cell + pad * 2) * bands.length + pad * 2, icon * cell + pad * 4 + 14)
  strip.fillRect(0, 0, strip.width, strip.height, P.card)
  bands.forEach((band, i) => {
    const ox = pad * 2 + i * (icon * cell + pad * 2)
    Scene.paintIcon(strip.ctxAt(ox, pad * 2), icon * cell, icon * cell, { band })
    strip.texts = strip.texts || []
  })
  fs.writeFileSync(path.join(outDir, "base-icons.png"), strip.toPNG())
  fs.writeFileSync(path.join(outDir, "texts-icons.json"), JSON.stringify({
    base: path.join(outDir, "base-icons.png"),
    font: path.join(PLUGIN, "fonts", "ark-pixel-12px-monospaced-zh_hans.ttf"),
    texts: bands.map((band, i) => ({
      x: pad * 2 + i * (icon * cell + pad * 2) + (icon * cell) / 2,
      y: icon * cell + pad * 2 + 2, ps: 10, color: P.muted, text: band, align: "center"
    }))
  }, null, 2))
  console.log("rendered icons strip")
}
