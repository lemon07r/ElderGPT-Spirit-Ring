---
title: Release Notes 0.12.0
status: active
authoritative: true
owner: eldergpt-maintainers
last_verified: 2026-12-03
source_of_truth: package.json,src/integration,src/ai/knowledge,scripts/installed-game-runtime.js,scripts/runtime
review_cycle_days: 90
related_files: package.json,src/integration/contextEngine.ts,src/integration/equipmentContext.ts,src/integration/gameLookup.ts,src/ai/knowledge/index.ts,scripts/installed-game-runtime.js,scripts/runtime/lookup-check.ts
---

# ElderGPT Spirit Ring 0.12.0

Targets **AFNM 0.7.23** (installed build `0.7.23-c7ce6be`, `afnm-types@0.7.23`).

## Changes

- **Runtime oracle & types (`0.7.23`)**:
  - Updated `afnm-types` and `gameVersion` to `0.7.23`.
  - Fixed `hasSectState` in `scripts/installed-game-runtime.js` after `SectState.populationTarget` was removed in 0.7.22/0.7.23, and added checks for `physicalStats`/`forgedStats`, `getPhysicalStatValue`, `battles`, `extraFlames`, and `attunements`.
- **Live context upgrades**:
  - `equipmentContext.ts`: extracts equipment `attunements` and `corruption` (honoring `corruption: null` stripping even in static fallback).
  - `contextEngine.ts`: includes `extraFlames` (and legacy `supportFlame`), Body Forging `forgedStats` and Meridian Opening `opened` awakenings, active `battles` state (with `Battle` status), and additional combat stats (`temphp`, `barrierDR`, `artefactCritChance`, `overcrit`, `qiDroplets`).
- **Records lookup**:
  - Added `physical_stats` category to `gameLookup.ts` so tool-capable models can inspect unified physical-stat scaling, forging thresholds, and awakening paths.
- **Knowledge refresh (`AFNM 0.7.23`)**:
  - Updated all five knowledge modules (`gameOverview`, `statFormulas`, `combatKnowledge`, `craftingKnowledge`, `cultivationKnowledge`) for 0.7.18–0.7.23 mechanics while staying within the 2,000-token budget, and routed `Battle` status to combat + stat knowledge.
- **Runtime lookup verification**:
  - Updated `lookup-browser.ts` for `Festival Dumpling Ingredients` now appearing in both `bodyForging` and `mundane` markets at Liang Tiao Village, and updated `lookup-check.ts` New Game probe symbols for `0.7.23-c7ce6be`.
