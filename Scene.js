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

// ---------------------------------------------------------------- skylines
//
// Hand-drawn pixel skylines, matched by city name, then by country code, then
// falling back to the procedural skyline. Each is designed on a 105-column,
// 13-row grid — the scene samples exactly two cells per column, so the art
// keeps its pixels. Characters: `.` sky, `#` building ink, `w` lit window,
// `r` beacon, `o` dark structure.

var ART_COLS = 105
var ART_ROWS = 16            // rendered height in the scene
var ART_BASE_ROWS = 13       // height most art is authored in; padded on top so the ground row stays put
var ART_CHARS = { "#": INK, "w": GOLD, "r": RED, "o": DUSK }

// Builds a clean ART_COLS × ART_ROWS grid from hand-placed rect/put calls.
// Content is authored bottom-anchored: `height` (default ART_BASE_ROWS) is the
// space the build draws in, and the result is padded on top to ART_ROWS.
function art(build, height) {
  var h = Math.max(1, Math.min(ART_ROWS, height || ART_BASE_ROWS))
  var pad = ART_ROWS - h
  var rows = []
  for (var p = 0; p < pad; p++) {
    var empty = []
    for (var x = 0; x < ART_COLS; x++) empty.push(".")
    rows.push(empty)
  }
  for (var y = 0; y < h; y++) {
    var row = []
    for (var x = 0; x < ART_COLS; x++) row.push(".")
    rows.push(row)
  }
  function rect(x, y, w, hd, ch) {
    for (var yy = y; yy < y + hd; yy++) {
      var ry = yy + pad
      if (ry < 0 || ry >= ART_ROWS) continue
      for (var xx = x; xx < x + w; xx++) {
        if (xx < 0 || xx >= ART_COLS) continue
        rows[ry][xx] = ch || "#"
      }
    }
  }
  function put(x, y, s) {
    var ry = y + pad
    for (var i = 0; i < s.length; i++) {
      if (ry < 0 || ry >= ART_ROWS || x + i < 0 || x + i >= ART_COLS) continue
      if (s[i] !== ".") rows[ry][x + i] = s[i]
    }
  }
  build(rect, put)
  return rows.map(function (row) { return row.join("") })
}

