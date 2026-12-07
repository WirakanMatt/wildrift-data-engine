import { useMemo, useState } from "react";
import { formatItemStatsSummary } from "../engine/format";
import { getItemKitTooltip } from "../engine/explanations";
import { computeSlotWPAAnalysis, evaluateBuild, getItemRestrictionReason } from "../engine/calculator";
import type {
  BuildConfig,
  Champion,
  Item,
  Rune,
  SlotCandidateWPA,
  TargetDummy,
  ThreatProfile,
} from "../engine/types";
import { GameIcon } from "./GameIcon";

interface ItemPickerModalProps {
  isOpen: boolean;
  slotIndex: number;
  buildLabel: string;
  champion: Champion;
  equippedItemIds: string[];
  activeBuild?: BuildConfig;
  level?: number;
  dummy?: TargetDummy;
  threat?: ThreatProfile;
  runes?: Rune[];
  items: Item[];
  onSelect: (itemId: string) => void;
  onClear: () => void;
  onClose: () => void;
}

const DEFAULT_MODAL_DUMMY: TargetDummy = { maxHP: 2800, bonusHP: 800, armor: 125, mr: 70 };
const DEFAULT_MODAL_THREAT: ThreatProfile = { magicShare: 0.5, incomingBurst: 2800 };
const EMPTY_RUNES: Rune[] = [];

function itemStatPills(item: Item): string[] {
  const s = item.stats;
  return [
    s.ad ? `+${s.ad} AD` : "",
    s.ap ? `+${s.ap} AP` : "",
    s.hp ? `+${s.hp} HP` : "",
    s.mana ? `+${s.mana} Mana` : "",
    s.armor ? `+${s.armor} Armor` : "",
    s.mr ? `+${s.mr} MR` : "",
    s.attackSpeedPct ? `+${s.attackSpeedPct}% AS` : "",
    s.moveSpeedPct ? `+${s.moveSpeedPct}% MS` : "",
    s.abilityHaste ? `+${s.abilityHaste} Haste` : "",
    s.critChance ? `+${Math.round(s.critChance * 100)}% Crit` : "",
    s.flatArmorPen ? `+${s.flatArmorPen} Pen` : "",
    s.percentArmorPen ? `+${Math.round(s.percentArmorPen * 100)}% AR Pen` : "",
    s.flatMagicPen ? `+${s.flatMagicPen} Magic Pen` : "",
    s.percentMagicPen ? `+${Math.round(s.percentMagicPen * 100)}% MR Pen` : "",
    s.tenacity ? `+${Math.round(s.tenacity * 100)}% Tenacity` : "",
    s.vamp ? `+${Math.round(s.vamp * 100)}% Omnivamp` : "",
    s.healShieldPower ? `+${Math.round(s.healShieldPower * 100)}% H&S Power` : "",
  ].filter(Boolean);
}

function deltaLabel(value: number, suffix: string): string {
  return `${value >= 0 ? "+" : ""}${value.toFixed(1)} ${suffix}`;
}

const CATEGORIES = [
  "All",
  "AD / Fighter",
  "Crit / Marksman",
  "Lethality",
  "AP / Mage",
  "Tank / Survival",
  "Support",
  "Boots",
] as const;

