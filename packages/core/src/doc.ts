import type { TaskDoc, Timestamp } from "./types";

export function docIdFor(itemId: string): string {
  return `doc:${itemId}`;
}

export const DOC_TEMPLATES: { id: "blank" | "checklist" | "prd"; label: string; body: string }[] = [
  { id: "blank", label: "Blank", body: "" },
  { id: "checklist", label: "Checklist", body: "## Checklist\n- [ ] \n- [ ] \n- [ ] " },
  {
    id: "prd",
    label: "PRD",
    body: "## Problem\n\n## Outcome\n\n## Scope\n\n## Out of scope\n\n## Steps\n\n- [ ] \n\n## Risks\n\n## Done when\n\n- [ ] ",
  },
];

export function saveDoc(itemId: string, body: string, now: Timestamp, existing?: TaskDoc): TaskDoc {
  if (!existing) {
    return { id: docIdFor(itemId), itemId, body, createdAt: now, updatedAt: now };
  }
  if (!existing.deletedAt && existing.body === body) return existing;
  return { ...existing, body, deletedAt: undefined, updatedAt: now };
}

export function deleteDoc(doc: TaskDoc, now: Timestamp): TaskDoc {
  return { ...doc, deletedAt: now, updatedAt: now };
}

export function findDoc(docs: TaskDoc[], itemId: string): TaskDoc | undefined {
  return docs.find((doc) => doc.itemId === itemId && !doc.deletedAt);
}

export function toggleChecklistLine(body: string, lineIndex: number): string {
  const lines = body.split("\n");
  const line = lines[lineIndex];
  if (line === undefined) return body;

  const match = /^([ \t]*[-*+] \[)( |[xX])(\])/.exec(line);
  if (!match) return body;
  lines[lineIndex] = `${match[1]}${match[2] === " " ? "x" : " "}${match[3]}${line.slice(match[0].length)}`;
  return lines.join("\n");
}

export function docFile(title: string, body: string): { filename: string; content: string } {
  const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);
  const filename = `${slug || "task"}.md`;
  const firstNonEmptyLine = body.split("\n").find((line) => line.trim().length > 0);
  const content = firstNonEmptyLine?.startsWith("# ")
    ? body
    : `# ${title}\n\n${body}`;

  return { filename, content: `${content.replace(/(?:\r?\n)+$/, "")}\n` };
}
