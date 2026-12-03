import QtQuick
import Quickshell
import Quickshell.Io
import qs.Commons
import qs.Commons as Commons
import qs.Ui
import "Model.js" as Model
// NOTE: the shell's QML engine caches .pragma library JS by URL, and query
// strings are not allowed in the import (qmlscanner rejects them), so after
// a release `omarchy restart shell` (or re-login) is needed for Scene.js and
// Model.js changes to apply. README documents this.
import "Scene.js" as Scene

// Sunset Watch: tonight's sunset, scored from the cloud structure at the
// sunset hour, in an 8-bit frame.
//
// The bar shows the sunset time with a pixel sun; the popup is a small
// Famicom screen — dithered sky, banded sun, cloud banks sized from the
// forecast, score readout and cloud meters. The same file is the bar slot and
// the panel, the way omarchy.power does it.
Panel {
  id: root

  moduleName: "shaokun.sunset"
  ipcTarget: "shaokun.sunset"

  property var state: Model.blank()
  property real nowMs: Date.now()
  // The last collector run's complaint: stderr, or the guard's timeout.
  // Cleared when a new run starts, so a recovered widget stops apologising.
  property string runError: ""
  property bool collecting: false
  property bool blink: true
  property string notifiedDate: ""
  // The scene is redrawn only when the data changes, not on every clock tick.
  property var sceneData: ({})

  Commons.Translations {
    id: strings
    directory: Qt.resolvedUrl("i18n")
  }

  FontLoader {
    id: pixelLoader
    source: "fonts/ark-pixel-12px-monospaced-zh_hans.ttf"
  }

  // ---------- Settings (bar.json entry, see manifest.json) ----------

  readonly property int refreshMinutes: root.clampInt(root.setting("refreshMinutes", 20), 5, 180)
  readonly property bool notifyEnabled: root.setting("notifyEnabled", true) !== false
  readonly property int notifyMinutes: root.clampInt(root.setting("notifyMinutes", 45), 10, 120)
  readonly property int notifyScore: root.clampInt(root.setting("notifyScore", 65), 40, 95)
  // Auto: a matched city (then country) draws its own skyline; Generic keeps
  // the procedural one everywhere.
  readonly property string skylineMode: root.setting("skyline", "Generic") === "Auto" ? "Auto" : "Generic"

  // ---------- Theme ----------

  readonly property string fontFamily: bar ? bar.fontFamily : Style.font.family
  // Ark Pixel is a 12px bitmap face: only integer multiples stay crisp.
  readonly property string pixelFamily: pixelLoader.status === FontLoader.Ready ? pixelLoader.name : root.fontFamily
  readonly property int pixelUnit: 12

  readonly property color pxInk: "#090414"
  readonly property color pxCream: "#fcfcfc"
  readonly property color pxGold: "#f8b800"
  readonly property color pxOrange: "#e45c10"
  readonly property color pxRed: "#d82800"
  readonly property color pxCoral: "#f87858"
  readonly property color pxViolet: "#3c28a0"
  readonly property color pxMuted: "#8b7aa8"
  readonly property color pxEdge: "#2b1740"

  function clampInt(value, min, max) {
    var n = Math.round(Number(value))
    if (!isFinite(n)) return min
    return n < min ? min : (n > max ? max : n)
  }

  // Arcade readout: gold for a night to remember, coral for a good one,
  // lavender for a shrug, dim for a skip. Red stays reserved for alarms.
  function bandColor(score) {
    if (score >= 80) return root.pxGold
    if (score >= 65) return root.pxCoral
    if (score >= 45) return root.pxMuted
    return "#6b5a7a"
  }

  // One colour drives the whole widget: score digits, the frame around the
  // popup and the bar glyph all read from the same night.
  readonly property color frameColor: root.hasData ? root.bandColor(root.score) : root.pxViolet
  readonly property string iconBand: root.hasData ? root.band : "skip"

  // ---------- Reading ----------

  readonly property var active: Model.activeDay(state, nowMs)
  readonly property bool hasData: active !== null
  readonly property int score: active ? active.score : 0
  readonly property string band: active ? Model.band(active.score) : "skip"
  readonly property string sunsetText: {
    var value = active ? Model.fmtTime(active.sunset) : ""
    return value !== "" ? value : "--:--"
  }
  readonly property string verdictText: active ? strings.t("panel.verdict." + Model.band(active.score)) : ""
  readonly property string windowText: active
    ? strings.t("panel.window").arg(active.window.start).arg(active.window.end)
    : ""
  readonly property var factors: active ? active.factors : []

  readonly property string countdownText: {
    if (!active) return ""
    if (Model.isPassed(active, nowMs)) return strings.t("panel.passed")
    var minutes = Model.minutesUntil(active, nowMs)
    if (minutes <= 0) return strings.t("panel.passed")
    if (minutes >= 90) return Math.floor(minutes / 60) + "h" + Model.pad(minutes % 60, 2)
    return strings.t("panel.in").arg(minutes)
  }

  readonly property string dateText: active ? Model.fmtDate(active.date) : ""

  // Just the city: the region beside it doubles the header for no gain.
  readonly property string locationText: state.location.name

  readonly property string weatherText: {
    if (!active) return ""
    return strings.t("panel.weather")
      .arg(active.weather.visibilityKm)
      .arg(active.weather.humidity)
      .arg(active.weather.rainChance)
  }

  readonly property string noteText: {
    if (!active || !active.note) return ""
    return strings.t("panel.note." + active.note)
  }

  readonly property bool noteAlarming: active && (active.note === "rain" || active.note === "west-blocked" || active.note === "low-blocked")

  // The other day in the forecast, for the footer: tomorrow when tonight is
  // the subject, tonight when the next sunset is tomorrow's.
  readonly property var otherDay: {
    if (!state.days || state.days.length < 2 || !active) return null
    return state.days[0] === active ? state.days[1] : state.days[0]
  }

  function otherDayText() {
    if (!root.otherDay || !root.active) return ""
    var later = root.otherDay.date > root.active.date
    return strings.t(later ? "panel.next" : "panel.prev")
      .arg(Model.fmtDate(root.otherDay.date)).arg(root.otherDay.score)
  }

  readonly property string errorMessage: root.runError !== "" ? root.runError : state.error

  readonly property string statusText: {
    if (root.errorMessage !== "") return strings.t("panel.failed").arg(root.errorMessage)
    if (!hasData) return strings.t("panel.waiting")
    if (Model.isStale(state, nowMs, Math.max(pollSeconds, refreshMinutes * 60) * 3)) {
      return strings.t("panel.stale").arg(Model.ageMinutes(state, nowMs))
    }
    return ""
  }

  readonly property string tooltipText: {
    if (!hasData) return strings.t("panel.waiting")
    return strings.t("tooltip").arg(verdictText).arg(score).arg(active.window.start).arg(active.window.end)
  }

  readonly property string collectorScript: Qt.resolvedUrl("scripts/sunset-forecast").toString().replace(/^file:\/\//, "")
  // Mirrors the collector's state_dir(): XDG_STATE_HOME first, the
  // ~/.local/state default second — the widget must read exactly the file
  // the collector secures and writes.
  readonly property string cachePath:
    (Quickshell.env("XDG_STATE_HOME") || (Quickshell.env("HOME") || "") + "/.local/state")
    + "/omarchy/sunset/forecast.json"

  // Caches written before the permission hardening can be world-readable,
  // and a slow or cancelled first fetch would leave them that way. The
  // panel therefore never reads the forecast cache until the collector's
  // one-shot --secure pass has tightened it.
  property bool cacheSecured: false

  // Close to a sunset the forecast is worth re-reading often; the rest of the
  // day nothing changes fast enough to justify it, so the poll stretches to
  // an hour and the widget is nearly free.
  readonly property bool nearSunset: active !== null
    && Math.abs(active.sunsetEpoch * 1000 - nowMs) <= 6 * 3600 * 1000
  readonly property int pollSeconds: nearSunset ? refreshMinutes * 60 : 3600

  // ---------- Behaviour ----------

  function refresh() {
    if (root.collecting) return
    root.collecting = true
    root.runError = ""
    refreshGuard.restart()
    collectProc.command = ["python3", "-I", root.collectorScript]
    collectProc.running = true
  }

  function syncScene() {
    var day = root.active
    root.sceneData = day
      ? {
          date: day.date,
          clouds: day.clouds,
          score: day.score,
          band: Model.band(day.score),
          note: day.note,
          location: state.location.name,
          countryCode: state.location.countryCode,
          skylineMode: root.skylineMode
        }
      : { date: "", clouds: {}, score: 0, band: "none", note: "", location: "", countryCode: "", skylineMode: root.skylineMode }
  }

  function open() {
    root.controller.show()
    if (!root.hasData || Model.ageMinutes(root.state, Date.now()) >= 3) root.refresh()
    root.syncScene()
  }

  function notifyTitle() {
    return strings.t("notify.title").arg(root.score)
  }

  function notifyBody() {
    return strings.t("notify.body").arg(root.verdictText).arg(root.active.window.start).arg(root.active.window.end)
  }

  function fireNotify() {
    if (!root.active) return
    if (root.notifiedDate === root.active.date) return
    if (root.active.score < root.notifyScore) return
    root.notifiedDate = root.active.date
    Util.execArgv([
      "omarchy-notification-send",
      "-u", "normal",
      "-t", "9000",
      "-g", "󰖛",
      root.notifyTitle(),
      root.notifyBody()
    ])
  }

  // One shot, scheduled for the reminder moment; no polling while idle.
  function scheduleNotify() {
    notifyTimer.stop()
    if (!root.notifyEnabled || !root.active) return
    if (root.active.score < root.notifyScore) return
    var sunsetMs = root.active.sunsetEpoch * 1000
    var target = sunsetMs - root.notifyMinutes * 60000
    var delta = target - Date.now()
    if (delta <= 0) {
      // Started inside the window: say it once, not on every restart far
      // past the moment.
      if (Date.now() < sunsetMs - 2 * 60000) root.fireNotify()
      return
    }
    if (delta > 20 * 3600 * 1000) return
    notifyTimer.interval = delta
    notifyTimer.start()
  }

  // ---------- Data ----------

  // Tighten any pre-hardening cache before the FileView below reads it.
  // A failed repair (nonzero exit) must not unlock loading: the widget
  // then stays cache-less until a fresh collector answer arrives, which
  // is safe — the collector's stdout carries the same data.
  Process {
    id: cacheSecurer
    command: ["python3", "-I", root.collectorScript, "--secure"]
    running: true
    onExited: exitCode => root.cacheSecured = (exitCode === 0)
  }

  // Paint instantly from the collector's cache, then fetch.
  FileView {
    id: cacheFile
    path: root.cacheSecured ? root.cachePath : ""
    watchChanges: true
    printErrors: false
    blockLoading: true
    onLoaded: {
      var next = Model.parse(text())
      if (next.days.length > 0) {
        root.state = next
        root.runError = ""
        root.syncScene()
        root.scheduleNotify()
      }
    }
    onFileChanged: reload()
  }

  // React to location edits (omarchy-weather-location) right away instead of
  // waiting for the next poll — switching cities must change the picture at
  // once, skyline included.
  FileView {
    id: locationFile
    path: (Quickshell.env("HOME") || "") + "/.local/state/omarchy/settings/weather.json"
    watchChanges: true
    printErrors: false
    onFileChanged: root.refresh()
  }

  Process {
    id: collectProc
    command: []
    stdout: StdioCollector {
      waitForEnd: true
      onStreamFinished: {
        var next = Model.parse(text)
        // An answer with no usable day keeps the last good forecast on
        // screen: a flaky network should not blank the bar.
        if (next.days.length === 0) return
        root.state = next
        root.syncScene()
        root.scheduleNotify()
      }
    }
    stderr: StdioCollector {
      waitForEnd: true
      onStreamFinished: {
        var message = String(text || "").trim().split("\n").pop()
        if (message !== "") root.runError = message.slice(0, 200)
      }
    }
    onExited: {
      refreshGuard.stop()
      root.collecting = false
    }
  }

  Timer {
    id: pollTimer
    interval: root.pollSeconds * 1000
    running: true
    repeat: true
    triggeredOnStart: true
    onTriggered: {
      // The cadence itself depends on the clock, so nudge it before fetching.
      root.nowMs = Date.now()
      root.refresh()
    }
  }

  // A collector that dies without exiting (a hung DNS lookup) would otherwise
  // leave `collecting` set forever and stop every later refresh. Clearing the
  // flag alone is not enough: the worker stays alive in the background, so
  // the watchdog terminates it too.
  Timer {
    id: refreshGuard
    interval: 90000
    repeat: false
    onTriggered: {
      if (!root.collecting) return
      collectProc.running = false
      root.collecting = false
      root.runError = strings.t("panel.timeout")
    }
  }

  Timer {
    id: notifyTimer
    repeat: false
    onTriggered: root.fireNotify()
  }

  // While open: count down and blink the cursor. Closed, this costs nothing.
  Timer {
    id: clockTimer
    interval: 1000
    running: root.opened
    repeat: true
    onTriggered: {
      root.nowMs = Date.now()
      if (root.active && root.active.date !== root.sceneData.date) root.syncScene()
    }
  }

  Timer {
    id: blinkTimer
    interval: 550
    running: root.opened
    repeat: true
    onTriggered: root.blink = !root.blink
  }

  Component.onCompleted: {
    root.syncScene()
    root.scheduleNotify()
  }

  // ------------------------------------------------------------- bar slot

  visible: true
  implicitWidth: barRow.implicitWidth + Style.space(14)
  implicitHeight: root.bar ? root.bar.barSize : 26

  readonly property real openPanelIndicatorWidth: barRow.implicitWidth

  WidgetButton {
    id: button
    anchors.fill: parent
    bar: root.bar
    text: ""
    keepSpace: true
    tooltipText: root.tooltipText
    onPressed: function(b) {
      if (b === Qt.MiddleButton) root.refresh()
      else root.toggle()
    }
  }

  Row {
    id: barRow
    anchors.centerIn: button
    spacing: Style.space(5)

    Canvas {
      id: barIcon
      width: Style.space(14)
      height: Style.space(14)
      anchors.verticalCenter: parent.verticalCenter
      antialiasing: false
      onPaint: {
        var ctx = getContext("2d")
        Scene.paintIcon(ctx, width, height, { band: root.iconBand })
      }
      onWidthChanged: requestPaint()
      onHeightChanged: requestPaint()
      Connections {
        target: root
        function onIconBandChanged() { barIcon.requestPaint() }
      }
    }

    Text {
      id: barLabel
      anchors.verticalCenter: parent.verticalCenter
      textFormat: Text.PlainText
      text: root.sunsetText
      color: root.hasData && root.score >= 65 ? root.bandColor(root.score) : root.barForeground
      font.family: root.pixelFamily
      font.pixelSize: root.pixelUnit
      opacity: root.hasData ? pulse : 0.55

      Behavior on color { ColorAnimation { duration: Style.duration(180) } }
      // A slow pulse, only on a night that is actually worth going out for.
      property real pulse: 1
      SequentialAnimation on pulse {
        running: root.score >= 80
        loops: Animation.Infinite
        NumberAnimation { to: 0.55; duration: Style.duration(900); easing.type: Easing.OutCubic }
        NumberAnimation { to: 1.0; duration: Style.duration(900); easing.type: Easing.OutCubic }
      }
    }
  }

  // ------------------------------------------------------------- popup

  KeyboardPanel {
    id: panel
    anchorItem: button
    owner: root
    bar: root.bar
    open: root.opened
    focusTarget: keyCatcher
    contentWidth: panel.fittedContentWidth(Style.space(424))
    contentHeight: panel.fittedContentHeight(column.implicitHeight)
    borderSpec: Border.flat(root.frameColor, Math.max(2, Math.round(Style.space(2))))

    PanelKeyCatcher {
      id: keyCatcher
      anchors.fill: parent
      onCloseRequested: root.close()
      onTabRequested: function(direction) { root.switchPanel(direction) }
      onTextKey: function(t) { if (t === "r" || t === "R") root.refresh() }

      Column {
        id: column
        anchors.left: parent.left
        anchors.right: parent.right
        anchors.top: parent.top
        spacing: Style.space(10)

        // ---------- header ----------
        Item {
          width: parent.width
          height: Style.space(16)

          Rectangle {
            id: recDot
            width: 6
            height: 6
            color: root.frameColor
            opacity: root.blink ? 1 : 0.2
            anchors.left: parent.left
            anchors.verticalCenter: parent.verticalCenter

            Behavior on color { ColorAnimation { duration: Style.duration(200) } }
          }

          Text {
            textFormat: Text.PlainText
            text: strings.t("panel.title")
            color: root.pxCream
            font.family: root.pixelFamily
            font.pixelSize: root.pixelUnit
            font.letterSpacing: 1.5
            anchors.left: recDot.right
            anchors.leftMargin: Style.space(8)
            anchors.verticalCenter: parent.verticalCenter
          }

          Text {
            textFormat: Text.PlainText
            text: root.locationText !== "" ? root.locationText + " · " + root.dateText : root.dateText
            color: root.pxMuted
            font.family: root.pixelFamily
            font.pixelSize: root.pixelUnit
            anchors.right: parent.right
            anchors.verticalCenter: parent.verticalCenter
            elide: Text.ElideRight
            width: parent.width * 0.52
            horizontalAlignment: Text.AlignRight
          }
        }

        // ---------- the screen ----------
        Item {
          width: parent.width
          height: Math.round(width * 0.33)

          Rectangle {
            anchors.fill: parent
            color: root.pxInk
            border.width: Math.max(2, Math.round(Style.space(2)))
            border.color: root.pxViolet
          }

          Canvas {
            id: sceneCanvas
            anchors.fill: parent
            anchors.margins: Math.max(2, Math.round(Style.space(2)))
            antialiasing: false
            onPaint: {
              var ctx = getContext("2d")
              Scene.paintScene(ctx, width, height, root.sceneData)
            }
            onWidthChanged: requestPaint()
            onHeightChanged: requestPaint()

            Connections {
              target: root
              function onSceneDataChanged() { sceneCanvas.requestPaint() }
            }
          }

          // No data yet: a quiet "NO SIGNAL" over the black screen.
          Text {
            visible: !root.hasData
            textFormat: Text.PlainText
            text: root.collecting ? strings.t("panel.refreshing") : strings.t("panel.waiting")
            color: root.pxCoral
            font.family: root.pixelFamily
            font.pixelSize: root.pixelUnit
            anchors.centerIn: parent
            opacity: root.blink ? 0.95 : 0.4
          }
        }

        // ---------- scoreboard ----------
        Item {
          width: parent.width
          implicitHeight: Math.max(scoreBlock.implicitHeight, verdictBlock.implicitHeight)

          Column {
            id: scoreBlock
            anchors.left: parent.left
            anchors.verticalCenter: parent.verticalCenter
            spacing: Style.space(2)

            Text {
              textFormat: Text.PlainText
              text: strings.t("panel.score")
              color: root.pxMuted
              font.family: root.pixelFamily
              font.pixelSize: root.pixelUnit
              font.letterSpacing: 1.5
            }

            Row {
              spacing: Style.space(4)

              Item {
                width: scoreText.implicitWidth
                height: scoreText.implicitHeight
                anchors.bottom: parent.bottom

                // Arcade drop shadow: the digits sit two pixels above a darker
                // copy, which is how a 1985 scoreboard got depth.
                Text {
                  textFormat: Text.PlainText
                  text: scoreText.text
                  color: "#5c0a00"
                  font.family: root.pixelFamily
                  font.pixelSize: root.pixelUnit * 3
                  x: 2
                  y: 2
                }

                Text {
                  id: scoreText
                  textFormat: Text.PlainText
                  text: root.hasData ? Model.fmtScore(root.score) : "----"
                  color: root.hasData ? root.bandColor(root.score) : root.pxMuted
                  font.family: root.pixelFamily
                  font.pixelSize: root.pixelUnit * 3

                  Behavior on color { ColorAnimation { duration: Style.duration(200) } }
                }
              }

              Text {
                textFormat: Text.PlainText
                text: "/100"
                color: root.pxMuted
                font.family: root.pixelFamily
                font.pixelSize: root.pixelUnit
                anchors.bottom: parent.bottom
                anchors.bottomMargin: Style.space(6)
              }
            }
          }

          Column {
            id: verdictBlock
            anchors.right: parent.right
            anchors.verticalCenter: parent.verticalCenter
            spacing: Style.space(4)

            Text {
              textFormat: Text.PlainText
              text: root.verdictText
              color: root.hasData ? root.bandColor(root.score) : root.pxMuted
              font.family: root.pixelFamily
              font.pixelSize: root.pixelUnit * 2
              anchors.right: parent.right
            }

            Text {
              textFormat: Text.PlainText
              text: root.hasData
                ? strings.t("panel.sunsetLabel") + " " + root.sunsetText + "   " + root.countdownText
                : ""
              color: root.pxCream
              font.family: root.pixelFamily
              font.pixelSize: root.pixelUnit
              anchors.right: parent.right
            }

            Text {
              textFormat: Text.PlainText
              text: root.windowText
              color: root.pxMuted
              font.family: root.pixelFamily
              font.pixelSize: root.pixelUnit
              anchors.right: parent.right
            }
          }
        }

        // ---------- cloud meters ----------
        Column {
          width: parent.width
          spacing: Style.space(5)
          visible: root.hasData

          Repeater {
            model: root.factors

            FactorRow {
              required property var modelData
              factor: modelData
            }
          }
        }

        // ---------- weather ----------
        Text {
          width: parent.width
          visible: root.hasData
          textFormat: Text.PlainText
          text: root.weatherText
          color: root.pxMuted
          font.family: root.pixelFamily
          font.pixelSize: root.pixelUnit
          wrapMode: Text.WordWrap
        }

        Text {
          width: parent.width
          visible: root.hasData && root.noteText !== ""
          textFormat: Text.PlainText
          text: (root.noteAlarming ? "! " : "> ") + root.noteText
          color: root.noteAlarming ? root.pxCoral : root.pxGold
          font.family: root.pixelFamily
          font.pixelSize: root.pixelUnit
          wrapMode: Text.WordWrap
        }

        // ---------- divider ----------
        Row {
          width: parent.width
          height: 2
          spacing: 3

          Repeater {
            model: 44

            Rectangle {
              width: Math.max(1, (parent.width - 43 * 3) / 44)
              height: 1
              color: index % 4 === 0 ? root.frameColor : root.pxEdge
              anchors.verticalCenter: parent.verticalCenter
            }
          }
        }

        // ---------- footer ----------
        Row {
          width: parent.width
          spacing: Style.space(8)

          Text {
            textFormat: Text.PlainText
            text: root.statusText !== "" ? root.statusText
              : root.otherDay
                ? root.otherDayText()
                : strings.t("panel.hint")
            width: Math.max(0, parent.width - hintText.implicitWidth - parent.spacing)
            color: root.statusText !== "" ? root.pxCoral : root.pxMuted
            font.family: root.pixelFamily
            font.pixelSize: root.pixelUnit
            elide: Text.ElideRight
            anchors.verticalCenter: parent.verticalCenter
          }

          Text {
            id: hintText
            textFormat: Text.PlainText
            text: root.collecting ? "..." : "R"
            color: root.collecting ? root.pxGold : root.pxMuted
            font.family: root.pixelFamily
            font.pixelSize: root.pixelUnit
            anchors.verticalCenter: parent.verticalCenter
          }
        }
      }
    }
  }

  // ------------------------------------------------------------- components

  // One cloud factor: label, a 14-cell NES-style meter, and the percentage.
  component FactorRow: Item {
    id: row

    property var factor: ({ key: "", value: 0, status: "good" })

    readonly property int cells: 14
    readonly property int filled: Math.round(Model.meter(row.factor.value) * cells)
    readonly property color tone: row.factor.status === "bad" ? root.pxRed
      : row.factor.status === "soft" ? root.pxOrange : root.pxGold

    width: parent ? parent.width : 0
    height: Style.space(14)

    Text {
      id: label
      textFormat: Text.PlainText
      text: strings.t("panel.factor." + row.factor.key)
      color: root.pxMuted
      font.family: root.pixelFamily
      font.pixelSize: root.pixelUnit
      width: Style.space(58)
      anchors.verticalCenter: parent.verticalCenter
      elide: Text.ElideRight
    }

    Row {
      id: meterRow
      anchors.left: label.right
      anchors.right: value.left
      anchors.rightMargin: Style.space(10)
      anchors.verticalCenter: parent.verticalCenter
      spacing: 2
      height: Style.space(7)

      Repeater {
        model: row.cells

        Rectangle {
          width: Math.max(1, (meterRow.width - (row.cells - 1) * 2) / row.cells)
          height: Style.space(7)
          color: index < row.filled ? row.tone : root.pxEdge
        }
      }
    }

    Text {
      id: value
      textFormat: Text.PlainText
      text: row.factor.value + "%"
      color: row.tone
      font.family: root.pixelFamily
      font.pixelSize: root.pixelUnit
      anchors.right: parent.right
      anchors.verticalCenter: parent.verticalCenter
    }
  }
}