export function ItemPickerModal({
  isOpen,
  slotIndex,
  buildLabel,
  champion,
  equippedItemIds,
  activeBuild,
  level,
  dummy = DEFAULT_MODAL_DUMMY,
  threat = DEFAULT_MODAL_THREAT,
  runes = EMPTY_RUNES,
  items,
  onSelect,
  onClear,
  onClose,
}: ItemPickerModalProps) {
  const [search, setSearch] = useState("");
  const [activeCategory, setActiveCategory] = useState<string>("All");
  const [sortByWpa, setSortByWpa] = useState<boolean>(false);
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);

  // Build the list of other-slot items (exclude the slot being edited)
  const otherItemIds = useMemo(
    () => equippedItemIds.filter((_, idx) => idx !== slotIndex),
    [equippedItemIds, slotIndex]
  );

  const otherEquippedItems = useMemo<Item[]>(() => {
    const itemMap = new Map(items.map((i) => [i.id, i]));
    return otherItemIds
      .map((id) => itemMap.get(id))
      .filter((i): i is Item => Boolean(i));
  }, [items, otherItemIds]);

  const slotBuild = useMemo<BuildConfig>(
    () =>
      activeBuild
        ? { ...activeBuild, itemIds: equippedItemIds }
        : { itemIds: equippedItemIds, keystoneId: "none", keystoneStacks: 0 },
    [activeBuild, equippedItemIds]
  );

  const slotAnalysis = useMemo(() => {
    if (!isOpen) return null;
    return computeSlotWPAAnalysis(
      champion,
      slotBuild,
      slotIndex,
      items,
      runes,
      dummy,
      threat
    );
  }, [isOpen, champion, slotBuild, slotIndex, items, runes, dummy, threat]);

  const candidateWpaMap = useMemo(() => {
    const map = new Map<string, SlotCandidateWPA>();
    for (const c of slotAnalysis?.candidates ?? []) {
      map.set(c.itemId, c);
    }
    return map;
  }, [slotAnalysis]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (item.englishVerified === false) return false;
      if (activeCategory !== "All" && item.category !== activeCategory) {
        return false;
      }
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        (item.category ?? "").toLowerCase().includes(q) ||
        formatItemStatsSummary(item).toLowerCase().includes(q) ||
        (item.englishDescription ?? "").toLowerCase().includes(q) ||
        (item.utilityTags ?? []).some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [items, search, activeCategory]);

  // Annotate items with restriction reason + slotWinProb + marginalWpa, then sort
  const annotated = useMemo(() => {
    if (!isOpen) return [];
    return filteredItems
      .map((item) => {
        const restriction = getItemRestrictionReason(
          item,
          champion,
          otherEquippedItems
        );
        const slotCandidate =
          restriction === null ? candidateWpaMap.get(item.id) ?? null : null;
        return {
          item,
          restriction,
          slotCandidate,
        };
      })
      .sort((a, b) => {
        if (!a.restriction && b.restriction) return -1;
        if (a.restriction && !b.restriction) return 1;
        if (sortByWpa) {
          const probDiff =
            (b.slotCandidate?.slotWinProb ?? -Infinity) -
            (a.slotCandidate?.slotWinProb ?? -Infinity);
          if (Math.abs(probDiff) > 1e-9) return probDiff;
          return (
            (b.slotCandidate?.marginalWpa ?? -Infinity) -
            (a.slotCandidate?.marginalWpa ?? -Infinity)
          );
        }
        return 0;
      });
  }, [isOpen, filteredItems, champion, otherEquippedItems, candidateWpaMap, sortByWpa]);

  const selectedItem = useMemo(
    () => annotated.find(({ item }) => item.id === selectedItemId)?.item ?? annotated.find(({ restriction }) => !restriction)?.item ?? annotated[0]?.item ?? null,
    [annotated, selectedItemId]
  );
  const inspectorDelta = useMemo(() => {
    if (!selectedItem) return null;
    const current = evaluateBuild(champion, level ?? 15, slotBuild, items, runes, dummy, threat);
    const nextBuild = { ...slotBuild, itemIds: equippedItemIds.map((id, index) => index === slotIndex ? selectedItem.id : id) };
    const next = evaluateBuild(champion, level ?? 15, nextBuild, items, runes, dummy, threat);
    return {
      burst: next.comboBurst - current.comboBurst,
      dps: next.autoDps - current.autoDps,
      ehp: next.weightedEHP - current.weightedEHP,
      sustain: (next.healShieldRotation + next.effectiveCombatHealing) - (current.healShieldRotation + current.effectiveCombatHealing),
      wpa: (next.wpa?.wpaPoints ?? 0) - (current.wpa?.wpaPoints ?? 0),
    };
  }, [champion, dummy, equippedItemIds, items, level, runes, selectedItem, slotBuild, slotIndex, threat]);

  if (!isOpen) return null;

  return (
    <div
      onClick={onClose}
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(2, 6, 23, 0.78)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 20,
        zIndex: 50,
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: "min(1180px, 100%)",
          maxHeight: "88vh",
          background: "#0f172a",
          border: "1px solid #475569",
          borderRadius: 12,
          padding: 20,
          display: "flex",
          flexDirection: "column",
          gap: 14,
        }}
      >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 12,
          }}
        >
          <h3 style={{ margin: 0 }}>
            Select Item — {buildLabel} Slot {slotIndex + 1}{" "}
            <span style={{ fontSize: 13, fontWeight: 400, color: "#94a3b8" }}>
              ({champion.name} · {champion.isRanged ? "Ranged" : "Melee"}
              {slotAnalysis ? ` · ${slotAnalysis.stageLabel}` : ""})
            </span>
          </h3>
          <div style={{ display: "flex", gap: 8 }}>
            <button
              type="button"
              onClick={() => {
                onClear();
                onClose();
              }}
              style={{
                cursor: "pointer",
                background: "#7f1d1d",
                borderColor: "#ef4444",
              }}
            >
              Clear Slot
            </button>
            <button type="button" onClick={onClose} style={{ cursor: "pointer" }}>
              Close
            </button>
          </div>
        </div>

        <input
          type="text"
          autoFocus
          placeholder="Search items by name, stat (e.g. Armor Pen, Tenacity), or tag..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          style={{ width: "100%", padding: "8px 10px" }}
        />

        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
          {CATEGORIES.map((cat) => {
            const active = activeCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setActiveCategory(cat)}
                style={{
                  fontSize: 12,
                  cursor: "pointer",
                  background: active ? "#0284c7" : "#1e293b",
                  borderColor: active ? "#38bdf8" : "#475569",
                  fontWeight: active ? 700 : 400,
                }}
              >
                {cat}
              </button>
            );
          })}
          <button
            type="button"
            aria-pressed={sortByWpa}
            onClick={() => setSortByWpa((prev) => !prev)}
            style={{
              fontSize: 12,
              cursor: "pointer",
              marginLeft: "auto",
              background: sortByWpa ? "#14532d" : "#1e293b",
              borderColor: sortByWpa ? "#22c55e" : "#475569",
              color: sortByWpa ? "#4ade80" : "#cbd5e1",
              fontWeight: sortByWpa ? 700 : 500,
            }}
          >
            {sortByWpa ? "Sort by Slot Win Prob / WPA: ON" : "Sort by Slot Win Prob / WPA"}
          </button>
        </div>

        <div className="item-picker-split">
        <div className="item-picker-grid">
          {annotated.map(({ item, restriction, slotCandidate }) => {
            const disabled = restriction !== null;
            const marginalWpa = slotCandidate?.marginalWpa ?? null;
            return (
              <button
                key={item.id}
                type="button"
                title={getItemKitTooltip(item)}
                onMouseEnter={() => setSelectedItemId(item.id)}
                onFocus={() => setSelectedItemId(item.id)}
                disabled={disabled}
                onClick={() => {
                  if (!disabled) {
                    onSelect(item.id);
                    onClose();
                  }
                }}
                style={{
                  textAlign: "left",
                  padding: 12,
                  cursor: disabled ? "not-allowed" : "pointer",
                  opacity: disabled ? 0.45 : 1,
                  background: "#1e293b",
                  borderColor: disabled ? "#6b7280" : "#334155",
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "flex-start",
                  gap: 6,
                  height: "auto",
                  minHeight: 112,
                  overflow: "hidden",
                  position: "relative",
                }}
              >
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 12,
                    width: "100%",
                  }}
                >
                  <GameIcon src={item.icon} alt={item.name} size={44} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "baseline",
                        gap: 8,
                        width: "100%",
                      }}
                    >
                      <span style={{ fontWeight: 700, fontSize: 15 }}>{item.name}</span>
                      <span style={{ fontSize: 13.5, color: "#fbbf24", flexShrink: 0, fontWeight: 600 }}>
                        {item.cost}g
                      </span>
                    </div>
                    <div style={{ display: "flex", justifyContent: "flex-end", alignItems: "center", gap: 6, marginTop: 2 }}>
                      {slotCandidate && (
                        <div style={{ display: "flex", alignItems: "center", gap: 4, flexShrink: 0 }}>
                          {marginalWpa !== null && (
                            <span
                              title={`Marginal Win Probability Added at ${slotAnalysis?.stageLabel ?? `Slot ${slotIndex + 1}`}`}
                              style={{
                                padding: "1px 7px",
                                borderRadius: 999,
                                fontSize: 11.5,
                                fontWeight: 700,
                                background:
                                  marginalWpa > 0
                                    ? "#14532d"
                                    : marginalWpa < 0
                                    ? "#7f1d1d"
                                    : "#0f172a",
                                border: `1px solid ${
                                  marginalWpa > 0
                                    ? "#22c55e"
                                    : marginalWpa < 0
                                    ? "#ef4444"
                                    : "#475569"
                                }`,
                                color:
                                  marginalWpa > 0
                                    ? "#4ade80"
                                    : marginalWpa < 0
                                    ? "#fca5a5"
                                    : "#cbd5e1",
                              }}
                            >
                              {marginalWpa >= 0 ? "+" : ""}
                              {marginalWpa.toFixed(1)} pp
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
                {restriction && (
                  <div
                    style={{
                      fontSize: 11.5,
                      fontWeight: 700,
                      padding: "2px 8px",
                      borderRadius: 999,
                      background: "#78350f",
                      border: "1px solid #f59e0b",
                      color: "#fde68a",
                      alignSelf: "flex-start",
                    }}
                  >
                    🚫 {restriction}
                  </div>
                )}
                <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>{itemStatPills(item).slice(0, 4).map((stat) => <span key={stat} style={{ padding: "2px 6px", borderRadius: 999, background: "#0f172a", border: "1px solid #334155", color: "#bae6fd", fontSize: 10.5 }}>{stat}</span>)}</div>
                {item.utilityTags && item.utilityTags.length > 0 && (
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 5, marginTop: 2 }}>
                    {item.utilityTags.map((tag) => (
                      <span
                        key={tag}
                        style={{
                          padding: "2px 8px",
                          borderRadius: 999,
                          fontSize: 11.5,
                          background: "#0f172a",
                          border: "1px solid #334155",
                          color: "#94a3b8",
                        }}
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                )}
              </button>
            );
          })}
          {annotated.length === 0 && (
            <div style={{ color: "#94a3b8", fontSize: 13, padding: 12 }}>
              No English items matched "{search}".
            </div>
          )}
        </div>
        <aside className="item-picker-inspector">
          {selectedItem ? <>
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}><GameIcon src={selectedItem.icon} alt={selectedItem.name} size={58} /><div><div style={{ fontSize: 18, fontWeight: 800, color: "#f8fafc" }}>{selectedItem.name}</div><div style={{ color: "#fbbf24", fontWeight: 700 }}>{selectedItem.cost}g</div></div></div>
            <div style={{ display: "flex", gap: 5, flexWrap: "wrap", marginTop: 8 }}><span className="item-inspector-pill">{selectedItem.category ?? "Item"}</span>{selectedItem.uniqueGroups?.length ? <span className="item-inspector-pill">Unique: {selectedItem.uniqueGroups.join(", ")}</span> : null}</div>
            <h4>Stats</h4><div className="item-inspector-stats">{itemStatPills(selectedItem).map((stat) => <span key={stat}>{stat}</span>)}</div>
            <h4>Unique Passive(s)</h4><p className="item-inspector-copy">{getItemKitTooltip(selectedItem, champion)}</p>
            <h4>Champion Kit Synergy</h4><p className="item-inspector-callout">{getItemKitTooltip(selectedItem, champion)}</p>
            {inspectorDelta && <><h4>Live Swap Delta</h4><div className="item-inspector-deltas">{[["Burst", inspectorDelta.burst], ["DPS", inspectorDelta.dps], ["EHP", inspectorDelta.ehp], ["Heal/Shield", inspectorDelta.sustain], ["WPA", inspectorDelta.wpa]].map(([label, value]) => <span key={String(label)} className={Number(value) >= 0 ? "delta-positive" : "delta-negative"}>{label} {deltaLabel(Number(value), label === "WPA" ? "pp" : "")}</span>)}</div></>}
          </> : <div style={{ color: "#94a3b8" }}>Hover or focus an item to inspect it.</div>}
        </aside>
        </div>
      </div>
    </div>
  );
}
