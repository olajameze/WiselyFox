import { beforeEach, describe, expect, it, vi } from "vitest";
import { saveTutorOnboardingAction } from "@/features/tutors/actions/tutor-onboarding.actions";
import { prisma } from "@/shared/lib/prisma";
import { TutorVerificationStatus } from "@prisma/client";

const { tutorState, requireTutorProfileMock } = vi.hoisted(() => {
  const tutorState = {
    id: "tutor_test_123",
    isVerified: false,
    cvBlobPath: "tutor-documents/tutor_test_123/cv/12345678-1234-1234-1234-123456789012.pdf" as string | null,
    photoIdBlobPath:
      "tutor-documents/tutor_test_123/photoId/12345678-1234-1234-1234-123456789012.png" as string | null,
    proofOfAddressBlobPath:
      "tutor-documents/tutor_test_123/proofOfAddress/12345678-1234-1234-1234-123456789012.pdf" as string | null,
  };
  const requireTutorProfileMock = vi.fn(async () => ({
    user: { id: "user_test_123", email: "tutor@test.com", role: "PARENT" },
    tutor: tutorState,
  }));
  return { tutorState, requireTutorProfileMock };
});

vi.mock("@/shared/lib/permissions", () => ({
  requireTutorProfile: requireTutorProfileMock,
  requireParentOwner: vi.fn(),
}));

vi.mock("@/shared/lib/prisma", () => ({
  prisma: {
    tutorProfile: {
      update: vi.fn(async () => ({})),
    },
  },
}));

vi.mock("@/server/services/audit.service", () => ({
  logAudit: vi.fn(async () => {}),
}));

describe("saveTutorOnboardingAction", () => {
  beforeEach(() => {
    tutorState.cvBlobPath =
      "tutor-documents/tutor_test_123/cv/12345678-1234-1234-1234-123456789012.pdf";
    tutorState.photoIdBlobPath =
      "tutor-documents/tutor_test_123/photoId/12345678-1234-1234-1234-123456789012.png";
    tutorState.proofOfAddressBlobPath =
      "tutor-documents/tutor_test_123/proofOfAddress/12345678-1234-1234-1234-123456789012.pdf";
    tutorState.isVerified = false;
    vi.clearAllMocks();
  });

  it("rejects submission when any selected verification document is missing", async () => {
    tutorState.cvBlobPath = null;

    const result = await saveTutorOnboardingAction();

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error).toContain("CV");
    }
    expect(prisma.tutorProfile.update).not.toHaveBeenCalled();
  });

  it("submits a complete, private document set for profile review", async () => {
    const result = await saveTutorOnboardingAction();

    expect(result.success).toBe(true);
    expect(prisma.tutorProfile.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          isVerified: false,
          published: false,
          verificationDecisionAt: null,
          verificationStatus: TutorVerificationStatus.PENDING_PROFILE_REVIEW,
        }),
      }),
    );
  });

  it("does not allow a verified tutor to resubmit documents", async () => {
    tutorState.isVerified = true;

    const result = await saveTutorOnboardingAction();

    expect(result.success).toBe(false);
    expect(prisma.tutorProfile.update).not.toHaveBeenCalled();
  });
});
