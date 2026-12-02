export const TIME_PRESETS = [
  { label: "Morning", time: "09:00" },
  { label: "Lunch", time: "12:00" },
  { label: "Afternoon", time: "15:00" },
  { label: "Evening", time: "18:00" },
  { label: "Night", time: "21:00" },
] as const;

export function shortDate(iso: string): string {
  const date = new Date(`${iso}T00:00:00`);
  const options: Intl.DateTimeFormatOptions = { month: "short", day: "numeric" };
  if (date.getFullYear() !== new Date().getFullYear()) options.year = "numeric";
  return date.toLocaleDateString([], options);
}

export function compactTime(hhmm: string): string {
  const [hours, minutes] = hhmm.split(":").map(Number);
  const hour = hours! % 12 || 12;
  const period = hours! < 12 ? "am" : "pm";
  return `${hour}${minutes ? `:${String(minutes).padStart(2, "0")}` : ""}${period}`;
}
