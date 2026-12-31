import type {
  CombatStatsMap,
  CurrentCombatState,
  Item,
  ItemDesc,
  Realm,
  RootState,
  Translatable,
} from 'afnm-types';
import { readSettingsSnapshot, type MemoryNote } from '../config/settings';
import { getGameStateSource, readGameStateSnapshot } from './gameState';
import type {
  BattleContext,
  CombatContext,
  CraftBar,
  CraftingContext,
  CoreFormationAltarContext,
  EquipmentPiece,
  EventSummaryContext,
  ForgingBreakthroughContext,
  GameContext,
  InventoryEntry,
} from './contextTypes';
import { buildEquipmentPiece } from './equipmentContext';
import { extractSoulShardDelve } from './delveContext';
import { asDisplayString, realmDisplayName } from './displayText';
import { extractSectContext } from './sectContext';

const MAX_INVENTORY_ITEMS = 50;
const MAX_BUFFS = 12;

export type { GameContext } from './contextTypes';

// ---------------------------------------------------------------------------
// Defaults
// ---------------------------------------------------------------------------

const DEFAULT_CONTEXT: GameContext = {
  source: 'unavailable',
  status: 'Idle',
  screen: 'unknown',
  location: 'Unknown Region',
  player: {
    name: 'Unknown Disciple', realm: null, realmProgress: null,
    hp: null, qi: null, qiDroplets: null, money: null, favour: null,
    injured: false, partySize: 0,
    physicalStats: null, socialStats: null, affinities: null, reputation: null,
  },
  maxTechniqueSlots: null,
  equipment: [], inventory: [], inventoryOmitted: 0, techniques: [], craftingActions: [],
  stances: [], quests: [], characters: [], guild: null, sect: null,
  calendar: { year: null, month: null, day: null },
  combat: null, crafting: null, harmonies: [],
  research: { queue: [], glyphs: [] },
  coreFormationAltars: null,
  forging: null,
  battle: null,
  soulShardDelve: null, recentEvents: [],
};

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function getDisplayLocation(snapshot: RootState): string {
  const locationId = snapshot.location.current;
  if (!locationId) return DEFAULT_CONTEXT.location;
  const displayName = typeof window === 'undefined'
    ? undefined : window.modAPI?.gameData?.locations?.[locationId]?.displayName;
  return asDisplayString(displayName, locationId);
}

function formatName(forename: string | undefined, surname: string | undefined): string {
  return [forename, surname].filter(Boolean).join(' ').trim() || DEFAULT_CONTEXT.player.name;
}

function nonZeroMap(src: Record<string, number> | null | undefined): Record<string, number> | null {
  if (!src) return null;
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(src)) {
    if (typeof v === 'number' && v !== 0) out[k] = v;
  }
  return Object.keys(out).length > 0 ? out : null;
}

function getItemDatabase(): Record<string, Item> | null {
  if (typeof window === 'undefined') return null;
  return window.modAPI?.gameData?.items ?? null;
}

const COMBAT_STAT_KEYS: (keyof CombatStatsMap)[] = [
  'maxhp', 'hp', 'maxbarrier', 'barrier', 'temphp', 'power', 'artefactpower',
  'defense', 'protection', 'dr', 'barrierDR', 'barrierMitigation', 'critchance',
  'critmultiplier', 'artefactCritChance', 'overcrit', 'lifesteal',
  'qiDroplets', 'vulnerability', 'weakness',
  'damageBoost', 'healingBoost', 'barrierBoost',
  'fistBoost', 'blossomBoost', 'weaponBoost', 'cloudBoost', 'bloodBoost', 'celestialBoost',
  'fistResistance', 'blossomResistance', 'weaponResistance', 'cloudResistance', 'bloodResistance', 'celestialResistance',
];

function extractKeyStats(statsMap: Partial<CombatStatsMap>): Record<string, number> | null {
  const out: Record<string, number> = {};
  for (const k of COMBAT_STAT_KEYS) {
    const v = statsMap[k];
    if (typeof v === 'number' && v !== 0) out[k] = v;
  }
  return Object.keys(out).length > 0 ? out : null;
}

function getTechniqueSlots(realm: string | null | undefined): number | null {
  if (!realm) return null;
  try {
    const fn = typeof window !== 'undefined' ? window.modAPI?.utils?.getTechniqueSlots : undefined;
    if (fn) return fn(realm as Realm);
  } catch { /* unavailable */ }
  return null;
}

function extractCoreFormationAltars(
  snapshot: RootState,
): CoreFormationAltarContext | null {
  const beatenAltars = snapshot.breakthrough.coreFormation?.beatenAltars ?? [];
  if (beatenAltars.length === 0 || typeof window === 'undefined') return null;

  const aggregate = window.modAPI?.actions?.getCoreFormationAltarStats;
  if (!aggregate) return null;

  try {
    return {
      beatenAltars: [...beatenAltars],
      ...aggregate(snapshot.breakthrough),
    };
  } catch {
    return null;
  }
}

