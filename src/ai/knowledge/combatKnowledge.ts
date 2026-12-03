export const COMBAT_KNOWLEDGE = `\
=== COMBAT SYSTEM (AFNM 0.7.23) ===

Combat executes ordered stances (with Timeline controls in Manual mode and
completed-fight replays). The runtime determines technique-slot capacity from
cultivation realm; the live STANCES section reports the current capacity. Respect
opener/finisher rules, instance limits, and the 5-stack mastery cap.

Damage, barrier, temporary health, healing, buffs, technique timing, party
members, auto-use items, and enemy state interact dynamically. Missing Qi
Droplets incur barrier debt proportional to Max Barrier that must be repaid via
barrier generation before taking new debt. After round 100, Desperation ramps
damage while healing, barrier, and temporary-health gains decay progressively.

Player and enemy health use the unified health system (cultivator resistance is
removed). Protection is a raw stat, not a percentage. Sparring scales both sides
and equipped gear bonuses down to the lower fighter's realm and stage.

Stance rules and lifeform conditional cycles support health, Total Health,
Temporary Health, Enemy Barrier, My Current Realm, Active Pill Effects, and
mastery-granted buff conditions, with per-stance-index use limits.

Battles is a separate real-time autobattler mode unlocked at Inner Disciple,
using formations, battle arts, and battle treasures.`;
