import { describe, expect, it } from "bun:test";
import { sampleSize } from "@/utils/array";

describe("array", () => {
  describe("sampleSize", () => {
    it("should return a new copy of array that matches the original array after sort", () => {
      expect.hasAssertions();
      const input = [1, 23, 12, 321, 2, 44, 57, 84, 31, 23];
      const snapshot = [...input];
      const result = sampleSize(input);

      expect(result).not.toBe(input);
      expect(input).toStrictEqual(snapshot);
      expect([...result].sort()).toStrictEqual([...input].sort());
    });

    it("should return n elements drawn from the input without reusing positions", () => {
      expect.hasAssertions();
      const input = [10, 20, 30, 40, 50, 60];
      const result = sampleSize(input, 3);

      expect(result).toHaveLength(3);
      expect(new Set(result).size).toBe(3);
      for (const value of result) {
        expect(input).toContain(value);
      }
    });
  });
});
