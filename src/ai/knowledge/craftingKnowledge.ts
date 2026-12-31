import type { GameContext } from '../../integration/contextEngine';

/** Used only when the running game does not expose its harmony registry. */
const FALLBACK_COMPLEXITIES = `\
- Forge Works x1.2, Alchemical Arts x1.2, Inscribed Patterns x0.9
- Spiritual Resonance x1.3, Formless Way x1.5, Enhancing Echo x1.3
- Eccentric Decree x1.0, Captivating Cadence x1.5, Returning Cycle x1.3`;

export function craftingKnowledge(harmonies: GameContext['harmonies']): string {
  const complexities = harmonies.length > 0
    ? harmonies.map(({ name, complexity }) => `- ${name} x${complexity}`).join('\n')
    : FALLBACK_COMPLEXITIES;
  return `\
=== CRAFTING SYSTEM (AFNM 0.7.27) ===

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
${complexities}
Eccentric Decree judges every gain of an action against the focus it started
with, and switches focus at most once, after the action.
Use live "Selected harmony" and "Harmony state" rather than Forge Works rules.

CRITICAL STATS:
- Each 1% crit chance above 100% adds 1.5% crit multiplier; each 1% overcrit
  above 90% adds 2.5%.
- Converging Jade's derived Completion cannot crit.

EQUIPMENT & STATS:
- Players can equip extra flames when extraFlameSlots > 0 (e.g. Purifying Flame).
- Attunement gems socket technique masteries onto matching gear; Bloom Corruption
  on cauldrons/flames advances after crafting.
- Costs use qiCostReduction/Penalty and stabilityCostReduction/Penalty (not old
  poolCostPercentage/stabilityCostPercentage).`;
}
