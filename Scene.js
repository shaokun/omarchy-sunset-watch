// Pixel-art renderer for the Sunset Watch panel.
//
// Everything is drawn on a cell grid (2 device px per "pixel") so the art
// keeps hard edges at any panel width. Ordered (Bayer) dithering is what makes
// the gradients read as 8-bit instead of as a smooth ramp.
//
// The picture follows the forecast, not just the cloud count: each score band
// has its own sky ramp, sun palette and size, so a 24-point night is a drab
// grey-blue screen with the sun smothered in haze, not a postcard.

.pragma library

var BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5]

// Sky ramps, dark to light, keyed by score band. The top colour is the one the
// sun's halo sits in.
var RAMPS = {
  // Fire clouds: violet dusk into burning orange.
  legendary: ["#090414", "#1b0f3a", "#3c28a0", "#881400", "#d82800", "#e45c10", "#f8b800"],
  // Warm but quieter: no cream, everything a step down.
  worth: ["#0b0716", "#1a1130", "#332a78", "#6d2a10", "#a83400", "#c85010", "#d8a020"],
  // Dusty: the light is there, the colour is not.
  meh: ["#0a0d14", "#181a2a", "#2a2a48", "#3d3050", "#4a3a52", "#5c4a58", "#6d5a60"],
  // Cold overcast: blue-grey, almost monochrome.
  skip: ["#080a10", "#141826", "#222840", "#2c3048", "#363a4c", "#40434e", "#4a4a4e"],
  // A clean sky: deep evening blue that only warms at the horizon. Pretty,
  // but nothing burns.
  clear: ["#08122a", "#102040", "#1a2c58", "#2a3a6a", "#4a4a70", "#7a5a68", "#a87858"],
  // No data: the screen is off.
  none: ["#05060a", "#0a0c12", "#10121a", "#14161e", "#181a22", "#1c1e26", "#20222a"]
}

// The sun's disc, core to rim. A weak night gets a pale, small, smeared disc.
var SUN = {
  legendary: ["#fcfcfc", "#f8b800", "#e45c10", "#f87858"],
  worth: ["#f8e0a0", "#e8b040", "#c87020", "#a85a30"],
  meh: ["#c8b8a0", "#a89070", "#8a6a50", "#6a4a3a"],
  skip: ["#8a8a90", "#6a6a74", "#55565f", "#40414a"],
  clear: ["#fff0c8", "#f0c060", "#c88a40", "#8a6440"],
  none: ["#000000", "#000000", "#000000", "#000000"]
}

var SUN_SIZE = { legendary: 0.33, worth: 0.30, meh: 0.24, skip: 0.19, clear: 0.22, none: 0.18 }

var INK = "#0a0514"
var DUSK = "#2b1740"
var VIOLET = "#3c28a0"
var RED = "#d82800"
var GOLD = "#f8b800"
var CORAL = "#f87858"
var CREAM = "#fcfcfc"

var RAIN = "rgba(150, 165, 190, 0.55)"

function bayer(x, y) {
  return BAYER[((y & 3) << 2) + (x & 3)] / 16.0
}

function hash(text) {
  var value = 2166136261
  var raw = String(text || "")
  for (var i = 0; i < raw.length; i++) {
    value ^= raw.charCodeAt(i)
    value = (value * 16777619) >>> 0
  }
  return value % 2147483647 || 12345
}

function rng(seed) {
  var state = seed % 2147483647
  if (state <= 0) state += 2147483646
  return function() {
    state = (state * 16807) % 2147483647
    return (state - 1) / 2147483646
  }
}

function clampInt(value, low, high) {
  var n = Math.round(Number(value) || 0)
  return n < low ? low : (n > high ? high : n)
}

function bandOf(info) {
  if (!info || !info.date) return "none"
  // A sky with nothing in it gets its own clean look: no haze, no fire.
  if (info.note === "clear-sky") return "clear"
  var band = String(info.band || "")
  if (RAMPS[band]) return band
  var score = Number(info.score)
  if (!isFinite(score)) return "meh"
  if (score >= 80) return "legendary"
  if (score >= 65) return "worth"
  if (score >= 45) return "meh"
  return "skip"
}

// The bar icon has no room for a sky, so it only needs the band — and a band
// it cannot read still has to draw something rather than vanish.
function iconMood(info) {
  var band = String((info && info.band) || "")
  if (RAMPS[band] && band !== "none") return band
  if (info && info.note === "clear-sky") return "clear"
  if (info && info.date) return bandOf(info)
  return "skip"
}

