/**
 * Helpers that keep the chat's flat `messages` list sorted and free of duplicates.
 * Grouping is computed from this list, so as long as the list is right, groups are right.
 */

export interface ListableMessage {
  id: number;
  timestamp?: string;
}

/** Oldest first. Ties (or unreadable timestamps) fall back to id, which grows with insert order. */
export function compareMessages(a: ListableMessage, b: ListableMessage): number {
  const ta = a.timestamp ? Date.parse(a.timestamp) : NaN;
  const tb = b.timestamp ? Date.parse(b.timestamp) : NaN;
  if (!Number.isNaN(ta) && !Number.isNaN(tb) && ta !== tb) return ta - tb;
  return a.id - b.id;
}

/**
 * Merge a fetched history page into the loaded list.
 * Pages are offset-based, so new messages shift the boundaries and pages can overlap:
 * duplicates are removed by id. The copy already in `current` wins, because live
 * STOMP updates (edits, reactions) may have made it newer than the fetched one.
 */
export function mergeMessages<T extends ListableMessage>(current: T[], fetched: T[]): T[] {
  const byId = new Map<number, T>();
  for (const m of fetched) byId.set(m.id, m);
  for (const m of current) byId.set(m.id, m);
  return [...byId.values()].sort(compareMessages);
}

/**
 * Apply one STOMP event. The same topic carries new messages, edits, deletes and reactions.
 * - Known id: replace it in place (edit / delete / reaction).
 * - Unknown id older than everything loaded: an edit or reaction on a message we haven't
 *   paged in yet. Ignore it; "Load older" will fetch the up-to-date copy.
 * - Otherwise: a new message, append it.
 */
export function applyLiveMessage<T extends ListableMessage>(current: T[], incoming: T): T[] {
  const index = current.findIndex((m) => m.id === incoming.id);
  if (index !== -1) {
    const next = current.slice();
    next[index] = incoming;
    return next;
  }
  if (current.length > 0 && compareMessages(incoming, current[0]) < 0) return current;
  return [...current, incoming];
}
