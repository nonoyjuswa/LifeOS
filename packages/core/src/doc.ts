import type { TaskDoc, Timestamp } from "./types";

export type ChecklistProgress = { done: number; total: number };

export function docIdFor(itemId: string): string {
  return `doc:${itemId}`;
}

export const DOC_TEMPLATES: { id: "blank" | "checklist" | "prd"; label: string; body: string }[] = [
  { id: "blank", label: "Blank", body: "" },
  { id: "checklist", label: "Checklist", body: "## Checklist\n- [ ] \n- [ ] \n- [ ] " },
  {
    id: "prd",
    label: "PRD",
    body: "## Problem\n\n## Outcome\n\n## Scope\n\n## Out of scope\n\n## Steps\n\n## Risks\n\n## Done when\n\n",
  },
];

export function omitEmptySections(markdown: string): string {
  const lines = markdown.split("\n");
  const headings: { line: number; level: number }[] = [];
  let fence: { character: string; length: number } | undefined;

  for (let line = 0; line < lines.length; line++) {
    const text = lines[line]!;
    const fenceMarker = /^ {0,3}(`{3,}|~{3,})/.exec(text)?.[1];
    if (fence) {
      if (new RegExp(`^ {0,3}${fence.character}{${fence.length},}[ \\t]*$`).test(text)) {
        fence = undefined;
      }
      continue;
    }
    if (fenceMarker) {
      fence = { character: fenceMarker[0]!, length: fenceMarker.length };
      continue;
    }

    const heading = /^ {0,3}(#{1,6})(?:[ \t]+.*|[ \t]*)$/.exec(text);
    if (heading) headings.push({ line, level: heading[1]!.length });
  }

  if (headings.length === 0) return markdown;

  const headingByLine = new Set(headings.map((heading) => heading.line));
  const emptyLines = new Set<number>();
  for (let index = 0; index < headings.length; index++) {
    const heading = headings[index]!;
    const next = headings.slice(index + 1).find((candidate) => candidate.level <= heading.level);
    const end = next?.line ?? lines.length;
    const hasContent = lines.slice(heading.line + 1, end).some(
      (line, offset) => !headingByLine.has(heading.line + 1 + offset) && line.trim().length > 0
    );
    if (!hasContent) emptyLines.add(heading.line);
  }

  if (emptyLines.size === 0) return markdown;

  const filtered = lines.filter((_, index) => !emptyLines.has(index));
  const collapsed: string[] = [];
  let blanks: string[] = [];
  const flushBlanks = () => {
    collapsed.push(...(blanks.length >= 3 ? blanks.slice(0, 1) : blanks));
    blanks = [];
  };
  for (const line of filtered) {
    if (line.trim().length === 0) {
      blanks.push(line);
    } else {
      flushBlanks();
      collapsed.push(line);
    }
  }
  flushBlanks();
  return collapsed.join("\n");
}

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

export function checklistProgress(body: string): ChecklistProgress {
  let done = 0;
  let total = 0;
  let fence: { character: string; length: number } | undefined;

  for (const line of body.split(/\r?\n/)) {
    if (fence) {
      if (new RegExp(`^ {0,3}${fence.character}{${fence.length},}[ \\t]*$`).test(line)) {
        fence = undefined;
      }
      continue;
    }

    const fenceMarker = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1];
    if (fenceMarker) {
      fence = { character: fenceMarker[0]!, length: fenceMarker.length };
      continue;
    }

    const task = /^[ \t]*[-*+] \[([ xX])\] (.*)$/.exec(line);
    if (!task || !task[2]!.trim()) continue;
    total++;
    if (task[1]!.toLowerCase() === "x") done++;
  }

  return { done, total };
}

export function getChecklistProgress(docs: TaskDoc[]): Map<string, ChecklistProgress> {
  const progress = new Map<string, ChecklistProgress>();
  for (const doc of docs) {
    if (doc.deletedAt) continue;
    const checklist = checklistProgress(doc.body);
    if (checklist.total > 0) progress.set(doc.itemId, checklist);
  }
  return progress;
}

export function checklistLeft(progress?: ChecklistProgress): number {
  return progress ? progress.total - progress.done : 0;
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
  const cleanedBody = omitEmptySections(body);
  const firstNonEmptyLine = cleanedBody.split("\n").find((line) => line.trim().length > 0);
  const content = firstNonEmptyLine?.startsWith("# ")
    ? cleanedBody
    : `# ${title}\n\n${cleanedBody}`;

  return { filename, content: `${content.replace(/(?:\r?\n)+$/, "")}\n` };
}
