import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  childFindUnique: vi.fn(async () => null as unknown),
  subjectFindMany: vi.fn(async () => [] as unknown),
}));

vi.mock("@/shared/lib/prisma", () => ({
  prisma: {
    childProfile: { findUnique: mocks.childFindUnique },
    subject: { findMany: mocks.subjectFindMany },
  },
}));

import { getAdaptiveRecommendations } from "@/features/learning/services/learning-path.service";

function configureRecommendations(
  child: unknown,
  subjects: unknown[],
) {
  mocks.childFindUnique.mockResolvedValue(child);
  mocks.subjectFindMany.mockResolvedValue(subjects);
}

describe("getAdaptiveRecommendations", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("uses each subject's mastery to set target difficulty", async () => {
    configureRecommendations(
      {
        ageBand: "11-13",
        learningProfile: { levelScore: 100 },
        assessments: [{ levelResult: "Developing" }],
        masteryRecords: [
          { skillSlug: "maths:foundation", masteryScore: 0 },
          { skillSlug: "science:foundation", masteryScore: 90 },
        ],
        lessonCompletions: [],
      },
      [
        {
          slug: "maths",
          title: "Maths",
          lessons: [
            { slug: "maths-1", title: "Maths 1", difficulty: 1, ageBand: "11-13" },
            { slug: "maths-2", title: "Maths 2", difficulty: 2, ageBand: "11-13" },
            { slug: "maths-3", title: "Maths 3", difficulty: 3, ageBand: "11-13" },
          ],
        },
        {
          slug: "science",
          title: "Science",
          lessons: [
            { slug: "science-2", title: "Science 2", difficulty: 2, ageBand: "11-13" },
            { slug: "science-3", title: "Science 3", difficulty: 3, ageBand: "11-13" },
            { slug: "science-4", title: "Science 4", difficulty: 4, ageBand: "11-13" },
          ],
        },
      ],
    );

    const recommendations = await getAdaptiveRecommendations("child-1");

    expect(recommendations.map(({ subjectSlug, lessonSlug }) => [subjectSlug, lessonSlug])).toEqual([
      ["maths", "maths-1"],
      ["science", "science-3"],
    ]);
  });

  it("does not recommend a lesson the learner has already completed", async () => {
    configureRecommendations(
      {
        ageBand: "11-13",
        learningProfile: { levelScore: 0 },
        assessments: [{ levelResult: "Foundation" }],
        masteryRecords: [{ skillSlug: "maths:foundation", masteryScore: 0 }],
        lessonCompletions: [{ subjectSlug: "maths", lessonSlug: "maths-1" }],
      },
      [
        {
          slug: "maths",
          title: "Maths",
          lessons: [
            { slug: "maths-1", title: "Maths 1", difficulty: 1, ageBand: "11-13" },
            { slug: "maths-2", title: "Maths 2", difficulty: 2, ageBand: "11-13" },
          ],
        },
      ],
    );

    const recommendations = await getAdaptiveRecommendations("child-1");

    expect(recommendations.map(({ lessonSlug }) => lessonSlug)).toEqual(["maths-2"]);
  });

  it("omits a subject when all age-appropriate lessons are completed", async () => {
    configureRecommendations(
      {
        ageBand: "11-13",
        learningProfile: { levelScore: 0 },
        assessments: [],
        masteryRecords: [],
        lessonCompletions: [
          { subjectSlug: "maths", lessonSlug: "maths-1" },
          { subjectSlug: "maths", lessonSlug: "maths-2" },
        ],
      },
      [
        {
          slug: "maths",
          title: "Maths",
          lessons: [
            { slug: "maths-1", title: "Maths 1", difficulty: 1, ageBand: "11-13" },
            { slug: "maths-2", title: "Maths 2", difficulty: 2, ageBand: "11-13" },
          ],
        },
      ],
    );

    await expect(getAdaptiveRecommendations("child-1")).resolves.toEqual([]);
  });
});
