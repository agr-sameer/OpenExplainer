# Contributing

- `python -m tests.test_pipeline` (add `--render` for a full export) and `npm run typecheck` in `studio/` must pass.
- A new graphic needs: a component, an entry in `studio/src/video/catalog.json`, and a line in `overlays.tsx`. Poses come from the frame number, never from a clock, so preview and export match. Give it a `when` line: that is how the AI knows to use it.
- A new palette is one object in `studio/src/video/palettes.json`. A new app theme is one CSS block in `styles.css` and a name in `themes.ts`.
- A new AI skill is one Markdown file in `skills/`, written in your own words.
- The model proposes, code validates. Every model step needs a fallback or a clear error.
- Never commit `.env`, `data/`, keys, voices or downloaded footage.
- Do not add third-party code without its licence in `THIRD_PARTY_NOTICES.md`.
