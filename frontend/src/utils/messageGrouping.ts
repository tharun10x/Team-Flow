export const DEFAULT_GROUP_INTERVAL_MS = 5 * 60 * 1000;

export interface GroupableMessage {
  id: number;
  senderId: number;
  timestamp?: string;
  type?: "TEXT" | "IMAGE" | "FILE" | "SYSTEM";
}

/** True when `curr` should render with a header (name + avatar). */
export function shouldStartNewGroup(
  prev: GroupableMessage | undefined,
  curr: GroupableMessage,
  intervalMs: number,
): boolean {
  // TODO (you): implement rules 1–6 above.
  // Hint: parse timestamps once with Date.parse() and use Number.isNaN to detect bad ones.
  // Hint: for "same day", compare toDateString() of both dates (local time).
  if(!prev) return true;
  if(prev.senderId != curr.senderId) return true;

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
