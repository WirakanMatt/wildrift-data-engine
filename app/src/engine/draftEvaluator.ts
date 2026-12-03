import type {
  CNMetaRankRow,
  Champion,
  ChampionDraftVector,
  CompArchetype,
  DraftMatchupSummary,
  DraftPickRecommendation,
  DraftRole,
  TeamDraftEvaluation,
  ThreatProfile,
} from "./types";

import { ANTI_DIVE_MELEE, COMP_ARCHETYPE_RULES, DRAFT_ROLES, PICK_WEIGHTS, getCombatSubclass, getCompMatchup, getSubclassMatchup } from "./taxonomy";

const WOMBO_COMBO_IDS = new Set(["amumu", "malphite", "kennen", "galio", "orianna", "miss_fortune", "seraphine"]);
const shielders = new Set(["lulu", "karma", "janna", "lux", "seraphine", "sona", "milio", "yuumi", "shen", "orianna"]);
const healthShredders = new Set(["vayne", "gwen", "fiora", "kogmaw", "brand", "garen", "varus", "kalista"]);
const physicalAssassins = new Set(["talon", "zed", "khazix", "rengar", "pyke", "kayn_shadow", "naafiri", "qiyana"]);

const VALID_ROLES: readonly DraftRole[] = DRAFT_ROLES;

const HEAVY_HEALING_IDS = new Set([
  "soraka",
  "yuumi",
  "sona",
  "nami",
  "seraphine",
  "vladimir",
  "aatrox",
  "warwick",
  "dr_mundo",
  "mundo",
  "swain",
  "briar",
  "olaf",
  "kayn",
  "senna",
  "fiddlesticks",
  "zac",
  "irelia",
  "milio",
]);

const ROLE_OVERRIDES: Record<string, DraftRole[]> = {
  lee_sin: ["Jungle"],
  vi: ["Jungle"],
  jarvan_iv: ["Jungle", "Solo"],
  amumu: ["Jungle", "Support"],
  khazix: ["Jungle"],
  rengar: ["Jungle", "Solo"],
  evelynn: ["Jungle"],
  graves: ["Jungle"],
  kindred: ["Jungle"],
  lillia: ["Jungle"],
  hecarim: ["Jungle"],
  shaco: ["Jungle"],
  master_yi: ["Jungle"],
  xin_zhao: ["Jungle"],
  warwick: ["Jungle", "Solo"],
  volibear: ["Jungle", "Solo"],
  nunu: ["Jungle"],
  rammus: ["Jungle"],
  fiddlesticks: ["Jungle"],
  kayn: ["Jungle"],
  viego: ["Jungle"],
  talon: ["Jungle", "Mid"],
  ekko: ["Jungle", "Mid"],
  diana: ["Mid", "Jungle"],
  fizz: ["Mid"],
  zed: ["Mid"],
  katarina: ["Mid"],
  akali: ["Mid", "Solo"],
  yasuo: ["Mid", "Solo"],
  yone: ["Mid", "Solo"],
  orianna: ["Mid"],
  syndra: ["Mid"],
  viktor: ["Mid"],
  ahri: ["Mid"],
  lux: ["Mid", "Support"],
  seraphine: ["Support", "Mid"],
  morgana: ["Mid", "Support", "Jungle"],
  zyra: ["Support", "Mid"],
  ziggs: ["Mid", "Duo"],
  twisted_fate: ["Mid"],
  kassadin: ["Mid"],
  vladimir: ["Mid", "Solo"],
  swain: ["Mid", "Support"],
  galio: ["Mid", "Support"],
  soraka: ["Support"],
  yuumi: ["Support"],
  sona: ["Support"],
  nami: ["Support"],
  lulu: ["Support"],
  janna: ["Support"],
  karma: ["Support", "Mid"],
  thresh: ["Support"],
  nautilus: ["Support", "Jungle"],
  leona: ["Support"],
  braum: ["Support"],
  alistar: ["Support"],
  blitzcrank: ["Support"],
  pyke: ["Support"],
  senna: ["Support", "Duo"],
  milio: ["Support"],
  maokai: ["Support", "Jungle", "Solo"],
  garen: ["Solo"],
  darius: ["Solo"],
  fiora: ["Solo"],
  jax: ["Solo", "Jungle"],
  camille: ["Solo", "Jungle"],
  riven: ["Solo"],
  irelia: ["Solo", "Mid"],
  aatrox: ["Solo"],
  sett: ["Solo", "Support"],
  mordekaiser: ["Solo", "Jungle"],
  ornn: ["Solo"],
  malphite: ["Solo", "Support"],
  sion: ["Solo"],
  shen: ["Solo", "Support"],
  nasus: ["Solo"],
  renekton: ["Solo"],
  jayce: ["Solo", "Mid"],
  kennnen: ["Solo"],
  kennen: ["Solo", "Mid"],
  dr_mundo: ["Solo", "Jungle"],
  ambessa: ["Solo", "Jungle"],
  gwen: ["Solo", "Jungle"],
  rumble: ["Solo", "Mid"],
  kayle: ["Solo", "Mid"],
  teemo: ["Solo"],
  jinx: ["Duo"],
  caitlyn: ["Duo"],
  ezreal: ["Duo"],
  vayne: ["Duo", "Solo"],
  kaisa: ["Duo"],
  kai_sa: ["Duo"],
  tristana: ["Duo", "Mid"],
  xayah: ["Duo"],
  ashe: ["Duo", "Support"],
  varus: ["Duo", "Mid"],
  jhin: ["Duo"],
  lucian: ["Duo", "Mid"],
  miss_fortune: ["Duo"],
  sivir: ["Duo"],
  samira: ["Duo"],
  zeri: ["Duo"],
  kalista: ["Duo"],
  draven: ["Duo"],
  corki: ["Mid", "Duo"],
  twitch: ["Duo", "Jungle"],
  nilah: ["Duo"],
};

