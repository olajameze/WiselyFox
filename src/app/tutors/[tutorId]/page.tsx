import { notFound } from "next/navigation";
import Link from "next/link";
import { Header } from "@/shared/ui/Header/Header";
import { Footer } from "@/shared/ui/Footer/Footer";
import { Card, Button } from "@/shared/ui";
import { getPublishedTutorById } from "@/features/tutors/services/tutor-profile.service";
import { TutorPublicProfileView } from "@/features/tutors/ui/TutorPublicProfileView";
import { TutorHirePanel } from "@/features/tutors/ui/TutorHirePanel";
import { getSessionUser, getParentProfileForUser } from "@/shared/lib/permissions";
import { UserRole } from "@prisma/client";
import { prisma } from "@/shared/lib/prisma";
import styles from "@/features/tutors/ui/tutor.module.css";

type Props = {
  params: Promise<{ tutorId: string }>;
};

export default async function PublicTutorProfilePage({ params }: Props) {
  const { tutorId } = await params;
  const tutor = await getPublishedTutorById(tutorId);
  if (!tutor) notFound();

  const sessionUser = await getSessionUser();
  const parent = sessionUser ? await getParentProfileForUser(sessionUser.id) : null;
  const isAdultLearner = sessionUser?.role === UserRole.CHILD && parent !== null;
  const children = parent
    ? await prisma.childProfile.findMany({
        where: { parentId: parent.id },
        select: { id: true, displayName: true },
      })
    : [];

  const publicProfile = {
    id: tutor.id,
    headline: tutor.headline,
    bio: tutor.bio,
    experienceSummary: tutor.experienceSummary,
    subjects: tutor.subjects,
    ageBands: tutor.ageBands,
    qualifications: tutor.qualifications,
    hourlyRatePence: tutor.hourlyRatePence,
    profilePhotoUrl: tutor.profilePhotoUrl,
    tutorName: tutor.user.name,
  };

  const hireSection = parent ? (
    <TutorHirePanel
      tutor={publicProfile}
      householdChildren={children}
      allowContact={!isAdultLearner}
      allowProgressSharing={!isAdultLearner}
    />
  ) : (
    <Card header={<h2>Book a tutor</h2>} className={styles.mtLg}>
      <p className={styles.meta}>
        Parents and learners aged 18 or older can book a tutor. Sessions are paid at the tutor&apos;s listed rate; WiselyFox has no learner subscription. Learners under 18 need a parent or guardian to book.
      </p>
      <div className={styles.buttonRow}>
        <Link href={`/sign-in?role=parent&callbackUrl=/tutors/${tutor.id}`}>
          <Button>Sign in as parent</Button>
        </Link>
        <Link href={`/sign-in?role=learner&callbackUrl=/tutors/${tutor.id}`}>
          <Button variant="secondary">Sign in as adult learner</Button>
        </Link>
      </div>
      <p className={styles.meta}>
        New here? <Link href="/sign-up">Create a parent account</Link> or{" "}
        <Link href="/sign-up/learner">an 18+ learner account</Link>.
      </p>
    </Card>
  );

  return (
    <>
      <Header signedIn={Boolean(sessionUser)} />
      <main className={[styles.shellMain, styles.publicMainNarrow].join(" ")}>
        <p className={styles.meta}>
          <Link href="/tutors">← All tutors</Link>
        </p>
        <TutorPublicProfileView tutor={publicProfile} hireSection={hireSection} />
      </main>
      <Footer />
    </>
  );
}
