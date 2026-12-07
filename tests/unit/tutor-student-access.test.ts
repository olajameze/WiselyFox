import { beforeEach, describe, expect, it, vi } from "vitest";
import { grantTutorStudentAccessForBooking } from "@/features/tutors/services/tutor-student-access.service";
import { TutorStudentAccessStatus } from "@prisma/client";

const mocks = vi.hoisted(() => {
  const transactionClient = {
    tutorStudentAccess: {
      findUnique: vi.fn(),
      upsert: vi.fn(async () => ({})),
    },
  };
  return {
    transaction: transactionClient,
    runTransaction: vi.fn(
      async (callback: (transaction: typeof transactionClient) => Promise<unknown>) =>
        callback(transactionClient),
    ),
  };
});

vi.mock("@/shared/lib/prisma", () => ({
  prisma: { $transaction: mocks.runTransaction },
}));

describe("booking progress access", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.transaction.tutorStudentAccess.findUnique.mockResolvedValue(null);
  });

  it("does not reactivate access revoked after the same booking", async () => {
    const revokedAccess = {
      id: "access_1",
      bookingId: "booking_1",
      status: TutorStudentAccessStatus.REVOKED,
    };
    mocks.transaction.tutorStudentAccess.findUnique.mockResolvedValue(revokedAccess);

    const result = await grantTutorStudentAccessForBooking({
      tutorProfileId: "tutor_1",
      childId: "child_1",
      parentId: "parent_1",
      learnerAlias: "Learner A",
      bookingId: "booking_1",
    });

    expect(result).toBe(revokedAccess);
    expect(mocks.transaction.tutorStudentAccess.upsert).not.toHaveBeenCalled();
  });

  it("creates access for an explicitly opted-in paid booking", async () => {
    await grantTutorStudentAccessForBooking({
      tutorProfileId: "tutor_1",
      childId: "child_1",
      parentId: "parent_1",
      learnerAlias: "Learner A",
      bookingId: "booking_1",
    });

    expect(mocks.transaction.tutorStudentAccess.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({
          tutorProfileId: "tutor_1",
          childId: "child_1",
          bookingId: "booking_1",
          status: TutorStudentAccessStatus.ACTIVE,
        }),
      }),
    );
  });
});
