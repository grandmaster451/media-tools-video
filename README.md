# Media Fit

Fit a local video under an upload limit. Media Fit encodes an H.264 MP4, checks the finished file against your byte limit, and publishes it to a new path only after it passes the check. Use it from the terminal or from Node.js.

**Measured demo.** A synthetic 12-second clip went from **18.22 MiB to 1.84 MiB** under a **2 MiB** ceiling. The same demo rejects a 4,096-byte ceiling and leaves no output. Reproduce both cases with `npm run demo` in a fresh checkout.

## Try it

Requires Node.js 22+ and `ffmpeg` and `ffprobe` on your PATH. Your FFmpeg build must include the `libx264` encoder. The npm package uses your local FFmpeg installation.

```sh
npx --yes --package=media-tools-video@0.1.0 media-fit input.mov share.mp4 --max-bytes 2097152
```

The command prints JSON with `inputBytes`, `outputBytes`, `maxBytes`, and `outputPath`. Use a new output path and pass the byte count your destination actually accepts. For example, 2 MiB is 2,097,152 bytes.

## Use it in Node.js

```sh
npm install media-tools-video
```

```js
import { fitVideo } from 'media-tools-video'

const result = await fitVideo('input.mov', 'share.mp4', {
  maxBytes: 2 * 1024 * 1024,
  timeoutMs: 120_000,
  signal: AbortSignal.timeout(90_000),
})

console.log(result.outputBytes)
```

Set `timeoutMs` or pass an `AbortSignal` when you need to stop a job. By default the operation allows three minutes. The CLI accepts `--timeout-ms` and handles Ctrl+C.

## Encoding behavior

Media Fit supports local SDR MP4, MOV, MKV, and WebM files. It encodes the first playable video stream and the first audio stream, if present, to H.264 and stereo AAC. It budgets bitrate from duration, reduces resolution at low bitrates, and makes one measured retry when a first encode exceeds the limit.

A successful result meets the byte ceiling. If the limit is impractical or the final file still exceeds it, the call fails with `LIMIT_TOO_SMALL` or `LIMIT_EXCEEDED`. Invalid or unsupported media, cancellation, and timeouts also fail before an output is published. The input is preserved. The output folder must support hard links so a completed file can be published atomically without replacing an existing path.

Media Fit runs locally with zero npm runtime dependencies. The source and test suite are MIT-licensed. FFmpeg is an external executable under its own license.

## Reproduce the demo

```sh
npm run demo
npm test
```

The demo makes its own 720p source with FFmpeg's test pattern and a sine tone. The figures above are from macOS arm64 with FFmpeg 9.0.2. Exact encoding sizes can vary by build. To run it again, pass a fresh output directory with `npm run demo -- demo-2`.

The size-budgeting approach comes from the video delivery code in [Media Tools](https://media-tools.app/). This release makes that approach available as a standalone CLI and library.

[Report a bug](https://github.com/grandmaster451/media-tools-video/issues) · [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md) · [MIT License](LICENSE)
