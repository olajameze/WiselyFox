"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { acceptUpdatedTutorTerms } from "@/features/tutors/actions/tutor-profile.actions";
import { TUTOR_TERMS_COPY } from "@/features/tutors/lib/tutor-consent";
import { Alert, Button } from "@/shared/ui";
import { TutorFeeDisclosure } from "./TutorFeeDisclosure";
import styles from "./tutor.module.css";

export function TutorTermsReacceptance() {
  const router = useRouter();
  const [feeAccepted, setFeeAccepted] = useState(false);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const result = await acceptUpdatedTutorTerms({ feeAccepted, termsAccepted });
      if (!result.success) {
        setError(result.error);
        return;
      }
      router.refresh();
    } catch {
      setError("Your acceptance could not be saved. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className={styles.form} onSubmit={handleSubmit}>
      {error && <Alert variant="error">{error}</Alert>}
      <TutorFeeDisclosure
        feeAccepted={feeAccepted}
        onFeeAcceptedChange={setFeeAccepted}
        id="updated-tutor-fee"
      />
      <div className={styles.feeBox}>
        <h3>{TUTOR_TERMS_COPY.title}</h3>
        <p>{TUTOR_TERMS_COPY.body}</p>
        <label className={styles.checkboxRow}>
          <input
            type="checkbox"
            checked={termsAccepted}
            onChange={(event) => setTermsAccepted(event.target.checked)}
            required
          />
          <span>I accept the updated tutor marketplace terms.</span>
        </label>
      </div>
      <Button type="submit" disabled={saving || !feeAccepted || !termsAccepted}>
        {saving ? "Saving acceptance…" : "Accept updated terms"}
      </Button>
    </form>
  );
}
