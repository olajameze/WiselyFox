import { beforeEach, describe, expect, it, vi } from "vitest";
import { completeLesson } from "@/features/learning/actions/learning.actions";

const mocks = vi.hoisted(() => ({
  revalidatePath: vi.fn(),
  requireChild: vi.fn(async () => ({ id: "child_user_1" })),
  childFindFirst: vi.fn(async () => ({
    id: "child_1",
    learningProfile: { id: "profile_1" },
  })),
  lessonFindFirst: vi.fn(async () => ({ id: "lesson_1", difficulty: 2 })),
  masteryFindUnique: vi.fn(async () => null),
  studySessionCreate: vi.fn(async () => ({})),
  masteryUpsert: vi.fn(async () => ({})),
  lessonCompletionUpsert: vi.fn(async () => ({})),
  transaction: vi.fn(async (queries: Promise<unknown>[]) => Promise.all(queries)),
  learningProfileFindUnique: vi.fn(async () => ({
    id: "profile_1",
    xp: 0,
    streakDays: 0,
    lastStudyDate: null,
  })),
  learningProfileUpdate: vi.fn(async () => ({})),
  dailyObjectiveUpdateMany: vi.fn(async () => ({ count: 0 })),
  computeStudyRewards: vi.fn((input: { baseXp: number }) => ({
    xp: input.baseXp,
    coins: Math.floor(input.baseXp / 10),
    streakDays: 1,
  })),
  maybeOfferReward: vi.fn(async () => {}),
  maybeOfferStreakReward: vi.fn(async () => {}),
  maybeOfferQuizReward: vi.fn(async () => {}),
  incrementQuest: vi.fn(async () => {}),
  maybeRecordSubjectCompletion: vi.fn(async () => {}),
  notifyParentQuizCompleted: vi.fn(async () => {}),
  recordQuizAttempt: vi.fn(async () => ({})),
  logAudit: vi.fn(async () => {}),
}));

vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("@/shared/lib/permissions", () => ({ requireChild: mocks.requireChild }));
vi.mock("@/shared/lib/prisma", () => ({
  prisma: {
    childProfile: { findFirst: mocks.childFindFirst },
    lesson: { findFirst: mocks.lessonFindFirst },
    masteryRecord: {
      findUnique: mocks.masteryFindUnique,
      upsert: mocks.masteryUpsert,
    },
    studySession: { create: mocks.studySessionCreate },
    lessonCompletion: { upsert: mocks.lessonCompletionUpsert },
    learningProfile: {
      findUnique: mocks.learningProfileFindUnique,
      update: mocks.learningProfileUpdate,
    },
    dailyObjective: { updateMany: mocks.dailyObjectiveUpdateMany },
    $transaction: mocks.transaction,
  },
}));
vi.mock("@/features/gamification/services/reward-offers.service", () => ({
  maybeOfferReward: mocks.maybeOfferReward,
  maybeOfferQuizReward: mocks.maybeOfferQuizReward,
  maybeOfferStreakReward: mocks.maybeOfferStreakReward,
}));
vi.mock("@/features/gamification/services/rewards.service", () => ({
  computeStudyRewards: mocks.computeStudyRewards,
}));
vi.mock("@/features/gamification/services/quest-progress.service", () => ({
  incrementQuest: mocks.incrementQuest,
}));
vi.mock("@/features/learning/services/quiz-results.service", () => ({
  maybeRecordSubjectCompletion: mocks.maybeRecordSubjectCompletion,
  notifyParentQuizCompleted: mocks.notifyParentQuizCompleted,
  recordQuizAttempt: mocks.recordQuizAttempt,
}));
vi.mock("@/server/services/audit.service", () => ({ logAudit: mocks.logAudit }));

describe("completeLesson", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("records the study session, mastery and lesson completion in one transaction", async () => {
    const result = await completeLesson({
      subjectSlug: "maths",
      lessonSlug: "fractions",
      durationMinutes: 12,
    });

    expect(result).toEqual({ success: true, data: { xp: 20 } });
    expect(mocks.transaction).toHaveBeenCalledOnce();
    expect(mocks.studySessionCreate).toHaveBeenCalledWith({
      data: {
        childId: "child_1",
        durationMinutes: 12,
        focusMode: false,
        completed: true,
      },
    });
    expect(mocks.masteryUpsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { childId_skillSlug: { childId: "child_1", skillSlug: "maths:foundation" } },
        create: expect.objectContaining({
          childId: "child_1",
          skillSlug: "maths:foundation",
          masteryScore: 60,
          attempts: 1,
        }),
      }),
    );
    expect(mocks.lessonCompletionUpsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          childId_subjectSlug_lessonSlug: {
            childId: "child_1",
            subjectSlug: "maths",
            lessonSlug: "fractions",
          },
        },
        create: { childId: "child_1", subjectSlug: "maths", lessonSlug: "fractions" },
      }),
    );
  });

  it("rejects a non-positive lesson duration before writing progress", async () => {
    const result = await completeLesson({
      subjectSlug: "maths",
      lessonSlug: "fractions",
      durationMinutes: 0,
    });

    expect(result.success).toBe(false);
    expect(mocks.childFindFirst).not.toHaveBeenCalled();
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it("does not grant rewards if mastery and completion persistence fails", async () => {
    mocks.transaction.mockRejectedValueOnce(new Error("database unavailable"));

    await expect(
      completeLesson({
        subjectSlug: "maths",
        lessonSlug: "fractions",
        durationMinutes: 12,
      }),
    ).rejects.toThrow("database unavailable");

    expect(mocks.learningProfileFindUnique).not.toHaveBeenCalled();
    expect(mocks.maybeOfferReward).not.toHaveBeenCalled();
    expect(mocks.incrementQuest).not.toHaveBeenCalled();
  });
});
