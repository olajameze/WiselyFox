"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/shared/lib/prisma";
import { fail, ok, type ActionResult } from "@/shared/lib/errors";
import { requireTutorProfile } from "@/shared/lib/permissions";
import { logAudit } from "@/server/services/audit.service";
import { TutorConsentType, TutorVerificationStatus } from "@prisma/client";
import { submitTutorForAgeReview } from "@/features/tutors/services/tutor-verification.service";
import { TUTOR_CONSENT_VERSION } from "@/features/tutors/lib/tutor-consent";

const profileSchema = z.object({
  headline: z.string().min(5).max(120),
  bio: z.string().min(20).max(2000),
  experienceSummary: z.string().max(2000).default(""),
  subjects: z.array(z.string().min(1)).min(1),
  ageBands: z.array(z.string().min(1)).min(1),
  qualifications: z.array(z.string()).default([]),
  hourlyRatePence: z.number().int().min(500).max(50000),
});

export async function updateTutorProfile(
  input: z.infer<typeof profileSchema>,
): Promise<ActionResult<null>> {
  const { user, tutor } = await requireTutorProfile();
  const parsed = profileSchema.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Invalid input");

  await prisma.tutorProfile.update({
    where: { id: tutor.id },
    data: {
      headline: parsed.data.headline,
      bio: parsed.data.bio,
      experienceSummary: parsed.data.experienceSummary,
      subjects: JSON.stringify(parsed.data.subjects),
      ageBands: JSON.stringify(parsed.data.ageBands),
      qualifications: JSON.stringify(parsed.data.qualifications),
      hourlyRatePence: parsed.data.hourlyRatePence,
      acceptsDeposits: false,
      depositPercent: null,
      verificationStatus:
        tutor.verificationStatus === TutorVerificationStatus.DRAFT
          ? TutorVerificationStatus.PENDING_PROFILE_REVIEW
          : tutor.verificationStatus,
    },
  });

  await logAudit({
    actorId: user.id,
    action: "tutor.profile.update",
    resource: "TutorProfile",
    resourceId: tutor.id,
  });

  revalidatePath("/tutor/profile");
  return ok(null);
}

export async function submitTutorProfileForReview(): Promise<ActionResult<null>> {
  const { user, tutor } = await requireTutorProfile();

  if (!tutor.profilePhotoUrl) return fail("Profile photo is required");
  if (
    !tutor.feeTermsAcceptedAt ||
    tutor.feeTermsVersion !== TUTOR_CONSENT_VERSION
  ) {
    return fail("Please accept the updated tutor terms before submitting your profile");
  }
  if (!tutor.dateOfBirth) return fail("Date of birth is required");

  if (!tutor.ageVerifiedAt) {
    await submitTutorForAgeReview(tutor.id);
    return ok(null);
  }

  await prisma.tutorProfile.update({
    where: { id: tutor.id },
    data: { verificationStatus: TutorVerificationStatus.PENDING_PROFILE_REVIEW },
  });

  await logAudit({
    actorId: user.id,
    action: "tutor.profile.submit_review",
    resource: "TutorProfile",
    resourceId: tutor.id,
  });

  revalidatePath("/tutor/profile");
  return ok(null);
}

const tutorConsentSchema = z.object({
  feeAccepted: z.boolean().refine(Boolean, {
    message: "You must accept the updated fee disclosure",
  }),
  termsAccepted: z.boolean().refine(Boolean, {
    message: "You must accept the tutor marketplace terms",
  }),
});

export async function acceptUpdatedTutorTerms(
  input: z.infer<typeof tutorConsentSchema>,
): Promise<ActionResult<null>> {
  const { user, tutor } = await requireTutorProfile();
  const parsed = tutorConsentSchema.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Invalid consent");
  if (tutor.feeTermsVersion === TUTOR_CONSENT_VERSION) return ok(null);

  const acceptedAt = new Date();
  await prisma.$transaction(async (transaction) => {
    await transaction.tutorProfile.update({
      where: { id: tutor.id },
      data: {
        feeTermsAcceptedAt: acceptedAt,
        feeTermsVersion: TUTOR_CONSENT_VERSION,
      },
    });
    await transaction.tutorConsentRecord.createMany({
      data: [
        {
          tutorId: tutor.id,
          type: TutorConsentType.TUTOR_FEE_DISCLOSURE,
          granted: true,
          version: TUTOR_CONSENT_VERSION,
          createdAt: acceptedAt,
        },
        {
          tutorId: tutor.id,
          type: TutorConsentType.TUTOR_TERMS,
          granted: true,
          version: TUTOR_CONSENT_VERSION,
          createdAt: acceptedAt,
        },
      ],
    });
  });

  await logAudit({
    actorId: user.id,
    action: "tutor.terms.reaccept",
    resource: "TutorProfile",
    resourceId: tutor.id,
    metadata: { version: TUTOR_CONSENT_VERSION },
  });

  revalidatePath("/tutor/profile");
  revalidatePath("/tutors");
  revalidatePath("/parent/tutors");
  return ok(null);
}

export async function setTutorProfilePhoto(photoUrl: string): Promise<ActionResult<null>> {
  const { user, tutor } = await requireTutorProfile();
  if (!photoUrl.startsWith("http")) return fail("Invalid photo URL");

  await prisma.tutorProfile.update({
    where: { id: tutor.id },
    data: { profilePhotoUrl: photoUrl },
  });

  await logAudit({
    actorId: user.id,
    action: "tutor.photo.update",
    resource: "TutorProfile",
    resourceId: tutor.id,
  });

  revalidatePath("/tutor/profile");
  return ok(null);
}
