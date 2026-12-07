import Link from "next/link";
import { Alert, Button, Card } from "@/shared/ui";
import styles from "@/features/parent/ui/parent.module.css";

export default function LearnOfflinePage() {
  return (
    <>
      <header className={styles.pageHeader}>
        <h1>Offline access</h1>
        <p className={styles.pageSubtitle}>
          For privacy, WiselyFox does not store authenticated pages or learner progress for offline
          use.
        </p>
      </header>

      <Alert variant="info" title="Reconnect to continue learning">
        If your connection drops, WiselyFox shows a generic offline screen instead of saving account
        pages on this device.
      </Alert>

      <Card className={styles.cardSpaced}>
        <h2>When you are offline</h2>
        <ul>
          <li>Previously visited lessons and learner progress are not available offline.</li>
          <li>Sign-in, saving scores, and progress sync need an internet connection.</li>
        </ul>
      </Card>

      <Card className={styles.cardSpaced}>
        <h2>When your connection returns</h2>
        <ul>
          <li>Sign in again if needed, then reopen your lesson.</li>
          <li>Submit scores and sync progress while online.</li>
        </ul>
        <p className={styles.meta}>
          For safeguarding, offline access to authenticated pages is intentionally disabled.
        </p>
      </Card>

      <Link href="/learn">
        <Button size="sm">Back to learn home</Button>
      </Link>
    </>
  );
}
