import { requireTutorProfile } from "@/shared/lib/permissions";
import { prisma } from "@/shared/lib/prisma";
import { formatPence } from "@/features/tutors/lib/tutor-fee";
import { TUTOR_FEE_PERCENT } from "@/features/tutors/lib/tutor-consent";
import { Card, Badge } from "@/shared/ui";
import styles from "@/features/tutors/ui/tutor.module.css";

function getBookingStatusLabel(status: string) {
  switch (status) {
    case "PENDING_PAYMENT":
      return "Awaiting payment";
    case "PAYMENT_FAILED":
      return "Payment failed";
    case "DEPOSIT_PAID":
      return "Deposit paid";
    case "PAID":
    case "COMPLETED":
      return "Paid";
    default:
      return status.replace(/_/g, " ").toLowerCase();
  }
}

function getBookingStatusVariant(status: string): "danger" | "default" | "success" | "warning" {
  if (status === "PAYMENT_FAILED") return "danger";
  if (status === "PAID" || status === "COMPLETED" || status === "DEPOSIT_PAID") {
    return "success";
  }
  if (status === "PENDING_PAYMENT") return "warning";
  return "default";
}

export default async function TutorBookingsPage() {
  const { tutor } = await requireTutorProfile();

  const bookings = await prisma.tutorBooking.findMany({
    where: { tutorId: tutor.id },
    orderBy: { createdAt: "desc" },
    take: 50,
  });

  const paidBookings = bookings.filter(
    (booking) =>
      booking.status === "DEPOSIT_PAID" ||
      booking.status === "PAID" ||
      booking.status === "COMPLETED",
  );
  const totalAfterCommissionPence = paidBookings.reduce((sum, booking) => {
    const paidAmount =
      booking.status === "DEPOSIT_PAID" ? booking.depositPence ?? 0 : booking.amountPence;
    return sum + paidAmount - booking.platformFeePence;
  }, 0);

  return (
    <div className={styles.dashboard}>
      <header className={styles.pageHeader}>
        <h1>Session Bookings &amp; Earnings</h1>
        <p className={styles.pageSubtitle}>
          View booking payments and the platform commission recorded for each successful charge.
        </p>
      </header>

      {/* Summary KPI Cards */}
      <div className={styles.tutorKpiGrid} style={{ marginBottom: "1.5rem" }}>
        <Card className={styles.tutorKpiCard}>
          <div className={styles.tutorKpiMeta}>
            <span className={styles.tutorKpiLabel}>Recent payments after commission</span>
            <span className={`${styles.tutorKpiValue} ${styles.tutorKpiEarnings}`}>
              {formatPence(totalAfterCommissionPence)}
            </span>
            <span className={styles.meta}>Before Stripe processing fees</span>
          </div>
          <span className={styles.tutorKpiIcon}>💰</span>
        </Card>

        <Card className={styles.tutorKpiCard}>
          <div className={styles.tutorKpiMeta}>
            <span className={styles.tutorKpiLabel}>Paid bookings in recent records</span>
            <span className={styles.tutorKpiValue}>{paidBookings.length}</span>
          </div>
          <span className={styles.tutorKpiIcon}>✅</span>
        </Card>

        <Card className={styles.tutorKpiCard}>
          <div className={styles.tutorKpiMeta}>
            <span className={styles.tutorKpiLabel}>Current platform commission</span>
            <span className={styles.tutorKpiValue}>{TUTOR_FEE_PERCENT}%</span>
          </div>
          <span className={styles.tutorKpiIcon}>🛡️</span>
        </Card>
      </div>

      <Card>
        {bookings.length === 0 ? (
          <div style={{ padding: "1.5rem 0", textAlign: "center" }}>
            <p className={styles.meta}>No bookings recorded yet. Once parents book your lessons, they will appear here.</p>
          </div>
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Booking Date</th>
                  <th>Booking total</th>
                  <th>Amount paid</th>
                  <th>Recorded commission</th>
                  <th>After commission*</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {bookings.map((booking) => {
                  const paidAmount =
                    booking.status === "DEPOSIT_PAID"
                      ? booking.depositPence ?? 0
                      : booking.status === "PAID" || booking.status === "COMPLETED"
                        ? booking.amountPence
                        : null;

                  return (
                    <tr key={booking.id}>
                      <td>{booking.createdAt.toLocaleDateString("en-GB")}</td>
                      <td>
                        <strong>{formatPence(booking.amountPence)}</strong>
                      </td>
                      <td>{paidAmount === null ? "—" : formatPence(paidAmount)}</td>
                      <td>
                        {paidAmount === null
                          ? "—"
                          : `-${formatPence(booking.platformFeePence)}`}
                      </td>
                      <td>
                        {paidAmount === null
                          ? "—"
                          : formatPence(paidAmount - booking.platformFeePence)}
                      </td>
                      <td>
                        <Badge variant={getBookingStatusVariant(booking.status)}>
                          {getBookingStatusLabel(booking.status)}
                        </Badge>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {bookings.length > 0 && (
          <p className={styles.meta}>
            *Recent records only. Amount after recorded platform commission; Stripe processing fees are not deducted here.
          </p>
        )}
      </Card>
    </div>
  );
}
