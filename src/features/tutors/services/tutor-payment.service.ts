import Stripe from "stripe";
import { prisma } from "@/shared/lib/prisma";
import { getStripe } from "@/server/services/stripe.service";
import { calculatePlatformFee } from "@/features/tutors/lib/tutor-fee";
import { TUTOR_CONSENT_VERSION } from "@/features/tutors/lib/tutor-consent";
import { grantTutorStudentAccessForBooking } from "@/features/tutors/services/tutor-student-access.service";

export async function createTutorConnectAccount(tutorId: string, email: string) {
  const stripe = getStripe();
  if (!stripe) throw new Error("Stripe is not configured");

  const account = await stripe.accounts.create({
    type: "express",
    email,
    capabilities: {
      card_payments: { requested: true },
      transfers: { requested: true },
    },
    metadata: { tutorId },
  });

  await prisma.tutorProfile.update({
    where: { id: tutorId },
    data: { stripeAccountId: account.id },
  });

  return account.id;
}

export async function createTutorConnectOnboardingLink(
  tutorId: string,
  returnUrl: string,
  refreshUrl: string,
) {
  const stripe = getStripe();
  if (!stripe) throw new Error("Stripe is not configured");

  const tutor = await prisma.tutorProfile.findUnique({ where: { id: tutorId } });
  if (!tutor?.stripeAccountId) throw new Error("Tutor Stripe account not found");

  const link = await stripe.accountLinks.create({
    account: tutor.stripeAccountId,
    refresh_url: refreshUrl,
    return_url: returnUrl,
    type: "account_onboarding",
  });

  return link.url;
}

export async function createTutorPaymentIntent(input: {
  bookingId: string;
  tutorStripeAccountId: string;
}) {
  const stripe = getStripe();
  if (!stripe) throw new Error("Stripe is not configured");

  const booking = await prisma.tutorBooking.findUnique({
    where: { id: input.bookingId },
    select: {
      amountPence: true,
      depositPence: true,
      tutor: { select: { stripeAccountId: true } },
    },
  });
  if (!booking) throw new Error("Tutor booking not found");
  if (booking.tutor.stripeAccountId !== input.tutorStripeAccountId) {
    throw new Error("Tutor payment account does not match the booking");
  }

  const amountPence =
    booking.depositPence && booking.depositPence > 0
      ? booking.depositPence
      : booking.amountPence;
  const platformFee = calculatePlatformFee(amountPence);

  const intent = await stripe.paymentIntents.create(
    {
      amount: amountPence,
      currency: "gbp",
      application_fee_amount: platformFee,
      metadata: { bookingId: input.bookingId },
    },
    {
      stripeAccount: input.tutorStripeAccountId,
      idempotencyKey: `tutor-booking-${input.bookingId}`,
    },
  );

  if (!intent.client_secret) {
    await stripe.paymentIntents.cancel(
      intent.id,
      {},
      { stripeAccount: input.tutorStripeAccountId },
    );
    throw new Error("Stripe did not return a checkout secret");
  }

  try {
    await prisma.tutorBooking.update({
      where: { id: input.bookingId },
      data: {
        platformFeePence: platformFee,
        stripePaymentIntentId: intent.id,
        feeTermsVersion: TUTOR_CONSENT_VERSION,
      },
    });
  } catch (error) {
    try {
      await stripe.paymentIntents.cancel(
        intent.id,
        {},
        { stripeAccount: input.tutorStripeAccountId },
      );
    } catch (cancelError) {
      console.error("Could not cancel an unclaimed tutor PaymentIntent", {
        bookingId: input.bookingId,
        paymentIntentId: intent.id,
        error: cancelError,
      });
    }
    throw error;
  }

  return intent;
}

async function findMatchingTutorBooking(
  paymentIntent: Stripe.PaymentIntent,
  connectedAccountId?: string | null,
) {
  const bookingId = paymentIntent.metadata?.bookingId;
  if (!bookingId) return null;

  const booking = await prisma.tutorBooking.findUnique({
    where: { id: bookingId },
    include: { tutor: { select: { stripeAccountId: true } } },
  });
  if (!booking) return null;

  const destination = paymentIntent.transfer_data?.destination;
  const paymentAccountId =
    connectedAccountId ??
    (typeof destination === "string" ? destination : destination?.id);
  if (!paymentAccountId || paymentAccountId !== booking.tutor.stripeAccountId) {
    console.error("Tutor payment came from an unexpected Stripe account", {
      bookingId,
      paymentIntentId: paymentIntent.id,
    });
    return null;
  }

  const expectedAmount =
    booking.depositPence && booking.depositPence > 0
      ? booking.depositPence
      : booking.amountPence;
  if (
    paymentIntent.currency.toLowerCase() !== "gbp" ||
    paymentIntent.amount !== expectedAmount ||
    booking.stripePaymentIntentId !== paymentIntent.id
  ) {
    console.error("Tutor payment did not match its stored booking", {
      bookingId,
      paymentIntentId: paymentIntent.id,
    });
    return null;
  }

  return booking;
}

export async function handleTutorPaymentSucceeded(
  paymentIntent: Stripe.PaymentIntent,
  connectedAccountId?: string | null,
) {
  const booking = await findMatchingTutorBooking(paymentIntent, connectedAccountId);
  if (!booking) return;

  const isDeposit = Boolean(
    booking.depositPence && paymentIntent.amount === booking.depositPence,
  );
  const nextStatus = isDeposit ? "DEPOSIT_PAID" : "PAID";
  const result = await prisma.tutorBooking.updateMany({
    where: {
      id: booking.id,
      stripePaymentIntentId: paymentIntent.id,
      status: { in: ["PENDING_PAYMENT", "PAYMENT_FAILED", "CONFIRMED"] },
    },
    data: { status: nextStatus },
  });

  if (result.count === 0 && booking.status !== nextStatus) {
    console.error("Tutor booking status did not accept a successful payment", {
      bookingId: booking.id,
      paymentIntentId: paymentIntent.id,
      status: booking.status,
    });
  }

  if (
    (result.count > 0 || booking.status === nextStatus) &&
    booking.autoShareProgress &&
    booking.childId &&
    booking.learnerAlias
  ) {
    await grantTutorStudentAccessForBooking({
      tutorProfileId: booking.tutorId,
      childId: booking.childId,
      parentId: booking.parentId,
      learnerAlias: booking.learnerAlias,
      bookingId: booking.id,
    });
  }
}

export async function handleTutorPaymentFailed(
  paymentIntent: Stripe.PaymentIntent,
  connectedAccountId?: string | null,
) {
  const booking = await findMatchingTutorBooking(paymentIntent, connectedAccountId);
  if (!booking) return;

  const result = await prisma.tutorBooking.updateMany({
    where: {
      id: booking.id,
      stripePaymentIntentId: paymentIntent.id,
      status: { in: ["PENDING_PAYMENT", "CONFIRMED"] },
    },
    data: { status: "PAYMENT_FAILED" },
  });

  if (result.count === 0 && booking.status !== "PAYMENT_FAILED") {
    console.error("Tutor booking status did not accept a failed payment", {
      bookingId: booking.id,
      paymentIntentId: paymentIntent.id,
      status: booking.status,
    });
  }
}
