"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/shared/lib/prisma";
import { fail, ok, type ActionResult } from "@/shared/lib/errors";
import {
  requireParentForTutors,
  requireTutorBookingIdentity,
  requireTutorProfile,
  getParentProfileForUser,
  assertHouseholdAccess,
} from "@/shared/lib/permissions";
import { logAudit } from "@/server/services/audit.service";
import { TutorStudentAccessSource } from "@prisma/client";
import { grantTutorStudentAccess, revokeTutorStudentAccess } from "@/features/tutors/services/tutor-student-access.service";
import { calculatePlatformFee } from "@/features/tutors/lib/tutor-fee";
import { TUTOR_CONSENT_VERSION } from "@/features/tutors/lib/tutor-consent";
import { createTutorPaymentIntent } from "@/features/tutors/services/tutor-payment.service";
import { getPublishedTutorById } from "@/features/tutors/services/tutor-profile.service";
import { env } from "@/shared/lib/env";

const inquirySchema = z.object({
  tutorId: z.string().min(1),
  message: z.string().min(10).max(1000),
  childId: z.string().optional(),
});

export async function sendTutorInquiry(
  input: z.infer<typeof inquirySchema>,
): Promise<ActionResult<null>> {
  const user = await requireParentForTutors();
  const parsed = inquirySchema.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Invalid input");

  const parent = await getParentProfileForUser(user.id);
  if (!parent) return fail("Parent profile not found");

  const tutor = await getPublishedTutorById(parsed.data.tutorId);
  if (!tutor) return fail("Tutor not found");

  if (parsed.data.childId) {
    await assertHouseholdAccess(parsed.data.childId, user.id);
  }

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const inquiryCount = await prisma.tutorInquiry.count({
    where: { parentId: parent.id, createdAt: { gte: today } },
  });
  if (inquiryCount >= 10) return fail("Daily inquiry limit reached");

  await prisma.tutorInquiry.create({
    data: {
      tutorId: tutor.id,
      parentId: parent.id,
      childId: parsed.data.childId,
      message: parsed.data.message,
    },
  });

  await logAudit({
    actorId: user.id,
    action: "tutor.inquiry.send",
    resource: "TutorInquiry",
    resourceId: tutor.id,
  });

  revalidatePath(`/parent/tutors/${tutor.id}`);
  return ok(null);
}

const respondSchema = z.object({
  inquiryId: z.string().min(1),
  response: z.string().min(5).max(1000),
});

export async function respondToTutorInquiry(
  input: z.infer<typeof respondSchema>,
): Promise<ActionResult<null>> {
  const { user, tutor } = await requireTutorProfile();
  const parsed = respondSchema.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Invalid input");

  const inquiry = await prisma.tutorInquiry.findFirst({
    where: { id: parsed.data.inquiryId, tutorId: tutor.id },
  });
  if (!inquiry) return fail("Inquiry not found");

  await prisma.tutorInquiry.update({
    where: { id: inquiry.id },
    data: { response: parsed.data.response, status: "RESPONDED" },
  });

  await logAudit({
    actorId: user.id,
    action: "tutor.inquiry.respond",
    resource: "TutorInquiry",
    resourceId: inquiry.id,
  });

  revalidatePath("/tutor/inquiries");
  return ok(null);
}

const grantAccessSchema = z.object({
  tutorId: z.string().min(1),
  childId: z.string().min(1),
  learnerAlias: z.string().min(2).max(40),
  consentGranted: z.boolean().refine((v) => v, {
    message: "You must consent to share learning progress",
  }),
});

export async function grantTutorAccessToChild(
  input: z.infer<typeof grantAccessSchema>,
): Promise<ActionResult<null>> {
  const user = await requireParentForTutors();
  const parsed = grantAccessSchema.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Invalid input");

  const parent = await getParentProfileForUser(user.id);
  if (!parent) return fail("Parent profile not found");

  await assertHouseholdAccess(parsed.data.childId, user.id);

  const tutor = await getPublishedTutorById(parsed.data.tutorId);
  if (!tutor) return fail("Tutor not found");

  await grantTutorStudentAccess({
    tutorProfileId: tutor.id,
    childId: parsed.data.childId,
    parentId: parent.id,
    learnerAlias: parsed.data.learnerAlias,
    source: TutorStudentAccessSource.MANUAL,
  });

  await logAudit({
    actorId: user.id,
    action: "tutor.access.grant",
    resource: "TutorStudentAccess",
    resourceId: `${tutor.id}:${parsed.data.childId}`,
  });

  revalidatePath(`/parent/children/${parsed.data.childId}/tutors`);
  return ok(null);
}

const revokeAccessSchema = z.object({
  accessId: z.string().min(1),
});

export async function revokeTutorAccessFromChild(
  input: z.infer<typeof revokeAccessSchema>,
): Promise<ActionResult<null>> {
  const user = await requireParentForTutors();
  const parsed = revokeAccessSchema.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Invalid input");

  const parent = await getParentProfileForUser(user.id);
  if (!parent) return fail("Parent profile not found");

  await revokeTutorStudentAccess(parsed.data.accessId, parent.id);

  await logAudit({
    actorId: user.id,
    action: "tutor.access.revoke",
    resource: "TutorStudentAccess",
    resourceId: parsed.data.accessId,
  });

  revalidatePath("/parent/settings");
  return ok(null);
}

