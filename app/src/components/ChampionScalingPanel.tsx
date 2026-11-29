import {
  getChampionLevelTable,
  inferChampionArchetype,
} from "../engine/calculator";
import {
  formatAbilityRatios,
  formatChampionRoles,
} from "../engine/format";
import type { Champion, DamageType, EvaluationResult } from "../engine/types";
import { GameIcon } from "./GameIcon";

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

export function ChampionScalingPanel({
  champion,
  activeLevel,
  evalA,
  evalB,
}: ChampionScalingPanelProps) {
  const levelRows = getChampionLevelTable(champion);
  const roleLabel = formatChampionRoles(champion.roles);
  const archetype = inferChampionArchetype(champion);
  const s = champion.stats;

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

      {/* Section B: Ability Scalings & Live Damage */}
      <section
        style={{
          padding: 16,
          background: "#1e293b",
          border: "1px solid #334155",
          borderRadius: 8,
        }}
      >
        <h3 style={{ marginTop: 0, marginBottom: 12 }}>
          Ability Scalings & Live Damage (Build A vs. Build B at Lv {activeLevel})
        </h3>

        {champion.abilities.length > 0 ? (
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(290px, 1fr))",
              gap: 12,
            }}
          >
            {champion.abilities.map((ab, idx) => {
              const badge = damageTypeBadgeStyle(ab.damageType);
              const breakdownA = evalA.abilityBreakdown[idx];
              const breakdownB = evalB.abilityBreakdown[idx];

              return (
                <div
                  key={ab.id}
                  style={{
                    background: "#0f172a",
                    border: "1px solid #334155",
                    borderRadius: 6,
                    padding: 12,
                    display: "flex",
                    flexDirection: "column",
                    gap: 6,
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: 8,
                    }}
                  >
                    <strong style={{ fontSize: 14, color: "#f8fafc" }}>
                      {ab.name}
                    </strong>
                    <div style={{ display: "flex", gap: 6, flexShrink: 0 }}>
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
                      {ab.canCrit && (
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

                  <div style={{ fontSize: 12, color: "#cbd5e1" }}>
                    <span style={{ color: "#94a3b8" }}>Base Damage (R1–4): </span>
                    {ab.base.join(" / ")}
                  </div>
                  <div style={{ fontSize: 12, color: "#cbd5e1" }}>
                    <span style={{ color: "#94a3b8" }}>Scaling: </span>
                    {formatAbilityRatios(ab)}
                  </div>
                  <div style={{ fontSize: 12, color: "#cbd5e1" }}>
                    <span style={{ color: "#94a3b8" }}>Cooldowns: </span>
                    {ab.cooldown.join(" / ")}s base
                    {breakdownA && breakdownB && (
                      <span style={{ color: "#94a3b8" }}>
                        {" "}
                        → {breakdownA.cooldown.toFixed(1)}s (A) /{" "}
                        {breakdownB.cooldown.toFixed(1)}s (B)
                      </span>
                    )}
                  </div>
                  {breakdownA && breakdownB && (
                    <div
                      style={{
                        marginTop: 4,
                        paddingTop: 6,
                        borderTop: "1px solid #1e293b",
                        fontSize: 13,
                        display: "flex",
                        justifyContent: "space-between",
                      }}
                    >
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
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <div
              style={{
                padding: 12,
                borderRadius: 6,
                background: "#082f49",
                border: "1px solid #0284c7",
                fontSize: 13,
                color: "#e0f2fe",
              }}
            >
              <strong>Archetype Proxy Rotation ({archetype}):</strong>{" "}
              {champion.name} does not have custom hand-calibrated ability formulas yet, so combo burst uses the engine&apos;s {archetype} rotation ({evalA.abilityBreakdown.map((b) => `${b.name}: ${b.damage.toFixed(0)} vs ${evalB.abilityBreakdown.find((x) => x.name === b.name)?.damage.toFixed(0) ?? "0"}`).join(" • ")}).
            </div>

            {champion.rawSkills && champion.rawSkills.length > 0 && (
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(230px, 1fr))",
                  gap: 10,
                }}
              >
                {champion.rawSkills.map((sk, idx) => (
                  <div
                    key={`${sk.spellKey}-${idx}`}
                    style={{
                      background: "#0f172a",
                      border: "1px solid #334155",
                      borderRadius: 6,
                      padding: 10,
                      display: "flex",
                      alignItems: "center",
                      gap: 10,
                    }}
                  >
                    <GameIcon
                      src={sk.icon}
                      alt={sk.name || sk.spellKey}
                      size={36}
                    />
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 12, fontWeight: 700, color: "#f8fafc" }}>
                        [{(sk.spellKey || `S${idx}`).toUpperCase()}] {sk.name}
                      </div>
                      <div style={{ fontSize: 11, color: "#94a3b8" }}>
                        {sk.cooldown ? `CD: ${Array.isArray(sk.cooldown) ? sk.cooldown.join("/") : sk.cooldown} ` : ""}
                        {sk.cost ? `• Cost: ${Array.isArray(sk.cost) ? sk.cost.join("/") : sk.cost}` : ""}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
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
