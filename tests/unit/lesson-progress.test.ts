import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  getCompletedLessonSlugs,
  getSubjectCompletionCount,
  isLessonCompleted,
} from "@/features/learning/services/lesson-progress.service";

const mocks = vi.hoisted(() => ({
  count: vi.fn(),
  findMany: vi.fn(),
  findUnique: vi.fn(),
}));

vi.mock("@/shared/lib/prisma", () => ({
  getPrismaClient: () => ({
    lessonCompletion: {
      count: mocks.count,
      findMany: mocks.findMany,
      findUnique: mocks.findUnique,
    },
  }),
}));

describe("lesson progress queries", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns persisted completion counts and lesson slugs", async () => {
    mocks.count.mockResolvedValue(2);
    mocks.findMany.mockResolvedValue([
      { lessonSlug: "fractions" },
      { lessonSlug: "decimals" },
    ]);

    await expect(getSubjectCompletionCount("child_1", "maths")).resolves.toBe(2);
    await expect(getCompletedLessonSlugs("child_1", "maths")).resolves.toEqual([
      "fractions",
      "decimals",
    ]);
  });

  it("checks a lesson's unique completion record", async () => {
    mocks.findUnique.mockResolvedValue({ id: "completion_1" });

    await expect(isLessonCompleted("child_1", "maths", "fractions")).resolves.toBe(true);
    expect(mocks.findUnique).toHaveBeenCalledWith({
      where: {
        childId_subjectSlug_lessonSlug: {
          childId: "child_1",
          subjectSlug: "maths",
          lessonSlug: "fractions",
        },
      },
      select: { id: true },
    });
  });

  it("surfaces persistence errors instead of reporting empty progress", async () => {
    mocks.count.mockRejectedValue(new Error("database unavailable"));

    await expect(getSubjectCompletionCount("child_1", "maths")).rejects.toThrow(
      "database unavailable",
    );
  });
});