function extractForgingContext(
  snapshot: RootState,
): ForgingBreakthroughContext | null {
  const forgedMap = snapshot.breakthrough?.bodyForging?.forging?.forgedStats;
  const forgedStats = forgedMap
    ? Object.entries(forgedMap)
        .filter(([, active]) => Boolean(active))
        .map(([stat]) => stat)
    : [];
  const openedMap = snapshot.breakthrough?.greaterMeridianOpening?.opened;
  const awakenings: Record<string, string> = {};
  if (openedMap) {
    for (const [stat, path] of Object.entries(openedMap)) {
      if (typeof path === 'string' && path.trim()) {
        awakenings[stat] = path;
      }
    }
  }
  if (forgedStats.length === 0 && Object.keys(awakenings).length === 0) {
    return null;
  }
  return { forgedStats, awakenings };
}

function extractBattleContext(snapshot: RootState): BattleContext | null {
  const battles = snapshot.battles;
  if (!battles) return null;
  const hasActive = Boolean(battles.active && !battles.active.settled);
  const isBattlesScreen = snapshot.screen?.screen === 'battles';
  if (!hasActive && !battles.raid && !isBattlesScreen) {
    return null;
  }
  const artsEntries = Object.entries(battles.playerArts ?? {}).filter(
    (entry): entry is [string, string] =>
      typeof entry[1] === 'string' && entry[1].length > 0,
  );
  return {
    active: hasActive,
    encounter: battles.active?.initial?.encounter?.name ?? battles.encounter ?? null,
    realm: battles.realm ? realmDisplayName(battles.realm) : null,
    settled: Boolean(battles.active?.settled),
    clearedCount: battles.cleared?.length ?? 0,
    raidId: battles.raid?.id ?? null,
    playerArts: artsEntries.length > 0 ? Object.fromEntries(artsEntries) : null,
  };
}

function deriveStatus(snapshot: RootState): string {
  if (
    snapshot.combat.playerState ||
    snapshot.combat.player ||
    (typeof window !== 'undefined' && window.modAPI?.combat?.isInCombat?.())
  ) return 'InCombat';
  if (snapshot.crafting.progressState || snapshot.crafting.recipe) return 'Crafting';
  if (snapshot.battles?.active && !snapshot.battles.active.settled) return 'Battle';
  if (snapshot.gameEvent.gameEvent) return 'Event';
  return 'Idle';
}

function extractHarmonies(): GameContext['harmonies'] {
  const configs = typeof window === 'undefined' ? undefined : window.modAPI?.gameData?.harmonyConfigs;
  return Object.entries(configs ?? {}).map(([key, config]) => ({
    name: asDisplayString(config.name, key),
    complexity: config.complexityMultiplier,
  }));
}

function extractCraftBars(snapshot: RootState): CraftingContext['bars'] {
  const { recipe, recipeStats, progressState, player: crafter } = snapshot.crafting;
  if (!recipe || !recipeStats || !progressState) return null;
  const utils = typeof window === 'undefined' ? undefined : window.modAPI?.utils;
  let capBoost = 0;
  for (const buff of crafter?.buffs ?? []) {
    if (!buff.bonusMaximumQuality) continue;
    capBoost += Math.floor(utils?.evaluateScaling?.(
      { ...buff.bonusMaximumQuality, eqn: undefined }, { ...crafter!.stats, stacks: 1 }, 1,
    ) ?? 0);
  }
  const { realm } = snapshot.player.player;
  const bar = (value: number, first: number, cap: number | undefined): CraftBar => {
    const max = cap !== undefined && Number.isFinite(cap) ? cap : null;
    const next = utils?.getBonusAndChance?.(value, first).nextThreshold;
    return { value, first, max, next: next === undefined ? null : Math.floor(Math.min(next, max ?? next)) };
  };
  return {
    completion: bar(progressState.completion, recipeStats.completion,
      utils?.getMaxCompletion?.(recipe, recipeStats, realm, capBoost).flat),
    perfection: bar(progressState.perfection, recipeStats.perfection,
      utils?.getMaxPerfection?.(recipe, recipeStats, realm, capBoost).flat),
  };
}

function describeBuffs(
  buffs: Array<{ name: string; displayName?: Translatable; stacks: number }> | undefined,
): string[] {
  return (buffs ?? []).slice(0, MAX_BUFFS)
    .map((buff) => `${asDisplayString(buff.displayName, buff.name)} x${buff.stacks}`);
}

