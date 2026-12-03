#!/usr/bin/env node
// The engine caches .pragma library JS by URL, so Panel.qml imports Scene.js
// with a version query that must be bumped on every release. This test keeps
// the query and manifest.json in lockstep — forget the bump and plugin
// reloads keep serving the previous Scene.js until the shell restarts.
// Run: node tests/version-test.js

const fs = require("fs")
const path = require("path")
const assert = require("assert")

const root = path.join(__dirname, "..")
const manifest = JSON.parse(fs.readFileSync(path.join(root, "manifest.json"), "utf8"))
const panel = fs.readFileSync(path.join(root, "Panel.qml"), "utf8")

const expected = `import "Scene.js?v=${manifest.version}" as Scene`
assert.ok(panel.includes(expected),
  `Panel.qml must import "Scene.js?v=${manifest.version}" — bump the query when manifest version changes\n` +
  `  found: ${(panel.match(/import "Scene\.js[^"]*"/) || ["<no Scene.js import>"])[0]}`)

// The version must actually move forward semantically, so stale installs can
// be told apart by the marketplace.
assert.ok(/^\d+\.\d+\.\d+$/.test(manifest.version), "manifest version is semver")
console.log("version tests: OK (" + manifest.version + ")")
