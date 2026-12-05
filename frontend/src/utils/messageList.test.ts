import { describe, it, expect } from "vitest";
import { mergeMessages, applyLiveMessage } from "./messageList";

const m = (id: number, minute: number, content = "") => ({
  id,
  content,
  timestamp: new Date(2026, 10, 1, 10, minute).toISOString(),
});

describe("mergeMessages", () => {
  it("puts an older page on top, sorted oldest first", () => {
    const current = [m(3, 3), m(4, 4)];
    const older = [m(1, 1), m(2, 2)];
    expect(mergeMessages(current, older).map((x) => x.id)).toEqual([1, 2, 3, 4]);
  });

  it("removes duplicates when pages overlap and keeps the loaded copy", () => {
    const current = [m(2, 2, "edited live"), m(3, 3)];
    const older = [m(1, 1), m(2, 2, "stale")];
    const merged = mergeMessages(current, older);
    expect(merged.map((x) => x.id)).toEqual([1, 2, 3]);
    expect(merged[1].content).toBe("edited live");
  });
});

describe("applyLiveMessage", () => {
  it("appends a new message", () => {
    expect(applyLiveMessage([m(1, 1)], m(2, 2)).map((x) => x.id)).toEqual([1, 2]);
  });

  it("replaces a known message in place (edit, delete, reaction)", () => {
    const result = applyLiveMessage([m(1, 1), m(2, 2)], m(1, 1, "edited"));
    expect(result.map((x) => x.id)).toEqual([1, 2]);
    expect(result[0].content).toBe("edited");
  });

  it("ignores updates to messages older than anything loaded", () => {
    const current = [m(5, 5), m(6, 6)];
    expect(applyLiveMessage(current, m(1, 1, "reaction on old msg"))).toBe(current);
  });

  it("appends to an empty list", () => {
    expect(applyLiveMessage([], m(1, 1)).map((x) => x.id)).toEqual([1]);
  });
});