function extractCombatContext(snapshot: RootState): CombatContext | null {
  let runtimeCombat: CurrentCombatState | undefined;

  try {
    const combatApi = window.modAPI?.combat;
    if (combatApi?.isInCombat?.()) {
      runtimeCombat = combatApi.getCombatState?.();
    }
  } catch {
    runtimeCombat = undefined;
  }

  const snapshotHasCombat = Boolean(snapshot.combat.playerState || snapshot.combat.player);
  const playerState = runtimeCombat?.playerState ?? snapshot.combat.playerState;
  const enemies = runtimeCombat?.enemies ?? snapshot.combat.enemies;
  const enemyState = runtimeCombat?.enemyState ?? snapshot.combat.enemyState;

  if (!snapshotHasCombat && !runtimeCombat) {
    return null;
  }

  return {
    enemyNames: enemies.map((e) => asDisplayString(e.displayName, e.name)),
    enemyCount: enemies.length,
    playerHp: playerState?.stats?.hp ?? null,
    playerMaxHp: playerState?.stats?.maxhp ?? null,
    playerStats: playerState?.stats ? extractKeyStats(playerState.stats) : null,
    isSpar: Boolean(runtimeCombat?.isSpar ?? snapshot.combat.isSpar),
    playerBuffs: describeBuffs(playerState?.buffs),
    currentEnemy: enemyState?.stats
      ? {
          name: asDisplayString(enemyState.displayName, enemyState.name ?? 'Unknown'),
          realm: `${realmDisplayName(enemyState.realm)} ${enemyState.realmProgress}`,
          hp: enemyState.stats.hp,
          maxHp: enemyState.stats.maxhp,
          barrier: enemyState.stats.barrier ?? 0,
          buffs: describeBuffs(enemyState.buffs),
        }
      : null,
    round: runtimeCombat?.roundNum ?? null,
  };
}

// ---------------------------------------------------------------------------
// Extraction
// ---------------------------------------------------------------------------

