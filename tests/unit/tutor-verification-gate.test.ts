import { describe, it, expect } from "vitest";
import { canApproveTutorProfile } from "@/features/tutors/services/tutor-profile.service";
import { TutorVerificationStatus } from "@prisma/client";
import { TUTOR_CONSENT_VERSION } from "@/features/tutors/lib/tutor-consent";

const eligibleTutor = {
  profilePhotoUrl: "https://example.com/photo.jpg",
  ageVerifiedAt: new Date(),
  feeTermsAcceptedAt: new Date(),
  feeTermsVersion: TUTOR_CONSENT_VERSION,
  verificationStatus: TutorVerificationStatus.PENDING_PROFILE_REVIEW,
  cvBlobPath: "tutor-documents/tutor_123/cv/12345678-1234-1234-1234-123456789012.pdf",
  photoIdBlobPath: "tutor-documents/tutor_123/photoId/12345678-1234-1234-1234-123456789012.png",
  proofOfAddressBlobPath:
    "tutor-documents/tutor_123/proofOfAddress/12345678-1234-1234-1234-123456789012.pdf",
};

describe("tutor publish gate", () => {
  it("blocks publish without a profile photo", () => {
    expect(canApproveTutorProfile({ ...eligibleTutor, profilePhotoUrl: null })).toBe(false);
  });

  it("blocks publish without age verification", () => {
    expect(canApproveTutorProfile({ ...eligibleTutor, ageVerifiedAt: null })).toBe(false);
  });

  it("blocks approval without fee-term acceptance", () => {
    expect(canApproveTutorProfile({ ...eligibleTutor, feeTermsAcceptedAt: null })).toBe(false);
  });

  it("blocks approval when the accepted terms are outdated", () => {
    expect(canApproveTutorProfile({ ...eligibleTutor, feeTermsVersion: "1.0" })).toBe(false);
  });

  it.each(["cvBlobPath", "photoIdBlobPath", "proofOfAddressBlobPath"] as const)(
    "blocks approval without %s",
    (documentPath) => {
      expect(canApproveTutorProfile({ ...eligibleTutor, [documentPath]: null })).toBe(false);
    },
  );

  it("allows approval with the user-approved documents and no DBS field", () => {
    expect(canApproveTutorProfile(eligibleTutor)).toBe(true);
  });

  it("blocks approval outside the pending profile-review state", () => {
    expect(
      canApproveTutorProfile({
        ...eligibleTutor,
        verificationStatus: TutorVerificationStatus.PENDING_AGE_REVIEW,
      }),
    ).toBe(false);
    expect(
      canApproveTutorProfile({
        ...eligibleTutor,
        verificationStatus: TutorVerificationStatus.VERIFIED,
      }),
    ).toBe(false);
  });
});
