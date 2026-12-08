# OpenExplainer

OpenExplainer is an AI-powered video generator that builds complete explainer videos from scratch using just a topic. It gives you full creative control over the entire pipeline—from scripts and voiceovers to sound effects and custom infographics powered by real-time effect generation directly in your browser.

## Start (Windows)
1. Unzip into a **new, empty folder**.
2. Double-click `run.bat` (macOS/Linux: `./run.sh`). First run installs packages. Needs Python 3.10+, Node 20.11+, FFmpeg.
3. Open **Settings** in the app: choose Ollama, NVIDIA or Google AI Studio, add your key, pick a model from the list the service returns, press **Test connection**, and look at **System check**.
4. Edit `.env` for Python paths (`KOKORO_PYTHON=E:\Python311\python.exe` and so on), then restart.

Keys: NVIDIA (build.nvidia.com) or Google AI Studio (aistudio.google.com) if you use their models; Pexels (pexels.com/api) for stock footage. With Ollama and `gemma4` neither is required.

## Use
The steps along the top are the order of work. A step stays locked until the one before it is done.

1. **Topic** — type one, or *Research trends* (scored out of 20, ride or skip, with headlines to check). *Make the whole draft* runs steps 2 and 3 for you.
2. **Script** — add your own links or notes (optional), write, switch between three scored hooks, fix flagged numbers. Measurable script rules that are not met are listed.
3. **Voice** — an AI voice, or **My own voiceover**. Then *Make the draft video*.
4. **Review** — watch scene by scene and approve. *Update video* after changes; *Redo graphics* asks the AI to choose again.
5. **Edit** (optional) — see below.
6. **Export** — upload-ready MP4 with a QC list; 1:1 version and cut-downs.

**Voice lab** auditions, designs and clones AI voices. **Activity** shows what every task did and how long each part took.

## Your own voiceover
In the **Voice** step choose *My own voiceover*, then per scene press **Record** (the browser asks for the microphone once) or **Upload** a file. Or upload one reading of the whole script, with about a second of pause between scenes: it is split at the pauses, so listen to each take afterwards. Takes are trimmed and levelled, and captions are timed to them. If you edit a line, its take is marked *Line changed* and is not used. If you keep an AI voice selected but have some takes, your takes are used for those scenes.

## When something is slow or fails
- While a task runs, the bar under the header shows the current step and its time. **Details** lists every step; **Stop** ends the task.
- **Activity** splits each task's time (AI writing, web search, voice, footage, render) and has the log. The same log is in `data/logs/openexplainer.log`; API keys are never written to it. Send that file when reporting a problem. `LOG_LEVEL=debug` in `.env` adds more.
- **NVIDIA is slow:** look at *First words from … after* in the log (long = the model is queued). Try another model, set **Speed or polish → Fast**, and set **Who looks at video frames → Nobody** (footage ranking makes many calls). Limits: `LLM_IDLE_TIMEOUT` (150 s of silence) and `LLM_TIMEOUT` (480 s in total) in `.env`. Busy-server errors (429, 5xx) are retried.
- **Web search fails:** the app tries your MCP server, Ollama web search, DuckDuckGo, Google News (trends), Bing and Wikipedia, and rests the ones that time out. If all fail, paste notes under **Your sources**. The fallback services can return weaker results, so check the sources list.

## Google AI Studio
Create a key at aistudio.google.com, then in **Settings** choose Google AI Studio, save the key and pick a model. Writing defaults to `gemini-3.8-flash` and looking at footage to `gemini-3.5-flash-lite`, so the many small image requests do not use the writer's quota. Your limits are shown in AI Studio; a used-up daily quota is reported as such instead of being retried. On the free tier Google may use what you send to improve its products, and reviewers may read it.

## 3D graphics
Coins for money raised or earned, a globe for expansion, a tunnel at a turning point, particles behind money or tech lines and a burst on a win are added by the app where the lines call for them, whether or not the AI picked them. **Settings → 3D** sets some, more or off. For a reel made earlier, press **Redo graphics** in Review.

## The editor
Bin on the left (**Graphics**, **Sounds**, **Footage**), monitor in the middle, controls for the selected clip on the right, timeline underneath. Drag the bar above the timeline to resize it.

**Tracks:** graphics, captions (read-only), footage, voice, sound effects, music. Each has mute or hide, and lock. Scene bars sit above them; drag a bar's right edge to make a scene longer or shorter (never shorter than its voice), and everything after it moves along.

