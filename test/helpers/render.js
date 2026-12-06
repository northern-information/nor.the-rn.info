import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import Eleventy from '@11ty/eleventy'

const silent = { log() {}, info() {}, warn() {}, error() {}, debug() {} }

// Eleventy wraps a transform's error in its own errors. Return the innermost.
const originalError = (error) =>
  error.originalError ? originalError(error.originalError) : error

// Build one page from `html` with only the plugins `configure` adds, and
// return its output. `configPath: false` keeps the project's own
// eleventy.config.js out, so a test sees just the plugin under test. A build
// error is thrown as the plugin's own error, without Eleventy's console log.
// `inputPath` sets the page's URL (`music/index.html` is `/music/`).
// `runMode` is what the `eleventy.after` event reports: "build" for a
// production build, "serve" for the dev server.
export async function render(
  html,
  configure,
  { inputPath = 'index.html', runMode = 'build' } = {}
) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'eleventy-test-'))
  try {
    const eleventy = new Eleventy(dir, path.join(dir, '_site'), {
      configPath: false,
      quietMode: true,
      runMode,
      config: (eleventyConfig) => {
        configure(eleventyConfig)
        eleventyConfig.addTemplate(inputPath, html)
      },
    })
    eleventy.logger.overrideLogger(silent)
    const [page] = await eleventy.toJSON()
    return page.content
  } catch (error) {
    throw originalError(error)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
}