const bookingSchema = z.object({
  tutorId: z.string().min(1),
  childId: z.string().optional(),
  hours: z.number().min(0.5).max(8).multipleOf(0.5),
  autoShareProgress: z.boolean().default(false),
  learnerAlias: z.string().min(2).max(40).optional(),
  notes: z.string().max(500).optional(),
});

export async function confirmTutorBooking(
  input: z.input<typeof bookingSchema>,
): Promise<
  ActionResult<{
    bookingId: string;
    clientSecret: string;
    stripeAccountId: string;
    bookingAmountPence: number;
    chargeAmountPence: number;
  }>
> {
  const { user, parentProfileId, selfLearnerId } = await requireTutorBookingIdentity();
  const parsed = bookingSchema.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Invalid input");

  if (!env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY) {
    return fail("Secure checkout is not configured. Please try again later.");
  }

  const tutor = await getPublishedTutorById(parsed.data.tutorId);
  if (!tutor) return fail("Tutor not found");
  if (!tutor.stripeAccountId) return fail("Tutor has not completed payment setup");

  if (!Number.isSafeInteger(tutor.hourlyRatePence) || tutor.hourlyRatePence <= 0) {
    return fail("This tutor's hourly rate is unavailable. Please contact support.");
  }

  const amountPence = Math.round(tutor.hourlyRatePence * parsed.data.hours);
  if (!Number.isSafeInteger(amountPence) || amountPence <= 0) {
    return fail("The session price could not be calculated.");
  }

  if (selfLearnerId && parsed.data.autoShareProgress) {
    return fail("Progress sharing is not available for adult learner bookings.");
  }
  if (selfLearnerId && parsed.data.childId) {
    return fail("Adult learner bookings cannot be linked to a learner profile.");
  }

  const childId = selfLearnerId ? undefined : parsed.data.childId;
  if (childId) {
    await assertHouseholdAccess(childId, user.id);
  }

  if (parsed.data.autoShareProgress) {
    if (!childId) return fail("Learner is required to share progress");
    if (!parsed.data.learnerAlias) return fail("Learner alias is required to share progress");
  }

  const platformFeePence = calculatePlatformFee(amountPence);

  const booking = await prisma.tutorBooking.create({
    data: {
      tutorId: tutor.id,
      parentId: parentProfileId,
      childId,
      amountPence,
      platformFeePence,
      status: "PENDING_PAYMENT",
      autoShareProgress: parsed.data.autoShareProgress,
      learnerAlias: parsed.data.learnerAlias,
      feeTermsVersion: TUTOR_CONSENT_VERSION,
      notes: parsed.data.notes,
    },
  });

  try {
    await logAudit({
      actorId: user.id,
      action: "tutor.booking.checkout_requested",
      resource: "TutorBooking",
      resourceId: booking.id,
      metadata: { autoShareProgress: parsed.data.autoShareProgress },
    });
  } catch (error) {
    console.error("Tutor booking audit record could not be created", {
      bookingId: booking.id,
      error,
    });
    await prisma.tutorBooking.update({
      where: { id: booking.id },
      data: { status: "PAYMENT_FAILED" },
    });
    return fail("The booking could not be recorded. No payment was taken; please try again.");
  }

  let intent: Awaited<ReturnType<typeof createTutorPaymentIntent>>;
  try {
    intent = await createTutorPaymentIntent({
      bookingId: booking.id,
      tutorStripeAccountId: tutor.stripeAccountId,
    });
    if (!intent.client_secret) {
      throw new Error("Stripe did not return a checkout secret");
    }
  } catch (error) {
    console.error("Tutor booking checkout could not be created", {
      bookingId: booking.id,
      error,
    });
    await prisma.tutorBooking.update({
      where: { id: booking.id },
      data: { status: "PAYMENT_FAILED" },
    });
    return fail("Secure checkout could not be started. No payment was taken; please try again.");
  }

  revalidatePath("/parent/tutors");
  return ok({
    bookingId: booking.id,
    clientSecret: intent.client_secret,
    stripeAccountId: tutor.stripeAccountId,
    bookingAmountPence: amountPence,
    chargeAmountPence: intent.amount,
  });
}

export async function startTutorStripeOnboarding(): Promise<ActionResult<{ url: string }>> {
  const { user, tutor } = await requireTutorProfile();

  const { createTutorConnectAccount, createTutorConnectOnboardingLink } = await import(
    "@/features/tutors/services/tutor-payment.service"
  );

  if (!tutor.stripeAccountId) {
    if (!user.email) return fail("Email required for payment setup");
    await createTutorConnectAccount(tutor.id, user.email);
  }

  const base = process.env.AUTH_URL ?? "http://localhost:3000";
  const url = await createTutorConnectOnboardingLink(
    tutor.id,
    `${base}/tutor/profile?stripe=done`,
    `${base}/tutor/profile?stripe=refresh`,
  );

  return ok({ url });
}