function skyColor(row, rows, x, y, ramp) {
  var frac = row / Math.max(1, rows - 1)
  var count = ramp.length
  var position = frac * (count - 1)
  var index = Math.floor(position)
  if (index >= count - 1) index = count - 2
  var t = position - index
  // Ordered dithering between the two neighbouring ramp colours.
  return t > bayer(x, y) ? ramp[index + 1] : ramp[index]
}

function fill(grid, cols, rows, x, y, width, color) {
  if (y < 0 || y >= rows) return
  var start = Math.max(0, x)
  var end = Math.min(cols, x + width)
  for (var i = start; i < end; i++) grid[y][i] = color
}

// A cloud is a 3-tier blob: wide base, narrower middle, small cap.
function puff(grid, cols, rows, x, y, width, body, top) {
  var w = Math.max(2, width)
  fill(grid, cols, rows, x, y, w, body)
  fill(grid, cols, rows, x + Math.round(w * 0.16), y - 1, Math.round(w * 0.68), body)
  fill(grid, cols, rows, x + Math.round(w * 0.34), y - 2, Math.round(w * 0.36), top || body)
  // Ragged pixel edges so the blob does not look like a rectangle.
  fill(grid, cols, rows, x, y - 1, Math.max(1, Math.round(w * 0.08)), body)
  fill(grid, cols, rows, x + w - Math.max(1, Math.round(w * 0.08)), y - 1, Math.max(1, Math.round(w * 0.08)), body)
}

// The disc, with the classic slot cuts. `mood` decides its palette and size,
// so a dull night gets a small pale smear instead of a bright ball.
function drawSun(grid, cols, rows, horizon, mood) {
  var palette = SUN[mood] || SUN.none
  var cx = Math.floor(cols * 0.5)
  var radius = Math.max(3, Math.round(rows * (SUN_SIZE[mood] || 0.2)))
  var cy = horizon - Math.round(radius * 0.78)

  for (var y = cy - radius; y <= cy + radius; y++) {
    if (y < 0 || y >= rows) continue
    var dy = y - cy
    var half = Math.floor(Math.sqrt(Math.max(0, radius * radius - dy * dy)))
    for (var x = cx - half; x <= cx + half; x++) {
      if (x < 0 || x >= cols) continue
      var dx = x - cx
      var d = Math.sqrt(dx * dx + dy * dy) / radius
      var color = d < 0.46 ? palette[0] : (d < 0.64 ? palette[1] : (d < 0.84 ? palette[2] : palette[3]))
      if (dy > radius * 0.18 && ((y - cy) % 3) === 2) continue
      grid[y][x] = color
    }
  }
}

function drawClouds(grid, cols, rows, info, mood, seed) {
  var random = rng(seed)
  var clouds = info.clouds || {}
  var lit = mood === "legendary" || mood === "worth"

  var high = clampInt(clouds.high, 0, 100)
  var highBody = lit ? CREAM : (mood === "meh" ? "#8a8496" : "#5c6070")
  var highTop = lit ? GOLD : highBody
  for (var i = 0, n = Math.min(6, Math.floor(high / 15)); i < n; i++) {
    var x = Math.floor(random() * (cols - 18)) + 2
    var y = Math.floor(rows * (0.12 + random() * 0.22))
    puff(grid, cols, rows, x, y, 8 + Math.floor(random() * 10), highBody, highTop)
  }

  var mid = clampInt(clouds.mid, 0, 100)
  var midBody = lit ? CORAL : (mood === "meh" ? "#7a6a70" : "#4a4e58")
  for (var j = 0, m = Math.min(5, Math.floor(mid / 17)); j < m; j++) {
    var mx = Math.floor(random() * (cols - 20)) + 2
    var my = Math.floor(rows * (0.40 + random() * 0.18))
    puff(grid, cols, rows, mx, my, 10 + Math.floor(random() * 14), midBody,
         lit ? "#e45c10" : midBody)
  }

  var low = clampInt(clouds.low, 0, 100)
  for (var k = 0, l = Math.min(4, Math.floor(low / 22)); k < l; k++) {
    var lx = Math.floor(random() * (cols - 22)) + 2
    var ly = Math.floor(rows * (0.64 + random() * 0.16))
    puff(grid, cols, rows, lx, ly, 12 + Math.floor(random() * 16),
         lit ? DUSK : "#22242c", lit ? VIOLET : "#2e313a")
  }

  // Low cloud to the west is what actually blocks the light: a bank sliding
  // over the sun, dark except for the one edge that still catches colour.
  var west = clampInt(clouds.westLow, 0, 100)
  if (west >= 30) {
    var width = Math.round(cols * (0.30 + 0.42 * Math.min(1, west / 100)))
    var bx = Math.floor(cols / 2 - width / 2)
    var by = Math.floor(rows * (0.80 - 0.10 * Math.min(1, west / 100)))
    var bank = west >= 60 ? "#150a24" : "#241531"
    var rim = lit && west < 60 ? CORAL : bank
    puff(grid, cols, rows, bx, by, width, bank, rim)
    fill(grid, cols, rows, bx + 1, by - 2, Math.round(width * 0.5), rim)
  }
}

