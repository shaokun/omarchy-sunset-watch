// Pure helpers for Sunset Watch: parse the collector's JSON, pick the sunset
// worth showing, and format the numbers the bar and the panel print.
//
// Everything arriving from the collector is treated as untrusted: strings are
// capped and stripped, numbers clamped, arrays truncated. A malformed answer
// leaves the last good state on screen instead of blanking the widget.

.pragma library

var MAX_DAYS = 3

function blank() {
  return {
    ok: false,
    stale: false,
    error: "",
    generatedAt: 0,
    location: { name: "", region: "", country: "", countryCode: "", latitude: null, longitude: null, timezone: "", detectedBy: "" },
    days: []
  }
}

function text(value, limit) {
  var out = String(value === undefined || value === null ? "" : value)
  out = out.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/^\s+|\s+$/g, "")
  return out.length > limit ? out.slice(0, limit) : out
}

function number(value, fallback) {
  var parsed = Number(value)
  return isFinite(parsed) ? parsed : fallback
}

function clampInt(value, low, high) {
  var parsed = Math.round(number(value, low))
  return parsed < low ? low : (parsed > high ? high : parsed)
}

function parseLocation(raw) {
  var src = raw && typeof raw === "object" ? raw : {}
  var latitude = number(src.latitude, NaN)
  var longitude = number(src.longitude, NaN)
  return {
    name: text(src.name, 48),
    region: text(src.region, 48),
    country: text(src.country, 48),
    countryCode: text(src.countryCode, 8).toUpperCase(),
    latitude: isFinite(latitude) ? latitude : null,
    longitude: isFinite(longitude) ? longitude : null,
    timezone: text(src.timezone, 48),
    detectedBy: text(src.detectedBy, 24)
  }
}

function parseClouds(raw) {
  var src = raw && typeof raw === "object" ? raw : {}
  return {
    high: clampInt(src.high, 0, 100),
    mid: clampInt(src.mid, 0, 100),
    low: clampInt(src.low, 0, 100),
    westLow: clampInt(src.westLow, 0, 100),
    total: clampInt(src.total, 0, 100)
  }
}

function parseWeather(raw) {
  var src = raw && typeof raw === "object" ? raw : {}
  return {
    visibilityKm: Math.max(0, Math.min(100, number(src.visibilityKm, 0))),
    humidity: clampInt(src.humidity, 0, 100),
    rainChance: clampInt(src.rainChance, 0, 100),
    temperature: Math.max(-80, Math.min(60, number(src.temperature, 0)))
  }
}

// How many weather models voted and how far apart they were. Absent on a
// legacy single-model answer; uncertain means the score is a soft claim.
function parseConsensus(raw) {
  if (!raw || typeof raw !== "object") return null
  return {
    models: clampInt(raw.models, 0, 64),
    spread: clampInt(raw.spread, 0, 100),
    uncertain: raw.uncertain === true
  }
}

function parseFactors(raw) {
  var out = []
  if (!Array.isArray(raw)) return out
  for (var i = 0; i < raw.length && out.length < 8; i++) {
    var item = raw[i]
    if (!item || typeof item !== "object") continue
    out.push({
      key: text(item.key, 16),
      value: clampInt(item.value, 0, 100),
      status: text(item.status, 8)
    })
  }
  return out
}

function parseDay(raw) {
  if (!raw || typeof raw !== "object") return null
  var sunsetEpoch = number(raw.sunsetEpoch, NaN)
  if (!isFinite(sunsetEpoch) || sunsetEpoch <= 0) return null
  var window = raw.window && typeof raw.window === "object" ? raw.window : {}
  return {
    date: text(raw.date, 10),
    sunrise: text(raw.sunrise, 16),
    sunset: text(raw.sunset, 16),
    sunsetEpoch: sunsetEpoch,
    window: {
      start: text(window.start, 5),
      end: text(window.end, 5),
      startEpoch: number(window.startEpoch, sunsetEpoch - 1800),
      endEpoch: number(window.endEpoch, sunsetEpoch + 1200)
    },
    score: clampInt(raw.score, 0, 99),
    verdict: text(raw.verdict, 12),
    clouds: parseClouds(raw.clouds),
    weather: parseWeather(raw.weather),
    consensus: parseConsensus(raw.consensus),
    factors: parseFactors(raw.factors),
    note: text(raw.note, 24)
  }
}