| To do this | Do this |
|---|---|
| Move or trim a clip | drag it, or drag its edge (snaps; hold Alt to ignore) |
| Cut a clip | **Razor** (C) and click, or **S** at the playhead |
| Choose which part of a video to keep | select the footage clip → **Seek and choose the part** → scrub, mark in (I) and out (O), set the 9:16 window → **Use this part** |
| Place a graphic or footage on the picture | select it, drag it on the monitor, drag a corner to scale |
| Change how a graphic looks and moves | text and data, position, size, rotation, opacity, entrance, exit, speed, colours, sound |
| Work with sound effects | each is a clip: move, delete, change sound or variation, volume, mute, or use your own file. Effects linked to a graphic move with it |
| Nudge the voice or music | drag the clip; music also has start, skip, fades and ducking |
| Ask for a change in words | **Ask the AI** under a graphic or scene |

Keys: Space play · ←/→ frame (Shift: 10) · Home/End · Alt+←/→ nudge · V/C tools · S split · Ctrl+D duplicate · Delete · N snapping · +/− and Ctrl+wheel zoom · \\ fit · Ctrl+Z / Ctrl+Y.

Footage added by an earlier version has no stored source, so only the cut itself can be re-trimmed.

## AI skills
At every step the AI reads short craft notes from `skills/*.md` (shipped) and `placeholders/skills/*.md` (yours, git-ignored, read first). The director also gets every graphic in the catalogue and the sound list. Turn skills on or off, or add your own, in **Settings → AI skills**; the log says which ones each request carried. The measurable rules (length, short hook, no greeting, one request, loop) are also checked by code and sent back to the writer.

A skill is Markdown with a header: `name`, `description`, `stages` (any of topics, trends, hooks, script, critic, director, ai-edit, footage), then a `## Essentials` section followed by the full rules and examples. **Settings → How much of each skill to send:** *Automatic* sends whole skills to NVIDIA and Google, and on Ollama sends every skill's essentials plus as many whole skills as fit; *Always the whole skill* makes Ollama use a larger context (up to 32,768 tokens, slower and heavier on memory). The log lists what each request carried. A skill's scripts are not run: only its text is sent.

## Your brand and settings
Everything is set in the app, under **Settings**; you never need to edit .env or any code.
- **Brand and channel**: name, voice name, handle, disclaimer, default colours, and an uploaded logo and wordmark (png, svg or jpg, under 3 MB). They are saved in `placeholders/`.
- **Channel profile**: what you cover, who watches, tone, the one request you end with, banned words, no-go topics. It is sent to the AI at every step.
- **AI skills**: upload, edit, disable or delete your own skills. **Create my skills from examples** copies 14 detailed example skills (brand, production, hooks, script, trend fit, caption, voice, footage, graphics, charts, motion, sound, SEO, critic) into `placeholders/skills/` with your profile filled in. Nothing is overwritten unless you press Reset on that skill.
- **All other settings**: connections, search command, voice Python paths and options, rendering, limits, logging and port. Paths are checked when you save, and a Check button tests them. Options that choose which program runs or where a key is sent are accepted only from the Settings page.

**`.gitignore` only protects `placeholders/` when you commit with git.** If you upload files through the GitHub website or share the zip, delete `placeholders/` first. `placeholders.example/` is the public template.

## Language
Pick English, Hindi (Devanagari) or Hinglish on the Topics screen. It drives the writing prompts, the on-screen text, the voice (XTTS language, Kokoro/Edge/Svara starting voice), caption timing, script checks and the welcome / follow lines. The default is `DEFAULT_LANGUAGE` in `.env` (`english`, `hindi` or `hinglish`).

## Editing graphics and captions
- **Align** (Selected tab, graphic): line a graphic up to the left, centre, right, top, middle or bottom of the safe area, nudge it, and set the text alignment inside it (so a title and a list can share one edge).
- **Colours**: every graphic has its own colour set (highlight, text, positive, negative, card fill, panels, small print, extra) and can copy it to all graphics in the scene.
- **Transitions, looks and animations** have plain names (Hard cut, Punch in, Colour wipe, Flash, Glitch, Noir, Faded matte, Bounce in...).
- **Captions**: click a caption clip to take single words off the screen (the voice still says them), switch captions off for one scene, or switch off the label, logo, source line and progress bar for the whole reel (Captions tab).
- **Infographics**: stat grid, numbered steps, ranking bars, definition card and versus card are built from facts, not from the footage. In Ask the AI, "Add an infographic" asks the AI (with your skills) to add one for any scene.

## Voices

Models download on first use (XTTS licence is accepted for you). Press **Download model** in the Voice step to fetch an engine's files in advance and see any error clearly. Voice lines are reused when the text, voice and speed are unchanged; the auto-paced speed is remembered per voice.
Give each engine its own Python environment so their packages do not clash.