// A dull night keeps a band of haze over the lower sky, which is what actually
// takes the contrast out of a sunset.
function drawHaze(grid, cols, rows, mood) {
  if (mood !== "meh" && mood !== "skip") return
  var color = mood === "skip" ? "#333844" : "#5a4a4e"
  var start = Math.floor(rows * 0.48)
  var end = Math.floor(rows * 0.82)
  for (var y = start; y < end; y++) {
    for (var x = 0; x < cols; x++) {
      if (bayer(x, y) < 0.42) grid[y][x] = color
    }
  }
}

function drawRain(grid, cols, rows, seed) {
  var random = rng(seed + 97)
  for (var x = 1; x < cols; x += 3) {
    for (var y = Math.floor(random() * 3); y < rows * 0.9; y += 4) {
      if (random() < 0.45) continue
      grid[y][x] = RAIN
      if (y + 1 < rows) grid[y + 1][x] = RAIN
    }
  }
}

function drawSkyline(grid, cols, rows, horizon, seed) {
  var random = rng(seed + 31)
  var base = horizon
  var x = 0
  while (x < cols) {
    var width = 2 + Math.floor(random() * 5)
    var height = 2 + Math.floor(random() * Math.max(3, Math.round(rows * 0.16)))
    var top = base - height
    for (var y = top; y <= base; y++) fill(grid, cols, rows, x, y, width, INK)
    // A few lit windows.
    if (random() > 0.45 && height > 2) {
      var wy = top + 1 + Math.floor(random() * (height - 1))
      fill(grid, cols, rows, x + Math.floor(width / 2), wy, 1, GOLD)
    }
    x += width + (random() > 0.82 ? 1 : 0)
  }
  // An antenna, the tallest landmark on the horizon.
  var antenna = Math.floor(cols * 0.72)
  for (var ay = base - 12; ay <= base; ay++) fill(grid, cols, rows, antenna, ay, 1, INK)
  fill(grid, cols, rows, antenna - 1, base - 12, 3, RED)
}

function drawWater(grid, cols, rows, mood) {
  var start = Math.floor(rows * 0.90)
  var dark = mood === "legendary" || mood === "worth" ? "#160b26" : "#0c0e16"
  var light = mood === "legendary" || mood === "worth" ? "#1b0f3a" : "#141824"
  for (var y = start; y < rows; y++) {
    for (var x = 0; x < cols; x++) {
      grid[y][x] = ((x + y) & 1) === 0 ? dark : light
    }
  }
  // Broken reflection under the sun: two dashes, not a mirror. A drab night
  // barely reflects at all.
  var strong = mood === "legendary" || mood === "worth"
  var cx = Math.floor(cols * 0.5)
  for (var i = 0; i < 2; i++) {
    var ry = start + 1 + i * 2
    if (ry >= rows) break
    var width = Math.round(cols * (0.16 - i * 0.05))
    for (var rx = cx - Math.floor(width / 2); rx < cx + Math.ceil(width / 2); rx++) {
      if (((rx + i) % 3) !== 0) continue
      var color = strong ? (i === 0 ? GOLD : RED) : (i === 0 ? "#6a5a48" : "#4a3f40")
      fill(grid, cols, rows, rx, ry, 1, color)
    }
  }
}

