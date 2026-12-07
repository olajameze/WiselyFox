import { beforeEach, describe, expect, it, vi } from "vitest";
import { confirmTutorBooking } from "@/features/tutors/actions/tutor-booking.actions";

const mocks = vi.hoisted(() => ({
  requireParentForTutors: vi.fn(async () => ({ id: "user_1" })),
  requireTutorBookingIdentity: vi.fn(async () => ({
    user: { id: "user_1" },
    parentProfileId: "parent_1",
    selfLearnerId: null as string | null,
  })),
  assertHouseholdAccess: vi.fn(async () => ({})),
  getParentProfileForUser: vi.fn(async () => ({ id: "parent_1" })),
  getPublishedTutorById: vi.fn(async () => ({
    id: "tutor_1",
    hourlyRatePence: 2000,
    stripeAccountId: "acct_tutor_1",
  })),
  createTutorPaymentIntent: vi.fn(async () => ({
    id: "pi_1",
    amount: 4000,
    client_secret: "pi_1_secret",
  })),
  logAudit: vi.fn(async () => {}),
  revalidatePath: vi.fn(),
  createBooking: vi.fn(async () => ({ id: "booking_1" })),
  updateBooking: vi.fn(async () => ({})),
  grantTutorStudentAccess: vi.fn(async () => {}),
  revokeTutorStudentAccess: vi.fn(async () => {}),
}));

vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("@/shared/lib/env", () => ({
  env: { NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY: "pk_test_example" },
}));
vi.mock("@/shared/lib/permissions", () => ({
  requireParentForTutors: mocks.requireParentForTutors,
  requireTutorBookingIdentity: mocks.requireTutorBookingIdentity,
  requireTutorProfile: vi.fn(),
  getParentProfileForUser: mocks.getParentProfileForUser,
  assertHouseholdAccess: mocks.assertHouseholdAccess,
}));
vi.mock("@/shared/lib/prisma", () => ({
  prisma: {
    tutorBooking: {
      create: mocks.createBooking,
      update: mocks.updateBooking,
    },
  },
}));
vi.mock("@/server/services/audit.service", () => ({ logAudit: mocks.logAudit }));
vi.mock("@/features/tutors/services/tutor-student-access.service", () => ({
  grantTutorStudentAccess: mocks.grantTutorStudentAccess,
  revokeTutorStudentAccess: mocks.revokeTutorStudentAccess,
}));
vi.mock("@/features/tutors/services/tutor-payment.service", () => ({
  createTutorPaymentIntent: mocks.createTutorPaymentIntent,
}));
vi.mock("@/features/tutors/services/tutor-profile.service", () => ({
  getPublishedTutorById: mocks.getPublishedTutorById,
}));