| Engine | Install into that environment | `.env` |
|---|---|---|
| Kokoro | what you already have | `KOKORO_PYTHON` |
| svara v1 | CUDA PyTorch from pytorch.org, then `pip install transformers snac accelerate bitsandbytes soundfile torchaudio` | `SVARA_PYTHON` |
| VoxCPM2 (voice design) | Python 3.10–3.12, CUDA PyTorch 2.5+, then `pip install voxcpm soundfile` | `VOXCPM_PYTHON` |
| XTTS v2 | your existing XTTS install | `XTTS_PYTHON` |
| edge (online) | `pip install edge-tts` | `EDGE_PYTHON` (optional) |

For a designed voice: **Voice lab → Design a voice** (VoxCPM2), keep the take you like, use it with `voxcpm`. On an 8 GB card VoxCPM2 is at the limit; close other GPU programs. If it does not fit, try svara with `SVARA_4BIT=1` and clone the kept take there.

## Sound effects
`run.bat` tries to install [earshot](https://github.com/Leonxlnx/earshot) (pinned version) while it is missing, and carries on quickly if GitHub cannot be reached. It makes the effects in code on your CPU. The first draft takes a few minutes longer while it builds the kit. Pick a style under **Editor → Sounds**. If earshot is not installed the app uses basic tones. [sfxwright](https://github.com/m4bwav/sfxwright) is a useful separate checker for clicks and clipping; the app does not need it.

## How footage is sliced
Search → download a 360p copy of the first 5 minutes → find hard cuts → lay 12 numbered frames on one sheet → the vision model (Ollama, NVIDIA or Google) picks the number that fits the sentence → download only that section → crop to 9:16. A poor match is rejected and the next video is tried. The model sees still frames, not motion, so check each clip in Review.

## How scripts are written
Research (web search, plus your own sources) → three hooks from different formulas, scored → script → a second pass scores hook, promise, pace, spoken feel and filmability, and rewrites once if anything is under 4/5 → beat timing. No score predicts views, and the hook scorer was written for English.

Numbers shown on screen are checked against the sources. Anything not found blocks rendering until you tick it.

## Instagram safe area
The default captions sit at your reference style's height, which is lower than the safe box (nothing below y=1440 or in the right 230 px of 1080x1920). Tick **Safe area** under the monitor, or use *Move inside Instagram's safe area* on the Captions tab.

## Customising
Palettes: `studio/src/video/palettes.json`. App themes: `studio/src/styles.css` + `themes.ts`. Graphics: `studio/src/video/`. Prompts: `backend/prompts/`. Skills: `skills/`.

## Security
The server listens on 127.0.0.1 only. Keys saved from Settings are stored unencrypted in `data/settings.json`. Do not share `data/` or `.env`.

## Licences
This project's own code is MIT (`LICENSE`), excluding anything you put in `placeholders/`. **It depends on Remotion, which is not open source in the OSI sense** and needs a paid licence for companies of more than 3 people. XTTS v2 is non-commercial. See `THIRD_PARTY_NOTICES.md`.

## What has and has not been tested
Tested on Linux with stand-in models and services: the pipeline, approval, own voiceover (including recording in Chrome with a test microphone), the NVIDIA and Google retry, error and stop handling against a local imitation, search fallbacks with simulated failures, the new screens and the editor in Chrome, rendered 3D frames, and a full export with loudness and format checks. **Not yet run against real** Ollama, NVIDIA, Kokoro, svara, VoxCPM2, XTTS, Whisper, YouTube, Pexels or any search service, or on Windows.

## Test
`python -m tests.test_pipeline` (add `--render`), `python -m tests.test_reliability`, and `npm run typecheck` in `studio/`.

## Voice engines (Settings → Voice engines)
Each engine (Kokoro, XTTS v2, Svara, VoxCPM, Edge) shows whether its Python packages are installed.
Press **Install and download** and the app installs what is missing (PyTorch with CUDA on NVIDIA machines)
and then downloads the model, with live progress in the Activity panel. **Check** only reports the state.
"No module named torch" means the engine's Python has no PyTorch yet: press Install and download.

## Slow footage
Footage search logs how long each download, frame read and vision look takes. A vision model slower than
"Slow vision limit" (default 25 s) is switched off for 30 minutes, and each scene has a picture-look budget
(default 150 s). Choose a small, non-reasoning vision model in Settings for speed.

## Research results
Trend and story-idea results are kept when you switch screens and are shown again when you return.

## ElevenLabs voiceover
Add your key under Settings > API keys, choose **ElevenLabs** as the voice engine (Voice step or Settings), then
**Refresh list from my install** in the voices page to load your own ElevenLabs voices. The model is set in Settings
(default `eleven_multilingual_v2`, which speaks Hindi and English). Each line uses your ElevenLabs credits.

## Editing the script
On the Script page drag a beat by its handle (or use the arrows) to reorder it, press **+ Insert beat here** to add a
blank beat between two others, and **Split** to cut a beat in two at the cursor (the caption and voice text are cut at
matching places). A repeated closing line or a second "follow" line is removed when a script is written.

## Where the facts come from (free, no key)
On the first screen, **Facts from** chooses: *Web, or AI if nothing found* (default), *Web only*, or *AI writes it (stories)*.
Web search needs no account: it tries your MCP server, Ollama search, DuckDuckGo (the `ddgs` package installs itself the first
time it is needed; switch this off under Settings > Web search), DuckDuckGo lite, Mojeek, Google News, Bing, Hacker News and
Wikipedia, and uses the first that answers. With *AI writes it*, or when the web gives nothing, the AI writes the script from its
own knowledge or invents the story, and the Script page shows a note to check real names and facts yourself.

## The ending of a script
The last scene ends with one question for the comments (the writer is asked for it, and a script without one is sent back for a
rewrite), then a single "Follow {channel} for more." line.

## Editing features (Edit step)
- **Keyframes:** select a clip or a graphic, open *Keyframes*, press the stopwatch next to Zoom, Left/right, Up/down, Rotation or Opacity,
  move the playhead and change the value. ◀ ▶ jump between keyframes, ◆ adds or removes one, and each keyframe can ease smoothly, run straight or hold.
- **Colour and effects:** select a scene, open *Colour and effects*: looks (cinematic, punchy, moody, bleach, golden hour, matte), exposure, contrast,
  saturation, temperature, tint, hue, faded blacks, vignette, film grain and blur. *Use on every scene* copies the grade to the whole reel.

## Captions in Hinglish
On the Script page, **Convert captions to Hinglish** rewrites English captions and the post caption as Hindi in English letters, from the voice text.
New Hinglish scripts are checked and converted automatically when the writer returns English.

## Export page
All rendered videos of the reel are listed (they stay after a reload) with Open, Download and Copy link, and the folder they are saved in.

## More editing features (Premiere-style)

In the editor, next to the keyframes and colour grade:

- **Audio tab**: music, effects and ducking levels, fades, and voice clean-up (noise removal, rumble cut, tone, evening out, levelling). Works on generated voices and your own recordings; the originals are kept.
- **Captions tab**: styles Karaoke, Pill, Bold outline, Boxed, Pop, Minimal or Off, an UPPERCASE switch, and your own text and highlight colours.
- **Transcript tab** (text-based editing): click a word to jump to it, Shift-click to select a run, then Delete. The words are cut out of the voice and everything after moves forward.
- **Markers**: `M` adds or removes a marker at the playhead, `[` and `]` jump between markers, Alt-click a marker to remove it.
- **Ripple delete**: Shift+Delete (or the button) removes a clip and closes the gap.

Tests: `python -m tests.test_edit`.

## Interface layout

- **Header**: Projects, Voice lab, Activity and Settings. The step bar sits below it (Topic, Script, Voice and review, Edit, Export) with the reel name, undo and save state.
- **Projects**: every reel in a list. Pick one to see its progress, script, videos and sources; open it at any step, or delete it.
- **Topic** and **Voice** are centred pages. **Script** uses vertical tabs (Overview, Sources, Post caption, then one tab per beat); drag the beat tabs to reorder, and nothing needs page scrolling.
- **Voice and review** is one page: Voice (with a Generate voice button), then Review with the scenes as vertical tabs next to the player.
- **Settings** has tabs: Brand and channel, API keys, AI writer, Footage and graphics, Voice, AI skills, System, Appearance. Graphite with an amber accent is the default theme; the other themes remain under Appearance.

## Video sizes, long videos and the dockable editor

- **Size**: choose Vertical 9:16, Portrait 4:5 or 3:4, Square 1:1 or Landscape 16:9 when you start a reel (Topic page), or change it in the editor's timeline bar. Changing it cuts your footage again to fit. Footage fills the whole frame; captions and graphics are drawn on the vertical stage, scaled and centred for other sizes, and the label, logo and source line move to the frame edges. Landscape keeps the graphics in a centred column, so check them in the preview. Export can also re-crop to another size.
- **Length**: pick 30 seconds up to 15 minutes, or type any number of seconds. For videos over 75 seconds the writer plans about one beat per 8 seconds. Very long scripts need a capable model and take longer; a local 8 GB model may struggle past a few minutes.
- **Editor panels**: Program, Timeline, Selected, Graphics, Sounds, Footage, Look, Audio, Captions, Voice and Transcript are separate panels. Drag a tab to any edge to split, onto another panel to stack, Shift+drag to float, drag the dividers to resize. The layout is remembered; **Panels** shows or hides each one and **Reset layout** restores the default (picture on the left, tools and timeline on the right).
