import { prisma } from "@/shared/lib/prisma";
import { TutorVerificationStatus } from "@prisma/client";
import { TUTOR_CONSENT_VERSION } from "@/features/tutors/lib/tutor-consent";

const publicTutorSelect = {
  id: true,
  headline: true,
  bio: true,
  experienceSummary: true,
  subjects: true,
  ageBands: true,
  qualifications: true,
  hourlyRatePence: true,
  profilePhotoUrl: true,
  stripeAccountId: true,
  user: { select: { name: true } },
} as const;

export async function getTutorProfileByUserId(userId: string) {
  return prisma.tutorProfile.findUnique({
    where: { userId },
    include: { consents: { orderBy: { createdAt: "desc" }, take: 5 } },
  });
}

export async function getPublishedTutors() {
  return prisma.tutorProfile.findMany({
    where: {
      published: true,
      verificationStatus: TutorVerificationStatus.VERIFIED,
      feeTermsVersion: TUTOR_CONSENT_VERSION,
    },
    select: publicTutorSelect,
    orderBy: { verifiedAt: "desc" },
  });
}

export async function getPublishedTutorById(tutorId: string) {
  return prisma.tutorProfile.findFirst({
    where: {
      id: tutorId,
      published: true,
      verificationStatus: TutorVerificationStatus.VERIFIED,
      feeTermsVersion: TUTOR_CONSENT_VERSION,
    },
    select: publicTutorSelect,
  });
}

export function canApproveTutorProfile(tutor: {
  profilePhotoUrl: string | null;
  ageVerifiedAt: Date | null;
  feeTermsAcceptedAt: Date | null;
  feeTermsVersion: string | null;
  verificationStatus: TutorVerificationStatus;
  cvBlobPath: string | null;
  photoIdBlobPath: string | null;
  proofOfAddressBlobPath: string | null;
}): boolean {
  const hasAllSafetyDocs = Boolean(
    tutor.cvBlobPath && tutor.photoIdBlobPath && tutor.proofOfAddressBlobPath,
  );

  return (
    tutor.verificationStatus === TutorVerificationStatus.PENDING_PROFILE_REVIEW &&
    Boolean(tutor.profilePhotoUrl) &&
    Boolean(tutor.ageVerifiedAt) &&
    Boolean(tutor.feeTermsAcceptedAt) &&
    tutor.feeTermsVersion === TUTOR_CONSENT_VERSION &&
    hasAllSafetyDocs
  );
}

export function parseJsonArray(value: string): string[] {
  try {
    const parsed = JSON.parse(value) as unknown;
    return Array.isArray(parsed) ? parsed.filter((item) => typeof item === "string") : [];
  } catch {
    return [];
  }
}
