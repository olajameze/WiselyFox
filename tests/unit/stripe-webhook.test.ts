import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/webhooks/stripe/route";

const mocks = vi.hoisted(() => {
  const constructEvent = vi.fn();
  return {
    headers: vi.fn(async () => new Headers({ "stripe-signature": "sig_test" })),
    constructEvent,
    getStripe: vi.fn(() => ({ webhooks: { constructEvent } })),
    handleTutorPaymentSucceeded: vi.fn(async () => {}),
    handleTutorPaymentFailed: vi.fn(async () => {}),
  };
});

vi.mock("next/headers", () => ({ headers: mocks.headers }));
vi.mock("@/shared/lib/env", () => ({ env: { STRIPE_WEBHOOK_SECRET: "whsec_test" } }));
vi.mock("@/shared/lib/prisma", () => ({ prisma: {} }));
vi.mock("@/server/services/stripe.service", () => ({ getStripe: mocks.getStripe }));
vi.mock("@/features/tutors/services/tutor-payment.service", () => ({
  handleTutorPaymentSucceeded: mocks.handleTutorPaymentSucceeded,
  handleTutorPaymentFailed: mocks.handleTutorPaymentFailed,
}));

describe("Stripe Connect webhook routing", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("passes the connected account from a successful payment event", async () => {
    const paymentIntent = { id: "pi_1" };
    mocks.constructEvent.mockReturnValue({
      type: "payment_intent.succeeded",
      data: { object: paymentIntent },
      account: "acct_tutor_1",
    });

    const response = await POST(
      new Request("https://example.test/api/webhooks/stripe", {
        method: "POST",
        body: "{}",
      }),
    );

    expect(response.status).toBe(200);
    expect(mocks.handleTutorPaymentSucceeded).toHaveBeenCalledWith(
      paymentIntent,
      "acct_tutor_1",
    );
  });

  it("routes failed payment events to the failure handler", async () => {
    const paymentIntent = { id: "pi_1" };
    mocks.constructEvent.mockReturnValue({
      type: "payment_intent.payment_failed",
      data: { object: paymentIntent },
      account: "acct_tutor_1",
    });

    const response = await POST(
      new Request("https://example.test/api/webhooks/stripe", {
        method: "POST",
        body: "{}",
      }),
    );

    expect(response.status).toBe(200);
    expect(mocks.handleTutorPaymentFailed).toHaveBeenCalledWith(
      paymentIntent,
      "acct_tutor_1",
    );
  });
});
