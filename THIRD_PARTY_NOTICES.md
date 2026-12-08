# Third-party code, models and services

## Code copied into this repository
| What | Where | Licence |
|---|---|---|
| Hook scorer, beat timer and hook formulas from [instagram-agent-skill](https://github.com/Jakeschincariol/instagram-agent-skill), © 2026 Jake Schincariol | `backend/vendor/ig_reel/` | MIT (copy in that folder) |
| svara prompt format and token layout, following [svara-tts-inference](https://github.com/Kenpath/svara-tts-inference) | `backend/tts_worker.py` | Apache 2.0 |

## Installed dependencies
**Remotion is source-available, not OSI open source.** It is free for individuals, non-profits and companies of up to 3 people; larger companies need a paid licence. Read https://github.com/remotion-dev/remotion/blob/main/LICENSE.md before you use or redistribute this project.

MIT: React, three, @react-three/fiber, @remotion/three, Vite, FastAPI, ddgs, faster-whisper. Apache 2.0: TypeScript, requests, python-multipart. BSD-3-Clause: uvicorn (numpy: BSD plus others). MIT-CMU: Pillow. Optional: earshot (MIT, © 2026 Leon Lin) makes the sound effects, and brings numpy, scipy, soundfile, soxr and numba; its fitted sounds come from CC0 recordings. Unlicense: yt-dlp. LGPL-3.0 and MIT: edge-tts. OFL 1.1: Poppins font. FFmpeg is installed separately and has its own licence.

## Voice models (downloaded by you, not included)
| Model | Licence |
|---|---|
| Kokoro | Apache 2.0 |
| svara-TTS v1 | Apache 2.0 (check the model card for conditions on its base model) |
| VoxCPM2 | Apache 2.0 |
| XTTS v2 | Coqui Public Model License: non-commercial |
| edge | Microsoft online service; its terms apply |

## Services and footage
NVIDIA, Ollama models, Pexels and YouTube have their own terms. Footage you download is not covered by this project's licence. Credit is not permission.