const POKE_IDS = new Set([
  "ziggs",
  "lux",
  "jayce",
  "ezreal",
  "varus",
  "caitlyn",
  "jhin",
  "zoe",
  "xerath",
  "velkoz",
  "vel_koz",
  "zyra",
  "morgana",
  "corki",
  "karma",
  "sivir",
]);

const DIVE_IDS = new Set([
  "lee_sin",
  "vi",
  "jarvan_iv",
  "camille",
  "irelia",
  "akali",
  "zed",
  "katarina",
  "khazix",
  "rengar",
  "diana",
  "wukong",
  "ambessa",
  "hecarim",
  "talon",
  "ekko",
  "yone",
  "yasuo",
  "fizz",
  "evelynn",
  "kayn",
  "viego",
  "xin_zhao",
  "malphite",
  "alistar",
  "leona",
  "rakan",
  "kassadin",
]);

const SPLIT_PUSH_IDS = new Set([
  "fiora",
  "jax",
  "tryndamere",
  "camille",
  "shen",
  "sion",
  "nasus",
  "gwen",
  "trundle",
  "yorick",
  "kayle",
  "riven",
]);

const PICK_CATCH_IDS = new Set([
  "thresh",
  "blitzcrank",
  "nautilus",
  "pyke",
  "ahri",
  "twisted_fate",
  "morgana",
  "leona",
  "vi",
  "maokai",
  "amumu",
  "zoe",
  "ashe",
]);

const HIGH_WAVECLEAR_IDS = new Set([
  "ziggs",
  "lux",
  "orianna",
  "viktor",
  "sivir",
  "morgana",
  "zyra",
  "syndra",
  "twisted_fate",
  "corki",
  "anivia",
  "malzahar",
  "jinx",
  "seraphine",
  "aurelion_sol",
  "brand",
  "kayle",
]);

const HIGH_ENGAGE_IDS = new Set([
  "malphite",
  "amumu",
  "leona",
  "nautilus",
  "jarvan_iv",
  "alistar",
  "ornn",
  "vi",
  "rakan",
  "maokai",
  "kennen",
  "sion",
  "hecarim",
  "wukong",
  "galio",
  "sett",
  "zac",
]);

const HIGH_PEEL_IDS = new Set([
  "lulu",
  "braum",
  "janna",
  "nami",
  "thresh",
  "alistar",
  "soraka",
  "yuumi",
  "milio",
  "karma",
  "morgana",
  "shen",
  "galio",
  "poppy",
  "maokai",
]);

const EARLY_PEAK_IDS = new Set([
  "lee_sin",
  "renekton",
  "jayce",
  "draven",
  "lucian",
  "caitlyn",
  "pantheon",
  "xin_zhao",
  "olaf",
  "darius",
  "karma",
  "leona",
  "pyke",
  "nautilus",
]);

const LATE_PEAK_IDS = new Set([
  "jinx",
  "kassadin",
  "kayle",
  "vayne",
  "vladimir",
  "orianna",
  "viktor",
  "kaisa",
  "kai_sa",
  "jax",
  "fiora",
  "senna",
  "sona",
  "nasus",
  "gwen",
  "twitch",
  "nilah",
]);

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function inferRoles(champion: Champion, metaRows?: CNMetaRankRow[]): DraftRole[] {
  const fromMeta: DraftRole[] = [];
  if (metaRows && metaRows.length > 0) {
    const matching = metaRows.filter(
      (r) =>
        r.championId === champion.id &&
        VALID_ROLES.includes(r.lane as DraftRole) &&
        (r.pickRate >= 0.3 || r.rankTier === "overall" || r.rankTier === "diamond_plus")
    );
    for (const row of matching) {
      const lane = row.lane as DraftRole;
      if (!fromMeta.includes(lane)) {
        fromMeta.push(lane);
      }
    }
  }
  if (fromMeta.length > 0) return fromMeta;

  const override = ROLE_OVERRIDES[champion.id];
  if (override && override.length > 0) return override;

  const roles = new Set<DraftRole>();
  const cls = champion.championClass;
  const sub = getCombatSubclass(champion);
  const cnRoles = champion.roles ?? [];

  if (cls === "Marksman" || cnRoles.includes("射手")) {
    roles.add("Duo");
  }
  if (cls === "Controller" || sub === "Enchanter" || sub === "Catcher" || cnRoles.includes("辅助")) {
    roles.add("Support");
  }
  if (cls === "Mage" || sub === "Burst" || sub === "Battlemage" || sub === "Artillery" || cnRoles.includes("法师")) {
    roles.add("Mid");
  }
  if (cls === "Slayer" || sub === "Assassin" || cnRoles.includes("刺客")) {
    roles.add("Mid");
    roles.add("Jungle");
  }
  if (cls === "Fighter" || sub === "Juggernaut" || sub === "Diver" || sub === "Skirmisher" || cnRoles.includes("战士")) {
    roles.add("Solo");
    if (sub === "Diver") roles.add("Jungle");
  }
  if (cls === "Tank" || sub === "Vanguard" || sub === "Warden" || cnRoles.includes("坦克")) {
    roles.add("Solo");
    roles.add("Support");
  }

  if (roles.size === 0) {
    roles.add(champion.isRanged ? "Mid" : "Solo");
  }
  return Array.from(roles);
}