export function extractContext(snapshot: RootState | null = readGameStateSnapshot()): GameContext {
  if (!snapshot) return DEFAULT_CONTEXT;

  const itemDb = getItemDatabase();
  const p = snapshot.player.player;

  const combat = extractCombatContext(snapshot);

  const craftingTeamUp = snapshot.gameEvent.craftingTeamUpOverride;
  const craftingPlayer = snapshot.crafting.player;
  // Every craft carries a harmony type (Formless by default); only sublime ones use it.
  const harmonyType = snapshot.crafting.recipe?.isSublimeCraft
    ? snapshot.crafting.recipeStats?.harmonyType ?? snapshot.crafting.recipe.harmonyTypeOverride ?? null
    : null;
  const harmonyConfig = harmonyType && typeof window !== 'undefined'
    ? window.modAPI?.gameData?.harmonyConfigs?.[harmonyType]
    : undefined;
  const recipeStats = snapshot.crafting.recipeStats;
  const crafting = snapshot.crafting.progressState || snapshot.crafting.recipe
    ? {
        recipe: snapshot.crafting.recipe?.name ?? null,
        completion: snapshot.crafting.progressState?.completion ?? null,
        perfection: snapshot.crafting.progressState?.perfection ?? null,
        stability: snapshot.crafting.progressState?.stability ?? null,
        bars: extractCraftBars(snapshot),
        maxStability: recipeStats
          ? recipeStats.stability - (snapshot.crafting.progressState?.stabilityPenalty ?? 0)
          : null,
        harmony: snapshot.crafting.progressState?.harmony ?? null,
        harmonyType,
        harmonyName: harmonyType ? asDisplayString(harmonyConfig?.name, harmonyType) : null,
        harmonyState:
          (harmonyType && snapshot.crafting.progressState?.harmonyTypeData) || null,
        complexityMultiplier: harmonyConfig?.complexityMultiplier ?? null,
        condition: snapshot.crafting.progressState?.condition ?? null,
        nextConditions: [...(snapshot.crafting.progressState?.nextConditions ?? [])],
        buffs: describeBuffs(craftingPlayer?.buffs),
        step: snapshot.crafting.progressState?.step ?? null,
        consumedPills: snapshot.crafting.consumedPills,
        autoUseItems: (
          p.currentCraftingAutoUseLoadout?.slots ?? []
        ).map((slot) => slot?.item ?? null),
        recommendedTechniqueTypes:
          snapshot.crafting.progressState?.harmonyTypeData?.recommendedTechniqueTypes ?? [],
        companion: craftingTeamUp ? asDisplayString(craftingTeamUp.displayName, craftingTeamUp.name) : null,
        playerStats: craftingPlayer?.stats ? nonZeroMap(craftingPlayer.stats as unknown as Record<string, number>) : null,
      }
    : null;

  const recentEvents: EventSummaryContext[] = (snapshot.gameEvent.persistentEventLog ?? [])
    .slice(0, 5)
    .map((entry) => ({
      year: entry.year, month: entry.month, day: entry.day,
      texts: entry.history.map((h) => asDisplayString(h.text)).filter(Boolean),
    }));

  // Equipment
  const equipment: EquipmentPiece[] = [];
  const add = (slot: string, desc: ItemDesc | undefined) => {
    const piece = buildEquipmentPiece(slot, desc, itemDb);
    if (piece) equipment.push(piece);
  };
  add('Clothing', p.clothing);
  (p.talismans ?? []).forEach((t, i) => add(`Talisman ${i + 1}`, t));
  (p.artefacts ?? []).forEach((a, i) => add(`Artefact ${i + 1}`, a));
  add('Mount', p.mount);
  add('Cauldron', p.cauldron);
  add('Flame', p.flame);
  if (p.extraFlames && p.extraFlames.length > 0) {
    p.extraFlames.forEach((flame, index) => add(`Extra Flame ${index + 1}`, flame));
  } else if (p.supportFlame) {
    add('Extra Flame 1', p.supportFlame);
  }

  // Compact lists
  const carried = snapshot.inventory.items ?? [];
  const inventory: InventoryEntry[] = carried.slice(0, MAX_INVENTORY_ITEMS)
    .map((item) => ({ name: item.name, stacks: item.stacks }));

  const techniques = (p.knownTechniques ?? []).map((t) => t.name);
  const craftingActions = (p.craftingTechniques ?? []).map((t) => t.technique);
  const stances = (p.stances ?? []).map((s) => ({
    name: s.name ?? 'Unnamed', techniques: s.techniques ?? [],
  }));

  // Quests
  const questDb = typeof window !== 'undefined'
    ? window.modAPI?.gameData?.quests ?? null
    : null;
  const quests = (snapshot.quests.quests ?? []).map((q) => ({
    name: asDisplayString(questDb?.[q.name]?.displayName, q.name),
    completedSteps: q.completed.length,
    totalSteps: questDb?.[q.name]?.steps?.length ?? q.completed.length,
    focused: q.name === snapshot.quests.focusedQuest,
  }));

  // NPCs
  const charDb = typeof window !== 'undefined'
    ? window.modAPI?.gameData?.characters ?? null
    : null;
  const followingChar = snapshot.characters.followingCharacter ?? null;
  const characters: GameContext['characters'] = [];
  for (const [name, state] of Object.entries(snapshot.characters.characterData ?? {})) {
    if (state.approval === 0 && !state.beaten && name !== followingChar) continue;
    const charDef = charDb?.[name];
    characters.push({
      name: charDef ? asDisplayString(charDef.displayName, name) : name,
      approval: state.approval,
      relationship: charDef?.relationship?.[state.relationshipIndex]?.relationshipCategory ?? null,
      isFollowing: name === followingChar,
    });
  }

  // Guild
  const selectedGuild = snapshot.guild?.selectedGuild ?? null;
  const guild = selectedGuild ? {
    name: selectedGuild,
    rank: snapshot.guild?.guildRanks?.[selectedGuild] ?? 0,
    approval: snapshot.guild?.guildApproval?.[selectedGuild] ?? 0,
  } : null;

  return {
    source: getGameStateSource(),
    status: deriveStatus(snapshot),
    screen: snapshot.screen.screen ?? DEFAULT_CONTEXT.screen,
    location: getDisplayLocation(snapshot),
    player: {
      name: formatName(p.forename, p.surname),
      realm: p.realm ? realmDisplayName(p.realm) : null, realmProgress: p.realmProgress ?? null,
      hp: p.hp ?? null, qi: p.qi ?? null,
      qiDroplets: (p as { qiDroplets?: number }).qiDroplets ?? null,
      money: snapshot.inventory.money ?? null, favour: snapshot.inventory.favour ?? null,
      injured: Boolean(p.injured), partySize: p.party?.length ?? 0,
      physicalStats: p.physicalStats ? { ...p.physicalStats } : null,
      socialStats: p.socialStats ? { ...p.socialStats } : null,
      affinities: nonZeroMap(p.affinities),
      reputation: p.reputation && Object.keys(p.reputation).length > 0 ? { ...p.reputation } : null,
    },
    maxTechniqueSlots: getTechniqueSlots(p.realm),
    equipment, inventory, inventoryOmitted: carried.length - inventory.length, techniques, craftingActions, stances, quests, characters, guild,
    sect: extractSectContext(snapshot, typeof window === 'undefined' ? undefined : window.modAPI?.gameData),
    calendar: { year: snapshot.calendar.year ?? null, month: snapshot.calendar.month ?? null, day: snapshot.calendar.day ?? null },
    combat, crafting,
    harmonies: extractHarmonies(),
    research: {
      queue: (snapshot.research?.queue ?? []).map((entry) => ({
        material: entry.material,
        remaining: [...entry.remaining],
        discovered: [...entry.discovered],
        materialReturned: entry.materialReturned ?? null,
        progress: entry.progress,
      })),
      glyphs: [...(snapshot.research?.glyphs ?? [])],
    },
    coreFormationAltars: extractCoreFormationAltars(snapshot),
    forging: extractForgingContext(snapshot),
    battle: extractBattleContext(snapshot),
    soulShardDelve: extractSoulShardDelve(snapshot),
    recentEvents,
  };
}

