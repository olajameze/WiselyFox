ALTER TABLE "TutorProfile"
  ADD COLUMN "cvBlobPath" TEXT,
  ADD COLUMN "photoIdBlobPath" TEXT,
  ADD COLUMN "proofOfAddressBlobPath" TEXT,
  ADD COLUMN "verificationDecisionAt" TIMESTAMP(3);

UPDATE "TutorProfile" AS tutor
SET "verificationDecisionAt" = COALESCE(
  (
    SELECT MAX(verification."createdAt")
    FROM "TutorVerification" AS verification
    WHERE verification."tutorId" = tutor."id"
      AND (
        (tutor."verificationStatus" = 'VERIFIED'
          AND verification."type" = 'profile'
          AND verification."status" = 'approved')
        OR (tutor."verificationStatus" = 'REJECTED'
          AND verification."status" = 'rejected')
        OR (tutor."verificationStatus" = 'SUSPENDED'
          AND verification."type" = 'suspension'
          AND verification."status" = 'suspended')
      )
  ),
  CASE WHEN tutor."verificationStatus" = 'VERIFIED' THEN tutor."verifiedAt" END,
  tutor."updatedAt"
)
WHERE tutor."verificationStatus" IN ('VERIFIED', 'REJECTED', 'SUSPENDED');
