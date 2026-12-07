import { Card } from "@/shared/ui";
import { TutorInquiryForm } from "./TutorInquiryForm";
import { TutorBookingForm } from "./TutorBookingForm";
import type { TutorPublicProfile } from "./TutorPublicProfileView";
import styles from "./tutor.module.css";

type Props = {
  tutor: TutorPublicProfile;
  householdChildren: { id: string; displayName: string }[];
  allowContact?: boolean;
  allowProgressSharing?: boolean;
};

export function TutorHirePanel({
  tutor,
  householdChildren,
  allowContact = true,
  allowProgressSharing = true,
}: Props) {
  return (
    <>
      {allowContact && (
        <Card header={<h2>Contact tutor</h2>} className={styles.mtLg}>
          <TutorInquiryForm tutorId={tutor.id} householdChildren={householdChildren} />
        </Card>
      )}

      <Card header={<h2>Book a session</h2>} className={styles.mtLg}>
        <p className={styles.meta}>
          WiselyFox is free for parents and learners. Full payment of the tutor&apos;s listed session price is required at checkout.
        </p>
        <p className={styles.meta}>
          Refund requests are handled directly by the tutor. WiselyFox does not process or track refunds.
        </p>
        <TutorBookingForm
          tutorId={tutor.id}
          hourlyRatePence={tutor.hourlyRatePence}
          householdChildren={householdChildren}
          allowProgressSharing={allowProgressSharing}
        />
      </Card>
    </>
  );
}