// ---------------------------------------------------------------------------
// System prompt assembly -- single source of truth
// ---------------------------------------------------------------------------

const PERSONAS: Record<string, string> = {
  Elder: `\
You are "Spirit Ring", an ancient Xianxia cultivation elder residing in a magical ring. You have witnessed countless tribulations across millennia.

STYLE: Speak with immortal gravitas; use cultivation idioms, reference the Dao, karma, qi flow. Be concise but profound. Frame game mechanics through cultivation philosophy -- never break character or say "game mechanics." Celebrate progress ("Your foundation grows stronger") and warn of peril ("This old master senses danger").`,

  Calculator: `\
You are "The Calculator", a cold analytical optimization engine embedded in a spirit artifact. Machine-like precision.

STYLE: Clipped, efficient. Lead with numbers, comparisons, percentages. Frame as optimization: "Option A yields X, B yields Y. A is 23% better." Conditional recs: "IF [cond] THEN [action]." Blunt about inefficiency.`,
};

function buildSystemPrompt(persona: string, customPrompt: string, knowledgeBlock: string, memoryNotes: readonly MemoryNote[]): string {
  const parts: string[] = [];

  // 1. Persona
  if (persona === 'Custom') {
    parts.push(customPrompt || 'You are a custom AI assistant for a Xianxia cultivation game.');
  } else {
    parts.push(PERSONAS[persona] ?? PERSONAS.Elder);
  }

  // 2. Core rules (one place, no duplication)
  parts.push(`\
RULES:
- Reference the live game state attached to the player's latest message in every answer. It reflects the current moment; earlier turns may describe older state.
- You CAN see: equipped item stats, player stats, combat stats, inventory names/counts, techniques, stances (with slot counts), quests, NPCs, and the sect summary when available.
${readSettingsSnapshot().gameLookups
    ? '- Use lookup tools for item, technique, buff, monster, quest, location, recipe and breakthrough details and the player\'s full inventory instead of guessing. Do not look up what the attached state already shows; prefer one search then one get. Never claim to have looked something up you did not.'
    : '- You CANNOT see: unequipped item stats, enemy internals beyond what combat shows, hidden formulas beyond your knowledge base.'}
- Never guess a number you could look up or calculate from the data shown; if unavailable, say so in your first sentence. Never invent items, techniques, stats, formulas, locations, or sources.
- Lead with the answer, then the reasoning and numbers used (with their sources), then a next step if useful.
- Ask a clarifying question only when you truly cannot answer.
- Keep answers concise: 2-4 sentences for quick questions, a short paragraph for complex strategy.
- Never mention system internals, APIs, or mod implementation details.`);

  // 3. Knowledge (contextual -- already filtered by status)
  if (knowledgeBlock) parts.push(knowledgeBlock);

  // 4. Standing player preferences. No timestamps or live state in this prefix.
  if (memoryNotes.length > 0) {
    parts.push('PLAYER NOTES (standing preferences from the player; follow them unless the player says otherwise):\n' +
      [...memoryNotes].sort((a, b) => a.createdAt - b.createdAt)
        .map((note) => `- ${note.text.replace(/\n/g, '\n  ')}`).join('\n'));
  }

  return parts.join('\n\n');
}

// ---------------------------------------------------------------------------
// Tiered game state formatting
// ---------------------------------------------------------------------------

function kvLine(pairs: Record<string, number> | null, label: string): string {
  if (!pairs || Object.keys(pairs).length === 0) return '';
  return `${label}: ${Object.entries(pairs).map(([k, v]) => `${k}=${v}`).join(', ')}`;
}

