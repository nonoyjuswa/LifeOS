import type { Item, TaskDoc } from "./types";

const taskLink = /\[((?:\\.|[^\\\]])*)\]\(#task\/([^\s)]+)\)/g;

function visibleMarkdownLines(markdown: string, visit: (line: string) => void): void {
  let fence: { character: string; length: number } | undefined;

  for (const line of markdown.split(/\r?\n/)) {
    const fenceMarker = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1];
    if (fence) {
      if (new RegExp(`^ {0,3}${fence.character}{${fence.length},}[ \\t]*$`).test(line)) {
        fence = undefined;
      }
      continue;
    }
    if (fenceMarker) {
      fence = { character: fenceMarker[0]!, length: fenceMarker.length };
      continue;
    }
    if (/^(?: {4,}|\t)/.test(line)) continue;

    const masked = line.replace(/(`+).*?\1/g, (code) => " ".repeat(code.length));
    visit(masked);
  }
}

export function extractLinkedIds(markdown: string): string[] {
  const ids = new Set<string>();
  visibleMarkdownLines(markdown, (line) => {
    for (const match of line.matchAll(taskLink)) ids.add(match[2]!);
  });
  return [...ids];
}

export function findBacklinks(itemId: string, docs: TaskDoc[], items: Item[]): Item[] {
  const linkedSources = new Set<string>();
  for (const doc of docs) {
    if (doc.deletedAt || doc.itemId === itemId) continue;
    if (extractLinkedIds(doc.body).includes(itemId)) linkedSources.add(doc.itemId);
  }
  return items.filter((item) =>
    linkedSources.has(item.id) && !item.deletedAt && item.status !== "archived"
  );
}

export function relabelTaskLinks(markdown: string, itemId: string, label: string): string {
  const escapedLabel = label.replace(/\\/g, "\\\\").replace(/([\[\]])/g, "\\$1");
  const lines = markdown.split(/(\r?\n)/);
  let fence: { character: string; length: number } | undefined;

  for (let index = 0; index < lines.length; index += 2) {
    const line = lines[index]!;
    const fenceMarker = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1];
    if (fence) {
      if (new RegExp(`^ {0,3}${fence.character}{${fence.length},}[ \\t]*$`).test(line)) {
        fence = undefined;
      }
      continue;
    }
    if (fenceMarker) {
      fence = { character: fenceMarker[0]!, length: fenceMarker.length };
      continue;
    }
    if (/^(?: {4,}|\t)/.test(line)) continue;

    const masked = line.replace(/(`+).*?\1/g, (code) => " ".repeat(code.length));
    const matches = [...masked.matchAll(taskLink)]
      .filter((match) => match[2] === itemId)
      .reverse();
    for (const match of matches) {
      const start = match.index!;
      const end = start + match[0].length;
      lines[index] = `${lines[index]!.slice(0, start)}[${escapedLabel}](#task/${itemId})${lines[index]!.slice(end)}`;
    }
  }
  return lines.join("");
}
