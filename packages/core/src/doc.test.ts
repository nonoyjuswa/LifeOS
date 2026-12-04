import { describe, it, expect } from "vitest";
import {
  DOC_TEMPLATES, checklistLeft, checklistProgress, deleteDoc, docFile, docIdFor, findDoc,
  getChecklistProgress, omitEmptySections, saveDoc, toggleChecklistLine,
} from "./doc";
import type { TaskDoc } from "./types";

const now = "2026-10-29T10:00:00Z";

function doc(id: string, itemId: string, over: Partial<TaskDoc> = {}): TaskDoc {
  return {
    id, itemId, body: "Original", createdAt: now, updatedAt: now, ...over,
  };
}

describe("task docs", () => {
  it("uses a deterministic id for each item", () => {
    expect(docIdFor("item-1")).toBe("doc:item-1");
    expect(docIdFor("item-1")).toBe(docIdFor("item-1"));
  });

  it("creates, updates, avoids unchanged writes, and revives deleted docs", () => {
    const created = saveDoc("item-1", "First", now);
    expect(created).toEqual({
      id: "doc:item-1", itemId: "item-1", body: "First", createdAt: now, updatedAt: now,
    });

    const updatedAt = "2026-10-30T10:00:00Z";
    const updated = saveDoc("item-1", "Second", updatedAt, created);
    expect(updated).toMatchObject({ body: "Second", createdAt: now, updatedAt });
    expect(saveDoc("item-1", "Second", "later", updated)).toBe(updated);

    const deleted = deleteDoc(updated, "2026-10-31T10:00:00Z");
    const revived = saveDoc("item-1", "Second", "2026-11-01T10:00:00Z", deleted);
    expect(revived.deletedAt).toBeUndefined();
    expect(revived.updatedAt).toBe("2026-11-01T10:00:00Z");
  });

  it("does not modify the existing doc when saving", () => {
    const existing = doc("doc:item-1", "item-1");
    const copy = { ...existing };
    saveDoc("item-1", "Changed", "2026-10-30T10:00:00Z", existing);
    expect(existing).toEqual(copy);
  });

  it("finds only a live doc for the requested task", () => {
    const deleted = doc("doc:item-1-old", "item-1", { deletedAt: now });
    const other = doc("doc:item-2", "item-2");
    const live = doc("doc:item-1", "item-1");
    expect(findDoc([deleted, other, live], "item-1")).toBe(live);
    expect(findDoc([deleted, other], "item-1")).toBeUndefined();
  });
});

describe("toggleChecklistLine", () => {
  it("checks and unchecks checklist items", () => {
    expect(toggleChecklistLine("- [ ] First", 0)).toBe("- [x] First");
    expect(toggleChecklistLine("- [X] First", 0)).toBe("- [ ] First");
  });

  it("handles indentation and alternate bullet markers", () => {
    expect(toggleChecklistLine("  - [ ] Indented", 0)).toBe("  - [x] Indented");
    expect(toggleChecklistLine("* [x] Star", 0)).toBe("* [ ] Star");
    expect(toggleChecklistLine("+ [ ] Plus", 0)).toBe("+ [x] Plus");
  });

  it("leaves other lines and invalid indexes unchanged", () => {
    const body = "Heading\nnot a checklist\n- [ ] Keep";
    expect(toggleChecklistLine(body, 0)).toBe(body);
    expect(toggleChecklistLine(body, 1)).toBe(body);
    expect(toggleChecklistLine(body, -1)).toBe(body);
    expect(toggleChecklistLine(body, 3)).toBe(body);
  });

  it("does not change other lines", () => {
    expect(toggleChecklistLine("One\n- [ ] Two\nThree", 1)).toBe("One\n- [x] Two\nThree");
  });
});