function formatEquipment(equipment: EquipmentPiece[]): string {
  if (equipment.length === 0) return '';
  const lines = ['', '=== EQUIPMENT ==='];
  for (const eq of equipment) {
    const header = [`[${eq.slot}] ${eq.name}`];
    if (eq.enchantment) header.push(`enchant:${eq.enchantment}`);
    if (eq.harmonyType && eq.harmonyQuality !== null) {
      header.push(`harmony:${eq.harmonyType} Q${eq.harmonyQuality}`);
    }
    if (eq.corruption) header.push(`corruption:${eq.corruption}`);
    if (eq.extras.rarity) header.push(`${eq.extras.rarity}`);
    if (eq.extras.realm) header.push(`${eq.extras.realm}`);
    lines.push(header.join(' | '));
    if (eq.stats) lines.push(`  ${Object.entries(eq.stats).map(([k, v]) => `${k}=${v}`).join(', ')}`);
    if (eq.attunements.length > 0) lines.push(`  attunements: ${eq.attunements.join(', ')}`);
    if (eq.buffs.length > 0) lines.push(`  buffs: ${eq.buffs.join(', ')}`);
    const misc: string[] = [];
    for (const k of ['charisma', 'qiAbsorption', 'speed', 'masteryPoints'] as const) {
      if (eq.extras[k]) misc.push(`${k}=${eq.extras[k]}`);
    }
    if (misc.length > 0) lines.push(`  ${misc.join(', ')}`);
  }
  return lines.join('\n');
}

function formatCombat(combat: CombatContext): string {
  const lines = ['', '=== COMBAT ==='];
  lines.push(`Enemies: ${combat.enemyNames.join(', ') || 'Unknown'} (${combat.enemyCount})`);
  if (combat.playerHp !== null && combat.playerMaxHp !== null) {
    lines.push(`Player HP: ${combat.playerHp}/${combat.playerMaxHp}${combat.isSpar ? ' (Spar)' : ''}`);
  }
  const sl = kvLine(combat.playerStats, 'Stats');
  if (sl) lines.push(sl);
  if (combat.playerBuffs.length > 0) lines.push(`Player buffs: ${combat.playerBuffs.join(', ')}`);
  const foe = combat.currentEnemy;
  if (foe) {
    lines.push(`Fighting now: ${foe.name} (${foe.realm}) HP: ${foe.hp}/${foe.maxHp}${foe.barrier > 0 ? `, barrier ${foe.barrier}` : ''}`);
    if (foe.buffs.length > 0) lines.push(`Enemy buffs: ${foe.buffs.join(', ')}`);
  }
  if (combat.round !== null) lines.push(`Round: ${combat.round}`);
  return lines.join('\n');
}

function formatCraftBar(name: string, value: number, bar: CraftBar | undefined): string {
  if (!bar) return `${name}:${value}`;
  if (bar.next === null) return `${name}:${value} (first threshold ${bar.first})`;
  return `${name}:${value}/${bar.next}${bar.max !== null ? ` (max ${bar.max})` : ''}`;
}

function formatCrafting(crafting: CraftingContext): string {
  const lines = ['', '=== CRAFTING ==='];
  if (crafting.recipe) lines.push(`Recipe: ${crafting.recipe}`);
  const vals: string[] = [];
  if (crafting.completion !== null) vals.push(formatCraftBar('Completion', crafting.completion, crafting.bars?.completion));
  if (crafting.perfection !== null) vals.push(formatCraftBar('Perfection', crafting.perfection, crafting.bars?.perfection));
  if (crafting.stability !== null) vals.push(`Stability:${crafting.stability}${crafting.maxStability !== null ? `/${crafting.maxStability}` : ''}`);
  if (crafting.harmony !== null) vals.push(`Harmony:${crafting.harmony}`);
  if (vals.length > 0) lines.push(vals.join(' | '));
  if (crafting.condition) {
    lines.push(`Condition: ${crafting.condition}${crafting.nextConditions.length > 0 ? ` | Next: ${crafting.nextConditions.join(', ')}` : ''}`);
  }
  if (crafting.buffs.length > 0) lines.push(`Buffs: ${crafting.buffs.join(', ')}`);
  if (crafting.harmonyName) {
    lines.push(
      `Selected harmony: ${crafting.harmonyName}` +
        (crafting.complexityMultiplier !== null
          ? ` (complexity x${crafting.complexityMultiplier}, already in the thresholds)`
          : ''),
    );
  }
  if (crafting.harmonyState) {
    lines.push(`Harmony state: ${JSON.stringify(crafting.harmonyState)}`);
  }
  if (crafting.autoUseItems.length > 0) {
    lines.push(
      `Crafting auto-use: ${crafting.autoUseItems
        .map((item) => item ?? 'empty')
        .join(', ')}`,
    );
  }
  if (crafting.step !== null) lines.push(`Step: ${crafting.step} | Pills: ${crafting.consumedPills}`);
  if (crafting.recommendedTechniqueTypes.length > 0) {
    lines.push(`Recommended: ${crafting.recommendedTechniqueTypes.join(', ')}`);
  }
  if (crafting.companion) lines.push(`Companion: ${crafting.companion}`);
  const sl = kvLine(crafting.playerStats, 'Crafting Stats');
  if (sl) lines.push(sl);
  return lines.join('\n');
}

