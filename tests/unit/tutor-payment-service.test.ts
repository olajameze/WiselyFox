import { beforeEach, describe, expect, it, vi } from "vitest";
import type Stripe from "stripe";
import {
  createTutorPaymentIntent,
  handleTutorPaymentFailed,
  handleTutorPaymentSucceeded,
} from "@/features/tutors/services/tutor-payment.service";

const mocks = vi.hoisted(() => ({
  findBooking: vi.fn(),
  updateBooking: vi.fn(async () => ({})),
  updateManyBookings: vi.fn(async () => ({ count: 1 })),
  createIntent: vi.fn(),
  cancelIntent: vi.fn(async () => ({})),
  grantTutorStudentAccessForBooking: vi.fn(async () => ({})),
}));

vi.mock("@/shared/lib/prisma", () => ({
  prisma: {
    tutorBooking: {
      findUnique: mocks.findBooking,
      update: mocks.updateBooking,
      updateMany: mocks.updateManyBookings,
    },
  },
}));
vi.mock("@/server/services/stripe.service", () => ({
  getStripe: () => ({
    paymentIntents: {
      create: mocks.createIntent,
      cancel: mocks.cancelIntent,
    },
  }),
}));
vi.mock("@/features/tutors/services/tutor-student-access.service", () => ({
  grantTutorStudentAccessForBooking: mocks.grantTutorStudentAccessForBooking,
}));

function paymentIntent(overrides: Partial<Stripe.PaymentIntent> = {}): Stripe.PaymentIntent {
  return {
    id: "pi_1",
    amount: 1000,
    currency: "gbp",
    metadata: { bookingId: "booking_1" },
    transfer_data: null,
    ...overrides,
  } as Stripe.PaymentIntent;
}

describe("tutor direct-charge payment lifecycle", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.findBooking.mockResolvedValue({
      id: "booking_1",
      tutorId: "tutor_1",
      amountPence: 4000,
      depositPence: 1000,
      platformFeePence: 0,
      stripePaymentIntentId: "pi_1",
      status: "PENDING_PAYMENT",
      parentId: "parent_1",
      autoShareProgress: false,
      childId: null,
      learnerAlias: null,
      tutor: { stripeAccountId: "acct_tutor_1" },
    });
    mocks.createIntent.mockResolvedValue({
      id: "pi_1",
      amount: 1000,
      client_secret: "pi_1_secret",
    });
  });

  it("creates the charge on the tutor account using the database amount and 2% commission", async () => {
    await createTutorPaymentIntent({
      bookingId: "booking_1",
      tutorStripeAccountId: "acct_tutor_1",
    });

    expect(mocks.createIntent).toHaveBeenCalledWith(
      expect.objectContaining({
        amount: 1000,
        currency: "gbp",
        application_fee_amount: 20,
      }),
      {
        stripeAccount: "acct_tutor_1",
        idempotencyKey: "tutor-booking-booking_1",
      },
    );
    expect(mocks.updateBooking).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ stripePaymentIntentId: "pi_1" }),
      }),
    );
  });

  it("rejects a connected account that does not own the booking", async () => {
    await expect(
      createTutorPaymentIntent({
        bookingId: "booking_1",
        tutorStripeAccountId: "acct_other",
      }),
    ).rejects.toThrow("Tutor payment account does not match the booking");
    expect(mocks.createIntent).not.toHaveBeenCalled();
  });

  it("confirms successful payments only when account, amount, and intent match", async () => {
    await handleTutorPaymentSucceeded(paymentIntent(), "acct_tutor_1");

    expect(mocks.updateManyBookings).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: "booking_1",
          stripePaymentIntentId: "pi_1",
        }),
        data: { status: "DEPOSIT_PAID" },
      }),
    );
  });

  it("uses a paid state for a successful full booking charge", async () => {
    mocks.findBooking.mockResolvedValue({
      id: "booking_1",
      tutorId: "tutor_1",
      amountPence: 4000,
      depositPence: null,
      platformFeePence: 0,
      stripePaymentIntentId: "pi_1",
      status: "PENDING_PAYMENT",
      parentId: "parent_1",
      autoShareProgress: false,
      childId: null,
      learnerAlias: null,
      tutor: { stripeAccountId: "acct_tutor_1" },
    });

    await handleTutorPaymentSucceeded(paymentIntent({ amount: 4000 }), "acct_tutor_1");

    expect(mocks.updateManyBookings).toHaveBeenCalledWith(
      expect.objectContaining({ data: { status: "PAID" } }),
    );
  });

  it("grants explicitly requested progress access only after payment succeeds", async () => {
    mocks.findBooking.mockResolvedValue({
      id: "booking_1",
      tutorId: "tutor_1",
      amountPence: 4000,
      depositPence: null,
      platformFeePence: 0,
      stripePaymentIntentId: "pi_1",
      status: "PENDING_PAYMENT",
      parentId: "parent_1",
      autoShareProgress: true,
      childId: "child_1",
      learnerAlias: "Learner A",
      tutor: { stripeAccountId: "acct_tutor_1" },
    });

    await handleTutorPaymentSucceeded(paymentIntent({ amount: 4000 }), "acct_tutor_1");

    expect(mocks.grantTutorStudentAccessForBooking).toHaveBeenCalledWith(
      expect.objectContaining({
        tutorProfileId: "tutor_1",
        childId: "child_1",
        parentId: "parent_1",
        learnerAlias: "Learner A",
        bookingId: "booking_1",
      }),
    );
  });

  it("ignores payment events with a mismatched account or amount", async () => {
    await handleTutorPaymentSucceeded(paymentIntent(), "acct_other");
    await handleTutorPaymentSucceeded(paymentIntent({ amount: 999 }), "acct_tutor_1");

    expect(mocks.updateManyBookings).not.toHaveBeenCalled();
  });

  it("marks a matching failed intent as failed", async () => {
    await handleTutorPaymentFailed(paymentIntent(), "acct_tutor_1");

    expect(mocks.updateManyBookings).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ id: "booking_1", stripePaymentIntentId: "pi_1" }),
        data: { status: "PAYMENT_FAILED" },
      }),
    );
  });
});
