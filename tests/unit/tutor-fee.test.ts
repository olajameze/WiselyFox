import { describe, it, expect } from "vitest";
import { calculatePlatformFee, calculateTutorPayout } from "@/features/tutors/lib/tutor-fee";

describe("tutor fee", () => {
  it("calculates the approved 2% platform fee", () => {
    expect(calculatePlatformFee(4000)).toBe(80);
    expect(calculatePlatformFee(1000)).toBe(20);
  });

  it("calculates tutor payout after fee", () => {
    expect(calculateTutorPayout(4000)).toBe(3920);
  });

  it("handles deposit amounts", () => {
    const deposit = 1000;
    expect(calculatePlatformFee(deposit)).toBe(20);
    expect(calculateTutorPayout(deposit)).toBe(980);
  });

  it("returns zero for non-positive amounts", () => {
    expect(calculatePlatformFee(0)).toBe(0);
  });
});