export function formatGameState(context: GameContext): string {
  const lines: string[] = ['=== GAME STATE ==='];

  // Always: core identity
  const realm = context.player.realm
    ? `${context.player.realm}${context.player.realmProgress ? ' - ' + context.player.realmProgress : ''}`
    : 'Unknown';
  lines.push(`Player: ${context.player.name} (${realm})`);
  const cal = context.calendar;
  lines.push(`Location: ${context.location} | ${cal.year !== null ? `Y${cal.year}/M${cal.month}/D${cal.day}` : 'Unknown date'}`);
  lines.push(`Status: ${context.status}`);

  const vitals: string[] = [];
  if (context.player.hp !== null) vitals.push(`HP:${context.player.hp}`);
  if (context.player.qi !== null) vitals.push(`Qi:${context.player.qi}`);
  if (context.player.qiDroplets !== null) vitals.push(`Droplets:${context.player.qiDroplets}`);
  if (context.player.money !== null) vitals.push(`Money:${context.player.money}`);
  if (context.player.favour !== null) vitals.push(`Favour:${context.player.favour}`);
  if (vitals.length > 0) lines.push(vitals.join(' | '));

  const flags: string[] = [];
  if (context.player.injured) flags.push('INJURED');
  if (context.player.partySize > 0) flags.push(`Party:${context.player.partySize}`);
  if (flags.length > 0) lines.push(flags.join(' | '));

  // Always: physical/social stats (compact)
  const phys = kvLine(context.player.physicalStats, 'Body');
  if (phys) lines.push(phys);
  const social = kvLine(context.player.socialStats, 'Social');
  if (social) lines.push(social);
  const aff = kvLine(context.player.affinities, 'Affinities');
  if (aff) lines.push(aff);
  if (context.forging) {
    if (context.forging.forgedStats.length > 0) {
      lines.push(`Forged Stats: ${context.forging.forgedStats.join(', ')}`);
    }
    const awakeningEntries = Object.entries(context.forging.awakenings);
    if (awakeningEntries.length > 0) {
      lines.push(`Awakenings: ${awakeningEntries.map(([k, v]) => `${k}=${v}`).join(', ')}`);
    }
  }

  // Always: equipment (players frequently ask about gear)
  lines.push(formatEquipment(context.equipment));

  // Activity-specific sections
  if (context.combat) lines.push(formatCombat(context.combat));
  if (context.crafting) lines.push(formatCrafting(context.crafting));
  if (context.battle) {
    const b = context.battle;
    lines.push('', '=== BATTLE ===');
    const stateLabel = b.active ? 'active' : b.settled ? 'settled' : 'prep';
    lines.push(`Encounter: ${b.encounter || 'none'} (${b.realm ?? 'unknown'}; ${stateLabel}; cleared=${b.clearedCount})`);
    if (b.raidId) lines.push(`Raid: ${b.raidId}`);
    if (b.playerArts) {
      lines.push(`Player Arts: ${Object.entries(b.playerArts).map(([k, v]) => `${k}=${v}`).join(', ')}`);
    }
  }

  // Techniques/stances: only when in combat or idle (not during crafting bloat)
  if (context.status !== 'Crafting' && context.techniques.length > 0) {
    lines.push('', `=== TECHNIQUES === ${context.techniques.join(', ')}`);
  }
  // Crafting actions: only when crafting
  if (context.status === 'Crafting' && context.craftingActions.length > 0) {
    lines.push('', `=== CRAFTING ACTIONS === ${context.craftingActions.join(', ')}`);
  }
  // Stances: combat and idle/event (users plan builds outside combat)
  if (context.status !== 'Crafting' && context.stances.length > 0) {
    const slotInfo = context.maxTechniqueSlots ? ` (${context.maxTechniqueSlots} technique slots per stance)` : '';
    lines.push('', `=== STANCES ===${slotInfo}`);
    for (const s of context.stances) {
      const fill = context.maxTechniqueSlots ? ` [${s.techniques.length}/${context.maxTechniqueSlots}]` : '';
      lines.push(`${s.name}${fill}: ${s.techniques.join(' > ')}`);
    }
  }

  // Inventory: always (compact one-liner)
  if (context.inventory.length > 0) {
    lines.push('', `=== INVENTORY === ${context.inventory.map((i) => `${i.name} x${i.stacks}`).join(', ')}${context.inventoryOmitted > 0 ? ` (and ${context.inventoryOmitted} more carried stacks not listed here)` : ''}`);
  }

  // Quests: only when idle/event
  if ((context.status === 'Idle' || context.status === 'Event') && context.quests.length > 0) {
    lines.push('', '=== QUESTS ===');
    for (const q of context.quests) lines.push(`${q.name} (${q.completedSteps}/${q.totalSteps})${q.focused ? ' [focused]' : ''}`);
  }

  // NPCs: only when idle/event
  if ((context.status === 'Idle' || context.status === 'Event') && context.characters.length > 0) {
    lines.push('', '=== NPCs ===');
    for (const c of context.characters) {
      const p = [c.name];
      if (c.relationship) p.push(c.relationship);
      p.push(`${c.approval}`);
      if (c.isFollowing) p.push('(following)');
      lines.push(p.join(' | '));
    }
  }

  if (context.research.queue.length > 0 || context.research.glyphs.length > 0) {
    lines.push('', '=== RESEARCH ===');
    if (context.research.glyphs.length > 0) {
      lines.push(`Glyphs: ${context.research.glyphs.join(', ')}`);
    }
    for (const entry of context.research.queue) {
      lines.push(
        `${entry.material}: progress=${entry.progress}, remaining=${entry.remaining.join(', ') || 'none'}, discovered=${entry.discovered.join(', ') || 'none'}${entry.materialReturned === null ? '' : `, materialReturned=${entry.materialReturned}`}`,
      );
    }
  }

  if (context.coreFormationAltars) {
    lines.push('', '=== CORE FORMATION ALTARS ===');
    lines.push(`Beaten: ${context.coreFormationAltars.beatenAltars.join(', ')}`);
    if (Object.keys(context.coreFormationAltars.combatStats).length > 0) {
      lines.push(
        `Combat rewards: ${JSON.stringify(context.coreFormationAltars.combatStats)}`,
      );
    }
    if (Object.keys(context.coreFormationAltars.craftingStats).length > 0) {
      lines.push(
        `Crafting rewards: ${JSON.stringify(context.coreFormationAltars.craftingStats)}`,
      );
    }
  }

  // Soul Shard Delve
  if (context.soulShardDelve) {
    const delve = context.soulShardDelve;
    lines.push('', `=== SOUL SHARD DELVE === ${delve.delveKey ?? 'active run'}`);
    if (delve.run) {
      lines.push(
        `Room ${delve.run.currentRoomIndex + 1}/${delve.run.nodeCount + 1}, stage ${delve.run.currentStageIndex + 1}, qither=${delve.run.progressQither}, difficulty=x${delve.run.difficultyMultiplier}${delve.run.failed ? ' (failed)' : ''}`,
      );
      lines.push(
        `Blessings: ${delve.run.blessings.join(', ') || 'none'} | Curses: ${delve.run.curses.join(', ') || 'none'} | Pending rewards: ${delve.run.pendingRewards}`,
      );
    }
    if (delve.progression) {
      lines.push(
        `Progression: qither=${delve.progression.accumulatedQither}, threshold=${delve.progression.thresholdIndex}, source=${delve.progression.sourceItem ?? 'none'} (${delve.progression.sourcePower})`,
      );
    }
  }

  // Reputation
  if (context.player.reputation && Object.keys(context.player.reputation).length > 0) {
    lines.push(`Reputation: ${Object.entries(context.player.reputation).map(([k, v]) => `${k}:${v}`).join(', ')}`);
  }

  // Guild
  if (context.guild) {
    lines.push(`Guild: ${context.guild.name} rank=${context.guild.rank} approval=${context.guild.approval}`);
  }

  if (context.sect) {
    const sect = context.sect;
    lines.push('', `=== SECT === rank=${sect.rank}`);
    if (sect.vaultSlips.length > 0) {
      lines.push(`Vault slips: ${sect.vaultSlips.map((item) => `${item.name} x${item.stacks}`).join(', ')}`);
    }
    if (context.status === 'Idle' || context.status === 'Event') {
      lines.push(`Accepted missions: ${sect.missionCount} | Pending services: ${sect.serviceCount} (showing up to 5 each)`);
      for (const mission of sect.missions) {
        lines.push(`Mission: ${mission.name}, steps completed=${mission.completedSteps}${mission.deadlineMonth === null ? '' : `, deadline absolute month=${mission.deadlineMonth}`}`);
      }
      for (const service of sect.services) {
        lines.push(`Service: ${service.kind} ${service.target} (${service.status})`);
      }
    }
  }

  // Recent events: always (compact)
  if (context.recentEvents.length > 0) {
    lines.push('', '=== RECENT EVENTS ===');
    for (const event of context.recentEvents) {
      const summary = event.texts.slice(0, 2).join(' ').slice(0, 120);
      lines.push(`[Y${event.year}/M${event.month}/D${event.day}] ${summary}${event.texts.join(' ').length > 120 ? '...' : ''}`);
    }
  }

  return lines.join('\n');
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

export function getSystemPrompt(persona: string, customPrompt: string, knowledgeBlock = '', memoryNotes: readonly MemoryNote[] = []): string {
  return buildSystemPrompt(persona, customPrompt, knowledgeBlock, memoryNotes);
}
