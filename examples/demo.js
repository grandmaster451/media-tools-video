import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdir, stat } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

const exec = promisify(execFile)
const mediaFit = fileURLToPath(new URL('../bin/media-fit.js', import.meta.url))
const directory = resolve(process.argv[2] ?? 'media-fit-demo')
const source = join(directory, 'synthetic.mp4')
const output = join(directory, 'share.mp4')
const rejectedOutput = join(directory, 'rejected.mp4')
const ceiling = 2 * 1024 * 1024

await mkdir(directory, { recursive: true })
await exec('ffmpeg', [
  '-n', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=1280x720:rate=30:duration=12',
  '-f', 'lavfi', '-i', 'sine=frequency=440:duration=12',
  '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '12', '-threads', '2',
  '-c:a', 'aac', source,
])

const { stdout } = await exec(process.execPath, [mediaFit, source, output, '--max-bytes', String(ceiling)])
const result = JSON.parse(stdout)
assert.ok(result.inputBytes > ceiling)
assert.equal(result.outputBytes, (await stat(output)).size)
assert.ok(result.outputBytes <= ceiling)

await assert.rejects(
  exec(process.execPath, [mediaFit, source, rejectedOutput, '--max-bytes', '4096']),
  { code: 1, stderr: /LIMIT_TOO_SMALL/ },
)
await assert.rejects(stat(rejectedOutput), { code: 'ENOENT' })

const mib = bytes => (bytes / (1024 * 1024)).toFixed(2)
console.log(`Input     ${mib(result.inputBytes)} MiB (${result.inputBytes} bytes)`)
console.log(`Ceiling   ${mib(ceiling)} MiB (${ceiling} bytes)`)
console.log(`Output    ${mib(result.outputBytes)} MiB (${result.outputBytes} bytes)`)
console.log('Verified  file size is within the ceiling')
console.log('Rejected  4096-byte ceiling, no file was created')
