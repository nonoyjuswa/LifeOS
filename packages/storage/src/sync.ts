import type { Store } from "./store";

/** Hands everything `from` has published to `to`. Returns how many records changed on `to`. */
export async function exchange(from: Store, to: Store): Promise<number> {
  return to.applyRemote(await from.localEvents());
}

/** One full round: each device receives the other's events. */
export async function syncBoth(a: Store, b: Store): Promise<number> {
  return (await exchange(a, b)) + (await exchange(b, a));
}