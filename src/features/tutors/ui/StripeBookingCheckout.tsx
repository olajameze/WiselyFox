"use client";

import { useMemo, useState } from "react";
import { Elements, PaymentElement, useElements, useStripe } from "@stripe/react-stripe-js";
import { loadStripe } from "@stripe/stripe-js";
import { formatPence } from "@/features/tutors/lib/tutor-fee";
import styles from "./tutor.module.css";

function getStripeAppearance() {
  if (typeof window === "undefined") {
    return { theme: "stripe" as const };
  }

  const root = window.getComputedStyle(document.documentElement);
  const colorPrimary = root.getPropertyValue("--color-primary").trim() || "#1746a0";
  const colorText = root.getPropertyValue("--color-text").trim() || "#2c2416";
  const colorBackground = root.getPropertyValue("--color-surface").trim() || "#fffdf8";
  const colorBorder = root.getPropertyValue("--color-border").trim() || "rgba(44, 36, 22, 0.14)";

  return {
    theme: "stripe" as const,
    variables: {
      colorPrimary,
      colorBackground,
      colorText,
      colorTextSecondary: root.getPropertyValue("--color-text-muted").trim() || "#4a4034",
      colorBorder,
      fontFamily: root.getPropertyValue("--font-sans").trim() || "Lexend, system-ui, sans-serif",
      borderRadius: root.getPropertyValue("--radius-md").trim() || "10px",
    },
  };
}

type CheckoutDetails = {
  clientSecret: string;
  bookingAmountPence: number;
  chargeAmountPence: number;
};

function CheckoutForm({ bookingAmountPence, chargeAmountPence }: CheckoutDetails) {
  const stripe = useStripe();
  const elements = useElements();
  const [status, setStatus] = useState<{ kind: "error" | "info"; message: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!stripe || !elements) return;

    setSubmitting(true);
    setStatus(null);
    try {
      const { error, paymentIntent } = await stripe.confirmPayment({
        elements,
        confirmParams: { return_url: window.location.href },
        redirect: "if_required",
      });

      if (error) {
        setStatus({
          kind: "error",
          message: error.message ?? "Payment could not be completed. Please check your details and try again.",
        });
        return;
      }

      setStatus({
        kind: "info",
        message:
          paymentIntent?.status === "succeeded"
            ? "Payment received. Booking confirmation is processing."
            : "Payment is processing. We will update the booking when Stripe confirms it.",
      });
    } catch {
      setStatus({
        kind: "error",
        message: "Payment could not be completed. Please check your connection and try again.",
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form className={styles.form} onSubmit={handleSubmit}>
      <div className={styles.paymentPanel}>
        <p className={styles.meta}>
          Session total: {formatPence(bookingAmountPence)}. Due now: {formatPence(chargeAmountPence)}.
        </p>
        <PaymentElement />
      </div>
      {status && (
        <p className={styles.meta} role={status.kind === "error" ? "alert" : "status"}>
          {status.message}
        </p>
      )}
      <button type="submit" className={styles.primaryButton} disabled={!stripe || submitting}>
        {submitting ? "Processing payment…" : `Pay ${formatPence(chargeAmountPence)}`}
      </button>
    </form>
  );
}

export function StripeBookingCheckout({
  clientSecret,
  stripeAccountId,
  bookingAmountPence,
  chargeAmountPence,
}: CheckoutDetails & { stripeAccountId: string }) {
  const stripePromise = useMemo(() => {
    const key = process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY;
    return key ? loadStripe(key, { stripeAccount: stripeAccountId }) : null;
  }, [stripeAccountId]);

  const options = useMemo(
    () => ({
      clientSecret,
      appearance: getStripeAppearance(),
    }),
    [clientSecret],
  );

  if (!stripePromise) {
    return <p className={styles.meta} role="alert">Secure checkout is unavailable. Please try again later.</p>;
  }

  return (
    <Elements stripe={stripePromise} options={options}>
      <CheckoutForm
        bookingAmountPence={bookingAmountPence}
        chargeAmountPence={chargeAmountPence}
        clientSecret={clientSecret}
      />
    </Elements>
  );
}
