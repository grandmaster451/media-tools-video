# Media Fit

[![Play a nine-second demo of a Spring excerpt reduced from 20.89 MiB to 1.73 MiB](assets/media-fit-cover.jpg)](https://github.com/grandmaster451/media-tools-video/blob/main/assets/media-fit-demo.mp4)

Cut the clip you want, then export an MP4 that fits the upload limit. Media Fit is a local CLI and Node.js API that checks the finished file before saving it.

## From a cut to a shareable MP4

We cut **01:10–01:22** from Blender Foundation’s *Spring* and ran Media Fit with a **2 MiB** cap. The 12-second clip went from **20.89 MiB to 1.73 MiB**.

[Watch the nine-second demo](assets/media-fit-demo.mp4) · [Download MP4](https://raw.githubusercontent.com/grandmaster451/media-tools-video/main/assets/media-fit-demo.mp4) · [Try the Media Tools video editor](https://media-tools.app/trim-video-online)

The demo uses FFmpeg for the cut and Media Fit for the size-checked export. You can also use a clip from your own editor.

```sh
node bin/media-fit.js \
  spring.mp4 share.mp4 \
  --max-bytes 2097152
```

Run the command from a source checkout with Node.js 22+, ffprobe, and an FFmpeg build with libx264 on your PATH. [Prepare the sample clip](#reproduce-the-demo).

## Run from a checkout

```sh
git clone https://github.com/grandmaster451/media-tools-video.git
cd media-tools-video
node bin/media-fit.js input.mov share.mp4 --max-bytes 2097152
```

The command prints JSON with `inputBytes`, `outputBytes`, `maxBytes`, and `outputPath`. Use a new output path and pass the byte count your destination actually accepts. For example, 2 MiB is 2,097,152 bytes.

## Use it in Node.js

From a project next to the Media Fit checkout, install the local package.

```sh
npm install ../media-tools-video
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

Clone the repository and prepare the sample from the [source MP4](https://websooty.tech/media/spring/spring-1080p.mp4).

```sh
git clone https://github.com/grandmaster451/media-tools-video.git
cd media-tools-video
curl -fL https://websooty.tech/media/spring/spring-1080p.mp4 -o spring-source.mp4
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

**Media credit.** [Spring](https://studio.blender.org/projects/spring/) © Blender Foundation | cloud.blender.org/spring. The cover and demo use a trimmed, cropped, resized and re-encoded excerpt with audio removed. The demo adds text overlays. The film material in the cover and demo is [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). [Source attribution](https://studio.blender.org/projects/spring/pages/about/)

The size-budgeting approach comes from the video delivery code in [Media Tools](https://media-tools.app/). This release makes that approach available as a standalone CLI and library.

[Report a bug](https://github.com/grandmaster451/media-tools-video/issues) · [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md) · [MIT License](LICENSE)