function inferDamageShare(champion: Champion): { adShare: number; apShare: number } {
  if (champion.damageProfile) {
    const phys = Math.max(0, champion.damageProfile.physical);
    const mag = Math.max(0, champion.damageProfile.magic);
    const sum = phys + mag;
    if (sum > 0) {
      return {
        adShare: clamp(phys / sum, 0, 1),
        apShare: clamp(mag / sum, 0, 1),
      };
    }
  }

  // Ability damage is more reliable than class labels for mixed damage kits.
  if (champion.abilities && champion.abilities.length > 0) {
    let physWeight = 0;
    let magWeight = 0;
    for (const ab of champion.abilities) {
      if (ab.damageType === "physical") physWeight += 1;
      else if (ab.damageType === "magic") magWeight += 1;
    }
    if (physWeight + magWeight > 0) {
      return {
        adShare: clamp(physWeight / (physWeight + magWeight), 0, 1),
        apShare: clamp(magWeight / (physWeight + magWeight), 0, 1),
      };
    }
  }

  const cls = champion.championClass;
  const sub = getCombatSubclass(champion);
  const cnRoles = champion.roles ?? [];

  if (sub === "Marksman") return { adShare: .95, apShare: .05 };
  if (sub === "Assassin") return physicalAssassins.has(champion.id)
    ? { adShare: .98, apShare: .02 } : { adShare: .15, apShare: .85 };

  if (
    cls === "Mage" ||
    cls === "Controller" ||
    sub === "Burst" ||
    sub === "Battlemage" ||
    sub === "Artillery" ||
    sub === "Enchanter" ||
    cnRoles.includes("法师") ||
    cnRoles.includes("辅助")
  ) {
    return { adShare: 0.12, apShare: 0.88 };
  }

  if (
    cls === "Marksman" ||
    cls === "Fighter" ||
    sub === "Juggernaut" ||
    sub === "Skirmisher" ||
    sub === "Diver" ||
    cnRoles.includes("射手") ||
    cnRoles.includes("战士")
  ) {
    return { adShare: 0.88, apShare: 0.12 };
  }

  if (cls === "Tank" || cnRoles.includes("坦克")) {
    return { adShare: 0.45, apShare: 0.55 };
  }

  return { adShare: 0.5, apShare: 0.5 };
}

