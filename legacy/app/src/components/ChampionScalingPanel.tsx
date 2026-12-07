import type { CSSProperties } from "react";
import {
  analyzeChampionKit,
  getChampionLevelTable,
  inferChampionArchetype,
} from "../engine/calculator";
import {
  formatAbilityRatios,
  formatChampionRoles,
} from "../engine/format";
import type { Champion, DamageType, EvaluationResult } from "../engine/types";
import { GameIcon } from "./GameIcon";

const hasCJK = (s?: string): boolean => !!s && /[\u4e00-\u9fff]/.test(s);

const ABILITY_KEYS = ["Q", "W", "E", "R"] as const;

const KIT_CARD_STYLE: CSSProperties = {
  width: "100%",
  boxSizing: "border-box",
  background: "#0f172a",
  border: "1px solid #334155",
  borderRadius: 8,
  padding: 14,
  display: "flex",
  flexDirection: "column",
  gap: 8,
};

const KEY_BADGE_STYLE: CSSProperties = {
  fontSize: 10.5,
  fontWeight: 800,
  padding: "2px 7px",
  borderRadius: 4,
  background: "#082f49",
  color: "#38bdf8",
  border: "1px solid #0284c7",
};

function findAbilityIndexForSlot(
  abilities: Champion["abilities"],
  key: "Q" | "W" | "E" | "R"
): number {
  const keyLower = key.toLowerCase();
  const isPassiveEntry = (a: Champion["abilities"][number]) => {
    const idLower = a.id.toLowerCase();
    const nameLower = (a.name ?? "").toLowerCase();
    const slotLower = ((a as { slot?: string }).slot ?? "").trim().toLowerCase();
    return (
      slotLower === "p" ||
      slotLower === "passive" ||
      idLower.includes("_passive") ||
      idLower === "passive" ||
      nameLower.includes("(passive") ||
      nameLower === "passive"
    );
  };

  return abilities.findIndex((a) => {
    if (isPassiveEntry(a)) return false;
    const slotLower = ((a as { slot?: string }).slot ?? "").trim().toLowerCase();
    if (slotLower === keyLower) return true;
    const idLower = a.id.toLowerCase();
    if (
      idLower === keyLower ||
      idLower.endsWith(`_${keyLower}`) ||
      idLower.includes(`_${keyLower}_`) ||
      idLower.includes(`_${keyLower}1`) ||
      idLower.includes(`_${keyLower}2`)
    ) {
      return true;
    }
    const nameLower = (a.name ?? "").toLowerCase();
    return (
      nameLower.includes(`(${keyLower})`) ||
      nameLower.includes(`(${keyLower} `) ||
      nameLower.startsWith(`${keyLower}:`)
    );
  });
}

function findRawSkillForSlot(
  champion: Champion,
  key: "P" | "Q" | "W" | "E" | "R",
  rawIndex: number
) {
  const skills = champion.rawSkills ?? [];
  const keyLower = key.toLowerCase();
  const byKey = skills.find((sk) => {
    const skKey = (sk.spellKey || "").trim().toLowerCase();
    if (key === "P") return skKey === "p" || skKey === "passive";
    return skKey === keyLower;
  });
  return byKey ?? skills[rawIndex];
}

interface ChampionScalingPanelProps {
  champion: Champion;
  activeLevel: number;
  evalA: EvaluationResult;
  evalB: EvaluationResult;
}

function damageTypeBadgeStyle(damageType: DamageType): {
  background: string;
  color: string;
  border: string;
} {
  if (damageType === "physical") {
    return {
      background: "#451a03",
      color: "#fbbf24",
      border: "1px solid #b45309",
    };
  }
  if (damageType === "magic") {
    return {
      background: "#082f49",
      color: "#38bdf8",
      border: "1px solid #0284c7",
    };
  }
  return {
    background: "#1e293b",
    color: "#f8fafc",
    border: "1px solid #64748b",
  };
}

