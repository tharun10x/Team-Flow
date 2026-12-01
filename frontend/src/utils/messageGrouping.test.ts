import { describe, it, expect } from "vitest";
import { shouldStartNewGroup } from "./messageGrouping";

const FIVE_MIN = 5 * 60 * 1000;

// builds a message sent at 10:<minute>
const msg = (senderId: number, minute: number) => ({
  id: minute,
  senderId,
  timestamp: new Date(2026, 10, 1, 10, minute).toISOString(),
});

describe("shouldStartNewGroup", () => {
  it("shows the name on the first message", () => {
    expect(shouldStartNewGroup(undefined, msg(1, 0), FIVE_MIN)).toBe(true);
  });

  it("hides the name for the same sender 1 minute later", () => {
    expect(shouldStartNewGroup(msg(1, 0), msg(1, 1), FIVE_MIN)).toBe(false);
  });

  it("shows the name for the same sender 16 minutes later", () => {
    expect(shouldStartNewGroup(msg(1, 4), msg(1, 20), FIVE_MIN)).toBe(true);
  });
});