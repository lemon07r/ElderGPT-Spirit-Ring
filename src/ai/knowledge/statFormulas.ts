export const STAT_FORMULAS = `\
=== VERIFIED STAT GUIDANCE (AFNM 0.7.23) ===

PHYSICAL STATS & FORGING:
Derived base stats come from unified physical-stat scaling (inspectable via
physical_stats records) plus Body Forging stat forging and Meridian Opening
awakenings when unlocked.

COMBAT STATE:
HP/maxHP, barrier/maxBarrier, temporary health (temphp), power, artefact power,
defense, protection, damage reduction (dr), barrierDR, critical/artefact-crit
chance and multiplier, overcrit, school boosts/resistances, Qi Droplets, and
healing/barrier modifiers may all appear in the live context.

CRAFTING STATE:
Qi Pool, Control, Intensity, critical stats, overcrit/overcritCapBonus,
refinementCritChance, production, cauldronBoost, flameBoost, extraFlameSlots,
toxicity resistance, item effectiveness, qiCostReduction/qiCostPenalty,
stabilityCostReduction/stabilityCostPenalty, success-chance modifiers, and
Completion/Perfection/Stability/Qi boosts may appear. Do not interpret a zero
cost-reduction stat as a zero final action cost.

Equipment can contribute through stats, combatStats, root fields, buffs,
enchantments, harmony augments, attunements, and corruption. Use resolved live
values rather than reconstructing totals from base item definitions.`;
