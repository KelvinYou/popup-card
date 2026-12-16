# Pop-up card

A 3D paper pop-up greeting card (Vite + TypeScript + three.js). You set it up through a config:
the text, colours, fonts, motif, layer art, particles and lighting props all come from one preset file.
It ships with an anniversary card.

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # keying + text unit tests
npm run build      # static site in dist/ (absolute paths: host at the domain root)
```

## Personalise without rebuilding

URL parameters override the preset:

| Param   | Example               | Effect                                   |
|---------|-----------------------|------------------------------------------|
| `card`  | `anniversary`         | which preset                             |
| `to`    | `Amy`                 | name on the cover, `{to}`                |
| `from`  | `Ben`                 | signature, `{from}`                      |
| `since` | `2019-06-01`          | start of the year count; empty = no date |
| `note`  | `Line%20one%0ALine 2` | the handwritten note (`%0A` = new line)  |

`/card/?to=Amy&from=Ben&since=2019-06-01` (old `/?…` links redirect to `/card/`)

## Make a new card

1. Paint the layers. Use 3:2 images. Put each cut-out on a flat `#00ff00` green background.
   - `backdrop`: fills the back panel, no keying (sky, wall, scenery)
   - `layers`: pop-ups from back to front (hills, a tree, a front border)
   - Gold areas become metallic foil. A glow rule (`moon`, `windows`, `lights`, or your own
     `GlowRule`) picks the pixels that light up once the card opens.
2. Put the images in `public/art/<id>/`. They are keyed in the browser, in a worker, so there is
   no preprocessing step. Convert PNGs to high-quality WebP to keep the download small.
3. Copy `src/config/presets/anniversary.ts` to `<id>.ts`. Change the text, theme, layer sizes
   and particles. Every field is documented in `src/config/types.ts`.
4. Register it in `PRESETS` in `src/config/index.ts`, then open `/card/?card=<id>`.

Text fields take the placeholders `{to}`, `{from}`, `{counter}`, `{date}` and `{n}`. `textNoDate`
replaces any text field when the card has no date.

## Layout

```
src/
  main.ts              card viewer (/card/): config → text → theme → scene
  core/three-compat.ts r128 look shims; import first in every entry that renders
  landing/, editor/    placeholders for / and /create/ (PLAN.md P4, P3)
  config/              types, presets, URL overrides
  text.ts              year count, placeholders
  ui.ts                DOM: theme variables, buttons, note dialog
  art/chroma.ts        green-screen key, foil (orm) and glow maps (pure, tested)
  art/load.ts          worker keying (main-thread fallback) → GPU textures
  scene/               card geometry, paper sheets, room and candles, particles, bloom + grade
```

## Backend

Supabase (`supabase/`): `0001`/`0002` migrations, edge functions `create-card`, `update-card`, `sign-upload`, `report-card`, `cleanup`.
The browser only needs `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` (put them in `.env.local`). Without them the
viewer, demos and presets still work; making and opening shared cards does not.
Deploy: `supabase functions deploy --project-ref <ref> --use-api`. `supabase/tests/rls.sql` checks the access rules.
Vercel needs the same two variables plus `CRON_SECRET` and `CLEANUP_SECRET` (the latter also set as a Supabase secret).

## Releasing

`main` is the working branch; CI (typecheck, tests, build) runs on every push and PR. Production only changes when you tag:

```bash
npm version minor        # or patch / major: bumps package.json, commits, tags vX.Y.Z
git push origin main --follow-tags
```

The `Release` workflow re-runs the checks on the tagged commit, deploys that commit to Vercel production, and creates a
GitHub Release with notes. Pushes to `main` never deploy (`vercel.json` turns that off); branches and PRs get previews.
One-time setup, either way: (a) create a token at vercel.com/account/tokens and run `gh secret set VERCEL_TOKEN`, with
`VERCEL_ORG_ID` and `VERCEL_PROJECT_ID` from `.vercel/project.json`; or (b) with no token, the workflow moves a `release`
branch instead, and you set Vercel > Settings > Environments > Production > Branch Tracking to `release`.
Supabase migrations and edge functions are not part of the workflow. Before tagging a release that needs them, run
`supabase db push` and `supabase functions deploy`. Migrations must still work with the previous release, so a rollback
stays safe.

Rollback, in this order:

1. Restore service: `vercel rollback <deployment>` (or Instant Rollback in the dashboard). This turns off automatic
   production assignment.
2. Fix forward on `main` and tag a new patch version. After the release workflow deploys it, run
   `vercel promote <that deployment>` to give it the production domain and turn automatic assignment back on.
3. Never move or re-push an existing tag.

Shared rules: `personal-os/docs/release-standard.md`. The Vercel CLI in `release.yml` is pinned; bump it on purpose.

## Notes

- This is a port of a three r128 single-file card to three 0.187. To keep the r128 look, `core/three-compat.ts`
  turns off colour management and removes the newer ×π on diffuse environment light. Point
  lights use softer decay. Bloom buffers are 8-bit. See the comments in `scene/ambience.ts` and
  `scene/post.ts`.
- Without WebGL, the page shows only the note.