function computePassiveMetricLines(
  champion: Champion,
  activeLevel: number,
  evalA: EvaluationResult,
  evalB: EvaluationResult
): Array<{ label: string; valueA: string; valueB: string }> {
  const lines: Array<{ label: string; valueA: string; valueB: string }> = [];
  const levelRatio = (Math.max(1, Math.min(15, activeLevel)) - 1) / 14;
  const kp = champion.kitPassive;
  const p = champion.passive;
  const mech = p?.mechanics;

  if (kp?.onHitMagic) {
    const val = (ev: EvaluationResult) =>
      kp.onHitMagic!.min +
      (kp.onHitMagic!.max - kp.onHitMagic!.min) * levelRatio +
      kp.onHitMagic!.apRatio * ev.stats.ap;
    lines.push({
      label: "Passive Magic On-Hit (Raw)",
      valueA: `${val(evalA).toFixed(1)} dmg`,
      valueB: `${val(evalB).toFixed(1)} dmg`,
    });
  } else if (
    p &&
    (p.onHitMagicBase !== undefined || p.onHitMagicApRatio !== undefined)
  ) {
    const val = (ev: EvaluationResult) =>
      (p.onHitMagicBase ?? 0) +
      (p.onHitMagicPerLevel ?? 0) * (activeLevel - 1) +
      (p.onHitMagicApRatio ?? 0) * ev.stats.ap;
    const everyN = p.onHitEveryN && p.onHitEveryN > 1 ? ` (every ${p.onHitEveryN} hits)` : "";
    lines.push({
      label: `Passive Magic On-Hit${everyN}`,
      valueA: `${val(evalA).toFixed(1)} dmg`,
      valueB: `${val(evalB).toFixed(1)} dmg`,
    });
  }

  if (
    kp?.baseStackedAttackSpeedPct ||
    kp?.apToAttackSpeedPer100AP ||
    p?.bonusAttackSpeed ||
    p?.attackSpeedPerAp
  ) {
    const asBonus = (ev: EvaluationResult) =>
      (kp?.baseStackedAttackSpeedPct ?? (p?.bonusAttackSpeed ?? 0) * 100) +
      (kp?.apToAttackSpeedPer100AP
        ? (ev.stats.ap / 100) * kp.apToAttackSpeedPer100AP
        : p?.attackSpeedPerAp
        ? ev.stats.ap * p.attackSpeedPerAp * 100
        : 0);
    lines.push({
      label: "Passive Bonus Attack Speed",
      valueA: `+${asBonus(evalA).toFixed(1)}% (${evalA.stats.attackSpeed.toFixed(2)} AS)`,
      valueB: `+${asBonus(evalB).toFixed(1)}% (${evalB.stats.attackSpeed.toFixed(2)} AS)`,
    });
  }

  if (mech?.critToAbilityDamageRatio) {
    const qBonus = (ev: EvaluationResult) =>
      ev.stats.critChance * mech.critToAbilityDamageRatio! * 100;
    lines.push({
      label: "Dragon Practice Q Crit Amp",
      valueA: `+${qBonus(evalA).toFixed(1)}% Q dmg`,
      valueB: `+${qBonus(evalB).toFixed(1)}% Q dmg`,
    });
  }

  if (mech?.targetMaxHpProcPct || mech?.allOutBonusResistMaxHpRatio) {
    const procPct = (ev: EvaluationResult) =>
      ((mech.targetMaxHpProcPct ?? 0) +
        (mech.allOutBonusResistMaxHpRatio ?? 0) *
          ((ev.stats.bonusArmor ?? 0) + (ev.stats.bonusMR ?? 0))) *
      100;
    lines.push({
      label: "Mark / All Out Target Max-HP Proc",
      valueA: `${procPct(evalA).toFixed(2)}% max HP`,
      valueB: `${procPct(evalB).toFixed(2)}% max HP`,
    });
  }

  if (mech?.bonusHpToApRatio) {
    lines.push({
      label: "Passive Bonus HP -> AP",
      valueA: `+${(evalA.stats.bonusHP * mech.bonusHpToApRatio).toFixed(1)} AP`,
      valueB: `+${(evalB.stats.bonusHP * mech.bonusHpToApRatio).toFixed(1)} AP`,
    });
  }
  if (mech?.bonusHpToAdRatio) {
    lines.push({
      label: "Passive Bonus HP -> AD",
      valueA: `+${(evalA.stats.bonusHP * mech.bonusHpToAdRatio).toFixed(1)} AD`,
      valueB: `+${(evalB.stats.bonusHP * mech.bonusHpToAdRatio).toFixed(1)} AD`,
    });
  }
  if (mech?.manaToApRatio) {
    lines.push({
      label: "Passive Max Mana -> AP",
      valueA: `+${(evalA.stats.maxMana * mech.manaToApRatio).toFixed(1)} AP`,
      valueB: `+${(evalB.stats.maxMana * mech.manaToApRatio).toFixed(1)} AP`,
    });
  }

  const magicPen = mech?.innateMagicPenPct ?? p?.bonusPctMagicPen;
  if (magicPen) {
    lines.push({
      label: "Innate % Magic Penetration",
      valueA: `${(magicPen * 100).toFixed(0)}% (Total ${(evalA.stats.percentMagicPen * 100).toFixed(1)}%)`,
      valueB: `${(magicPen * 100).toFixed(0)}% (Total ${(evalB.stats.percentMagicPen * 100).toFixed(1)}%)`,
    });
  }
  if (mech?.innateArmorPenPct) {
    lines.push({
      label: "Innate % Armor Penetration",
      valueA: `${(mech.innateArmorPenPct * 100).toFixed(0)}% (Total ${(evalA.stats.percentArmorPen * 100).toFixed(1)}%)`,
      valueB: `${(mech.innateArmorPenPct * 100).toFixed(0)}% (Total ${(evalB.stats.percentArmorPen * 100).toFixed(1)}%)`,
    });
  }
  if (p?.physicalAbilityVamp) {
    lines.push({
      label: "Innate Physical Ability Vamp",
      valueA: `${(p.physicalAbilityVamp * 100).toFixed(0)}% (Total ${(evalA.stats.vamp * 100).toFixed(1)}%)`,
      valueB: `${(p.physicalAbilityVamp * 100).toFixed(0)}% (Total ${(evalB.stats.vamp * 100).toFixed(1)}%)`,
    });
  }

  if (lines.length === 0) {
    lines.push({
      label: "Live Combat Baseline (Lv " + activeLevel + ")",
      valueA: `${evalA.stats.totalAD.toFixed(0)} AD • ${evalA.stats.ap.toFixed(0)} AP • ${evalA.stats.abilityHaste.toFixed(0)} AH`,
      valueB: `${evalB.stats.totalAD.toFixed(0)} AD • ${evalB.stats.ap.toFixed(0)} AP • ${evalB.stats.abilityHaste.toFixed(0)} AH`,
    });
  }

  return lines;
}

