import { describe, it, expect } from "vitest";
import { buildBackup, parseBackup, planImport, type BackupData } from "./backup";
import type { Item } from "./types";

const stamp = "2026-10-01T00:00:00Z";

function item(id: string, over: Partial<Item> = {}): Item {
  return {
    id, text: id, status: "active", source: "app",
    createdAt: stamp, updatedAt: stamp, ...over,
  };
}

const empty = (): BackupData => ({
  items: [], recurrences: [], completions: [], projects: [], goals: [], journal: [], areas: [], concerns: [], docs: [], sessions: [],
});

describe("parseBackup", () => {
  it("round-trips through JSON", () => {
    const data = { ...empty(), items: [item("a")] };
    const text = JSON.stringify(buildBackup(data, "2026-10-29T10:00:00Z"));
    const parsed = parseBackup(text);
    expect(parsed.data.items.map((i) => i.id)).toEqual(["a"]);
    expect(parsed.exportedAt).toBe("2026-10-29T10:00:00Z");
  });

  it("treats a missing table as empty", () => {
    const text = JSON.stringify({ format: "lifeos-backup", version: 1, data: { items: [item("a")] } });
    const parsed = parseBackup(text);
    expect(parsed.data.goals).toEqual([]);
    expect(parsed.data.concerns).toEqual([]);
    expect(parsed.data.docs).toEqual([]);
    expect(parsed.data.sessions).toEqual([]);
    expect(parsed.data.items).toHaveLength(1);
  });

  it("rejects text that isn't JSON", () => {
    expect(() => parseBackup("not json")).toThrow(/couldn't be read/);
  });

  it("rejects a file that isn't a LifeOS backup", () => {
    expect(() => parseBackup(JSON.stringify({ hello: "world" }))).toThrow(/isn't a LifeOS backup/);
  });

  it("rejects a backup from a newer version", () => {
    const text = JSON.stringify({ format: "lifeos-backup", version: 99, data: {} });
    expect(() => parseBackup(text)).toThrow(/newer version/);
  });

  it("rejects incomplete records instead of importing them", () => {
    const text = JSON.stringify({
      format: "lifeos-backup", version: 1, data: { items: [{ text: "no id" }] },
    });
    expect(() => parseBackup(text)).toThrow(/items entry 1 is incomplete/);
  });
});

describe("planImport", () => {
  it("adds new records, replaces older ones, and skips the rest", () => {
    const existing = {
      ...empty(),
      items: [
        item("same"),
        item("old", { text: "old text" }),
        item("newer-here", { text: "mine", updatedAt: "2026-10-05T00:00:00Z" }),
      ],
    };
    const incoming = {
      ...empty(),
      items: [
        item("same"),
        item("old", { text: "new text", updatedAt: "2026-10-03T00:00:00Z" }),
        item("newer-here", { text: "theirs" }),
        item("brand-new"),
      ],
    };
    const plan = planImport(existing, incoming);
    expect(plan).toMatchObject({ added: 1, updated: 1, skipped: 2 });
    expect(plan.write.items.map((i) => i.id).sort()).toEqual(["brand-new", "old"]);
  });

  it("never removes anything that isn't in the backup", () => {
    const plan = planImport({ ...empty(), items: [item("keep")] }, empty());
    expect(plan.write.items).toEqual([]);
    expect(plan).toMatchObject({ added: 0, updated: 0, skipped: 0 });
  });
});