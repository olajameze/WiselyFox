import { requireTutorProfile } from "@/shared/lib/permissions";
import { TutorProfileEditor } from "@/features/tutors/ui/TutorProfileEditor";
import { TutorTermsReacceptance } from "@/features/tutors/ui/TutorTermsReacceptance";
import { TUTOR_CONSENT_VERSION } from "@/features/tutors/lib/tutor-consent";
import { OnboardingUploads } from "@/components/tutor/OnboardingUploads";
import { Card } from "@/shared/ui";
import styles from "@/features/tutors/ui/tutor.module.css";

export default async function TutorProfilePage() {
  const { tutor } = await requireTutorProfile();

  return (
    <div className={styles.dashboard}>
      <header className={styles.pageHeader}>
        <h1>My tutor profile &amp; safety checks</h1>
        <p className={styles.pageSubtitle}>
          Private verification documents, age review, profile photo, and current terms are required before publishing.
        </p>
      </header>

      {tutor.feeTermsVersion !== TUTOR_CONSENT_VERSION && (
        <Card header={<h2>Review and accept the updated tutor terms</h2>}>
          <p className={styles.meta}>
            Your profile will not appear in tutor listings or accept new bookings until you accept
            the current terms.
          </p>
          <TutorTermsReacceptance />
        </Card>
      )}

      <section style={{ marginBottom: "2rem" }}>
        <OnboardingUploads
          initialPhotoIdUploaded={Boolean(tutor.photoIdBlobPath)}
          initialProofOfAddressUploaded={Boolean(tutor.proofOfAddressBlobPath)}
          initialCvUploaded={Boolean(tutor.cvBlobPath)}
          isVerified={tutor.isVerified}
        />
      </section>

      <Card>
        <TutorProfileEditor
          tutor={{
            headline: tutor.headline,
            bio: tutor.bio,
            experienceSummary: tutor.experienceSummary,
            subjects: tutor.subjects,
            ageBands: tutor.ageBands,
            qualifications: tutor.qualifications,
            hourlyRatePence: tutor.hourlyRatePence,
            verificationStatus: tutor.verificationStatus,
            published: tutor.published,
            profilePhotoUrl: tutor.profilePhotoUrl,
            stripeAccountId: tutor.stripeAccountId,
          }}
        />
      </Card>
    </div>
  );
}
