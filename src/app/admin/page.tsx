import Link from "next/link";
import { requireSuperAdmin } from "@/shared/lib/permissions";
import { prisma } from "@/shared/lib/prisma";
import { logAudit } from "@/server/services/audit.service";
import { Badge } from "@/shared/ui";
import { FraudReviewActions } from "@/features/admin/ui/FraudReviewActions";
import styles from "@/features/admin/ui/admin.module.css";

export default async function AdminDashboardPage() {
  const user = await requireSuperAdmin();
  await logAudit({ actorId: user.id, action: "admin.dashboard.view" });

  const [
    parents,
    children,
    fraudReview,
    bookingAgg,
    recentAudits,
  ] = await Promise.all([
    prisma.parentProfile.count(),
    prisma.childProfile.count(),
    prisma.fraudSignal.count({ where: { status: "REVIEW" } }),
    prisma.tutorBooking.aggregate({
      where: { status: { in: ["DEPOSIT_PAID", "PAID", "COMPLETED"] } },
      _sum: { platformFeePence: true },
      _count: { _all: true },
    }),
    prisma.auditLog.findMany({ orderBy: { createdAt: "desc" }, take: 5 }),
  ]);

  const commissionPence = bookingAgg._sum.platformFeePence ?? 0;
  const displayCommission = (commissionPence / 100).toLocaleString("en-GB", {
    style: "currency",
    currency: "GBP",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

  const fraudSignals = await prisma.fraudSignal.findMany({
    where: { status: "REVIEW" },
    include: { parent: { include: { user: true } } },
    take: 5,
  });

  return (
    <div className={styles.dashStackContent}>
      <header className={styles.pageHeader}>
        <div>
          <h1 className={styles.pageTitle}>Dashboard</h1>
          <p className={styles.pageSubtitle}>
            Registered accounts, paid tutor bookings, recorded platform commission, and safety queues.
          </p>
        </div>
      </header>

      {/* 5-Column DashStack Metric/KPI Stat Cards Grid */}
      <section className={styles.kpiGrid} aria-label="Key Performance Indicators">
        {/* KPI 1: Recorded tutor-booking commission */}
        <div className={styles.kpiCard}>
          <div className={styles.kpiTopRow}>
            <div className={styles.kpiMeta}>
              <span className={styles.kpiLabel}>Tutor booking commission</span>
              <span className={`${styles.kpiValue} ${styles.valueRevenue}`}>
                {displayCommission}
              </span>
            </div>
            <div className={`${styles.kpiIconBox} ${styles.iconEmerald}`} aria-hidden="true">
              💰
            </div>
          </div>
          <div className={styles.kpiBottomRow}>
            <span className={styles.trendText}>Recorded to date from successful tutor payments</span>
          </div>
        </div>

        {/* KPI 2: Successful tutor bookings */}
        <div className={styles.kpiCard}>
          <div className={styles.kpiTopRow}>
            <div className={styles.kpiMeta}>
              <span className={styles.kpiLabel}>Paid tutor bookings</span>
              <span className={styles.kpiValue}>{bookingAgg._count._all.toLocaleString()}</span>
            </div>
            <div className={`${styles.kpiIconBox} ${styles.iconGreen}`} aria-hidden="true">
              💳
            </div>
          </div>
          <div className={styles.kpiBottomRow}>
            <span className={styles.trendText}>Payment confirmed by Stripe</span>
          </div>
        </div>

        {/* KPI 3: Households */}
        <div className={styles.kpiCard}>
          <div className={styles.kpiTopRow}>
            <div className={styles.kpiMeta}>
              <span className={styles.kpiLabel}>Total Households</span>
              <span className={styles.kpiValue}>{parents.toLocaleString()}</span>
            </div>
            <div className={`${styles.kpiIconBox} ${styles.iconPurple}`} aria-hidden="true">
              👥
            </div>
          </div>
          <div className={styles.kpiBottomRow}>
            <span className={styles.trendText}>Registered parent profiles</span>
          </div>
        </div>

        {/* KPI 4: Learners */}
        <div className={styles.kpiCard}>
          <div className={styles.kpiTopRow}>
            <div className={styles.kpiMeta}>
              <span className={styles.kpiLabel}>Total Learners</span>
              <span className={styles.kpiValue}>{children.toLocaleString()}</span>
            </div>
            <div className={`${styles.kpiIconBox} ${styles.iconBlue}`} aria-hidden="true">
              🎓
            </div>
          </div>
          <div className={styles.kpiBottomRow}>
            <span className={styles.trendText}>Registered learner profiles</span>
          </div>
        </div>

        {/* KPI 5: Fraud & Safety Review */}
        <div className={styles.kpiCard}>
          <div className={styles.kpiTopRow}>
            <div className={styles.kpiMeta}>
              <span className={styles.kpiLabel}>Fraud Queue</span>
              <span className={`${styles.kpiValue} ${fraudReview > 0 ? styles.valueDanger : ""}`}>
                {fraudReview}
              </span>
            </div>
            <div className={`${styles.kpiIconBox} ${styles.iconOrange}`} aria-hidden="true">
              🛡️
            </div>
          </div>
          <div className={styles.kpiBottomRow}>
            {fraudReview > 0 ? (
              <span className={styles.trendPillNegative}>
                ⚠️ Requires review
              </span>
            ) : (
              <span className={styles.trendPillNeutral}>No cases awaiting review</span>
            )}
            <span className={styles.trendText}>Fraud review queue</span>
          </div>
        </div>
      </section>

      {/* Grid for Tables: Fraud Queue & Recent Audits */}
      <div className={styles.bottomTablesGrid}>
        {/* Fraud Queue Card */}
        <section className={styles.dataCard}>
          <div className={styles.dataCardHeader}>
            <div>
              <h2 className={styles.dataCardTitle}>Fraud Review Queue</h2>
              <span className={styles.dataCardSubtitle}>Flagged signup signals requiring manual action</span>
            </div>
            <Link href="/admin/fraud" className={styles.viewAllLink}>
              View all ({fraudReview}) →
            </Link>
          </div>

          {fraudSignals.length === 0 ? (
            <div className={styles.emptyStateBox}>
              <span className={styles.emptyIcon} aria-hidden="true">
                ✅
              </span>
              <p className={styles.emptyText}>No accounts currently pending fraud review.</p>
            </div>
          ) : (
            <div className={styles.tableWrap}>
              <table className={styles.dashTable}>
                <thead>
                  <tr>
                    <th>Email</th>
                    <th>Signal</th>
                    <th>Risk Score</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {fraudSignals.map((s) => (
                    <tr key={s.id}>
                      <td className={styles.emailCell}>{s.parent.user.email}</td>
                      <td>
                        <span className={styles.signalBadge}>{s.signal}</span>
                      </td>
                      <td>
                        <Badge variant={s.score >= 80 ? "danger" : "warning"}>
                          Risk: {s.score}
                        </Badge>
                      </td>
                      <td>
                        <FraudReviewActions signalId={s.id} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Recent Audit Events Card */}
        <section className={styles.dataCard}>
          <div className={styles.dataCardHeader}>
            <div>
              <h2 className={styles.dataCardTitle}>Recent Audit Events</h2>
              <span className={styles.dataCardSubtitle}>Immutable trail of system &amp; security actions</span>
            </div>
            <Link href="/admin/audit" className={styles.viewAllLink}>
              Full audit log →
            </Link>
          </div>

          {recentAudits.length === 0 ? (
            <div className={styles.emptyStateBox}>
              <p className={styles.emptyText}>No audit events recorded yet.</p>
            </div>
          ) : (
            <div className={styles.auditTimelineList}>
              {recentAudits.map((log) => (
                <div key={log.id} className={styles.auditTimelineItem}>
                  <div className={styles.auditTimelineMarker} aria-hidden="true" />
                  <div className={styles.auditEventBody}>
                    <div className={styles.auditActionHeader}>
                      <span className={styles.auditActionName}>{log.action}</span>
                      <time className={styles.auditTimestamp}>
                        {log.createdAt.toLocaleString("en-GB", {
                          hour: "2-digit",
                          minute: "2-digit",
                          day: "numeric",
                          month: "short",
                        })}
                      </time>
                    </div>
                    {log.resource && (
                      <span className={styles.auditResourcePill}>
                        Resource: {log.resource}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

