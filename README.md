# Ghrazi Spec Tracker

This app is based on bmlrs' Ghrazi Spec Tracker. Credit to bmlrs for the original app.

An [Alt1](https://runeapps.org/alt1) app for the Ghrazi Blood Knights fight. It shows:

- **The current boss phase** (1–5), read from the phase box under the boss health bar.
- **The next special attack** in every phase, plus the one after it.

## Install

Hosted app: https://dirhazg.github.io/gbk-tracker/

With Alt1 running, open:

```text
alt1://addapp/https://dirhazg.github.io/gbk-tracker/appconfig.json
```

Build the app using the development instructions below, then add `dist/appconfig.json` in Alt1.

The app needs **pixel** permission.

## How it works

- **Phase:** the app finds the `Phase: N` box on screen and compares it against a reference image for each phase.
- **Specs:** the app reads your chatbox for the boss lines:

| Chat line | Spec |
|---|---|
| Your blood becomes tribute! | Bleed |
| FALL IN LINE / SUFFER UNTO ME | Crosscut |
| Nowhere is beyond our reach! | Lunge |
| BEAR THE CRIMSON MARK | Meatball |
| Drown in Blood! | Waves |
| LET THE SANGUINE ENGULF YOU | Diamond |
| Your mind betrays you! | Mind flail |

Tiles has no chat line. It always comes with bleed.

- **Cycles:** phases 1–3 have a 3-spec cycle and phases 4–5 a 6-spec cycle. Phase 1 and phase 4 start at spec 1. Phases 2, 3 and 5 carry on from the phase before: if phase 4's last spec was #2, phase 5 starts at #3.

| # | Phase 1 | Phase 2 | Phase 3 |
|---|---|---|---|
| 1 | Crosscut | Crosscut | Crosscut |
| 2 | Lunge + waves | Lunge + mind flail | Lunge + waves |
| 3 | Bleed + meatball | Bleed + waves | Bleed + diamond |

| # | Phase 4 | Phase 5 |
|---|---|---|
| 1 | Bleed + tiles | Bleed + tiles |
| 2 | Crosscut | Crosscut |
| 3 | Lunge + waves | Lunge + meatball |
| 4 | Bleed + meatball | Bleed + tiles |
| 5 | Crosscut | Crosscut |
| 6 | Lunge + waves | Lunge + waves/diamond |

- **Resets:** the tracker resets on the boss death line ("No... This cannot be!"), on "Welcome to your session against…", or when the phase box has been gone for 10 seconds.
- **Manual correction:** if the tracker gets out of step, use **◀ Back** and **Spec done ▶** to fix it.

## Troubleshooting

- **Always "No boss phase shown":** phase detection uses reference images taken at one interface scale. A different interface scale won't match. Send a screenshot of your phase box so a matching image can be added.
- **Specs don't advance:** the chatbox must be visible and show game messages, with the boss lines on screen.

## Development

```
npm ci
npm run build    # outputs to dist/
```

For local testing, add `dist/appconfig.json` in Alt1 (not the one in `src/`).

Every push to `main` builds the app and deploys it to GitHub Pages through `.github/workflows/pages.yml`.

## Font training

Open **Font training** in the app. Capture the chatbox or load an unscaled PNG.
For best training samples, use a solid black chat background and a consistent font size.
Click a solid text pixel to sample its color. Select a sentence or multiline area, type
the exact text with matching line breaks, and choose **Preview sentence splits**. Review
the cyan character boxes, then choose **Save sentence glyphs**. If automatic splits do
not match, adjust the color/threshold or supply character boundaries as xStart:xEnd
pairs, one comma-separated row per text line. Single-character training remains available. Keep every crop the same height and vertical alignment;
include the character's normal advance width. Train uppercase, lowercase, digits, and
punctuation used in boss names, messages, and timestamps. Missing glyphs cannot be read.

Set the baseline relative to the crop top, line height, reader baseline offset, and space
width. Build the profile, select a complete text line with the same top alignment, and
choose **Test crop**. Use the profile only after the preview reads correctly.
Profiles persist on this device across deployments at the same origin. Export JSON as a backup.
Training crops themselves are temporary until a profile is built.

To distribute a verified exported profile to everyone:

```text
node scripts/bundle-font-profile.cjs path/to/gbk-font-profile.json
npm run build
```

Commit the generated `src/bundled-font-data.ts` and deploy. Fresh users automatically
use the first bundled profile; a user's saved selection takes priority. Additional
profiles can be selected in Font training. This trains known glyphs; it is not a general
OCR engine and does not automatically learn arbitrary future fonts.
