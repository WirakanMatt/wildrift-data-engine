import type { Champion, ChampionSubclass, CompArchetype } from "./types";

export const COMBAT_CORNERS = {
  Frontline: ["Vanguard", "Warden", "Juggernaut", "Diver"],
  BurstMobility: ["Assassin", "Skirmisher"],
  RangedSustained: ["Marksman", "Burst", "Battlemage", "Artillery"],
  ForceMultiplier: ["Enchanter", "Catcher"],
  Specialist: ["Specialist"],
} as const satisfies Record<string, readonly ChampionSubclass[]>;
export type CombatCorner = keyof typeof COMBAT_CORNERS;
type CoreSubclass = Exclude<ChampionSubclass, "Specialist">;
export const MICRO_EDGES = [
  ["Frontline", "BurstMobility", "Durability and crowd control blunt the first rotation."],
  ["BurstMobility", "RangedSustained", "Mobility closes range before sustained damage ramps."],
  ["RangedSustained", "Frontline", "Range and repeated damage wear down durable melee targets."],
] as const;
export const CONTROLLER_RULE = "Enchanters shield ranged carries through burst thresholds. Catchers break ranged positioning with hooks and picks.";

export const SPECIALIST_PROFILES: Partial<Record<string, readonly CoreSubclass[]>> = {
  gnar: ["Marksman", "Juggernaut"], kayle: ["Marksman"], kennen: ["Diver", "Burst"],
  chogath: ["Vanguard", "Juggernaut"], singed: ["Juggernaut", "Battlemage"],
  teemo: ["Marksman", "Battlemage"], graves: ["Marksman", "Skirmisher"],
  zilean: ["Enchanter", "Burst"], fiddlesticks: ["Diver", "Burst"],
  heimerdinger: ["Artillery", "Battlemage"], nidalee: ["Artillery", "Assassin"],
  azir: ["Marksman", "Battlemage"],
};

export function getCombatCorner(subclass: ChampionSubclass): CombatCorner {
  return (Object.keys(COMBAT_CORNERS) as CombatCorner[]).find((corner) =>
    (COMBAT_CORNERS[corner] as readonly ChampionSubclass[]).includes(subclass)) ?? "Specialist";
}

export function getSecondaryCombatProfile(champion: Pick<Champion, "id">) {
  return (SPECIALIST_PROFILES[champion.id] ?? []).map((subclass) => ({ subclass, corner: getCombatCorner(subclass) }));
}

export function getCombatSubclass(champion: Pick<Champion, "id" | "subclass">): ChampionSubclass | undefined {
  return champion.subclass === "Specialist" ? SPECIALIST_PROFILES[champion.id]?.[0] ?? "Specialist" : champion.subclass;
}