describe("confirmTutorBooking price calculation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getPublishedTutorById.mockResolvedValue({
      id: "tutor_1",
      hourlyRatePence: 2000,
      stripeAccountId: "acct_tutor_1",
    });
    mocks.requireTutorBookingIdentity.mockResolvedValue({
      user: { id: "user_1" },
      parentProfileId: "parent_1",
      selfLearnerId: null,
    });
    mocks.createTutorPaymentIntent.mockResolvedValue({
      id: "pi_1",
      amount: 4000,
      client_secret: "pi_1_secret",
    });
  });

  it("uses the tutor's stored rate instead of a client-submitted price", async () => {
    const input = {
      tutorId: "tutor_1",
      hours: 2,
      amountPence: 1,
    };

    const result = await confirmTutorBooking(input);

    expect(result.success).toBe(true);
    expect(mocks.createBooking).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          amountPence: 4000,
          platformFeePence: 80,
          status: "PENDING_PAYMENT",
          autoShareProgress: false,
        }),
      }),
    );
    expect(mocks.createTutorPaymentIntent).toHaveBeenCalledWith({
      bookingId: "booking_1",
      tutorStripeAccountId: "acct_tutor_1",
    });
  });

  it("rounds the full server-calculated total for a half-hour session", async () => {
    mocks.getPublishedTutorById.mockResolvedValue({
      id: "tutor_1",
      hourlyRatePence: 1001,
      stripeAccountId: "acct_tutor_1",
    });
    mocks.createTutorPaymentIntent.mockResolvedValue({
      id: "pi_1",
      amount: 1502,
      client_secret: "pi_1_secret",
    });

    const result = await confirmTutorBooking({
      tutorId: "tutor_1",
      hours: 1.5,
    });

    expect(result.success).toBe(true);
    expect(mocks.createBooking).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          amountPence: 1502,
          platformFeePence: 30,
        }),
      }),
    );
    if (result.success) {
      expect(result.data.bookingAmountPence).toBe(1502);
      expect(result.data.chargeAmountPence).toBe(1502);
    }
  });

  it("charges £5 in full and ignores a legacy client deposit request", async () => {
    mocks.getPublishedTutorById.mockResolvedValue({
      id: "tutor_1",
      hourlyRatePence: 500,
      stripeAccountId: "acct_tutor_1",
    });
    mocks.createTutorPaymentIntent.mockResolvedValue({
      id: "pi_1",
      amount: 500,
      client_secret: "pi_1_secret",
    });

    const legacyInput = {
      tutorId: "tutor_1",
      hours: 1,
      useDeposit: true,
    };
    const result = await confirmTutorBooking(legacyInput);

    expect(result.success).toBe(true);
    expect(mocks.createBooking).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          amountPence: 500,
          platformFeePence: 10,
        }),
      }),
    );
    if (result.success) {
      expect(result.data.bookingAmountPence).toBe(500);
      expect(result.data.chargeAmountPence).toBe(500);
    }
  });

  it("does not grant progress access until Stripe confirms payment", async () => {
    const result = await confirmTutorBooking({
      tutorId: "tutor_1",
      childId: "child_1",
      hours: 1,
      autoShareProgress: true,
      learnerAlias: "Learner A",
    });

    expect(result.success).toBe(true);
    expect(mocks.createBooking).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ autoShareProgress: true }),
      }),
    );
    expect(mocks.grantTutorStudentAccess).not.toHaveBeenCalled();
  });

  it("allows an adult learner to book without linking learner data", async () => {
    mocks.requireTutorBookingIdentity.mockResolvedValue({
      user: { id: "adult_user_1" },
      parentProfileId: "adult_parent_1",
      selfLearnerId: "adult_learner_1",
    });

    const result = await confirmTutorBooking({
      tutorId: "tutor_1",
      hours: 1,
    });

    expect(result.success).toBe(true);
    expect(mocks.createBooking).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          parentId: "adult_parent_1",
          childId: undefined,
          autoShareProgress: false,
        }),
      }),
    );
    expect(mocks.assertHouseholdAccess).not.toHaveBeenCalled();
  });

  it("keeps progress private for adult learner bookings", async () => {
    mocks.requireTutorBookingIdentity.mockResolvedValue({
      user: { id: "adult_user_1" },
      parentProfileId: "adult_parent_1",
      selfLearnerId: "adult_learner_1",
    });

    const result = await confirmTutorBooking({
      tutorId: "tutor_1",
      hours: 1,
      autoShareProgress: true,
      learnerAlias: "My learning",
    });

    expect(result.success).toBe(false);
    expect(mocks.createBooking).not.toHaveBeenCalled();
  });

  it("prevents an adult learner from booking on behalf of another learner", async () => {
    mocks.requireTutorBookingIdentity.mockResolvedValue({
      user: { id: "adult_user_1" },
      parentProfileId: "adult_parent_1",
      selfLearnerId: "adult_learner_1",
    });

    const result = await confirmTutorBooking({
      tutorId: "tutor_1",
      hours: 1,
      childId: "another_learner",
    });

    expect(result.success).toBe(false);
    expect(mocks.createBooking).not.toHaveBeenCalled();
  });
});
