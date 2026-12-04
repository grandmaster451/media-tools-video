import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { watch } from 'node:fs'
import { mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises'
import os from 'node:os'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { fitVideo } from '../src/index.js'

const exec = promisify(execFile)
const cli = fileURLToPath(new URL('../bin/media-fit.js', import.meta.url))
const maxBytes = 160_000
let dir
let landscape
let portrait
let original

before(async () => {
  dir = await mkdtemp(join(os.tmpdir(), 'media-fit-test-'))
  landscape = join(dir, 'landscape with audio.mp4')
  portrait = join(dir, 'portrait.webm')

  await Promise.all([
    exec('ffmpeg', [
      '-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=24:duration=2',
      '-f', 'lavfi', '-i', 'sine=frequency=440:duration=2',
      '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '9', '-threads', '1',
      '-c:a', 'aac', landscape,
    ]),
    exec('ffmpeg', [
      '-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=240x426:rate=24:duration=2',
      '-c:v', 'libvpx', '-crf', '10', '-b:v', '1M', '-threads', '1', portrait,
    ]),
  ])

  original = await readFile(landscape)
})

after(async () => {
  if (dir) await rm(dir, { recursive: true, force: true, maxRetries: 3 })
})

async function videoInfo(path) {
  const { stdout } = await exec('ffprobe', [
    '-v', 'error', '-show_entries', 'format=duration:stream=codec_name,width,height,pix_fmt',
    '-of', 'json', path,
  ])
  return JSON.parse(stdout)
}

test('the CLI emits usable H.264/AAC MP4 within the limit', async () => {
  const output = join(dir, 'cli result.mp4')
  const { stdout, stderr } = await exec(process.execPath, [
    cli, landscape, output, '--max-bytes', String(maxBytes),
  ])
  const result = JSON.parse(stdout)
  const { streams, format } = await videoInfo(output)

  assert.equal(stderr, '')
  assert.ok(result.inputBytes > maxBytes)
  assert.equal(result.outputBytes, (await stat(output)).size)
  assert.equal(result.maxBytes, maxBytes)
  assert.ok(result.outputBytes > 0 && result.outputBytes <= maxBytes)
  assert.equal(streams[0].codec_name, 'h264')
  assert.equal(streams[0].pix_fmt, 'yuv420p')
  assert.equal(streams[1].codec_name, 'aac')
  assert.ok(Math.abs(Number(format.duration) - 2) < 0.15)
  assert.deepEqual(await readFile(landscape), original)
})

test('the API keeps a portrait WebM portrait and silent', async () => {
  const output = join(dir, 'portrait.mp4')
  const result = await fitVideo(portrait, output, { maxBytes })
  const { streams } = await videoInfo(output)

  assert.equal(result.outputBytes, (await stat(output)).size)
  assert.ok(result.outputBytes <= maxBytes)
  assert.equal(streams.length, 1)
  assert.equal(streams[0].codec_name, 'h264')
  assert.equal(streams[0].width, 240)
  assert.equal(streams[0].height, 426)
})

test('an impossible byte target exits with no output', async () => {
  const output = join(dir, 'too-small.mp4')
  await assert.rejects(exec(process.execPath, [cli, landscape, output, '--max-bytes', '4096']), {
    code: 1,
    stdout: '',
    stderr: /LIMIT_TOO_SMALL/,
  })
  await assert.rejects(stat(output), { code: 'ENOENT' })
})

test('the API preserves an existing destination and preserves its own input', async () => {
  const output = join(dir, 'keep.mp4')
  await writeFile(output, 'keep this file')
  await assert.rejects(fitVideo(landscape, output, { maxBytes }), { code: 'OUTPUT_EXISTS' })
  await assert.rejects(fitVideo(landscape, landscape, { maxBytes }), { code: 'OUTPUT_EXISTS' })
  assert.equal(await readFile(output, 'utf8'), 'keep this file')
  assert.deepEqual(await readFile(landscape), original)
})

test('concurrent jobs targeting one path leave one valid result', async () => {
  const output = join(dir, 'one-winner.mp4')
  const results = await Promise.allSettled([
    fitVideo(landscape, output, { maxBytes }),
    fitVideo(landscape, output, { maxBytes }),
  ])

  const completed = results.filter(result => result.status === 'fulfilled')
  const rejected = results.filter(result => result.status === 'rejected')
  assert.equal(completed.length, 1)
  assert.equal(rejected[0].reason.code, 'OUTPUT_EXISTS')
  assert.equal((await stat(output)).size, completed[0].value.outputBytes)
  assert.ok((await stat(output)).size <= maxBytes)
  assert.ok((await readdir(dir)).every(name => !name.startsWith('.media-fit-')))
})

test('the deadline applies to probing as well as encoding', async () => {
  const output = join(dir, 'timeout.mp4')
  await assert.rejects(fitVideo(landscape, output, { maxBytes, timeoutMs: 1 }), { code: 'TIMEOUT' })
  await assert.rejects(stat(output), { code: 'ENOENT' })
})

test('cancelling after staging begins leaves no partial output', async () => {
  const output = join(dir, 'cancelled.mp4')
  const controller = new AbortController()
  const watcher = watch(dir, (_event, file) => {
    if (file?.startsWith('.media-fit-')) controller.abort()
  })
  try {
    await assert.rejects(fitVideo(landscape, output, { maxBytes, signal: controller.signal }), { code: 'CANCELLED' })
    await assert.rejects(stat(output), { code: 'ENOENT' })
    assert.ok((await readdir(dir)).every(name => !name.startsWith('.media-fit-')))
  } finally {
    watcher.close()
  }
})

test('unsupported inputs cannot publish an output', async () => {
  const input = join(dir, 'invalid.mp4')
  const output = join(dir, 'invalid-result.mp4')
  await writeFile(input, 'not a video')
  await assert.rejects(fitVideo(input, output, { maxBytes }), { code: 'MEDIA_PROCESS_FAILED' })
  await assert.rejects(stat(output), { code: 'ENOENT' })
})