type Weight = -2 | -1 | 0 | 1 | 2;
type Rule = { weight: Weight; explanation: string };
type SubclassRule = readonly [CoreSubclass, CoreSubclass, 1 | 2, string];
const reversals: readonly SubclassRule[] = [
  ["Battlemage", "Artillery", 2, "Sustain absorbs poke until continuous mid-range damage takes over."],
  ["Battlemage", "Vanguard", 1, "Repeated spell damage punishes tanks who enter the zone."],
  ["Battlemage", "Juggernaut", 1, "Persistent AoE and kiting deny the stationary brawl."],
  ["Assassin", "Battlemage", 1, "A flank compresses the fight into one burst window."],
  ["Diver", "Battlemage", 1, "Gap-close and lockdown interrupt sustained casts."],
  ["Artillery", "Juggernaut", 2, "Extreme range chips down slow melee targets before they can trade."],
  ["Artillery", "Marksman", 1, "Poke outranges a short-range marksman's auto attacks."],
  ["Artillery", "Enchanter", 1, "Repeated poke taxes shields and healing before an all-in."],
  ["Assassin", "Artillery", 2, "Fog flanks bypass the long-range safety window."],
  ["Diver", "Artillery", 2, "Reliable gap-close locks down immobile siege mages."],
  ["Catcher", "Artillery", 1, "A hook punishes an exposed siege position."],
  ["Skirmisher", "Juggernaut", 1, "Mobility and sustained shred win extended duels."],
  ["Skirmisher", "Vanguard", 2, "Parries and repeated damage outlast one engage rotation."],
  ["Skirmisher", "Artillery", 1, "Repeated dashes close through long-range skillshots."],
  ["Warden", "Skirmisher", 2, "In 5v5, counter-CC interrupts resets and protects the focused carry."],
  ["Catcher", "Skirmisher", 1, "A pick denies the duelist a long, mobile fight."],
  ["Burst", "Skirmisher", 1, "A fast combo lands before sustained damage ramps."],
  ["Juggernaut", "Assassin", 2, "Durability soaks the opening combo and sustain wins the brawl."],
  ["Juggernaut", "Diver", 1, "A committed dive gives the juggernaut a stationary melee trade."],
  ["Juggernaut", "Vanguard", 1, "Sustained damage outlasts engage cooldowns in close trades."],
  ["Marksman", "Juggernaut", 2, "Kiting and repeated autos punish limited target access."],
  ["Warden", "Juggernaut", 1, "Slows and disengage deny access to the carry."],
  ["Diver", "Marksman", 2, "Gap-close and lockdown deny free auto attacks."],
  ["Diver", "Enchanter", 1, "Bruiser durability lets divers commit onto the support."],
  ["Warden", "Diver", 2, "Counter-engage and displacement stop the dive at the carry line."],
  ["Catcher", "Diver", 1, "Immediate lockdown punishes a committed entry."],
  ["Warden", "Assassin", 2, "Reactive peel and shields break the kill window."],
  ["Artillery", "Warden", 1, "Long-range chip avoids the warden's counter-engage."],
  ["Battlemage", "Warden", 1, "Persistent zones tax protection after cooldowns are spent."],
  ["Enchanter", "Warden", 1, "Scaling buffs and sustain amplify the carry in extended fights."],
  ["Catcher", "Enchanter", 2, "A hook isolates the support before protective spells stabilize the fight."],
  ["Catcher", "Marksman", 1, "A pick punishes exposed auto-attack positioning."],
  ["Vanguard", "Catcher", 1, "The tank absorbs a hook and turns it into an engage."],
  ["Warden", "Catcher", 1, "Peel and shields deny follow-up on a caught ally."],
  ["Enchanter", "Assassin", 1, "Reactive shielding raises the carry's burst threshold."],
  ["Enchanter", "Burst", 1, "Shields and healing blunt one-rotation damage."],
];
const explicitRules = new Map<string, Rule>();
for (const [winner, loser, weight, explanation] of reversals) {
  explicitRules.set(`${winner}:${loser}`, { weight, explanation });
  explicitRules.set(`${loser}:${winner}`, { weight: weight === 2 ? -2 : -1, explanation });
}
const subclasses = Object.values(COMBAT_CORNERS).flat();

function subclassRule(a: ChampionSubclass, b: ChampionSubclass): Rule {
  const explicit = explicitRules.get(`${a}:${b}`);
  if (explicit) return explicit;
  const first = getCombatCorner(a), second = getCombatCorner(b);
  for (const [winner, loser, explanation] of MICRO_EDGES) {
    if (first === winner && second === loser) return { weight: 1, explanation };
    if (second === winner && first === loser) return { weight: -1, explanation };
  }
  return { weight: 0, explanation: "Positioning, cooldowns and execution decide this matchup." };
}

export const SUBCLASS_MATCHUP_RULES = Object.fromEntries(subclasses.map((a) => [
  a, Object.fromEntries(subclasses.map((b) => [b, subclassRule(a, b)])),
])) as Record<ChampionSubclass, Record<ChampionSubclass, Rule>>;

