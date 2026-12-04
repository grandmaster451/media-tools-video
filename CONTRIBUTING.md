# Contributing to Media Fit

Install Node.js 22+, FFmpeg with `libx264`, and ffprobe. Then run `npm test` from the repository root. Tests generate their own inputs so the repository stays free of media fixtures.

For a bug report, include the OS, versions of Media Fit and FFmpeg, the exact command, the byte limit, and the complete error. A minimal synthetic fixture or a command that generates it is especially helpful. Share files only when you have permission to publish them.

Keep pull requests focused and include a reproducible check when behavior changes. For encoding changes, verify the finished file's size and format. Keep the input intact and use a new destination.

Use the [security policy](SECURITY.md) for private vulnerability reports.
