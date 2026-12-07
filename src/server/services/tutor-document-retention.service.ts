import { del } from "@vercel/blob";
import { TutorVerificationStatus } from "@prisma/client";
import { prisma } from "@/shared/lib/prisma";
import {
  getTutorDocumentBlobOptions,
  isTutorDocumentPath,
} from "./tutor-document-storage.service";

const RETENTION_HOURS = 48;

export async function processTutorDocumentRetention(now = new Date()): Promise<number> {
  const cutoff = new Date(now.getTime() - RETENTION_HOURS * 60 * 60 * 1000);
  const expiredTutors = await prisma.tutorProfile.findMany({
    where: {
      verificationStatus: {
        in: [
          TutorVerificationStatus.VERIFIED,
          TutorVerificationStatus.REJECTED,
          TutorVerificationStatus.SUSPENDED,
        ],
      },
      verificationDecisionAt: { lte: cutoff },
      OR: [
        { cvBlobPath: { not: null } },
        { photoIdBlobPath: { not: null } },
        { proofOfAddressBlobPath: { not: null } },
      ],
    },
    select: {
      id: true,
      verificationStatus: true,
      verificationDecisionAt: true,
      cvBlobPath: true,
      photoIdBlobPath: true,
      proofOfAddressBlobPath: true,
    },
  });
  const blobOptions = getTutorDocumentBlobOptions();
  let deletedCount = 0;
  const failedTutorIds: string[] = [];

  for (const tutor of expiredTutors) {
    const documents = [
      { type: "cv", path: tutor.cvBlobPath },
      { type: "photoId", path: tutor.photoIdBlobPath },
      { type: "proofOfAddress", path: tutor.proofOfAddressBlobPath },
    ] as const;

    try {
      for (const document of documents) {
        if (
          document.path &&
          !isTutorDocumentPath(document.path, tutor.id, document.type)
        ) {
          throw new Error("A stored private document path does not belong to this tutor.");
        }
      }

      const paths = documents
        .map((document) => document.path)
        .filter((path): path is string => path !== null);
      if (paths.length > 0) {
        await del(paths, blobOptions);
      }

      const result = await prisma.tutorProfile.updateMany({
        where: {
          id: tutor.id,
          verificationStatus: tutor.verificationStatus,
          verificationDecisionAt: tutor.verificationDecisionAt,
          cvBlobPath: tutor.cvBlobPath,
          photoIdBlobPath: tutor.photoIdBlobPath,
          proofOfAddressBlobPath: tutor.proofOfAddressBlobPath,
        },
        data: {
          cvBlobPath: null,
          photoIdBlobPath: null,
          proofOfAddressBlobPath: null,
        },
      });

      if (result.count > 0) deletedCount += paths.length;
    } catch (error) {
      failedTutorIds.push(tutor.id);
      console.error("Tutor verification document retention failed", {
        tutorId: tutor.id,
        error,
      });
    }
  }

  if (failedTutorIds.length > 0) {
    throw new Error(
      `Could not complete private document retention for ${failedTutorIds.length} tutor profile(s).`,
    );
  }

  return deletedCount;
}
