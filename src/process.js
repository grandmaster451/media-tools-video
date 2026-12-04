import { spawn } from 'node:child_process'
import { addAbortListener } from 'node:events'

export function run(command, args, signal) {
  signal.throwIfAborted()

  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true })
    let stdout = ''
    let stderr = ''
    let failure
    let killTimer

    function stop() {
      if (killTimer) return
      child.kill()
      killTimer = setTimeout(() => child.kill('SIGKILL'), 1_000)
      killTimer.unref()
    }

    const subscription = addAbortListener(signal, stop)

    child.stdout.setEncoding('utf8').on('data', chunk => {
      if (failure) return
      stdout += chunk
      if (stdout.length > 65_536) {
        failure = Object.assign(new Error(`${command} returned too much diagnostic output.`), { code: 'MEDIA_PROCESS_FAILED' })
        stop()
      }
    })
    child.stderr.setEncoding('utf8').on('data', chunk => {
      stderr = (stderr + chunk).slice(-4096)
    })
    child.on('error', error => {
      failure ??= error
    })
    child.once('close', code => {
      subscription[Symbol.dispose]()
      clearTimeout(killTimer)
      if (signal.aborted) {
        reject(signal.reason)
      } else if (failure?.code === 'ENOENT') {
        reject(Object.assign(new Error(`${command} was not found on PATH.`, { cause: failure }), { code: 'FFMPEG_MISSING' }))
      } else if (failure) {
        reject(failure)
      } else if (code !== 0) {
        reject(Object.assign(new Error(stderr.trim() || `${command} exited with code ${code}.`), { code: 'MEDIA_PROCESS_FAILED' }))
      } else {
        resolve(stdout)
      }
    })
  })
}
