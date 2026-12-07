import { useState } from "react";

interface GameIconProps {
  src?: string;
  alt: string;
  size?: number;
  rounded?: "full" | "md";
  accent?: string;
}

export function GameIcon({
  src,
  alt,
  size = 32,
  rounded = "md",
  accent = "#334155",
}: GameIconProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const showImage = Boolean(src) && failedSrc !== src;
  const initials = alt
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("");

  const borderRadius = rounded === "full" ? "9999px" : "6px";

  if (!showImage) {
    return (
      <span
        aria-label={alt}
        style={{
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          width: size,
          height: size,
          minWidth: size,
          borderRadius,
          background: "#1e293b",
          border: `1px solid ${accent}`,
          color: "#cbd5e1",
          fontSize: Math.max(10, Math.floor(size * 0.36)),
          fontWeight: 700,
          userSelect: "none",
        }}
      >
        {initials || "?"}
      </span>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      width={size}
      height={size}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setFailedSrc(src ?? null)}
      style={{
        width: size,
        height: size,
        minWidth: size,
        objectFit: "cover",
        borderRadius,
        border: `1px solid ${accent}`,
        background: "#0f172a",
        display: "block",
      }}
    />
  );
}
