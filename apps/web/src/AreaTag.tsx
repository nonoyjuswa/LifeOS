import type { Area } from "@lifeos/core";

export function AreaTag({ area }: { area: Area }) {
  return (
    <span className="area-tag" style={{ borderColor: area.color, color: area.color }}>
      {area.name}
    </span>
  );
}