var CITY_SKYLINES = [
  {
    name: "Guangzhou 广州",
    aliases: ["guangzhou", "广州", "canton", "gz", "广州塔"],
    code: null,
    rows: art(function (rect, put) {
      rect(0, 15, ART_COLS, 1, "#")               // 沿江地面
      rect(0, 12, 7, 4, "#"); put(2, 13, "w")
      rect(9, 14, 6, 2, "#")
      rect(16, 13, 5, 3, "#")
      // 广州国际金融中心（西塔）
      rect(24, 6, 3, 1, "#")
      rect(23, 7, 5, 2, "#")
      rect(22, 9, 7, 7, "#")
      put(24, 11, "w"); put(26, 13, "w")
      // 周大福金融中心（东塔）
      rect(36, 4, 4, 1, "#")
      rect(35, 5, 6, 1, "#")
      rect(34, 6, 8, 7, "#")
      rect(33, 13, 10, 3, "#")
      put(37, 9, "w"); put(39, 11, "w")
      rect(44, 11, 6, 5, "#"); put(46, 12, "w")
      rect(52, 13, 5, 3, "#")
      rect(58, 12, 6, 4, "#"); put(60, 13, "w")
      // 广州塔（小蛮腰）：16 行通高，镂空腰身
      put(73, 0, "r")
      put(73, 1, "o")
      rect(70, 2, 1, 1, "#"); rect(76, 2, 1, 1, "#")
      rect(69, 3, 1, 1, "#"); rect(77, 3, 1, 1, "#"); put(73, 3, "o")
      rect(70, 4, 1, 1, "#"); rect(76, 4, 1, 1, "#")
      rect(71, 5, 1, 1, "#"); rect(75, 5, 1, 1, "#")
      rect(71, 6, 1, 1, "#"); rect(75, 6, 1, 1, "#")
      rect(70, 7, 1, 1, "#"); rect(76, 7, 1, 1, "#"); put(73, 7, "o")
      rect(69, 8, 1, 1, "#"); rect(77, 8, 1, 1, "#"); put(71, 8, "o"); put(75, 8, "o")
      rect(68, 9, 13, 1, "#")
      rect(66, 10, 17, 6, "#")
      put(71, 11, "w"); put(75, 12, "w"); put(73, 14, "w")
      rect(84, 12, 6, 4, "#"); put(86, 13, "w")
      rect(92, 13, 5, 3, "#")
      rect(98, 12, 6, 4, "#"); put(100, 13, "w")
    }, 16)
  },
  {
    name: "Shanghai 上海",
    aliases: ["shanghai", "上海", "沪", "陆家嘴"],
    code: null,
    rows: art(function (rect, put) {
      rect(0, 12, ART_COLS, 1, "#")
      rect(0, 9, 5, 4, "#"); put(2, 10, "w")
      rect(7, 11, 6, 2, "#")
      rect(15, 10, 6, 3, "#"); put(17, 11, "w")
      rect(23, 9, 5, 4, "#")
      // 上海中心大厦
      rect(33, 1, 3, 1, "#")
      rect(32, 2, 5, 1, "#")
      rect(32, 3, 6, 1, "#")
      rect(31, 4, 7, 2, "#")
      rect(30, 6, 9, 7, "#")
      put(34, 5, "w"); put(36, 8, "w")
      // 金茂大厦
      put(44, 2, "o"); put(44, 3, "o")
      rect(43, 4, 3, 2, "#")
      rect(43, 6, 5, 1, "#")
      rect(42, 7, 6, 6, "#")
      put(44, 9, "w")
      // 环球金融中心（瓶起子镂空）
      rect(51, 4, 5, 2, "#")
      rect(50, 6, 2, 3, "#"); rect(55, 6, 2, 3, "#")
      rect(50, 9, 7, 4, "#")
      put(52, 11, "w")
      // 东方明珠
      put(63, 0, "o"); put(63, 1, "o")
      rect(61, 2, 5, 1, "#"); put(63, 2, "w")
      rect(61, 3, 5, 1, "#")
      put(63, 4, "#"); put(63, 5, "#"); put(63, 6, "#"); put(63, 7, "#")
      rect(62, 8, 3, 1, "#")
      rect(60, 9, 7, 1, "#"); put(62, 9, "w"); put(64, 9, "w")
      put(59, 10, "#"); put(63, 10, "#"); put(67, 10, "#")
      put(58, 11, "#"); put(63, 11, "#"); put(68, 11, "#")
      rect(72, 10, 6, 3, "#"); put(74, 11, "w")
      rect(80, 9, 5, 4, "#")
      rect(87, 11, 6, 2, "#")
      rect(95, 10, 6, 3, "#"); put(97, 11, "w")
    })
  },
  {
    name: "Beijing 北京",
    aliases: ["beijing", "北京", "京"],
    code: null,
    rows: art(function (rect, put) {
      rect(0, 12, ART_COLS, 1, "#")
      rect(0, 10, 6, 3, "#"); put(2, 11, "w")
      rect(8, 11, 6, 2, "#")
      rect(16, 10, 6, 3, "#")
      rect(24, 11, 6, 2, "#"); put(26, 11, "w")
      rect(31, 10, 5, 3, "#")
      // 中国尊
      put(43, 0, "r")
      rect(42, 1, 4, 1, "#")
      rect(41, 2, 6, 2, "#")
      rect(42, 4, 4, 2, "#")
      rect(41, 6, 6, 2, "#")
      rect(40, 8, 8, 5, "#")
      put(43, 9, "w"); put(45, 11, "w")
      // 央视大楼（大裤衩）
      rect(59, 3, 14, 1, "#")
      rect(59, 4, 2, 9, "#")
      rect(70, 4, 2, 9, "#")
      put(59, 8, "w"); put(70, 8, "w")
      rect(50, 11, 6, 2, "#")
      rect(76, 10, 6, 3, "#"); put(78, 11, "w")
      rect(84, 11, 6, 2, "#")
      rect(92, 10, 6, 3, "#")
      rect(99, 11, 6, 2, "#")
    })
  },
  {
    name: "Shenzhen 深圳",
    aliases: ["shenzhen", "深圳", "鹏城"],
    code: null,
    rows: art(function (rect, put) {
      rect(0, 12, ART_COLS, 1, "#")
      rect(0, 10, 6, 3, "#"); put(2, 11, "w")
      rect(8, 11, 6, 2, "#")
      rect(16, 10, 5, 3, "#")
      rect(23, 9, 6, 4, "#"); put(25, 10, "w")
      // 京基100
      rect(32, 3, 3, 1, "#")
      rect(31, 4, 5, 9, "#")
      put(33, 6, "w")
      rect(38, 10, 5, 3, "#")
      // 平安金融中心
      put(54, 0, "r")
      rect(53, 1, 3, 1, "#")
      rect(52, 2, 5, 1, "#")
      rect(51, 3, 7, 3, "#")
      rect(50, 6, 9, 7, "#")
      put(53, 8, "w"); put(56, 10, "w")
      rect(61, 10, 6, 3, "#")
      rect(69, 9, 6, 4, "#"); put(71, 10, "w")
      rect(77, 11, 6, 2, "#")
      rect(85, 10, 6, 3, "#")
      rect(93, 9, 6, 4, "#"); put(95, 10, "w")
    })
  },
  {
    name: "Hong Kong 香港",
    aliases: ["hongkong", "hong kong", "香港", "hk"],
    code: null,
    rows: art(function (rect, put) {
      rect(0, 12, ART_COLS, 1, "#")
      rect(0, 8, 5, 5, "#"); put(2, 9, "w")
      rect(6, 10, 5, 3, "#")
      rect(12, 8, 6, 5, "#"); put(14, 9, "w"); put(15, 11, "w")
      rect(19, 10, 6, 3, "#")
      rect(25, 9, 4, 4, "#")
      // 国际金融中心（IFC）
      rect(32, 3, 3, 1, "#")
      rect(31, 4, 5, 9, "#")
      rect(30, 8, 7, 5, "#")
      put(33, 6, "w")
      rect(38, 10, 5, 3, "#")
      // 中银大厦（棱面）
      rect(46, 4, 3, 1, "#")
      rect(45, 5, 5, 1, "#")
      rect(44, 6, 7, 7, "#")
      put(47, 8, "w")
      rect(52, 10, 5, 3, "#")
      rect(57, 8, 5, 5, "#"); put(59, 9, "w")
      // 环球贸易广场（ICC）
      rect(63, 3, 4, 1, "#")
      rect(62, 4, 6, 9, "#")
      put(65, 6, "w")
      rect(69, 10, 5, 3, "#")
      rect(75, 8, 6, 5, "#"); put(77, 9, "w")
      rect(82, 10, 6, 3, "#")
      rect(89, 8, 5, 5, "#"); put(91, 9, "w")
      rect(95, 10, 6, 3, "#")
      rect(101, 8, 4, 5, "#")
    })
  },
  {
    name: "Tokyo 东京",
    aliases: ["tokyo", "东京", "东京都"],
    code: null,
    rows: art(function (rect, put) {
      rect(0, 12, ART_COLS, 1, "#")
      rect(0, 10, 6, 3, "#"); put(2, 11, "w")
      rect(8, 11, 6, 2, "#")
      rect(15, 9, 6, 4, "#"); put(17, 10, "w")
      rect(23, 10, 5, 3, "#")
      // 晴空塔
      put(33, 0, "o"); put(33, 1, "o")
      rect(31, 2, 5, 2, "#")
      rect(32, 4, 1, 3, "#"); rect(34, 4, 1, 3, "#")
      rect(31, 7, 5, 1, "#")
      rect(31, 8, 1, 1, "#"); rect(35, 8, 1, 1, "#")
      rect(30, 9, 1, 1, "#"); rect(36, 9, 1, 1, "#")
      rect(30, 10, 1, 1, "#"); rect(36, 10, 1, 1, "#")
      rect(29, 11, 9, 1, "#"); put(33, 11, "w")
      rect(40, 10, 6, 3, "#")
      rect(48, 9, 6, 4, "#"); put(50, 10, "w")
      // 东京塔
      rect(60, 12, 13, 1, "#")
      rect(61, 11, 2, 1, "#"); rect(70, 11, 2, 1, "#")
      rect(61, 10, 3, 1, "#"); rect(69, 10, 3, 1, "#")
      rect(62, 9, 9, 1, "#")
      rect(62, 8, 2, 1, "#"); rect(69, 8, 2, 1, "#")
      rect(63, 7, 7, 1, "#")
      rect(63, 6, 2, 1, "#"); rect(68, 6, 2, 1, "#")
      rect(64, 5, 5, 1, "#")
      rect(64, 4, 2, 1, "#"); rect(67, 4, 2, 1, "#")
      rect(65, 3, 3, 1, "#")
      put(66, 2, "o")
      put(66, 6, "w")
      rect(76, 10, 6, 3, "#")
      rect(84, 9, 6, 4, "#"); put(86, 10, "w")
      rect(92, 10, 6, 3, "#")
      rect(99, 9, 6, 4, "#"); put(101, 10, "w")
    })
  },
  {
    name: "New York 纽约",
    aliases: ["newyork", "new york", "纽约", "nyc"],
    code: null,
    rows: art(function (rect, put) {
      rect(0, 12, ART_COLS, 1, "#")
      rect(0, 10, 6, 3, "#"); put(2, 11, "w")
      rect(8, 11, 6, 2, "#")
      rect(15, 9, 6, 4, "#"); put(17, 10, "w")
      rect(23, 10, 6, 3, "#")
      rect(31, 8, 6, 5, "#"); put(33, 9, "w")
      // Empire State（阶梯退台）
      put(44, 0, "o"); put(44, 1, "o")
      rect(43, 2, 3, 2, "#")
      rect(42, 4, 5, 2, "#")
      rect(41, 6, 7, 2, "#")
      rect(40, 8, 9, 2, "#")
      rect(39, 10, 11, 3, "#")
      put(43, 5, "w"); put(45, 9, "w")
      rect(52, 10, 6, 3, "#")
      // One World Trade
      put(63, 1, "o")
      rect(62, 3, 3, 1, "#")
      rect(61, 4, 5, 5, "#")
      rect(60, 9, 7, 4, "#")
      put(63, 6, "w")
      rect(69, 10, 6, 3, "#")
      rect(75, 9, 5, 4, "#")
      // Chrysler 尖顶
      put(83, 5, "o"); put(83, 6, "o")
      rect(82, 7, 3, 1, "#")
      rect(81, 8, 5, 5, "#")
      put(83, 10, "w")
      rect(88, 10, 6, 3, "#")
      rect(94, 9, 6, 4, "#"); put(96, 10, "w")
      rect(101, 10, 4, 3, "#")
    })
  },
  {
    name: "London 伦敦",
    aliases: ["london", "伦敦"],
    code: null,
    rows: art(function (rect, put) {
      rect(0, 12, ART_COLS, 1, "#")
      rect(0, 10, 6, 3, "#"); put(2, 11, "w")
      rect(8, 11, 6, 2, "#")
      rect(15, 10, 5, 3, "#")
      // 大本钟
      put(26, 3, "o")
      rect(25, 4, 3, 1, "#")
      rect(24, 5, 5, 2, "#")
      put(26, 6, "w")
      rect(24, 7, 5, 6, "#")
      put(25, 9, "w")
      rect(31, 10, 6, 3, "#")
      rect(37, 11, 5, 2, "#")
      // 碎片大厦
      rect(46, 2, 1, 2, "#")
      rect(45, 4, 3, 3, "#")
      rect(44, 7, 5, 2, "#")
      rect(43, 9, 7, 4, "#")
      put(46, 10, "w")
      rect(52, 10, 6, 3, "#")
      // 小黄瓜
      rect(62, 4, 3, 1, "#")
      rect(61, 5, 5, 2, "#")
      rect(60, 7, 7, 6, "#")
      put(63, 8, "o"); put(63, 10, "o")
      rect(69, 10, 5, 3, "#")
      // 伦敦眼
      rect(79, 6, 3, 1, "#")
      put(77, 7, "#"); put(83, 7, "#")
      put(76, 8, "#"); put(84, 8, "#")
      put(76, 9, "#"); put(84, 9, "#")
      rect(77, 10, 7, 1, "#")
      put(80, 8, "o"); put(80, 9, "o")
      rect(88, 9, 6, 4, "#"); put(90, 10, "w")
      rect(96, 10, 5, 3, "#")
      rect(102, 9, 3, 4, "#")
    })
  }
]

