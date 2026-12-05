export const DEFAULT_GROUP_INTERVAL_MS = 5 * 60 * 1000;

export interface GroupableMessage {
  id: number;
  senderId: number;
  timestamp?: string;
  type?: "TEXT" | "IMAGE" | "FILE" | "SYSTEM";
}

/**
 * True when `curr` should render with a header (name + avatar).
 * When in doubt it returns true: an extra header is harmless, a missing one
 * can make a message look like someone else wrote it.
 */
export function shouldStartNewGroup(
  prev: GroupableMessage | undefined,
  curr: GroupableMessage,
  intervalMs: number,
): boolean {
  // Rule 1: the first message always starts a group.
  if (!prev) return true;

  // Rule 2: a different author. Compare ids, never names (names aren't unique).
  if (prev.senderId !== curr.senderId) return true;

  // Rule 6: system messages ("X joined the channel") always stand alone.
  if (prev.type === "SYSTEM" || curr.type === "SYSTEM") return true;

  // Rule 3: a missing or unreadable timestamp means we can't tell, so show the header.
  if (!prev.timestamp || !curr.timestamp) return true;
  const prevTime = Date.parse(prev.timestamp);
  const currTime = Date.parse(curr.timestamp);
  if (Number.isNaN(prevTime) || Number.isNaN(currTime)) return true;

  // Rule 4: too long since the previous message, or out of order (negative gap).
  // `>` means a gap of exactly intervalMs still groups.
  const gap = currTime - prevTime;
  if (gap < 0 || gap > intervalMs) return true;

  // Rule 5: a new local calendar day (e.g. 23:58 then 00:01).
  if (new Date(prevTime).toDateString() !== new Date(currTime).toDateString()) return true;

  return false;
}

/** Ids of messages that start a group. `messages` must be sorted oldest → newest. */
export function computeGroupStarts<T extends GroupableMessage>(
  messages: T[],
  intervalMs: number = DEFAULT_GROUP_INTERVAL_MS,
): Set<number> {
  const starts = new Set<number>();
  messages.forEach((msg, i) => {
    if (shouldStartNewGroup(messages[i - 1], msg, intervalMs)) starts.add(msg.id);
  });
  return starts;
}