export function getChampionDraftVector(
  champion: Champion,
  metaRows?: CNMetaRankRow[]
): ChampionDraftVector {
  const id = champion.id;
  const cls = champion.championClass;
  const sub = getCombatSubclass(champion);
  const cnRoles = champion.roles ?? [];
  const roles = inferRoles(champion, metaRows);
  const { adShare, apShare } = inferDamageShare(champion);

  // Base 0-3 tactical dimensions
  let early = 1.5;
  let mid = 2.0;
  let late = 1.5;
  let engage = 1.0;
  let peel = 1.0;
  let frontline = 0.5;
  let waveclear = 1.2;
  let mobility = 1.0;

  if (cls === "Marksman" || sub === "Marksman" || cnRoles.includes("射手")) {
    early = 1.2;
    mid = 2.0;
    late = 2.8;
    engage = 0.4;
    peel = 0.5;
    frontline = 0.0;
    waveclear = 1.8;
    mobility = 1.0;
  } else if (sub === "Artillery") {
    early = 1.8;
    mid = 2.4;
    late = 2.2;
    engage = 0.6;
    peel = 1.0;
    frontline = 0.2;
    waveclear = 2.8;
    mobility = 0.6;
  } else if (cls === "Mage" || sub === "Burst" || sub === "Battlemage" || cnRoles.includes("法师")) {
    early = 1.6;
    mid = 2.4;
    late = 2.3;
    engage = 1.1;
    peel = 1.3;
    frontline = sub === "Battlemage" ? 1.2 : 0.3;
    waveclear = 2.5;
    mobility = 0.9;
  } else if (sub === "Enchanter" || (cls === "Controller" && sub !== "Catcher")) {
    early = 1.6;
    mid = 2.2;
    late = 2.4;
    engage = 0.8;
    peel = 2.8;
    frontline = 0.3;
    waveclear = 0.8;
    mobility = 1.0;
  } else if (sub === "Catcher" || cnRoles.includes("辅助")) {
    early = 2.1;
    mid = 2.3;
    late = 1.7;
    engage = 2.2;
    peel = 2.3;
    frontline = 1.5;
    waveclear = 0.9;
    mobility = 1.1;
  } else if (cls === "Tank" || sub === "Vanguard" || sub === "Warden" || cnRoles.includes("坦克")) {
    early = 1.5;
    mid = 2.3;
    late = 2.1;
    engage = sub === "Vanguard" ? 2.7 : 1.7;
    peel = sub === "Warden" ? 2.6 : 1.8;
    frontline = 2.9;
    waveclear = 1.3;
    mobility = 1.1;
  } else if (sub === "Assassin" || (cls === "Slayer" && !sub) || cnRoles.includes("刺客")) {
    early = 2.2;
    mid = 2.6;
    late = 1.5;
    engage = 1.4;
    peel = 0.4;
    frontline = 0.5;
    waveclear = 1.4;
    mobility = 2.7;
  } else if (cls === "Fighter" || sub === "Diver" || sub === "Juggernaut" || sub === "Skirmisher" || cnRoles.includes("战士")) {
    early = 2.1;
    mid = 2.4;
    late = sub === "Skirmisher" ? 2.5 : 1.8;
    engage = sub === "Diver" ? 2.2 : 1.3;
    peel = 0.9;
    frontline = sub === "Juggernaut" ? 2.3 : 1.7;
    waveclear = 1.6;
    mobility = sub === "Diver" || sub === "Skirmisher" ? 2.1 : 1.0;
  }

  // Signature kit adjustments
  if (HIGH_ENGAGE_IDS.has(id)) engage = Math.max(engage, 2.7);
  if (HIGH_PEEL_IDS.has(id)) peel = Math.max(peel, 2.6);
  if (HIGH_WAVECLEAR_IDS.has(id)) waveclear = Math.max(waveclear, 2.7);
  if (DIVE_IDS.has(id)) {
    mobility = Math.max(mobility, 2.3);
    engage = Math.max(engage, 2.0);
  }
  if (POKE_IDS.has(id)) {
    waveclear = Math.max(waveclear, 2.3);
    if (champion.isRanged) frontline = Math.min(frontline, 0.3);
  }
  if (EARLY_PEAK_IDS.has(id)) early = Math.max(early, 2.7);
  if (LATE_PEAK_IDS.has(id)) late = Math.max(late, 2.8);

  // Archetypes
  const archetypes: CompArchetype[] = [];
  if (POKE_IDS.has(id) || sub === "Artillery") archetypes.push("Poke / Siege");
  if (DIVE_IDS.has(id) || sub === "Diver" || sub === "Assassin") archetypes.push("Dive");
  if (PICK_CATCH_IDS.has(id) || sub === "Catcher") archetypes.push("Pick / Catch");
  if (SPLIT_PUSH_IDS.has(id) || sub === "Skirmisher") archetypes.push("Split-Push");
  if (
    archetypes.length === 0 ||
    cls === "Tank" ||
    sub === "Enchanter" ||
    sub === "Vanguard" ||
    sub === "Warden" ||
    sub === "Juggernaut" ||
    sub === "Battlemage" ||
    (cls === "Marksman" && !POKE_IDS.has(id))
  ) {
    archetypes.push("Front-to-Back");
  }

  return {
    championId: id,
    roles,
    archetypes: Array.from(new Set(archetypes)).slice(0, 2),
    early: clamp(Number(early.toFixed(2)), 0, 3),
    mid: clamp(Number(mid.toFixed(2)), 0, 3),
    late: clamp(Number(late.toFixed(2)), 0, 3),
    adShare,
    apShare,
    engage: clamp(Number(engage.toFixed(2)), 0, 3),
    peel: clamp(Number(peel.toFixed(2)), 0, 3),
    frontline: clamp(Number(frontline.toFixed(2)), 0, 3),
    waveclear: clamp(Number(waveclear.toFixed(2)), 0, 3),
    mobility: clamp(Number(mobility.toFixed(2)), 0, 3),
    hasHeavyHealing: HEAVY_HEALING_IDS.has(id),
  };
}