var COUNTRY_SKYLINES = [
  {
    code: "CN",
    name: "China",
    aliases: [],
    rows: art(function (rect, put) {
      rect(0, 12, ART_COLS, 1, "#")
      rect(0, 10, 6, 3, "#"); put(2, 11, "w")
      rect(8, 9, 6, 4, "#")
      rect(16, 11, 6, 2, "#")
      rect(24, 8, 6, 5, "#"); put(26, 9, "w")
      rect(32, 10, 6, 3, "#")
      rect(40, 9, 5, 4, "#")
      rect(48, 4, 5, 9, "#"); put(50, 6, "w")
      put(58, 0, "r")
      rect(56, 1, 5, 12, "#")
      put(58, 5, "w")
      rect(66, 3, 5, 10, "#"); put(68, 6, "w")
      rect(74, 10, 6, 3, "#")
      rect(82, 8, 6, 5, "#"); put(84, 9, "w")
      rect(90, 11, 6, 2, "#")
      rect(97, 9, 6, 4, "#"); put(99, 10, "w")
    })
  },
  {
    code: "JP",
    name: "Japan",
    aliases: [],
    rows: art(function (rect, put) {
      rect(0, 12, ART_COLS, 1, "#")
      rect(0, 10, 6, 3, "#"); put(2, 11, "w")
      rect(8, 11, 6, 2, "#")
      rect(15, 9, 6, 4, "#")
      rect(23, 10, 6, 3, "#"); put(25, 11, "w")
      // 铁塔
      rect(36, 11, 2, 1, "#"); rect(46, 11, 2, 1, "#")
      rect(37, 10, 10, 1, "#")
      rect(38, 9, 8, 1, "#")
      rect(39, 8, 6, 1, "#")
      rect(40, 7, 4, 1, "#")
      rect(41, 6, 2, 1, "#")
      put(42, 5, "o"); put(42, 4, "o")
      put(41, 8, "w")
      rect(52, 10, 6, 3, "#")
      rect(60, 9, 6, 4, "#"); put(62, 10, "w")
      rect(68, 11, 6, 2, "#")
      rect(76, 10, 6, 3, "#")
      rect(84, 9, 6, 4, "#"); put(86, 10, "w")
      rect(92, 11, 6, 2, "#")
      rect(99, 10, 6, 3, "#")
    })
  },
  {
    code: "US",
    name: "United States",
    aliases: [],
    rows: art(function (rect, put) {
      rect(0, 12, ART_COLS, 1, "#")
      rect(0, 9, 8, 4, "#"); put(3, 10, "w")
      put(14, 0, "o"); put(14, 1, "o"); put(14, 2, "o")
      rect(11, 3, 8, 10, "#")
      put(14, 6, "w")
      rect(21, 10, 6, 3, "#")
      rect(29, 8, 8, 5, "#"); put(32, 9, "w")
      rect(39, 11, 6, 2, "#")
      put(50, 1, "o")
      rect(46, 2, 9, 11, "#")
      put(49, 6, "w"); put(52, 9, "w")
      rect(57, 10, 6, 3, "#")
      rect(65, 8, 8, 5, "#"); put(68, 9, "w")
      rect(75, 11, 6, 2, "#")
      rect(83, 9, 8, 4, "#")
      put(91, 2, "o")
      rect(88, 3, 7, 10, "#")
      put(91, 7, "w")
      rect(97, 10, 6, 3, "#")
    })
  },
  {
    code: "GB",
    name: "United Kingdom",
    aliases: [],
    rows: art(function (rect, put) {
      rect(0, 12, ART_COLS, 1, "#")
      rect(0, 10, 6, 3, "#"); put(2, 11, "w")
      rect(8, 11, 6, 2, "#")
      // 圣保罗穹顶
      rect(18, 6, 11, 1, "#")
      put(20, 5, "#"); put(23, 5, "#"); put(26, 5, "#")
      rect(21, 4, 5, 1, "#")
      put(23, 3, "o")
      rect(18, 7, 11, 6, "#")
      put(22, 9, "w"); put(25, 10, "w")
      rect(31, 10, 6, 3, "#")
      // 钟塔
      put(45, 3, "o")
      rect(44, 4, 3, 1, "#")
      rect(43, 5, 5, 8, "#")
      put(45, 7, "w")
      rect(50, 10, 6, 3, "#")
      rect(58, 9, 6, 4, "#")
      put(66, 2, "#")
      rect(65, 3, 3, 2, "#")
      rect(64, 5, 5, 3, "#")
      rect(63, 8, 7, 5, "#")
      put(66, 10, "w")
      rect(72, 10, 6, 3, "#")
      rect(80, 9, 6, 4, "#"); put(82, 10, "w")
      rect(88, 11, 6, 2, "#")
      rect(96, 9, 6, 4, "#")
    })
  },
  {
    code: "KR",
    name: "South Korea",
    aliases: [],
    rows: art(function (rect, put) {
      rect(0, 12, ART_COLS, 1, "#")
      rect(0, 10, 6, 3, "#"); put(2, 11, "w")
      rect(8, 11, 6, 2, "#")
      rect(15, 9, 6, 4, "#")
      rect(23, 10, 6, 3, "#"); put(25, 11, "w")
      // 乐天世界塔
      put(52, 0, "r")
      rect(50, 1, 5, 1, "#")
      rect(49, 2, 7, 3, "#")
      rect(48, 5, 9, 8, "#")
      put(52, 6, "w"); put(54, 9, "w")
      rect(60, 10, 6, 3, "#")
      rect(68, 8, 6, 5, "#"); put(70, 9, "w")
      rect(76, 11, 6, 2, "#")
      rect(84, 9, 6, 4, "#")
      rect(92, 10, 6, 3, "#"); put(94, 11, "w")
      rect(99, 9, 6, 4, "#")
    })
  },
  {
    code: "SG",
    name: "Singapore",
    aliases: [],
    rows: art(function (rect, put) {
      rect(0, 12, ART_COLS, 1, "#")
      rect(0, 10, 6, 3, "#"); put(2, 11, "w")
      rect(8, 11, 6, 2, "#")
      rect(15, 9, 6, 4, "#")
      rect(23, 10, 6, 3, "#")
      // 滨海湾金沙：三塔 + 空中船形平台
      rect(34, 5, 6, 8, "#")
      rect(46, 5, 6, 8, "#")
      rect(58, 5, 6, 8, "#")
      rect(32, 3, 34, 2, "#")
      put(32, 3, "r")
      put(37, 7, "w"); put(49, 8, "w"); put(61, 7, "w")
      rect(68, 9, 6, 4, "#"); put(70, 10, "w")
      rect(76, 10, 6, 3, "#")
      rect(84, 9, 6, 4, "#")
      rect(92, 11, 6, 2, "#")
      rect(99, 9, 6, 4, "#"); put(101, 10, "w")
    })
  }
]

