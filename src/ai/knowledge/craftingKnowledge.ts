export const CRAFTING_KNOWLEDGE = `\
=== CRAFTING SYSTEM (AFNM 0.7.23) ===

Crafting is action-based. Techniques spend Qi Pool and/or Stability and change
Completion, Perfection, condition, buffs, and harmony state. A craft resolves
automatically when its outcome requirements are reached; do not advise the
player to look for a manual "finish craft" action.

OUTCOMES & INSTANT CRAFT:
- Basic, perfect, and sublime requirements are evaluated together; treat
  Completion and Perfection conditions as conjunctive.
- Qi Pool major-tier bonus is +0.3% Completion/Perfection per 1% pool filled.
- Instant Craft uses the higher of a recipe's savedProduction or current
  production; Abundant Reagent boosts multi-item recipe yields.

PLAYER-SELECTED HARMONIES:
On a sublime craft the player selects any unlocked harmony (stored on
recipeStats.harmonyType; Basic Craft can be favourited). Complexities:
- Forge Works x1.2, Alchemical Arts x1.2, Inscribed Patterns x0.9
- Spiritual Resonance x1.3, Formless Way x1.5, Enhancing Echo x1.3
- Eccentric Decree x1.0, Captivating Cadence x1.5, Returning Cycle x1.3
Use live "Selected harmony" and "Harmony state" rather than Forge Works rules.

EQUIPMENT & STATS:
- Players can equip extra flames when extraFlameSlots > 0 (e.g. Purifying Flame).
- Attunement gems socket technique masteries onto matching gear; Bloom Corruption
  on cauldrons/flames advances after crafting.
- Costs use qiCostReduction/Penalty and stabilityCostReduction/Penalty (not old
  poolCostPercentage/stabilityCostPercentage).`;