export function evaluateTeamDraft(
  picks: (Champion | null)[],
  metaRows?: CNMetaRankRow[]
): TeamDraftEvaluation {
  const picked = picks.filter((c): c is Champion => c !== null);
  if (picked.length === 0) {
    return {
      resilience: { closingAhead: 0, stallingBehind: 0, flippingBehind: 0 },
      dominantArchetype: "Front-to-Back",
      secondaryArchetype: null,
      earlyScore: 50,
      midScore: 50,
      lateScore: 50,
      physicalPct: 50,
      magicPct: 50,
      totals: { engage: 0, peel: 0, frontline: 0, waveclear: 0, mobility: 0 },
      gapAlerts: [],
      strengths: [],
      derivedThreatProfile: {
        label: "Balanced (No Enemy Picks)",
        physicalShare: 0.5,
        magicShare: 0.5,
        incomingBurst: 2800,
        enemyArmorPenPct: 0.1,
        enemyMagicPenPct: 0.1,
        enemyComposition: "Balanced",
        hasHeavyHealing: false,
        hasHeavyShields: false,
        hasCritCarries: false,
        hasPercentHpShred: false,
      },
    };
  }

  const vectors = picked.map((c) => getChampionDraftVector(c, metaRows));
  const n = vectors.length;

  const totals = {
    engage: Number(vectors.reduce((s, v) => s + v.engage, 0).toFixed(1)),
    peel: Number(vectors.reduce((s, v) => s + v.peel, 0).toFixed(1)),
    frontline: Number(vectors.reduce((s, v) => s + v.frontline, 0).toFixed(1)),
    waveclear: Number(vectors.reduce((s, v) => s + v.waveclear, 0).toFixed(1)),
    mobility: Number(vectors.reduce((s, v) => s + v.mobility, 0).toFixed(1)),
  };

  const earlyScore = Math.round((vectors.reduce((s, v) => s + v.early, 0) / (n * 3)) * 100);
  const midScore = Math.round((vectors.reduce((s, v) => s + v.mid, 0) / (n * 3)) * 100);
  const lateScore = Math.round((vectors.reduce((s, v) => s + v.late, 0) / (n * 3)) * 100);

  // Utility supports contribute less damage than the team's primary carries.
  const damageWeights = picked.map((champion) => ["Enchanter", "Catcher"].includes(getCombatSubclass(champion) ?? "") ? .35 : 1);
  const avgAd = vectors.reduce((sum, vector, index) => sum + vector.adShare * damageWeights[index], 0)
    / damageWeights.reduce((sum, weight) => sum + weight, 0);
  const physicalPct = clamp(Math.round(avgAd * 100), 0, 100);
  const magicPct = 100 - physicalPct;

  // Archetype voting
  const archScores: Record<CompArchetype, number> = {
    "Front-to-Back": 0,
    Dive: 0,
    "Poke / Siege": 0,
    "Pick / Catch": 0,
    "Split-Push": 0,
  };
  for (const v of vectors) {
    v.archetypes.forEach((arch, idx) => {
      archScores[arch] += idx === 0 ? 1.5 : 0.8;
    });
  }
  if (totals.frontline >= 5 && totals.peel >= 4) archScores["Front-to-Back"] += 1.0;
  if (totals.engage >= 5 && totals.mobility >= 5) archScores.Dive += 1.0;
  if (totals.waveclear >= 6 && totals.frontline <= 3) archScores["Poke / Siege"] += 1.0;

  const sortedArch = (Object.entries(archScores) as [CompArchetype, number][]).sort(
    (a, b) => b[1] - a[1]
  );
  const dominantArchetype = sortedArch[0][0];
  const secondaryArchetype =
    sortedArch[1] && sortedArch[1][1] >= 1.5 && sortedArch[1][0] !== dominantArchetype
      ? sortedArch[1][0]
      : null;

  const objectiveDamage = picked.filter((champion) => ["Marksman", "Skirmisher"].includes(getCombatSubclass(champion) ?? "")
    || SPLIT_PUSH_IDS.has(champion.id)).length;
  const womboCount = picked.filter((champion) => WOMBO_COMBO_IDS.has(champion.id)).length;
  const rating = (value: number) => Math.round(clamp(value, 0, 100));
  const resilience = {
    closingAhead: rating(totals.engage * 5 + objectiveDamage * 14),
    stallingBehind: rating(totals.waveclear * (5 + lateScore / 25)),
    flippingBehind: rating(womboCount * 24 + totals.engage * 3),
  };

  // Gap alerts
  const gapAlerts: string[] = [];
  if (n >= 2 && physicalPct >= 75) {
    gapAlerts.push(`Single-damage skew (${physicalPct}% Physical) — enemy can stack Armor`);
  } else if (n >= 2 && magicPct >= 75) {
    gapAlerts.push(`Single-damage skew (${magicPct}% Magic) — enemy can stack Magic Resist`);
  }

  if (n >= 3) {
    if (resilience.stallingBehind < 35) gapAlerts.push("Low Waveclear — collapse risk if behind");
    if (totals.engage <= 2.5) {
      gapAlerts.push("Low hard engage — struggles to force fights around Dragon/Baron");
    }
    if (totals.frontline <= 2.5) {
      gapAlerts.push("No true frontline — backline carries exposed to dive & flank");
    }
    if (totals.peel <= 2.5) {
      gapAlerts.push("Low peel — carries lack protection against assassins/divers");
    }
  }

  // Strengths
  const strengths: string[] = [];
  if (totals.engage >= 6) strengths.push("Strong engage & teamfight initiation");
  if (totals.frontline >= 6) strengths.push("Durable frontline & space creation");
  if (totals.waveclear >= 6.5) strengths.push("High waveclear & siege defense");
  if (totals.peel >= 6) strengths.push("Reliable backline peel & disengage");
  if (physicalPct >= 35 && magicPct >= 35) strengths.push("Balanced mixed AD/AP damage profile");
  if (earlyScore >= 72) strengths.push("Dominant early skirmish & lane priority");
  if (lateScore >= 72) strengths.push("High late-game teamfight scaling");

  // Derived ThreatProfile for Optimizer
  const magicShare = Number((magicPct / 100).toFixed(2));
  const physicalShare = Number((1 - magicShare).toFixed(2));
  let enemyComposition: ThreatProfile["enemyComposition"] = "Balanced";
  if (dominantArchetype === "Dive" || dominantArchetype === "Pick / Catch") {
    enemyComposition = "DiveAssassin";
  } else if (dominantArchetype === "Poke / Siege") {
    enemyComposition = "PokeKite";
  } else if (dominantArchetype === "Front-to-Back" && totals.frontline >= 4.5) {
    enemyComposition = "HeavyFrontline";
  }

  const hasHeavyHealing = vectors.some((v) => v.hasHeavyHealing);
  const incomingBurst = clamp(2500 + Math.round((totals.engage + totals.mobility) * 105), 2500, 4800);
  const enemyArmorPenPct = physicalPct >= 70 ? 0.25 : physicalPct >= 45 ? 0.15 : 0.05;
  const enemyMagicPenPct = magicPct >= 70 ? 0.25 : magicPct >= 45 ? 0.15 : 0.05;

  return {
    resilience,
    dominantArchetype,
    secondaryArchetype,
    earlyScore,
    midScore,
    lateScore,
    physicalPct,
    magicPct,
    totals,
    gapAlerts,
    strengths,
    derivedThreatProfile: {
      label: `Enemy ${dominantArchetype} (${physicalPct}% AD / ${magicPct}% AP)`,
      physicalShare,
      magicShare,
      incomingBurst,
      enemyArmorPenPct,
      enemyMagicPenPct,
      enemyComposition,
      hasHeavyHealing,
      hasHeavyShields: picked.some((c) => shielders.has(c.id)),
      hasCritCarries: picked.some((c) => (getCombatSubclass(c) === "Marksman" && !["varus", "vayne", "kogmaw", "kalista", "ezreal", "zeri", "senna"].includes(c.id)) || ["yasuo", "yone", "tryndamere"].includes(c.id)),
      hasPercentHpShred: picked.some((c) => healthShredders.has(c.id) || c.abilities.some((ability) => (ability.scaling.targetMaxHP ?? 0) > 0)),
    },
  };
}

