# Your channel files

Everything here is set from **Settings > Brand** and **Settings > AI skills**, so you normally never touch this folder.
`placeholders/` is created for you, is git-ignored, and holds only:

| File | What it is | Set from |
|---|---|---|
| `brand.json` | channel name, name for the voice, handle, disclaimer, colours, channel profile | Settings > Brand |
| `logo.png`, `logo.svg` or `logo.jpg` | your logo (one file) | Settings > Brand > Upload logo |
| `wordmark.png`, `wordmark.svg` or `wordmark.jpg` | optional lettering | Settings > Brand > Upload wordmark |
| `logo.json` | optional vector paths that are drawn in the palette colours and animated | (advanced) |
| `skills/*.md` | your AI skills | Settings > AI skills |

`placeholders.example/skills/` holds one detailed example for each part of the pipeline (brand, production, hooks,
script, trend fit, caption, voice, footage, graphics, charts, motion, sound, SEO, critic). They contain words like
{{CHANNEL_NAME}} and {{NICHE}}. In Settings, fill in your channel profile and press **Create my skills from examples**:
the words are replaced for you and the files are saved into `placeholders/skills/`. Edit them afterwards in the app.