var SKYLINES = { cities: CITY_SKYLINES, countries: COUNTRY_SKYLINES }

// City name first, then country code, else null (procedural skyline).
function pickSkyline(name, code) {
  var key = String(name || "").toLowerCase().replace(/\s+/g, "")
  var i, entry
  if (key) {
    for (i = 0; i < CITY_SKYLINES.length; i++) {
      entry = CITY_SKYLINES[i]
      if (entry.aliases.indexOf(key) !== -1) return entry
    }
  }
  var cc = String(code || "").toUpperCase()
  if (cc) {
    for (i = 0; i < COUNTRY_SKYLINES.length; i++) {
      if (COUNTRY_SKYLINES[i].code === cc) return COUNTRY_SKYLINES[i]
    }
  }
  return null
}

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

// A hand-drawn skyline bitmap: two scene cells per art column, bottom row
// standing on the horizon. Fully deterministic — no seed involved.
function drawSkylineArt(grid, cols, horizon, skyline) {
  var rows = skyline.rows
  var srcH = rows.length
  var srcW = rows[0].length
  var top = horizon - srcH
  if (top < 0) return
  for (var y = 0; y < srcH; y++) {
    var row = rows[y]
    var gy = top + y
    for (var gx = 0; gx < cols; gx++) {
      var ch = row[Math.floor(gx * srcW / cols)]
      if (ch !== ".") grid[gy][gx] = ART_CHARS[ch]
    }
  }
}

function drawSkyline(grid, cols, rows, horizon, seed, skyline) {
  if (skyline) return drawSkylineArt(grid, cols, horizon, skyline)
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
  // A matched city/country art replaces the procedural one; "Generic" keeps
  // the random buildings even when the location is known.
  var skyline = null
  if ((info.skylineMode || "Auto") !== "Generic") {
    skyline = pickSkyline(info.location, info.countryCode)
  }
  drawSkyline(grid, cols, rows, horizon, seed, skyline)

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