describe("checklist progress", () => {
  it("counts checked and unchecked items and ignores empty items", () => {
    expect(checklistProgress("- [ ] First\n- [x] Second\n- [ ]   \n- [X] Third")).toEqual({
      done: 2, total: 3,
    });
  });

  it("counts nested items and alternate bullets", () => {
    expect(checklistProgress("  - [ ] Nested\n* [x] Star\n+ [ ] Plus")).toEqual({
      done: 1, total: 3,
    });
  });

  it("ignores checklist items inside fenced code", () => {
    expect(checklistProgress("- [ ] Real\n```\n- [x] Example\n~~~\n- [ ] Also example\n~~~\n```\n- [x] Real done"))
      .toEqual({ done: 1, total: 2 });
  });

  it("maps live docs with checklists and skips deleted docs and empty checklists", () => {
    const live = doc("doc:live", "live", { body: "- [x] Done\n- [ ] Left" });
    const deleted = doc("doc:deleted", "deleted", { body: "- [ ] Hidden", deletedAt: now });
    const empty = doc("doc:empty", "empty", { body: "- [ ] \nPlain text" });
    expect(getChecklistProgress([live, deleted, empty])).toEqual(new Map([
      ["live", { done: 1, total: 2 }],
    ]));
  });

  it("counts unchecked items remaining, with no remaining count when absent", () => {
    expect(checklistLeft(undefined)).toBe(0);
    expect(checklistLeft({ done: 2, total: 5 })).toBe(3);
  });
});

describe("docFile", () => {
  it("creates a lowercase slug and cuts long filenames to 60 characters", () => {
    expect(docFile("  My Task! ", "").filename).toBe("my-task.md");
    expect(docFile("A".repeat(70), "").filename).toBe(`${"a".repeat(60)}.md`);
  });

  it("uses task when the title has no slug characters", () => {
    expect(docFile("!!!", "").filename).toBe("task.md");
  });

  it("adds a heading only when one is missing and ends with one newline", () => {
    expect(docFile("Task", "Body\n\n")).toEqual({
      filename: "task.md",
      content: "# Task\n\nBody\n",
    });
    expect(docFile("Task", "## Existing\n\nBody")).toEqual({
      filename: "task.md",
      content: "# Task\n\n## Existing\n\nBody\n",
    });
    expect(docFile("Task", "# Existing\n\nBody\n\n").content).toBe("# Existing\n\nBody\n");
  });

  it("exports an unfilled PRD as just its title and keeps filled section headings", () => {
    const prd = DOC_TEMPLATES.find((template) => template.id === "prd")!.body;
    expect(docFile("Plan", prd).content).toBe("# Plan\n");
    const filled = prd.replace("## Problem\n\n", "## Problem\n\nA clear problem.\n\n");
    expect(docFile("Plan", filled).content).toBe("# Plan\n\n## Problem\n\nA clear problem.\n");
  });
});

describe("omitEmptySections", () => {
  it("removes empty headings and collapses excess blank lines", () => {
    const result = omitEmptySections("## Empty\n\n\n\n## Filled\n\nText");
    expect(result).not.toContain("## Empty");
    expect(result).toContain("## Filled");
    expect(result).not.toMatch(/\n{4,}/);
  });

  it("keeps a filled heading and a heading with a filled sub-section", () => {
    expect(omitEmptySections("## Filled\nText")).toContain("## Filled");
    const nested = omitEmptySections("## Parent\n### Child\nText");
    expect(nested).toContain("## Parent");
    expect(nested).toContain("### Child");
  });

  it("does not treat heading-like lines inside fenced code as headings", () => {
    const markdown = "## Example\n\n```\n# not a heading\n```\n";
    expect(omitEmptySections(markdown)).toBe(markdown);
  });

  it("removes a trailing empty heading", () => {
    const result = omitEmptySections("## Filled\nText\n\n## Empty");
    expect(result).toContain("## Filled");
    expect(result).not.toContain("## Empty");
  });

  it("leaves text with no headings unchanged", () => {
    const markdown = "Plain text\n\n\n\nmore plain text";
    expect(omitEmptySections(markdown)).toBe(markdown);
  });
});

describe("DOC_TEMPLATES", () => {
  it("has unique ids and the PRD template has all seven headings", () => {
    expect(new Set(DOC_TEMPLATES.map((template) => template.id)).size).toBe(DOC_TEMPLATES.length);
    const prd = DOC_TEMPLATES.find((template) => template.id === "prd")!;
    for (const heading of ["Problem", "Outcome", "Scope", "Out of scope", "Steps", "Risks", "Done when"]) {
      expect(prd.body).toContain(`## ${heading}\n\n`);
    }
    expect(prd.body.match(/- \[ \] /g)).toBeNull();
  });
});
