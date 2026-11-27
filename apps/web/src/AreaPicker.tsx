import { activeAreas, type Area, type Item } from "@lifeos/core";
import { changeArea } from "./actions";

export function AreaPicker({ item, areas }: { item: Item; areas: Area[] }) {
  const active = activeAreas(areas);
  const current = item.areaId ? areas.find((area) => area.id === item.areaId) : undefined;
  const choices =
    current && !active.some((area) => area.id === current.id) ? [...active, current] : active;

  return (
    <select
      aria-label="Area"
      value={item.areaId ?? ""}
      onChange={(e) => void changeArea(item, e.target.value)}
    >
      <option value="">No area</option>
      {choices.map((area) => (
        <option key={area.id} value={area.id}>{area.name}</option>
      ))}
    </select>
  );
}
