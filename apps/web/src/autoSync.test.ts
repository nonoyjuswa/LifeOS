import { describe, expect, it, vi } from "vitest";
import { AutoSyncCoordinator } from "./autoSync";

describe("AutoSyncCoordinator", () => {
  it("does not run again after a sync-only run", async () => {
    const sync = vi.fn(async () => {});
    const coordinator = new AutoSyncCoordinator(sync, 1);
    await coordinator.runNow();
    expect(sync).toHaveBeenCalledTimes(1);
  });

  it("runs once more when a local change arrives during sync", async () => {
    let resolve!: () => void;
    const first = new Promise<void>((done) => { resolve = done; });
    const sync = vi.fn()
      .mockImplementationOnce(() => first)
      .mockImplementationOnce(async () => {});
    const coordinator = new AutoSyncCoordinator(sync, 1);
    const run = coordinator.runNow();
    coordinator.localChanged();
    resolve();
    await run;
    await Promise.resolve();
    await Promise.resolve();
    expect(sync).toHaveBeenCalledTimes(2);
  });
});
