import { describe, it, expect } from "vitest";
import { createConcern, deleteConcern, listConcerns, reopenConcern, resolveConcern } from "./concerns";

const now = "2026-10-29T10:00:00Z";

describe("concerns", () => {
  it("trims new concerns and rejects blank text", () => {
    expect(createConcern("  What should I prioritize?  ", now, "c1")).toMatchObject({
      id: "c1", text: "What should I prioritize?", resolved: false, createdAt: now, updatedAt: now,
    });
    expect(() => createConcern("  ", now)).toThrow(/concern/);
  });

  it("resolves with a trimmed answer and can be reopened", () => {
    const concern = createConcern("Question", now, "c1");
    const answered = resolveConcern(concern, "  Start with the report.  ", "2026-10-30T10:00:00Z");
    expect(answered).toMatchObject({ answer: "Start with the report.", resolved: true, updatedAt: "2026-10-30T10:00:00Z" });
    expect(reopenConcern(answered, now)).toMatchObject({ resolved: false, updatedAt: now });
    expect(resolveConcern(concern, undefined, now)).toMatchObject({ resolved: true, answer: undefined });
  });

  it("soft-deletes and lists live concerns in the requested order", () => {
    const older = createConcern("Older", "2026-10-01T00:00:00Z", "older");
    const newer = createConcern("Newer", "2026-10-02T00:00:00Z", "newer");
    const answeredOld = resolveConcern(older, "A", "2026-10-03T00:00:00Z");
    const answeredNew = resolveConcern(newer, "B", "2026-10-04T00:00:00Z");
    const deleted = deleteConcern(createConcern("Deleted", now, "deleted"), now);
    expect(deleted.deletedAt).toBe(now);
    expect(listConcerns([answeredOld, newer, answeredNew, deleted])).toEqual({
      open: [newer],
      answered: [answeredNew, answeredOld],
    });
  });
});