function paintScene(ctx, width, height, data) {
  var info = data || {}
  var mood = bandOf(info)
  var ramp = RAMPS[mood] || RAMPS.none
  var cell = Math.max(2, Math.round(width / 240))
  var cols = Math.max(8, Math.floor(width / cell))
  var rows = Math.max(8, Math.floor(height / cell))
  var seed = hash(mood + "|" + (info.date || ""))
  var horizon = Math.floor(rows * 0.87)

  var grid = []
  for (var y = 0; y < rows; y++) {
    var row = new Array(cols)
    for (var x = 0; x < cols; x++) row[x] = skyColor(y, rows, x, y, ramp)
    grid.push(row)
  }

  // A screen with nothing to report is just the skyline in the dark.
  if (mood !== "none") {
    var overcast = clampInt((info.clouds || {}).westLow, 0, 100) >= 60
      || clampInt((info.clouds || {}).low, 0, 100) >= 60
    // The sun is there, but a heavy bank over it leaves only a glow.
    drawSun(grid, cols, rows, horizon, overcast ? "skip" : mood)
    drawClouds(grid, cols, rows, info, mood, seed)
  }
  drawHaze(grid, cols, rows, mood)
  if (info.note === "rain") drawRain(grid, cols, rows, seed)
  drawWater(grid, cols, rows, mood)
  // The skyline stands at the waterline, so it goes last and stops there.
  drawSkyline(grid, cols, rows, horizon, seed)

  // Merge equal-colour cells into runs; a scene costs a few hundred rects
  // instead of one per pixel.
  var runs = {}
  for (var gy = 0; gy < rows; gy++) {
    var gx = 0
    while (gx < cols) {
      var color = grid[gy][gx]
      var length = 1
      while (gx + length < cols && grid[gy][gx + length] === color) length++
      var bucket = runs[color]
      if (!bucket) bucket = runs[color] = []
      bucket.push([gx, gy, length])
      gx += length
    }
  }

  ctx.clearRect(0, 0, width, height)
  for (var key in runs) {
    ctx.fillStyle = key
    var list = runs[key]
    for (var r = 0; r < list.length; r++) {
      var run = list[r]
      ctx.fillRect(run[0] * cell, run[1] * cell, run[2] * cell, cell)
    }
  }

  // CRT scanlines: one dark row every two pixel rows.
  ctx.fillStyle = "rgba(0, 0, 0, 0.10)"
  for (var sy = cell; sy < height; sy += cell * 2) {
    ctx.fillRect(0, sy, width, Math.max(1, Math.round(cell * 0.5)))
  }
}

// Bar icon: a tiny sunset glyph — a semicircle sitting on a horizon line, with
// one reflection dash under it. A full disc at 14 px reads as a smudge, so the
// silhouette carries the shape and the palette carries the night.
function paintIcon(ctx, width, height, data) {
  var info = data || {}
  var mood = iconMood(info)
  var palette = SUN[mood] || SUN.skip
  var core = palette[0]
  var mid = palette[1]
  var rim = palette[2]

  var cell = Math.max(1, Math.floor(Math.min(width, height) / 16))
  var w = Math.max(4, Math.floor(width / cell))
  var h = Math.max(4, Math.floor(height / cell))
  var cx = Math.floor(w / 2)
  var horizon = h - 3
  var radius = Math.max(2, Math.floor(Math.min(w, h) * 0.36))

  ctx.clearRect(0, 0, width, height)

  // The disc, cut flat by the horizon.
  for (var y = horizon - radius; y < horizon; y++) {
    var dy = y - (horizon - 1)
    var half = Math.floor(Math.sqrt(Math.max(0, radius * radius - dy * dy)))
    for (var x = cx - half; x <= cx + half; x++) {
      if (x < 0 || x >= w) continue
      var d = Math.abs(x - cx) / Math.max(1, radius)
      ctx.fillStyle = d < 0.45 ? core : (d < 0.8 ? mid : rim)
      ctx.fillRect(x * cell, y * cell, cell, cell)
    }
  }

  // Horizon, full width, two cells of it where the icon can afford it.
  ctx.fillStyle = rim
  ctx.fillRect(0, horizon * cell, w * cell, cell)
  if (h - horizon > 1) ctx.fillRect(0, (horizon + 1) * cell, w * cell, cell)

  // One reflection dash under the sun.
  if (h - horizon > 2) {
    ctx.fillStyle = mid
    var dash = Math.max(1, Math.floor(radius * 0.6))
    ctx.fillRect((cx - dash) * cell, (horizon + 2) * cell, (dash * 2 + 1) * cell, cell)
  }
}
