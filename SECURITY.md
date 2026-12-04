# Security policy

Security fixes target the latest published release.

Use GitHub's [private vulnerability reporting](https://github.com/grandmaster451/media-tools-video/security/advisories/new) for suspected issues. Include the affected version, what you observed, and a minimal safe reproduction. Share any sensitive artifacts privately.

Media Fit launches your installed FFmpeg and ffprobe to process local files. When using the library in a service that accepts uploads, run it in isolated workers with appropriate resource limits and a maintained FFmpeg build.
