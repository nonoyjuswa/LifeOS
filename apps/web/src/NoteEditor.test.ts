import { describe, expect, it } from "vitest";
import { MarkdownManager } from "@tiptap/markdown";
import { noteExtensions } from "./NoteEditor";

describe("task link markdown", () => {
  it("keeps task links through a markdown parse and serialize round trip", () => {
    const manager = new MarkdownManager({ extensions: noteExtensions });
    const markdown = "Open [Task name](#task/item-1) next.";
    expect(manager.serialize(manager.parse(markdown))).toContain("[Task name](#task/item-1)");
  });
});