export function ChampionScalingPanel({
  champion,
  activeLevel,
  evalA,
  evalB,
}: ChampionScalingPanelProps) {
  const levelRows = getChampionLevelTable(champion);
  const roleLabel = formatChampionRoles(champion.roles);
  const archetype = inferChampionArchetype(champion);
  const kitAnalysis = analyzeChampionKit(champion);
  const s = champion.stats;

  const rawPassiveSkill = findRawSkillForSlot(champion, "P", 0);
  const passiveIcon = champion.passive?.icon || rawPassiveSkill?.icon;
  const passiveName =
    champion.passive?.name && !hasCJK(champion.passive.name)
      ? champion.passive.name
      : rawPassiveSkill?.name && !hasCJK(rawPassiveSkill.name)
      ? rawPassiveSkill.name
      : "Innate Passive";
  const passiveDescription =
    champion.passive?.description && !hasCJK(champion.passive.description)
      ? champion.passive.description
      : rawPassiveSkill?.description && !hasCJK(rawPassiveSkill.description)
      ? rawPassiveSkill.description
      : kitAnalysis.summary;
  const passiveScalingSummary =
    champion.passive?.scalingSummary && !hasCJK(champion.passive.scalingSummary)
      ? champion.passive.scalingSummary
      : undefined;
  const passiveMetricLines = computePassiveMetricLines(
    champion,
    activeLevel,
    evalA,
    evalB
  );

  const affinityBars = [
    { label: "Ability Caster", value: kitAnalysis.abilityCasterWeight, color: "#38bdf8" },
    {
      label: "Auto / On-Hit",
      value: Math.max(kitAnalysis.autoAttackWeight, kitAnalysis.onHitAffinity),
      color: "#f59e0b",
    },
    { label: "Spellblade", value: kitAnalysis.sheenAffinity, color: "#a855f7" },
    { label: "Crit Scaling", value: kitAnalysis.critAffinity, color: "#f43f5e" },
    { label: "Resist Scaling", value: kitAnalysis.resistScalingWeight, color: "#22c55e" },
  ];

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      {/* Section A: Champion Profile Header */}
      <section
        style={{
          padding: 16,
          background: "#1e293b",
          border: "1px solid #334155",
          borderRadius: 8,
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 16,
          flexWrap: "wrap",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
          <GameIcon
            src={champion.avatar}
            alt={champion.name}
            size={56}
            rounded="full"
            accent="#38bdf8"
          />
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <h2 style={{ margin: 0, fontSize: 20 }}>{champion.name}</h2>
              <span
                style={{
                  fontSize: 11,
                  padding: "2px 8px",
                  borderRadius: 999,
                  background: "#0f172a",
                  border: "1px solid #475569",
                  color: "#e2e8f0",
                  fontWeight: 600,
                }}
              >
                {champion.isRanged ? "Ranged" : "Melee"}
              </span>
              {roleLabel &&
                roleLabel.split("/").map((role) => (
                  <span
                    key={role}
                    style={{
                      fontSize: 11,
                      padding: "2px 8px",
                      borderRadius: 999,
                      background: "#082f49",
                      border: "1px solid #0284c7",
                      color: "#38bdf8",
                      fontWeight: 600,
                    }}
                  >
                    {role}
                  </span>
                ))}
            </div>
            <div style={{ fontSize: 13, color: "#94a3b8", marginTop: 4 }}>
              Archetype: <strong style={{ color: "#cbd5e1" }}>{archetype}</strong>
              {champion.moveSpeed ? (
                <>
                  {" • "}Move Speed:{" "}
                  <strong style={{ color: "#cbd5e1" }}>{champion.moveSpeed}</strong>
                </>
              ) : null}
            </div>
          </div>
        </div>

        {champion.cnRankStats && (
          <div
            style={{
              display: "flex",
              gap: 14,
              background: "#0f172a",
              border: "1px solid #334155",
              borderRadius: 6,
              padding: "8px 14px",
              fontSize: 12,
            }}
          >
            <div>
              <div style={{ color: "#94a3b8" }}>CN Win Rate</div>
              <strong style={{ color: "#4ade80" }}>
                {champion.cnRankStats.winRate >= 0
                  ? `${champion.cnRankStats.winRate.toFixed(1)}%`
                  : "N/A"}
              </strong>
            </div>
            <div>
              <div style={{ color: "#94a3b8" }}>Pick Rate</div>
              <strong style={{ color: "#e2e8f0" }}>
                {champion.cnRankStats.pickRate.toFixed(1)}%
              </strong>
            </div>
            <div>
              <div style={{ color: "#94a3b8" }}>Ban Rate</div>
              <strong style={{ color: "#f87171" }}>
                {champion.cnRankStats.banRate.toFixed(1)}%
              </strong>
            </div>
          </div>
        )}
      </section>

      {/* Section A2: Kit & Passive Build Diagnosis */}
      <section
        style={{
          padding: 16,
          background: "#1e293b",
          border: "1px solid #334155",
          borderRadius: 8,
          display: "flex",
          flexDirection: "column",
          gap: 12,
        }}
      >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 10,
            flexWrap: "wrap",
          }}
        >
          <h3 style={{ margin: 0 }}>Kit &amp; Passive Build Diagnosis</h3>
          <span
            style={{
              fontSize: 12,
              fontWeight: 700,
              padding: "3px 10px",
              borderRadius: 999,
              background: "#082f49",
              border: "1px solid #38bdf8",
              color: "#38bdf8",
            }}
          >
            {kitAnalysis.playstyleTag}
          </span>
        </div>

        <div style={{ fontSize: 13.5, color: "#e2e8f0", lineHeight: 1.5 }}>
          {kitAnalysis.summary}
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))",
            gap: 10,
          }}
        >
          {affinityBars.map((bar) => (
            <div
              key={bar.label}
              style={{
                background: "#0f172a",
                border: "1px solid #334155",
                borderRadius: 6,
                padding: "8px 10px",
              }}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  fontSize: 12,
                  marginBottom: 5,
                }}
              >
                <span style={{ color: "#cbd5e1", fontWeight: 600 }}>{bar.label}</span>
                <strong style={{ color: bar.color }}>
                  {Math.round(bar.value * 100)}%
                </strong>
              </div>
              <div
                style={{
                  height: 6,
                  borderRadius: 999,
                  background: "#1e293b",
                  overflow: "hidden",
                }}
              >
                <div
                  style={{
                    width: `${Math.round(bar.value * 100)}%`,
                    height: "100%",
                    background: bar.color,
                    borderRadius: 999,
                  }}
                />
              </div>
            </div>
          ))}
        </div>

        <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
          {kitAnalysis.synergyTags.map((tag) => (
            <span
              key={`syn-${tag}`}
              style={{
                fontSize: 11.5,
                fontWeight: 600,
                padding: "3px 9px",
                borderRadius: 999,
                background: "#052e16",
                border: "1px solid #16a34a",
                color: "#86efac",
              }}
            >
              ✓ {tag}
            </span>
          ))}
          {kitAnalysis.trapTags.map((tag) => (
            <span
              key={`trap-${tag}`}
              style={{
                fontSize: 11.5,
                fontWeight: 600,
                padding: "3px 9px",
                borderRadius: 999,
                background: "#450a0a",
                border: "1px solid #dc2626",
                color: "#fca5a5",
              }}
            >
              ✕ {tag}
            </span>
          ))}
        </div>
      </section>

      {/* Section B: Abilities & Passive Scalings */}
      <section
        style={{
          padding: 16,
          background: "#1e293b",
          border: "1px solid #334155",
          borderRadius: 8,
        }}
      >
        <h3 style={{ marginTop: 0, marginBottom: 12 }}>
          Abilities &amp; Passive Scalings (Build A vs. Build B at Lv {activeLevel})
        </h3>

        {champion.abilities.length === 0 && (
          <div
            style={{
              padding: 12,
              borderRadius: 6,
              background: "#082f49",
              border: "1px solid #0284c7",
              fontSize: 13,
              color: "#e0f2fe",
              marginBottom: 14,
            }}
          >
            <strong>Archetype Proxy Rotation ({archetype}):</strong>{" "}
            {champion.name} uses the engine&apos;s {archetype} rotation ({evalA.abilityBreakdown.map((b) => `${b.name}: ${b.damage.toFixed(0)} vs ${evalB.abilityBreakdown.find((x) => x.name === b.name)?.damage.toFixed(0) ?? "0"}`).join(" • ")}).
          </div>
        )}

        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          {/* Card 1: PASSIVE (P) */}
          <div style={KIT_CARD_STYLE}>
            <div
              style={{
                display: "flex",
                alignItems: "flex-start",
                justifyContent: "space-between",
                gap: 12,
                flexWrap: "wrap",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 12, flex: 1, minWidth: 240 }}>
                <GameIcon
                  src={passiveIcon}
                  alt={passiveName}
                  size={44}
                  accent="#38bdf8"
                />
                <div>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <span style={KEY_BADGE_STYLE}>PASSIVE (P)</span>
                    <strong style={{ fontSize: 15, color: "#f8fafc" }}>
                      {passiveName}
                    </strong>
                  </div>
                  {passiveScalingSummary && (
                    <div style={{ fontSize: 12.5, color: "#38bdf8", marginTop: 4, fontWeight: 600 }}>
                      {passiveScalingSummary}
                    </div>
                  )}
                </div>
              </div>
              <span
                style={{
                  fontSize: 10,
                  fontWeight: 700,
                  padding: "2px 6px",
                  borderRadius: 4,
                  background: "#082f49",
                  color: "#38bdf8",
                  border: "1px solid #0284c7",
                }}
              >
                INNATE
              </span>
            </div>

            <div style={{ fontSize: 12.5, color: "#cbd5e1", lineHeight: 1.5 }}>
              {passiveDescription}
            </div>

            <div style={{ fontSize: 12, color: "#cbd5e1" }}>
              <span style={{ color: "#94a3b8" }}>Cooldowns: </span>
              Always Active (Innate Passive)
            </div>

            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: 4,
                paddingTop: 6,
                borderTop: "1px solid #1e293b",
              }}
            >
              {passiveMetricLines.map((line) => (
                <div
                  key={line.label}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    flexWrap: "wrap",
                    gap: 8,
                    fontSize: 13,
                  }}
                >
                  <span style={{ color: "#94a3b8" }}>{line.label}</span>
                  <div style={{ display: "flex", gap: 16 }}>
                    <span>
                      Build A:{" "}
                      <strong style={{ color: "#4ade80" }}>{line.valueA}</strong>
                    </span>
                    <span>
                      Build B:{" "}
                      <strong style={{ color: "#38bdf8" }}>{line.valueB}</strong>
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Cards 2-5: Q, W, E, R */}
          {ABILITY_KEYS.map((keyLabel, slotIdx) => {
            const rawSkill = findRawSkillForSlot(champion, keyLabel, slotIdx + 1);
            const abIdx = findAbilityIndexForSlot(champion.abilities, keyLabel);
            const ab =
              abIdx >= 0 && abIdx < champion.abilities.length
                ? champion.abilities[abIdx]
                : undefined;

            const badge = ab ? damageTypeBadgeStyle(ab.damageType) : null;
            const breakdownA =
              ab && abIdx >= 0 ? evalA.abilityBreakdown[abIdx] : undefined;
            const breakdownB =
              ab && abIdx >= 0 ? evalB.abilityBreakdown[abIdx] : undefined;

            const title =
              ab?.name && !hasCJK(ab.name)
                ? ab.name
                : rawSkill?.name && !hasCJK(rawSkill.name)
                ? rawSkill.name
                : `Ability ${keyLabel}`;

            const rawDesc =
              rawSkill?.description && !hasCJK(rawSkill.description)
                ? rawSkill.description
                : undefined;
            const rawCd = Array.isArray(rawSkill?.cooldown)
              ? rawSkill.cooldown.filter(Boolean).join(" / ")
              : String(rawSkill?.cooldown ?? "").trim();
            const safeRawCd = rawCd && !hasCJK(rawCd) ? rawCd : "";

            return (
              <div key={ab?.id ?? `ability-${keyLabel}`} style={KIT_CARD_STYLE}>
                <div
                  style={{
                    display: "flex",
                    alignItems: "flex-start",
                    justifyContent: "space-between",
                    gap: 12,
                    flexWrap: "wrap",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 12, flex: 1, minWidth: 240 }}>
                    <GameIcon
                      src={rawSkill?.icon}
                      alt={title}
                      size={44}
                      accent="#38bdf8"
                    />
                    <div>
                      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                        <span style={KEY_BADGE_STYLE}>{keyLabel}</span>
                        <strong style={{ fontSize: 15, color: "#f8fafc" }}>
                          {title}
                        </strong>
                      </div>
                      {ab && (
                        <div style={{ fontSize: 12.5, color: "#38bdf8", marginTop: 4, fontWeight: 600 }}>
                          {formatAbilityRatios(ab)}
                        </div>
                      )}
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: 6, flexShrink: 0 }}>
                    {ab && badge ? (
                      <span
                        style={{
                          fontSize: 10,
                          fontWeight: 700,
                          padding: "2px 6px",
                          borderRadius: 4,
                          ...badge,
                        }}
                      >
                        {ab.damageType.toUpperCase()}
                      </span>
                    ) : (
                      <span
                        style={{
                          fontSize: 10,
                          fontWeight: 700,
                          padding: "2px 6px",
                          borderRadius: 4,
                          background: "#1e293b",
                          color: "#cbd5e1",
                          border: "1px solid #475569",
                        }}
                      >
                        KIT ABILITY
                      </span>
                    )}
                    {ab?.canCrit && (
                      <span
                        style={{
                          fontSize: 10,
                          fontWeight: 700,
                          padding: "2px 6px",
                          borderRadius: 4,
                          background: "#3b0764",
                          color: "#e879f9",
                          border: "1px solid #a21caf",
                        }}
                      >
                        CAN CRIT
                      </span>
                    )}
                  </div>
                </div>

                {ab ? (
                  <div style={{ fontSize: 12.5, color: "#cbd5e1", lineHeight: 1.5 }}>
                    <span style={{ color: "#94a3b8" }}>Base Damage (R1–4): </span>
                    {ab.base.join(" / ")}
                    {" • "}
                    <span style={{ color: "#94a3b8" }}>Scaling: </span>
                    {formatAbilityRatios(ab)}
                  </div>
                ) : (
                  <div style={{ fontSize: 12.5, color: "#cbd5e1", lineHeight: 1.5 }}>
                    {rawDesc ?? kitAnalysis.summary}
                  </div>
                )}

                <div style={{ fontSize: 12, color: "#cbd5e1" }}>
                  <span style={{ color: "#94a3b8" }}>Cooldowns: </span>
                  {ab ? (
                    <>
                      {ab.cooldown.join(" / ")}s base
                      {breakdownA && breakdownB && (
                        <span style={{ color: "#94a3b8" }}>
                          {" "}
                          → {breakdownA.cooldown.toFixed(1)}s (A) /{" "}
                          {breakdownB.cooldown.toFixed(1)}s (B)
                        </span>
                      )}
                    </>
                  ) : safeRawCd ? (
                    `${safeRawCd}s base`
                  ) : breakdownA && breakdownB ? (
                    `${breakdownA.cooldown.toFixed(1)}s (A) / ${breakdownB.cooldown.toFixed(1)}s (B)`
                  ) : (
                    `Standard ${archetype} Rotation`
                  )}
                </div>

                <div
                  style={{
                    paddingTop: 6,
                    borderTop: "1px solid #1e293b",
                    fontSize: 13,
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    flexWrap: "wrap",
                    gap: 8,
                  }}
                >
                  {breakdownA && breakdownB ? (
                    <>
                      <span style={{ color: "#94a3b8" }}>
                        {ab
                          ? `Ability ${keyLabel} Damage (Lv ${activeLevel})`
                          : `Proxy Output — ${breakdownA.name} (Lv ${activeLevel})`}
                      </span>
                      <div style={{ display: "flex", gap: 16 }}>
                        <span>
                          Build A:{" "}
                          <strong style={{ color: "#4ade80" }}>
                            {breakdownA.damage.toFixed(1)} dmg
                          </strong>
                        </span>
                        <span>
                          Build B:{" "}
                          <strong style={{ color: "#38bdf8" }}>
                            {breakdownB.damage.toFixed(1)} dmg
                          </strong>
                        </span>
                      </div>
                    </>
                  ) : (
                    <>
                      <span style={{ color: "#94a3b8" }}>
                        Combo Rotation Total (Lv {activeLevel})
                      </span>
                      <div style={{ display: "flex", gap: 16 }}>
                        <span>
                          Build A:{" "}
                          <strong style={{ color: "#4ade80" }}>
                            {evalA.comboBurst.toFixed(1)} dmg
                          </strong>
                        </span>
                        <span>
                          Build B:{" "}
                          <strong style={{ color: "#38bdf8" }}>
                            {evalB.comboBurst.toFixed(1)} dmg
                          </strong>
                        </span>
                      </div>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Section C: Level 1-15 Base Stat Scaling Table */}
      <section
        style={{
          padding: 16,
          background: "#1e293b",
          border: "1px solid #334155",
          borderRadius: 8,
        }}
      >
        <h3 style={{ marginTop: 0, marginBottom: 6 }}>
          Level 1–15 Base Stat Scaling Table
        </h3>
        <div style={{ fontSize: 13, color: "#94a3b8", marginBottom: 12 }}>
          HP: {s.hp.base} (+{s.hp.perLevel}/lvl) • Mana: {s.mana.base} (+
          {s.mana.perLevel}/lvl) • AD: {s.ad.base} (+{s.ad.perLevel}/lvl) •
          Armor: {s.armor.base} (+{s.armor.perLevel}/lvl) • MR: {s.mr.base} (+
          {s.mr.perLevel}/lvl) • AS: {s.attackSpeed.base} (+
          {s.attackSpeed.baseBonusPct ?? 0}% base bonus, +
          {s.attackSpeed.perLevelPct}%/lvl)
        </div>

        <div style={{ overflowX: "auto" }}>
          <table
            style={{
              width: "100%",
              borderCollapse: "collapse",
              textAlign: "left",
              fontSize: 15,
            }}
          >
            <thead>
              <tr style={{ borderBottom: "2px solid #475569", background: "#0f172a" }}>
                <th style={{ padding: "12px 14px" }}>Lv</th>
                <th style={{ padding: "12px 14px" }}>Growth Step</th>
                <th style={{ padding: "12px 14px" }}>HP</th>
                <th style={{ padding: "12px 14px" }}>Mana</th>
                <th style={{ padding: "12px 14px" }}>Base AD</th>
                <th style={{ padding: "12px 14px" }}>Armor</th>
                <th style={{ padding: "12px 14px" }}>MR</th>
                <th style={{ padding: "12px 14px" }}>Attack Speed</th>
              </tr>
            </thead>
            <tbody>
              {levelRows.map((row) => {
                const isActive = row.level === activeLevel;
                return (
                  <tr
                    key={row.level}
                    style={{
                      borderBottom: "1px solid #334155",
                      background: isActive ? "#172554" : "transparent",
                      outline: isActive ? "1px solid #38bdf8" : "none",
                      fontWeight: isActive ? 700 : 400,
                    }}
                  >
                    <td style={{ padding: "12px 14px" }}>
                      Lv {row.level}
                      {isActive ? " ★" : ""}
                    </td>
                    <td style={{ padding: "12px 14px", color: "#94a3b8" }}>
                      {row.level === 1 ? "Base" : `${row.growthStep.toFixed(2)}x`}
                    </td>
                    <td style={{ padding: "12px 14px" }}>{row.hp.toFixed(0)}</td>
                    <td style={{ padding: "12px 14px" }}>{row.mana.toFixed(0)}</td>
                    <td style={{ padding: "12px 14px" }}>{row.baseAD.toFixed(1)}</td>
                    <td style={{ padding: "12px 14px" }}>{row.armor.toFixed(1)}</td>
                    <td style={{ padding: "12px 14px" }}>{row.mr.toFixed(1)}</td>
                    <td style={{ padding: "12px 14px" }}>{row.attackSpeed.toFixed(3)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
