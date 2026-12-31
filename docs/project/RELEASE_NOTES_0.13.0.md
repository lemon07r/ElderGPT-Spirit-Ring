---
title: Release Notes 0.13.0
status: active
authoritative: true
owner: eldergpt-maintainers
last_verified: 2026-12-31
source_of_truth: package.json,src/ai/client.ts,src/ai/connectionHelp.ts,src/ai/knowledge/craftingKnowledge.ts
review_cycle_days: 90
related_files: package.json,src/ai/client.ts,src/ai/knowledge/craftingKnowledge.ts,scripts/runtime/lookup-check.ts,README.md,docs/assets/workshop-description.bbcode
---

# ElderGPT Spirit Ring 0.13.0

Targets **AFNM 0.7.27** (installed build `0.7.27-4a77660`, `afnm-types@0.7.27`).

## Changes

- **Connection errors** say what to check: key, credit, model ID, URL, timeout, an
  unreachable server, or a chat too long for the model. A saved key is hidden if it
  ends up in an error message.
- **Test Connection** fails when the address answers without a chat reply, such as a
  web page, and waits as long as your timeout setting.
- **More addresses work as pasted**: any OpenRouter link, home-network servers without
  `http://`, `/v1/models` links, and the Gemini, Z.ai and MiniMax base URLs.
- **Fights**: the advisor sees the current foe's health, barrier and buffs, and yours.
- **Crafting**: it sees the next Completion and Perfection thresholds, the maximum,
  upcoming conditions and buffs. Harmony is mentioned only for sublime crafts.
- **Names and numbers** for realms, rarities and harmonies come from your running game,
  including harmonies added by mods.
- **Inventory and records**: the advisor is told when more than 50 stacks are carried,
  and record search finds names from their words in any order.
- **Proactive hints** are tried at most once every 45 seconds, about the latest moment
  only, and their failures stay out of the chat.
- **Cut-off replies** say so and name the setting to raise.
- **Long chats**: an empty or cut-off summary no longer replaces the conversation. Past
  20 saved chats, the least recently used one is dropped.
- Crafting guidance covers the 0.7.26 crit conversion, Converging Jade and Eccentric
  Decree rules.
