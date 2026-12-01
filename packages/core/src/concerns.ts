import type { Concern, Timestamp } from "./types";

export function createConcern(
  text: string,
  now: Timestamp,
  id: string = crypto.randomUUID()
): Concern {
  const clean = text.trim();
  if (!clean) throw new Error("Write a concern first");
  return { id, text: clean, resolved: false, createdAt: now, updatedAt: now };
}

export function resolveConcern(
  concern: Concern,
  answer: string | undefined,
  now: Timestamp
): Concern {
  const clean = answer?.trim();
  return { ...concern, answer: clean || undefined, resolved: true, updatedAt: now };
}

export function reopenConcern(concern: Concern, now: Timestamp): Concern {
  return { ...concern, resolved: false, updatedAt: now };
}

export function deleteConcern(concern: Concern, now: Timestamp): Concern {
  return { ...concern, deletedAt: now, updatedAt: now };
}

export function listConcerns(concerns: Concern[]): { open: Concern[]; answered: Concern[] } {
  return {
    open: concerns
      .filter((concern) => !concern.deletedAt && !concern.resolved)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    answered: concerns
      .filter((concern) => !concern.deletedAt && concern.resolved)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
  };
}
