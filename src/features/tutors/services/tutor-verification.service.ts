import { prisma } from "@/shared/lib/prisma";
import { TutorVerificationStatus } from "@prisma/client";
import { canApproveTutorProfile } from "./tutor-profile.service";

export async function submitTutorForAgeReview(tutorId: string) {
  return prisma.tutorProfile.update({
    where: { id: tutorId },
    data: {
      verificationStatus: TutorVerificationStatus.PENDING_AGE_REVIEW,
      verificationDecisionAt: null,
    },
  });
}

export async function approveTutorAge(tutorId: string, reviewerId: string, note?: string) {
  const tutor = await prisma.tutorProfile.findUnique({ where: { id: tutorId } });
  if (!tutor) throw new Error("Tutor not found");

  const nextStatus = tutor.profilePhotoUrl
    ? TutorVerificationStatus.PENDING_PROFILE_REVIEW
    : TutorVerificationStatus.PENDING_AGE_REVIEW;

  await prisma.tutorVerification.create({
    data: {
      tutorId,
      type: "age",
      status: "approved",
      reviewedById: reviewerId,
      metadata: note ?? null,
    },
  });

  return prisma.tutorProfile.update({
    where: { id: tutorId },
    data: {
      ageVerifiedAt: new Date(),
      verificationStatus: nextStatus,
    },
  });
}

export async function approveTutorProfile(tutorId: string, reviewerId: string, note?: string) {
  const tutor = await prisma.tutorProfile.findUnique({ where: { id: tutorId } });
  if (!tutor) throw new Error("Tutor not found");

  if (!canApproveTutorProfile(tutor)) {
    throw new Error(
      "Tutor is not ready for profile approval (review status, photo, age verification, fee terms, CV, photo ID, and proof of address are required)",
    );
  }

  const decisionAt = new Date();
  await prisma.tutorVerification.create({
    data: {
      tutorId,
      type: "profile",
      status: "approved",
      reviewedById: reviewerId,
      metadata: note ?? null,
    },
  });

  return prisma.tutorProfile.update({
    where: { id: tutorId },
    data: {
      verificationStatus: TutorVerificationStatus.VERIFIED,
      isVerified: true,
      verifiedAt: decisionAt,
      verificationDecisionAt: decisionAt,
      published: true,
    },
  });
}

export async function rejectTutorVerification(
  tutorId: string,
  reviewerId: string,
  type: "age" | "profile",
  note?: string,
) {
  const decisionAt = new Date();
  await prisma.tutorVerification.create({
    data: {
      tutorId,
      type,
      status: "rejected",
      reviewedById: reviewerId,
      metadata: note ?? null,
    },
  });

  return prisma.tutorProfile.update({
    where: { id: tutorId },
    data: {
      verificationStatus: TutorVerificationStatus.REJECTED,
      isVerified: false,
      published: false,
      verificationDecisionAt: decisionAt,
    },
  });
}

export async function suspendTutor(tutorId: string, reviewerId: string, note?: string) {
  const decisionAt = new Date();
  await prisma.tutorVerification.create({
    data: {
      tutorId,
      type: "suspension",
      status: "suspended",
      reviewedById: reviewerId,
      metadata: note ?? null,
      createdAt: decisionAt,
    },
  });

  return prisma.tutorProfile.update({
    where: { id: tutorId },
    data: {
      verificationStatus: TutorVerificationStatus.SUSPENDED,
      isVerified: false,
      published: false,
      verificationDecisionAt: decisionAt,
    },
  });
}

export async function getTutorsPendingReview() {
  return prisma.tutorProfile.findMany({
    where: {
      verificationStatus: {
        in: [
          TutorVerificationStatus.PENDING_AGE_REVIEW,
          TutorVerificationStatus.PENDING_PROFILE_REVIEW,
        ],
      },
    },
    select: {
      id: true,
      headline: true,
      dateOfBirth: true,
      profilePhotoUrl: true,
      verificationStatus: true,
      cvBlobPath: true,
      photoIdBlobPath: true,
      proofOfAddressBlobPath: true,
      user: { select: { email: true, name: true } },
      verifications: { orderBy: { createdAt: "desc" }, take: 3 },
    },
    orderBy: { updatedAt: "asc" },
  });
}
