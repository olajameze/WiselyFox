"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { confirmTutorBooking } from "@/features/tutors/actions/tutor-booking.actions";
import { StripeBookingCheckout } from "./StripeBookingCheckout";
import { Button, Alert } from "@/shared/ui";
import styles from "./tutor.module.css";

type Props = {
  tutorId: string;
  hourlyRatePence: number;
  householdChildren: { id: string; displayName: string }[];
  allowProgressSharing?: boolean;
};

export function TutorBookingForm({
  tutorId,
  hourlyRatePence,
  householdChildren,
  allowProgressSharing = true,
}: Props) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [shareProgress, setShareProgress] = useState(false);
  const [checkout, setCheckout] = useState<{
    clientSecret: string;
    stripeAccountId: string;
    bookingAmountPence: number;
    chargeAmountPence: number;
  } | null>(null);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    const fd = new FormData(e.currentTarget);
    const hours = Number(fd.get("hours") ?? 1);
    try {
      const result = await confirmTutorBooking({
        tutorId,
        childId: String(fd.get("childId") ?? "") || undefined,
        hours,
        autoShareProgress: shareProgress,
        learnerAlias: String(fd.get("learnerAlias") ?? "") || undefined,
        notes: String(fd.get("notes") ?? "") || undefined,
      });
      if (!result.success) {
        setError(result.error);
        return;
      }
      setCheckout(result.data);
      router.refresh();
    } catch {
      setError("Secure checkout could not be started. Please check your connection and try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div>
      <form className={styles.form} onSubmit={handleSubmit}>
        {error && <Alert variant="error">{error}</Alert>}
        <div className={styles.field}>
          <label htmlFor="hours">Session length (hours)</label>
          <input id="hours" name="hours" type="number" min={0.5} max={8} step={0.5} defaultValue={1} required />
        </div>
        {allowProgressSharing && householdChildren.length > 0 && (
          <div className={styles.field}>
            <label htmlFor="childId">Learner (optional)</label>
            <select id="childId" name="childId">
              <option value="">No learner linked</option>
              {householdChildren.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.displayName}
                </option>
              ))}
            </select>
          </div>
        )}
        {allowProgressSharing ? (
          <>
            <label className={styles.checkboxRow}>
              <input
                type="checkbox"
                name="autoShareProgress"
                checked={shareProgress}
                onChange={(event) => setShareProgress(event.target.checked)}
              />
              <span>Allow this tutor to view the learner&apos;s learning progress</span>
            </label>
            {shareProgress && (
              <div className={styles.field}>
                <label htmlFor="learnerAlias">Learner alias</label>
                <input id="learnerAlias" name="learnerAlias" placeholder="e.g. Learner A" />
              </div>
            )}
          </>
        ) : (
          <p className={styles.meta}>
            Learning progress is not shared with tutors for adult learner bookings.
          </p>
        )}
        <div className={styles.field}>
          <label htmlFor="notes">Notes (optional)</label>
          <textarea id="notes" name="notes" rows={2} maxLength={500} />
        </div>
        <p className={styles.meta}>
          Rate: £{(hourlyRatePence / 100).toFixed(2)}/hr. WiselyFox is free for parents and learners.
        </p>
        <Button type="submit" disabled={loading}>
          {loading ? "Preparing checkout…" : "Continue to secure payment"}
        </Button>
      </form>
      {checkout && (
        <StripeBookingCheckout
          clientSecret={checkout.clientSecret}
          stripeAccountId={checkout.stripeAccountId}
          bookingAmountPence={checkout.bookingAmountPence}
          chargeAmountPence={checkout.chargeAmountPence}
        />
      )}
    </div>
  );
}
