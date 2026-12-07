ALTER TYPE "TutorBookingStatus" ADD VALUE 'PENDING_PAYMENT';
ALTER TYPE "TutorBookingStatus" ADD VALUE 'PAYMENT_FAILED';
ALTER TYPE "TutorBookingStatus" ADD VALUE 'PAID';
ALTER TABLE "TutorBooking" ALTER COLUMN "autoShareProgress" SET DEFAULT false;
UPDATE "TutorBooking" SET "autoShareProgress" = false WHERE "autoShareProgress" = true;
UPDATE "TutorStudentAccess"
SET "status" = 'REVOKED', "revokedAt" = CURRENT_TIMESTAMP
WHERE "source" = 'BOOKING' AND "status" = 'ACTIVE';
UPDATE "TutorProfile" SET "acceptsDeposits" = false WHERE "acceptsDeposits" = true;