const shortRangeMarksmen = new Set(["kaisa", "kai_sa", "lucian", "samira", "vayne", "nilah", "xayah", "graves", "kindred", "kalista", "sivir", "kogmaw"]);
type MatchupChampion = Pick<Champion, "id" | "subclass">;
export function getSubclassMatchup(a: MatchupChampion | ChampionSubclass, b: MatchupChampion | ChampionSubclass): Rule {
  const profiles = (champion: MatchupChampion | ChampionSubclass) => typeof champion === "string" ? [champion]
    : champion.subclass === "Specialist" ? SPECIALIST_PROFILES[champion.id] ?? ["Specialist"]
    : champion.subclass ? [champion.subclass] : [];
  const first = profiles(a), second = profiles(b);
  const matchups = first.flatMap((left) => second.map((right) => {
    if ((left === "Artillery" && right === "Marksman" && typeof b !== "string" && !shortRangeMarksmen.has(b.id))
      || (right === "Artillery" && left === "Marksman" && typeof a !== "string" && !shortRangeMarksmen.has(a.id))) {
      return { weight: 0, explanation: "Range advantage depends on the marksman's reach." } satisfies Rule;
    }
    return SUBCLASS_MATCHUP_RULES[left][right];
  }));
  if (!matchups.length) return { weight: 0, explanation: "Subclass data is unavailable." };
  // Favor the primary profile on ties and preserve direction when the sides swap.
  const [primary, ...secondary] = matchups;
  return secondary.reduce((best, rule) => Math.abs(rule.weight) > Math.abs(best.weight) ? rule : best, primary);
}

const BUILD_ADAPTATION: Record<CombatCorner, string> = {
  Frontline: "Use early health, resists and haste to survive first contact. Match later resists to the strongest enemy damage source.",
  BurstMobility: "Build early target access and damage. Add survivability or penetration when peel and armor stop the first rotation.",
  RangedSustained: "Secure your damage and uptime core, then adapt with penetration into frontline or a defensive slot into dive.",
  ForceMultiplier: "Prioritize ability haste and protection or engage utility. Buy enough durability to cast through the follow-up.",
  Specialist: "Use the champion's secondary profiles and actual ability scaling to choose an early core.",
};

export function getSubclassGuide(subclass: ChampionSubclass) {
  const corner = getCombatCorner(subclass);
  const matchup = SUBCLASS_MATCHUP_RULES[subclass];
  const options = subclasses.map((opponent) => ({ opponent, ...matchup[opponent] }))
    .sort((a, b) => Math.abs(b.weight) - Math.abs(a.weight));
  const reversalNote = reversals
    .filter(([winner, loser]) => winner === subclass || loser === subclass)
    .map(([winner, loser, weight, explanation]) => ({ winner, loser, weight, explanation }));
  const coreRule = MICRO_EDGES.find(([winner]) => winner === corner)?.[2]
    ?? (corner === "ForceMultiplier" ? CONTROLLER_RULE : "Secondary profiles describe each specialist's matchup tools.");
  return { corner, beats: options.filter((rule) => rule.weight > 0), losesTo: options.filter((rule) => rule.weight < 0),
    coreRule, reversalNote, buildAdaptation: BUILD_ADAPTATION[corner] };
}

export const COMP_ARCHETYPE_RULES: Record<CompArchetype, { plan: string; matchups: Partial<Record<CompArchetype, Weight>> }> = {
  Dive: { plan: "Find a flank and collapse on the backline before poke accumulates.", matchups: { "Poke / Siege": 2, "Front-to-Back": -2, "Split-Push": 2 } },
  "Front-to-Back": { plan: "Group around carries, peel the first dive and win the extended fight.", matchups: { Dive: 2, "Poke / Siege": -1, "Split-Push": -2, "Pick / Catch": 1 } },
  "Poke / Siege": { plan: "Set vision early and chip targets before committing to a turret or objective.", matchups: { "Front-to-Back": 1, Dive: -2, "Pick / Catch": -1 } },
  "Split-Push": { plan: "Pressure opposite lanes and trade objectives when the enemy sends multiple defenders.", matchups: { "Front-to-Back": 2, Dive: -2, "Pick / Catch": -1 } },
  "Pick / Catch": { plan: "Control fog and catch isolated targets before forcing a numbers advantage.", matchups: { "Split-Push": 2, "Poke / Siege": 1, "Front-to-Back": -1 } },
};
export const getCompMatchup = (ally: CompArchetype, enemy: CompArchetype) =>
  COMP_ARCHETYPE_RULES[ally].matchups[enemy] ?? 0;

export const DRAFT_ROLES = ["Solo", "Jungle", "Mid", "Duo", "Support"] as const;
export const PICK_WEIGHTS = { allyFit: .35, compCounter: .30, laneCounter: .25, meta: .10 } as const;

export const ANTI_DIVE_MELEE = new Set(["darius", "ambessa", "sylas", "fizz"]);