export function getArchetypeEdge(ally: CompArchetype, enemy: CompArchetype): number {
  // Average both perspectives so swapping sides always reverses the probability edge.
  return (getCompMatchup(ally, enemy) - getCompMatchup(enemy, ally)) / 2;
}

export function getAntiDiveBonus(ally: (Champion | null)[], enemy: (Champion | null)[]): number {
  const wardens = ally.filter((c) => c && getCombatSubclass(c) === "Warden").length;
  const peel = ally.some((c) => c && getCombatSubclass(c) !== "Warden" && getChampionDraftVector(c).peel >= 2.3);
  const melee = enemy.filter((c) => c && !c.isRanged && (
    ["Diver", "Juggernaut"].includes(getCombatSubclass(c) ?? "") || ANTI_DIVE_MELEE.has(c.id)
  )).length;
  return wardens && peel && melee >= 2 ? Math.min(2, wardens) * (1 + .5 * Math.min(3, melee)) : 0;
}

function buildPlans(
  ally: TeamDraftEvaluation,
  enemy: TeamDraftEvaluation,
  triangle: "Ally" | "Enemy" | "Even"
): { gamePlan: string; aheadPlan: string; behindPlan: string } {
  const allyArch = ally.dominantArchetype;
  const enemyArch = enemy.dominantArchetype;

  const gamePlan = COMP_ARCHETYPE_RULES[allyArch].plan;

  const aheadPlan =
    ally.earlyScore >= enemy.earlyScore
      ? "Invade enemy buffs on spawn, stack early Dragons/Herald for turret plates, and deny river vision to snowball before 12:00 Baron."
      : "Freeze side waves to deny enemy comeback gold, secure outer turrets with Herald, and force Baron vision traps once ahead.";

  let behindPlan =
    "Trade cross-map turrets when behind on Dragon, clear waves safely to stall for 2–3 item spikes, and look for shutdown picks.";
  if (triangle === "Enemy") {
    behindPlan = `Enemy ${enemyArch} naturally counters ${allyArch} in even 5v5s — avoid fair river fights, defend turrets with waveclear, and force uneven skirmishes.`;
  } else if (ally.lateScore > enemy.lateScore + 8) {
    behindPlan =
      "Your comp outscales late — concede early Drakes if contested, protect mid tier-1 turret, and fight at 3+ items around Baron/Elder.";
  }

  return { gamePlan, aheadPlan, behindPlan };
}

function lookupMetaRow(
  champion: Champion,
  targetRole: DraftRole,
  metaRows?: CNMetaRankRow[]
): { winRate?: number; tier?: string } {
  if (metaRows && metaRows.length > 0) {
    const laneRow =
      metaRows.find(
        (r) => r.championId === champion.id && r.lane === targetRole && r.rankTier === "diamond_plus"
      ) ??
      metaRows.find((r) => r.championId === champion.id && r.lane === targetRole) ??
      metaRows.find(
        (r) => r.championId === champion.id && r.lane === "All" && r.rankTier === "diamond_plus"
      ) ??
      metaRows.find((r) => r.championId === champion.id);
    if (laneRow) {
      return { winRate: laneRow.winRate, tier: laneRow.tier };
    }
  }
  if (champion.cnRankStats && champion.cnRankStats.winRate > 0) {
    return { winRate: champion.cnRankStats.winRate };
  }
  return {};
}

