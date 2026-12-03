#!/usr/bin/env node
// Renders every hand-drawn skyline (cities, then countries) onto the clean-sky
// scene, so all of them can be reviewed side by side.
//
//   node tests/render-skylines.js <out-dir>
//
// Writes <out-dir>/skyline-<key>.png plus <out-dir>/skylines.json (a manifest
// for the ImageMagick labeling step in render-skylines.sh).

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
const P = { card: "#191926", ink: "#090414", violet: "#3c28a0", cream: "#fcfcfc", muted: "#8b7aa8" }

// Same raster/encoder as render-previews.js; kept self-contained so the two
// tools can evolve independently.
function parseColor(c) {
  const hex = /^#([0-9a-f]{6})$/i.exec(c)
  if (hex) return [parseInt(hex[1].slice(0, 2), 16), parseInt(hex[1].slice(2, 4), 16), parseInt(hex[1].slice(4, 6), 16), 1]
  const rgba = /^rgba?\(([\d.]+)[, ]+([\d.]+)[, ]+([\d.]+)(?:[, ]+([\d.]+))?\)$/i.exec(c)
  if (rgba) return [Number(rgba[1]), Number(rgba[2]), Number(rgba[3]), rgba[4] === undefined ? 1 : Number(rgba[4])]
  throw new Error("bad colour " + c)
}

function Raster(width, height) {
  const px = Buffer.alloc(width * height * 4, 0)
  return {
    width, height, px,
    blend(x, y, rgba) {
      if (x < 0 || y < 0 || x >= width || y >= height) return
      const i = (y * width + x) * 4
      const a = rgba[3], oldA = px[i + 3] / 255
      const outA = a + oldA * (1 - a)
      if (outA <= 0) return
      for (let c = 0; c < 3; c++) px[i + c] = Math.round((rgba[c] * a + px[i + c] * oldA * (1 - a)) / outA)
      px[i + 3] = Math.round(outA * 255)
    },
    fillRect(x, y, w, h, color) {
      const rgba = parseColor(color)
      const x0 = Math.max(0, Math.round(x)), y0 = Math.max(0, Math.round(y))
      const x1 = Math.min(width, Math.round(x + w)), y1 = Math.min(height, Math.round(y + h))
      for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) this.blend(xx, yy, rgba)
    },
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
  ihdr[8] = 8
  ihdr[9] = 6
  const raw = Buffer.alloc((width * 4 + 1) * height)
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0
    px.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4)
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", zlib.deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0))
  ])
}

// ---------------------------------------------------------------- render

const outDir = process.argv[2] || "/tmp/skyline-previews"
fs.mkdirSync(outDir, { recursive: true })

const WIDTH = 848, HEIGHT = 280
const manifest = []

function renderScene(key, label, location, countryCode, file) {
  const r = Raster(WIDTH, HEIGHT)
  r.fillRect(0, 0, WIDTH, HEIGHT, P.ink)
  Scene.paintScene(r.ctxAt(0, 0), WIDTH, HEIGHT, {
    date: "2026-12-03",
    score: 70,
    band: "worth",
    note: "",
    clouds: { high: 8, mid: 0, low: 0, westLow: 0 },
    location: location,
    countryCode: countryCode
  })
  fs.writeFileSync(path.join(outDir, file), r.toPNG())
  manifest.push({ file: path.join(outDir, file), key: key, label: label })
  console.log("rendered", key)
}

for (const city of Scene.SKYLINES.cities) {
  renderScene(city.aliases[0], city.name, city.aliases[0], "", "skyline-" + city.aliases[0] + ".png")
}
for (const country of Scene.SKYLINES.countries) {
  renderScene(country.code.toLowerCase(), country.name + " (" + country.code + ")",
    "", country.code, "skyline-" + country.code.toLowerCase() + ".png")
}

fs.writeFileSync(path.join(outDir, "skylines.json"), JSON.stringify({
  font: path.join(PLUGIN, "fonts", "ark-pixel-12px-monospaced-zh_hans.ttf"),
  items: manifest
}, null, 2))
console.log("wrote manifest with", manifest.length, "skylines")
