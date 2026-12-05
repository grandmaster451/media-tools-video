# Media Fit

![A 12-second Spring excerpt reduced from 20.89 MiB to 1.73 MiB, under a 2 MiB limit](assets/media-fit-cover.jpg)

Fit a local video under an upload limit with a CLI or Node.js API that checks the final MP4 size.

```sh
node bin/media-fit.js \
  spring.mp4 share.mp4 \
  --max-bytes 2097152
```

In a measured run, a 12-second excerpt from *Spring* went from **20.89 MiB to 1.73 MiB** under a **2 MiB** limit.

Run the command from a source checkout with Node.js 22+, ffprobe, and an FFmpeg build with libx264 on your PATH. [Prepare the sample clip](#reproduce-the-demo).

## Run from npm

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

Generate a high-quality local export of the **01:10–01:22** excerpt using the [source MP4](https://websooty.tech/media/spring/spring-1080p.mp4), then run Media Fit on that export.

```sh
ffmpeg -ss 70 -i spring-source.mp4 -t 12 -map 0:V:0 -an \
  -vf scale=1280:-2 -c:v libx264 -preset ultrafast -crf 12 \
  -pix_fmt yuv420p -map_metadata -1 -movflags +faststart spring.mp4
node bin/media-fit.js spring.mp4 share.mp4 --max-bytes 2097152
```

The measured run used FFmpeg 9.0.2 on macOS arm64. Input and output were both 12 seconds. The sizes were **21,902,274** and **1,819,228** bytes. The exact output size can vary between runs. Media Fit checks the finished file against the limit each time.

```sh
node bin/media-fit.js spring.mp4 rejected.mp4 --max-bytes 4096
```

This second command exits with `LIMIT_TOO_SMALL` and leaves the destination absent. For an offline example with a generated clip, use `npm run demo`. To run it again, pass a fresh output directory with `npm run demo -- demo-2`.

```sh
npm test
```

**Media credit.** [Spring](https://studio.blender.org/projects/spring/) © Blender Foundation | cloud.blender.org/spring. The cover uses a cropped frame from a trimmed, resized and re-encoded excerpt with audio removed. The frame and excerpt are [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). [Source attribution](https://studio.blender.org/projects/spring/pages/about/)

The size-budgeting approach comes from the video delivery code in [Media Tools](https://media-tools.app/). This release makes that approach available as a standalone CLI and library.

[Report a bug](https://github.com/grandmaster451/media-tools-video/issues) · [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md) · [MIT License](LICENSE)
