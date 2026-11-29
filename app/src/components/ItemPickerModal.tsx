import { useMemo, useState } from "react";
import { formatItemStatsSummary } from "../engine/format";
import type { Item } from "../engine/types";
import { GameIcon } from "./GameIcon";

interface ItemPickerModalProps {
  isOpen: boolean;
  slotIndex: number;
  currentItemId: string;
  items: Item[];
  onSelect: (itemId: string) => void;
  onClose: () => void;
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
  currentItemId,
  items,
  onSelect,
  onClose,
}: ItemPickerModalProps) {
  const [search, setSearch] = useState("");
  const [activeCategory, setActiveCategory] = useState<string>("All");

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
          width: "min(960px, 100%)",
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
          <h3 style={{ margin: 0 }}>Select Item for Slot {slotIndex + 1}</h3>
          <div style={{ display: "flex", gap: 8 }}>
            <button
              type="button"
              onClick={() => {
                onSelect("");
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

        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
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
        </div>

        <div
          style={{
            overflowY: "auto",
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill, minmax(275px, 1fr))",
            gap: 12,
            paddingRight: 4,
          }}
        >
          {filteredItems.map((item) => {
            const isSelected = item.id === currentItemId;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSelect(item.id);
                  onClose();
                }}
                style={{
                  textAlign: "left",
                  padding: 12,
                  cursor: "pointer",
                  background: isSelected ? "#172554" : "#1e293b",
                  borderColor: isSelected ? "#38bdf8" : "#334155",
                  display: "flex",
                  flexDirection: "column",
                  gap: 8,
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
                    <div style={{ fontSize: 12, color: "#94a3b8" }}>
                      {item.category ?? "Item"}
                    </div>
                  </div>
                </div>
                <div style={{ fontSize: 13.5, color: "#93c5fd" }}>
                  {formatItemStatsSummary(item)}
                </div>
                {item.englishDescription && (
                  <div style={{ fontSize: 13.5, color: "#cbd5e1", lineHeight: 1.4 }}>
                    {item.englishDescription}
                  </div>
                )}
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
          {filteredItems.length === 0 && (
            <div style={{ color: "#94a3b8", fontSize: 13, padding: 12 }}>
              No English items matched "{search}".
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
