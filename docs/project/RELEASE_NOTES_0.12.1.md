---
title: Release Notes 0.12.1
status: active
authoritative: true
owner: eldergpt-maintainers
last_verified: 2026-12-03
source_of_truth: package.json,src/ai/client.ts,src/ai/modelLimits.ts,src/ui/inputShortcuts.ts,src/ui/components/SettingsPanel.tsx
review_cycle_days: 90
related_files: package.json,src/ai/client.ts,src/ai/modelLimits.ts,src/ui/inputShortcuts.ts,src/ui/components/ChatPanel.tsx,src/ui/components/ChatComposer.tsx,src/ui/components/SettingsPanel.tsx,README.md,docs/assets/workshop-description.bbcode
---

# ElderGPT Spirit Ring 0.12.1

Targets **AFNM 0.7.23** (installed build `0.7.23-c7ce6be`, `afnm-types@0.7.23`).

## Changes

- **OpenRouter & endpoint normalization (`src/ai/client.ts`)**:
  - `normalizeChatUrl()` now defaults missing URL schemes (`https://`, or `http://` for loopback hosts), normalizes OpenRouter base paths (`/`, `/api`, `/v1`) to `/api/v1/chat/completions` or `/api/v1/messages`, and swaps `/chat/completions` ↔ `/messages` when provider mode changes.
  - Added `AIClient.testConnection()` for non-streaming connection verification with redacted errors.
  - Improved error diagnostics: extracts OpenAI `error.metadata.raw` upstream details, turns HTML 404/error pages into concise `HTTP <status>` messages, and hints at provider/URL mismatches when SSE streams end without matching events.
- **OpenRouter model limits (`src/ai/modelLimits.ts`)**:
  - Added `probeOpenRouter()` using `GET https://openrouter.ai/api/v1/models` (cached per session, preferring exact `:tag` matches), skipped local LM Studio/Ollama probes on known cloud hosts, and stripped `provider/` prefixes and `:tag` suffixes in `lookupStatic()`.
- **Electron `Ctrl+V` paste fix (`src/ui/inputShortcuts.ts`, `ChatPanel.tsx`, `ChatComposer.tsx`, `SettingsPanel.tsx`)**:
  - Replaced `event.preventDefault()` on `Ctrl/Cmd+V` with `schedulePasteFallback()` (and switched `onPasteCapture` to bubble-phase `onPaste`) so native Electron/Chromium paste runs first without `file://` clipboard permission errors or double-pasting.
- **Settings UX & guides (`SettingsPanel.tsx`, `README.md`, `docs/assets/workshop-description.bbcode`)**:
  - Added Quick Presets (`OpenRouter`, `OpenAI`, `Anthropic`, `Local`), resolved endpoint preview, OpenRouter `provider/model` guidance tip, API key `Show/Hide` toggle, `Test Connection` button (aborts on edit/unmount), and 400ms debounced model-limit probing.