function parse(raw) {
  var data = null
  try {
    data = JSON.parse(String(raw || ""))
  } catch (e) {
    return blank()
  }
  if (!data || typeof data !== "object") return blank()

  var state = blank()
  state.ok = data.ok === true
  state.stale = data.stale === true
  state.error = text(data.error, 200)
  state.generatedAt = Math.max(0, number(data.generatedAt, 0))
  state.location = parseLocation(data.location)

  var days = Array.isArray(data.days) ? data.days : []
  for (var i = 0; i < days.length && state.days.length < MAX_DAYS; i++) {
    var day = parseDay(days[i])
    if (day) state.days.push(day)
  }
  if (state.days.length === 0) state.ok = false
  return state
}

// The sunset to talk about: the next one still ahead, otherwise the last one
// reported (after tonight's sunset, that is tomorrow's). A day stays current
// until its viewing window closes, so the bar does not flip to tomorrow the
// instant the sun touches the horizon.
function activeDay(state, nowMs) {
  var days = state && Array.isArray(state.days) ? state.days : []
  for (var i = 0; i < days.length; i++) {
    if (closesAt(days[i]) * 1000 > nowMs) return days[i]
  }
  return days.length > 0 ? days[days.length - 1] : null
}

function closesAt(day) {
  if (!day) return 0
  var end = Number(day.window && day.window.endEpoch)
  return Math.max(day.sunsetEpoch, isFinite(end) ? end : 0)
}

function isPassed(day, nowMs) {
  return !!day && day.sunsetEpoch * 1000 <= nowMs
}

function minutesUntil(day, nowMs) {
  if (!day) return 0
  return Math.round((day.sunsetEpoch * 1000 - nowMs) / 60000)
}

function fmtTime(iso) {
  var value = String(iso || "")
  return value.length >= 16 ? value.slice(11, 16) : ""
}

function fmtDate(iso) {
  var value = String(iso || "")
  return value.length >= 10 ? value.slice(5, 10).replace("-", ".") : ""
}

function pad(value, width) {
  var out = String(Math.abs(Math.round(value)))
  while (out.length < width) out = "0" + out
  return out
}

// Arcade score readout: 87 → "0087".
function fmtScore(score) {
  return pad(score, 4)
}

function band(score) {
  if (score >= 80) return "legendary"
  if (score >= 65) return "worth"
  if (score >= 45) return "meh"
  return "skip"
}

// Severity of a factor row, for its meter colour.
function factorStatus(status) {
  if (status === "bad") return "bad"
  if (status === "soft") return "soft"
  return "good"
}

// Fraction 0.0–1.0 for a cloud meter.
function meter(value) {
  return Math.max(0, Math.min(1, number(value, 0) / 100))
}

// Whether the collector's answer is old enough that the panel should say so.
function isStale(state, nowMs, maxSeconds) {
  if (!state || !state.generatedAt) return false
  if (state.stale) return true
  return (nowMs - state.generatedAt * 1000) > Math.max(60, maxSeconds) * 1000
}

function ageMinutes(state, nowMs) {
  if (!state || !state.generatedAt) return 0
  return Math.max(0, Math.round((nowMs - state.generatedAt * 1000) / 60000))
}

function locationLabel(location) {
  if (!location) return ""
  var name = String(location.name || "")
  var region = String(location.region || "")
  if (name && region && region !== name) return name + " · " + region
  return name || region
}
