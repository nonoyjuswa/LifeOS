import { getTaskMark, type Item } from "@lifeos/core";

export function StatusMark({ item, today }: { item: Item; today: string }) {
  const mark = getTaskMark(item, today);
  const [symbol, label] = mark === "done"
    ? ["✓", "Done"]
    : mark === "today"
      ? ["●", "Planned for today"]
      : ["○", "Not planned"];

  return <span className={`status-mark ${mark}`} role="img" aria-label={label}>{symbol}</span>;
}
