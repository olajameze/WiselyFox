import { beforeEach, describe, expect, it, vi } from "vitest";
import { acceptUpdatedTutorTerms } from "@/features/tutors/actions/tutor-profile.actions";
import { TUTOR_CONSENT_VERSION } from "@/features/tutors/lib/tutor-consent";
import { TutorConsentType } from "@prisma/client";

const mocks = vi.hoisted(() => {
  const transactionClient = {
    tutorProfile: { update: vi.fn(async () => ({})) },
    tutorConsentRecord: { createMany: vi.fn(async () => ({ count: 2 })) },
  };
  return {
    transaction: transactionClient,
    requireTutorProfile: vi.fn(async () => ({
      user: { id: "user_1" },
      tutor: { id: "tutor_1", feeTermsVersion: "1.0" },
    })),
    logAudit: vi.fn(async () => {}),
    revalidatePath: vi.fn(),
    runTransaction: vi.fn(
      async (callback: (transaction: typeof transactionClient) => Promise<unknown>) =>
        callback(transactionClient),
    ),
  };
});

vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("@/shared/lib/permissions", () => ({
  requireTutorProfile: mocks.requireTutorProfile,
}));
vi.mock("@/shared/lib/prisma", () => ({
  prisma: { $transaction: mocks.runTransaction },
}));
vi.mock("@/server/services/audit.service", () => ({ logAudit: mocks.logAudit }));

describe("acceptUpdatedTutorTerms", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireTutorProfile.mockResolvedValue({
      user: { id: "user_1" },
      tutor: { id: "tutor_1", feeTermsVersion: "1.0" },
    });
  });

  it("records both current tutor consents transactionally", async () => {
    const result = await acceptUpdatedTutorTerms({
      feeAccepted: true,
      termsAccepted: true,
    });

    expect(result.success).toBe(true);
    expect(mocks.runTransaction).toHaveBeenCalledOnce();
    expect(mocks.transaction.tutorProfile.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          feeTermsAcceptedAt: expect.any(Date),
          feeTermsVersion: TUTOR_CONSENT_VERSION,
        }),
      }),
    );
    expect(mocks.transaction.tutorConsentRecord.createMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.arrayContaining([
          expect.objectContaining({
            type: TutorConsentType.TUTOR_FEE_DISCLOSURE,
            version: TUTOR_CONSENT_VERSION,
            granted: true,
          }),
          expect.objectContaining({
            type: TutorConsentType.TUTOR_TERMS,
            version: TUTOR_CONSENT_VERSION,
            granted: true,
          }),
        ]),
      }),
    );
  });

  it("rejects incomplete consent without writing records", async () => {
    const result = await acceptUpdatedTutorTerms({
      feeAccepted: true,
      termsAccepted: false,
    });

    expect(result.success).toBe(false);
    expect(mocks.runTransaction).not.toHaveBeenCalled();
  });
});
