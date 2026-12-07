export function EvidenceBadge({
  label,
  date,
}: {
  label: "Measured" | "Modeled" | "Heuristic" | "Verified Kit" | "Estimated Kit";
  date?: string;
}) {
  const displayDate = date?.replace(/^(\d{4})(\d{2})(\d{2})$/, "$1-$2-$3");
  return (
    <small style={{
      display: "inline-block",
      padding: "2px 7px",
      border: "1px solid #475569",
      borderRadius: 999,
      color: "#e2e8f0",
      background: "#0f172a",
      fontWeight: 600,
    }}>
      {label}{displayDate ? ` · ${displayDate}` : ""}
    </small>
  );
}
