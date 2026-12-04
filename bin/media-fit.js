#!/usr/bin/env node
import { readFile } from 'node:fs/promises'
import { parseArgs } from 'node:util'
import { fitVideo } from '../src/index.js'

const usage = `Usage: media-fit <input> <output.mp4> --max-bytes <bytes> [--timeout-ms <ms>]

Encode a local MP4, MOV, MKV, or WebM as an H.264 MP4 under a byte limit.
On success, prints JSON with inputBytes, outputBytes, maxBytes and outputPath.`

try {
  const { values, positionals } = parseArgs({
    options: {
      'max-bytes': { type: 'string' },
      'timeout-ms': { type: 'string' },
      help: { type: 'boolean', short: 'h' },
      version: { type: 'boolean', short: 'v' },
    },
    allowPositionals: true,
  })

  if (values.help) {
    console.log(usage)
  } else if (values.version) {
    const { version } = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'))
    console.log(version)
  } else {
    if (positionals.length !== 2 || !/^\d+$/.test(values['max-bytes'] ?? '')) {
      throw new TypeError(usage)
    }
    if (values['timeout-ms'] !== undefined && !/^\d+$/.test(values['timeout-ms'])) {
      throw new TypeError('--timeout-ms must be a positive integer.')
    }

    const controller = new AbortController()
    const cancel = () => controller.abort()
    process.once('SIGINT', cancel)
    process.once('SIGTERM', cancel)
    try {
      const result = await fitVideo(...positionals, {
        maxBytes: Number(values['max-bytes']),
        timeoutMs: values['timeout-ms'] === undefined ? undefined : Number(values['timeout-ms']),
        signal: controller.signal,
      })
      console.log(JSON.stringify(result))
    } finally {
      process.off('SIGINT', cancel)
      process.off('SIGTERM', cancel)
    }
  }
} catch (error) {
  console.error(`media-fit: ${error.code ? `${error.code}: ` : ''}${error.message}`)
  process.exitCode = error.code === 'CANCELLED' ? 130 : 1
}
