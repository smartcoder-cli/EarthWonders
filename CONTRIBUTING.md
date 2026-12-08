# Contributing to EarthWonders

**English** | [简体中文](./CONTRIBUTING.zh-CN.md) | [日本語](./CONTRIBUTING.ja.md)

Thank you for your interest in contributing to **EarthWonders**! Whether you want to add a new 3D procedural landmark, refine an existing architectural model, improve translations, or fix a bug, this guide walks you through our standardized workflow.

> **Landmark Development Guides**: [English](docs/LANDMARK_DEVELOPMENT_GUIDE.md) · [简体中文](docs/LANDMARK_DEVELOPMENT_GUIDE.zh-CN.md) · [日本語](docs/LANDMARK_DEVELOPMENT_GUIDE.ja.md)  
> **Design & Visual Acceptance Standards**: [English](docs/DESIGN_AND_ACCEPTANCE_STANDARDS.md) · [简体中文](docs/DESIGN_AND_ACCEPTANCE_STANDARDS.zh-CN.md) · [日本語](docs/DESIGN_AND_ACCEPTANCE_STANDARDS.ja.md)

## Quick Start: Add a New Landmark in 1 Folder (Zero Merge Conflicts)

EarthWonders uses a **self-contained Landmark Pack SDK** (`src/landmarks/pack.ts`) powered by Vite `import.meta.glob` auto-discovery. Adding a new landmark requires **zero edits** to `src/wonders.ts`, `src/landmarks/index.ts`, `src/hotspots.ts`, `src/data/referencePhotos.ts`, or `src/i18n/`.

### 1. Scaffold a New Pack

```bash
npm install
npm run new-landmark -- my-landmark-id
```

This creates a self-contained folder at `src/landmarks/packs/my-landmark-id/`:

- `manifest.ts` — Metadata, WGS84 coordinates, camera flight parameters, English copy (required), optional `zh-CN` / `ja` translations, optional reference photo attribution, and 3D inspection hotspots.
- `model.ts` — Procedural Three.js builder exporting `default function createLandmark(kit: SurfaceKit): THREE.Group` with `group.userData.setNightMode`.

### 2. Build & Preview Locally

```bash
npm run dev
```

Open the isolated sandbox preview (no globe overhead) for rapid iteration:

- Daytime: `http://localhost:5173/preview.html?id=my-landmark-id&time=day`
- Nighttime: `http://localhost:5173/preview.html?id=my-landmark-id&time=night`
- Scale comparison: `http://localhost:5173/compare.html`

### 3. Core Quality Gates

Before opening a Pull Request, verify:

1. **1:1 Real-World Scale**: `1 Three.js unit = 1 meter`, Y-up, ground plane at `y = 0`.
2. **English-First Copy**: `locales.en` is required; `zh-CN` and `ja` are optional and automatically fall back to English when omitted.
3. **Night Mode & Geometry Budget**: Expose `group.userData.setNightMode(isNight: boolean)` and keep total triangles `<= 250,000` (recommended `< 80,000` for mobile WebGL).
4. **Open-License Reference Photos Only**: If you add a photo under `public/photos/<id>.jpg`, it **must** come from an open license (e.g. Wikimedia Commons CC BY-SA / CC BY / CC0 / Public Domain) with full attribution in `manifest.ts`.
5. **Pass All Checks**:

```bash
npm test
npm run build
```

## Content & Compliance Policy

EarthWonders is an educational and architectural visualization project. All submissions must follow these guidelines:

- **Acceptable Subjects**: Real-world architectural wonders, engineering landmarks, historical/natural monuments, or benign public cultural creations.
- **Strictly Prohibited**: Illegal content, hate speech, harassment, sexually explicit or violent imagery, politically sensitive propaganda, unsolicited commercial advertising/spam, and unlicensed copyrighted or trademarked assets.
- **Originality & MIT Licensing**: All submitted TypeScript code must be your own original work contributed under the repository's [MIT License](LICENSE), and any reference images must carry a verified open license (CC0 / CC BY / CC BY-SA / Public Domain).
- **Maintainer Moderation**: All PRs require maintainer review before merging. Maintainers reserve the right to close PRs or remove submissions that violate these rules, applicable laws, or architectural quality standards.

## Pull Request Workflow

1. Fork the repository and create a descriptive branch (e.g. `feat/landmark-big-ben` or `fix/burj-uv`).
2. Keep each new landmark PR scoped to `src/landmarks/packs/<id>/` (and optionally `public/photos/<id>.jpg`).
3. Include **daytime and nighttime screenshots** from `preview.html` **plus a main-globe satellite-overlay screenshot** from `/` (verifying `modelHeading` / `+Z = North` alignment) in your PR description.
4. Ensure GitHub Actions CI (`npm test` + `npm run build`) passes cleanly.

> **Live Reference Example**: Inspect [`src/landmarks/packs/pixel-coin/`](src/landmarks/packs/pixel-coin/) (Akihabara Golden Pixel Coin) for a complete, production-verified pack with `updateAnimation`, `setNightMode`, trilingual copy, and 3D hotspots.
