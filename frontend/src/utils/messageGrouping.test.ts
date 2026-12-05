import { describe, it, expect } from "vitest";
import { shouldStartNewGroup, computeGroupStarts, type GroupableMessage } from "./messageGrouping";

const FIVE_MIN = 5 * 60 * 1000;

// builds a message sent on 1 Nov 2026 at 10:<minute> (local time)
const msg = (senderId: number, minute: number, extra: Partial<GroupableMessage> = {}): GroupableMessage => ({
  id: minute,
  senderId,
  timestamp: new Date(2026, 10, 1, 10, minute).toISOString(),
  ...extra,
});

describe("shouldStartNewGroup", () => {
  it("rule 1: shows the name on the first message", () => {
    expect(shouldStartNewGroup(undefined, msg(1, 0), FIVE_MIN)).toBe(true);
  });

  it("groups the same sender 1 minute later", () => {
    expect(shouldStartNewGroup(msg(1, 0), msg(1, 1), FIVE_MIN)).toBe(false);
  });

  it("rule 2: shows the name when the sender changes", () => {
    expect(shouldStartNewGroup(msg(1, 0), msg(2, 1), FIVE_MIN)).toBe(true);
  });

  it("rule 3: shows the name when a timestamp is missing", () => {
    expect(shouldStartNewGroup(msg(1, 0), msg(1, 1, { timestamp: undefined }), FIVE_MIN)).toBe(true);
    expect(shouldStartNewGroup(msg(1, 0, { timestamp: undefined }), msg(1, 1), FIVE_MIN)).toBe(true);
  });

  it("rule 3: shows the name when a timestamp can't be parsed", () => {
    expect(shouldStartNewGroup(msg(1, 0), msg(1, 1, { timestamp: "not a date" }), FIVE_MIN)).toBe(true);
  });

  it("rule 4: shows the name for the same sender 16 minutes later", () => {
    expect(shouldStartNewGroup(msg(1, 4), msg(1, 20), FIVE_MIN)).toBe(true);
  });

  it("rule 4: a gap of exactly the interval still groups", () => {
    expect(shouldStartNewGroup(msg(1, 0), msg(1, 5), FIVE_MIN)).toBe(false);
  });

  it("rule 4: shows the name when messages are out of order", () => {
    expect(shouldStartNewGroup(msg(1, 3), msg(1, 1), FIVE_MIN)).toBe(true);
  });

  it("rule 4: uses the interval it is given", () => {
    const ONE_MIN = 60 * 1000;
    expect(shouldStartNewGroup(msg(1, 0), msg(1, 2), ONE_MIN)).toBe(true);
  });

  it("rule 5: shows the name when the day changes, even 3 minutes apart", () => {
    const lateNight = { id: 1, senderId: 1, timestamp: new Date(2026, 10, 1, 23, 58).toISOString() };
    const afterMidnight = { id: 2, senderId: 1, timestamp: new Date(2026, 10, 2, 0, 1).toISOString() };
    expect(shouldStartNewGroup(lateNight, afterMidnight, FIVE_MIN)).toBe(true);
  });

  it("rule 6: system messages always start a group", () => {
    expect(shouldStartNewGroup(msg(1, 0, { type: "SYSTEM" }), msg(1, 1), FIVE_MIN)).toBe(true);
    expect(shouldStartNewGroup(msg(1, 0), msg(1, 1, { type: "SYSTEM" }), FIVE_MIN)).toBe(true);
  });
});

describe("computeGroupStarts", () => {
  it("returns nothing for an empty list", () => {
    expect(computeGroupStarts([]).size).toBe(0);
  });

  it("A, A, B, A → starts at the 1st, 3rd and 4th", () => {
    const list = [msg(1, 0), msg(1, 1), msg(2, 2), msg(1, 3)];
    expect([...computeGroupStarts(list)]).toEqual([0, 2, 3]);
  });

  it("uses the default 5-minute interval", () => {
    const list = [msg(1, 0), msg(1, 4), msg(1, 20)];
    expect([...computeGroupStarts(list)]).toEqual([0, 20]);
  });

  it("accepts a custom interval", () => {
    const list = [msg(1, 0), msg(1, 4), msg(1, 20)];
    expect([...computeGroupStarts(list, 30 * 60 * 1000)]).toEqual([0]);
  });
});
