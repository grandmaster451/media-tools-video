import { link, lstat, mkdtemp, rm, stat } from 'node:fs/promises'
import { dirname, extname, join, resolve } from 'node:path'
import { run } from './process.js'

const LOCAL_INPUT = [
  '-protocol_whitelist', 'file',
  '-format_whitelist', 'mov,mp4,m4a,3gp,3g2,mj2,matroska,webm',
]
const HDR_TRANSFERS = new Set(['arib-std-b67', 'smpte2084'])
const DEFAULT_TIMEOUT_MS = 180_000
const MIN_VIDEO_KBPS = 150

function errorWithCode(code, message, cause) {
  return Object.assign(new Error(message, cause === undefined ? undefined : { cause }), { code })
}

async function probe(input, signal) {
  const result = JSON.parse(await run('ffprobe', [
    '-v', 'error', ...LOCAL_INPUT,
    '-show_entries', 'format=duration:stream=codec_type,width,height,color_transfer:stream_disposition=attached_pic',
    '-of', 'json', '-i', input,
  ], signal))

  const duration = Number(result.format?.duration)
  const video = result.streams?.find(stream =>
    stream.codec_type === 'video' && !stream.disposition?.attached_pic)

  if (!video?.width || !video?.height || !(duration > 0) || !Number.isFinite(duration)) {
    throw errorWithCode('INVALID_VIDEO', 'The file needs a video track and a known duration.')
  }
  if (HDR_TRANSFERS.has(video.color_transfer)) {
    throw errorWithCode('UNSUPPORTED_HDR', 'Convert HDR video to SDR before fitting it.')
  }

  return { duration, hasAudio: result.streams.some(stream => stream.codec_type === 'audio') }
}

async function ensureOutputIsNew(output) {
  try {
    await lstat(output)
  } catch (error) {
    if (error.code === 'ENOENT') return
    throw error
  }
  throw errorWithCode('OUTPUT_EXISTS', 'The output path already exists.')
}

async function encode(input, output, videoKbps, audioKbps, signal) {
  const shortEdge = videoKbps >= 1_500 ? 720 : videoKbps >= 700 ? 480 : 360
  const evenEdge = dimension => `max(2,trunc(min(${dimension},${shortEdge})/2)*2)`
  const scale = `scale=w='if(gte(iw,ih),-2,${evenEdge('iw')})':h='if(gte(iw,ih),${evenEdge('ih')},-2)'`

  await run('ffmpeg', [
    '-hide_banner', '-loglevel', 'error', '-nostdin', '-y', '-xerror', ...LOCAL_INPUT, '-i', input,
    '-map', '0:V:0', '-map', '0:a:0?', '-map_metadata', '-1', '-map_chapters', '-1',
    '-vf', scale, '-c:v', 'libx264', '-preset', 'fast', '-pix_fmt', 'yuv420p',
    '-b:v', `${videoKbps}k`, '-maxrate', `${videoKbps}k`, '-bufsize', `${videoKbps * 2}k`,
    '-c:a', 'aac', '-b:a', `${audioKbps || 96}k`, '-ac', '2',
    '-abort_on', 'empty_output_stream', '-movflags', '+faststart', '-f', 'mp4', output,
  ], signal)

  return (await stat(output)).size
}

export async function fitVideo(inputPath, outputPath, { maxBytes, signal, timeoutMs = DEFAULT_TIMEOUT_MS } = {}) {
  if (!Number.isSafeInteger(maxBytes) || maxBytes <= 0) {
    throw new TypeError('maxBytes must be a positive safe integer.')
  }
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 2_147_483_647) {
    throw new TypeError('timeoutMs must be between 1 and 2147483647.')
  }

  const input = resolve(inputPath)
  const output = resolve(outputPath)
  if (extname(output).toLowerCase() !== '.mp4') {
    throw new TypeError('The output path must use the .mp4 extension.')
  }

  const deadline = AbortSignal.timeout(timeoutMs)
  const jobSignal = signal ? AbortSignal.any([signal, deadline]) : deadline
  let scratch

  try {
    jobSignal.throwIfAborted()
    const source = await stat(input)
    if (!source.isFile()) {
      throw errorWithCode('INVALID_VIDEO', 'The input must be a regular local video file.')
    }
    await ensureOutputIsNew(output)

    const { duration, hasAudio } = await probe(input, jobSignal)

    // Adapted from Media Tools' delivery encoder. Reserve margin for muxing and rate control.
    const totalKbps = Math.floor((maxBytes * 0.9 * 8) / duration / 1_000)
    const audioKbps = hasAudio ? (duration > 600 ? 64 : 96) : 0
    const videoKbps = totalKbps - audioKbps
    if (videoKbps < MIN_VIDEO_KBPS) {
      throw errorWithCode('LIMIT_TOO_SMALL', 'The byte limit is too small for this duration.')
    }

    scratch = await mkdtemp(join(dirname(output), '.media-fit-'))
    const encoded = join(scratch, 'video.mp4')
    let outputBytes = await encode(input, encoded, videoKbps, audioKbps, jobSignal)
    if (outputBytes > maxBytes) {
      // Short clips can overshoot the nominal bitrate. Adjust from the measured result.
      const retryKbps = Math.floor(videoKbps * maxBytes / outputBytes * 0.85)
      if (retryKbps >= MIN_VIDEO_KBPS) {
        outputBytes = await encode(input, encoded, retryKbps, audioKbps, jobSignal)
      }
      if (outputBytes > maxBytes) {
        throw errorWithCode('LIMIT_EXCEEDED', 'The encoded video exceeds the requested byte limit.')
      }
    }
    if (outputBytes === 0) {
      throw errorWithCode('INVALID_VIDEO', 'FFmpeg returned an empty output file.')
    }

    jobSignal.throwIfAborted()
    try {
      // Publish only the validated result. A concurrent caller cannot clobber the destination.
      await link(encoded, output)
    } catch (error) {
      if (error.code === 'EEXIST') {
        throw errorWithCode('OUTPUT_EXISTS', 'The output path already exists.', error)
      }
      throw error
    }

    return { outputPath: output, inputBytes: source.size, outputBytes, maxBytes }
  } catch (error) {
    if (signal?.aborted) throw errorWithCode('CANCELLED', 'Encoding cancelled.', signal.reason)
    if (deadline.aborted) throw errorWithCode('TIMEOUT', 'Encoding deadline exceeded.', deadline.reason)
    throw error
  } finally {
    if (scratch) {
      await rm(scratch, { recursive: true, force: true, maxRetries: 3 }).catch(error => {
        process.emitWarning(`Could not remove scratch directory: ${error.message}`, { code: 'MEDIA_FIT_CLEANUP_FAILED' })
      })
    }
  }
}