export function evaluateDraftMatchup(
  allyPicks: (Champion | null)[],
  enemyPicks: (Champion | null)[],
  targetRole: DraftRole,
  allChampions: Champion[],
  metaRows?: CNMetaRankRow[],
  comfortIds?: Set<string>
): DraftMatchupSummary {
  const ally = evaluateTeamDraft(allyPicks, metaRows);
  const enemy = evaluateTeamDraft(enemyPicks, metaRows);

  const hasEnemyPicks = enemyPicks.some((c) => c !== null);
  const edge = hasEnemyPicks && allyPicks.some(Boolean) ? getArchetypeEdge(ally.dominantArchetype, enemy.dominantArchetype) : 0;
  const triangleAdvantage = edge > 0 ? "Ally" : edge < 0 ? "Enemy" : "Even";
  if (getAntiDiveBonus(allyPicks, enemyPicks)) ally.strengths.push("Warden peel disrupts enemy melee dive");
  if (getAntiDiveBonus(enemyPicks, allyPicks)) enemy.strengths.push("Warden peel disrupts enemy melee dive");
  const enemyLaner = enemyPicks[DRAFT_ROLES.indexOf(targetRole)];
  const latePick = targetRole === "Solo" || targetRole === "Support";

  const { gamePlan, aheadPlan, behindPlan } = buildPlans(ally, enemy, triangleAdvantage);

  const pickedIds = new Set<string>();
  for (const c of allyPicks) if (c) pickedIds.add(c.id);
  for (const c of enemyPicks) if (c) pickedIds.add(c.id);

  const unpicked = allChampions.filter((c) => !pickedIds.has(c.id));
  const roleCandidates = unpicked.filter((c) =>
    getChampionDraftVector(c, metaRows).roles.includes(targetRole)
  );
  const pool = roleCandidates.length > 0 ? roleCandidates : unpicked;

  const scored: DraftPickRecommendation[] = pool.map((champ) => {
    const vec = getChampionDraftVector(champ, metaRows);
    const reasons: string[] = [];
    const allyReasons: string[] = [];
    const enemyReasons: string[] = [];

    // 1. Gap Fill Score (0-100)
    let gapFill = 40;
    if (ally.physicalPct >= 65 && vec.apShare >= 0.6) {
      gapFill += 32;
      reasons.push("Balances heavy AD comp with AP damage");
      allyReasons.push("Balances ally damage with AP");
    } else if (ally.magicPct >= 65 && vec.adShare >= 0.6) {
      gapFill += 32;
      reasons.push("Balances heavy AP comp with AD damage");
      allyReasons.push("Balances ally damage with AD");
    }
    if (ally.totals.engage <= 3 && vec.engage >= 2.0) {
      gapFill += 22;
      reasons.push("Adds needed hard engage");
      allyReasons.push("Adds frontline engage");
    }
    if (ally.totals.frontline <= 3 && vec.frontline >= 2.0) {
      gapFill += 22;
      reasons.push("Provides durable frontline");
      allyReasons.push("Provides durable frontline");
    }
    if (ally.totals.waveclear <= 3.5 && vec.waveclear >= 2.0) {
      gapFill += 16;
      reasons.push("Fixes team waveclear gap");
    }
    if (ally.totals.peel <= 3 && vec.peel >= 2.0) {
      gapFill += 14;
      reasons.push("Adds backline peel");
      allyReasons.push("Peels for ally carries");
    }
    gapFill = clamp(gapFill, 0, 100);

    // 2. Synergy Score (0-100)
    let synergy = 40;
    if (vec.archetypes.includes(ally.dominantArchetype)) {
      synergy += 32;
      reasons.push(`Fits ${ally.dominantArchetype} win condition`);
      allyReasons.push(`Fits ${ally.dominantArchetype} follow-up`);
    } else if (ally.secondaryArchetype && vec.archetypes.includes(ally.secondaryArchetype)) {
      synergy += 18;
    }
    if (comfortIds?.has(champ.id)) {
      synergy += 18;
      reasons.push("Comfort main priority");
    }
    if (ally.earlyScore < 55 && vec.early >= 2.2) synergy += 10;
    if (ally.lateScore < 55 && vec.late >= 2.3) synergy += 10;
    if (ally.totals.engage >= 3 && vec.peel >= 2) allyReasons.push("Chains follow-up CC with engage");
    if (ally.totals.peel < 3 && vec.peel >= 2) allyReasons.push("Protects ally carry windows");
    synergy = clamp(synergy, 0, 100);

    // 3. Counter Score (0-100)
    let counter = 45;
    if (hasEnemyPicks) {
      const beatsEnemy = vec.archetypes.some((a) =>
        getCompMatchup(a, enemy.dominantArchetype) > 0
      );
      if (beatsEnemy) {
        counter += 30;
        reasons.push(`Counters enemy ${enemy.dominantArchetype}`);
        enemyReasons.push(`Counters enemy ${enemy.dominantArchetype}`);
      }
      if (enemy.dominantArchetype === "Dive" && vec.peel >= 2.0) {
        counter += 20;
        if (!reasons.some((r) => r.includes("peel"))) reasons.push("Peels enemy Dive");
        enemyReasons.push("Denies enemy dives");
      }
      if (enemy.dominantArchetype === "Poke / Siege" && (vec.engage >= 2.0 || vec.mobility >= 2.2)) {
        counter += 18;
        enemyReasons.push("Closes range against poke");
      }
      if (enemy.totals.frontline >= 5 && vec.late >= 2.2) {
        counter += 15;
        enemyReasons.push("Scales into enemy frontline");
      }
      if (enemy.totals.frontline >= 4 && (vec.late >= 2.2 || vec.adShare >= 0.65)) {
        enemyReasons.push("Sustains damage into tanks");
      }
      if (enemy.derivedThreatProfile.hasHeavyHealing && vec.peel >= 2) {
        counter += 8;
        enemyReasons.push("Supports anti-heal and shield disruption");
      }
    }
    counter = clamp(counter, 0, 100);

    // 4. Meta Score (0-100)
    const { winRate, tier } = lookupMetaRow(champ, targetRole, metaRows);
    let metaScore = 45;
    if (winRate !== undefined && winRate > 0) {
      metaScore = clamp(40 + (winRate - 50) * 8, 10, 95);
      if (tier === "S+") metaScore = clamp(metaScore + 15, 0, 100);
      else if (tier === "S") metaScore = clamp(metaScore + 10, 0, 100);
      else if (tier === "A") metaScore = clamp(metaScore + 5, 0, 100);
      if (tier === "S+" || tier === "S") {
        reasons.push(`${tier} Tier (${winRate.toFixed(1)}% CN WR)`);
      }
    }

    const laneMatchup = enemyLaner ? getSubclassMatchup(champ, enemyLaner) : null;
    const blindStability = clamp((vec.early * .35 + vec.mid * .45 + Math.max(vec.mobility, vec.waveclear) * .20) / 3 * 100, 0, 100);
    const directCounter = laneMatchup ? 50 + laneMatchup.weight * 25 : 50;
    const allyFit = .45 * gapFill + .55 * synergy;
    if (laneMatchup && latePick && laneMatchup.weight > 0) reasons.unshift(laneMatchup.explanation);
    const factors = {
      allyFit: PICK_WEIGHTS.allyFit * (latePick ? allyFit : .75 * allyFit + .25 * blindStability),
      compCounter: PICK_WEIGHTS.compCounter * counter,
      laneCounter: PICK_WEIGHTS.laneCounter * (latePick && laneMatchup ? directCounter : .35 * directCounter + .65 * blindStability),
      meta: PICK_WEIGHTS.meta * (.8 * metaScore + .2 * vec.mid / 3 * 100),
    };
    const totalScore = Number(Object.values(factors).reduce((sum, points) => sum + points, 0).toFixed(1));

    if (reasons.length === 0) {
      reasons.push(`Solid ${targetRole} fit (${vec.archetypes[0]})`);
    }

    return {
      champion: champ,
      factors,
      totalScore,
      gapFillScore: Math.round(gapFill),
      synergyScore: Math.round(synergy),
      counterScore: Math.round(counter),
      allySynergyScore: Math.round(clamp(synergy * 0.55 + gapFill * 0.45, 0, 100)),
      allyReasons: allyReasons.slice(0, 3),
      enemyCounterScore: Math.round(counter),
      enemyReasons: enemyReasons.slice(0, 3),
      metaScore: Math.round(metaScore),
      cnWinRate: winRate,
      cnTier: tier,
      reasons: reasons.slice(0, 2),
      winProbDeltaPct: 0,
      impactTags: [],
    };
  });

  scored.sort((a, b) => b.totalScore - a.totalScore);

  return {
    ally,
    enemy,
    triangleAdvantage,
    gamePlan,
    aheadPlan,
    behindPlan,
    recommendations: scored.slice(0, 5),
    blueWinProbPct: 50,
    redWinProbPct: 50,
    compRadar: {
      blue: {
        physicalMagicBalance: ally.physicalPct,
        frontlineDurability: clamp(Math.round((ally.totals.frontline / 11) * 100), 0, 100),
        hardCcAndEngage: clamp(Math.round((ally.totals.engage / 12) * 100), 0, 100),
        sustainedDps: clamp(ally.lateScore, 0, 100),
        scalingTempo: clamp(ally.lateScore, 0, 100),
      },
      red: {
        physicalMagicBalance: enemy.physicalPct,
        frontlineDurability: clamp(Math.round((enemy.totals.frontline / 11) * 100), 0, 100),
        hardCcAndEngage: clamp(Math.round((enemy.totals.engage / 12) * 100), 0, 100),
        sustainedDps: clamp(enemy.lateScore, 0, 100),
        scalingTempo: clamp(enemy.lateScore, 0, 100),
      },
    },
  };
}
