import { del, put } from "@vercel/blob";
import { loadEnvConfig } from "@next/env";
import { PrismaClient, TutorVerificationStatus } from "@prisma/client";
import {
  detectTutorDocumentContent,
  getTutorDocumentBlobOptions,
  getTutorDocumentPath,
  isTutorDocumentPath,
  type TutorDocumentType,
} from "../src/server/services/tutor-document-storage.service";

const prisma = new PrismaClient();
const retentionMs = 48 * 60 * 60 * 1000;
loadEnvConfig(process.cwd());

const privatePathFields = {
  cv: "cvBlobPath",
  photoId: "photoIdBlobPath",
  proofOfAddress: "proofOfAddressBlobPath",
} as const;

const legacyUrlFields = {
  cv: "legacyCvUrl",
  photoId: "legacyPhotoIdUrl",
  proofOfAddress: "legacyProofOfAddressUrl",
} as const;

function isPublicVercelBlobUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return (
      url.protocol === "https:" &&
      url.username === "" &&
      url.password === "" &&
      url.port === "" &&
      url.hostname.endsWith(".public.blob.vercel-storage.com")
    );
  } catch {
    return false;
  }
}

function getPublicBlobDeleteOptions(): { token: string } | { storeId: string } {
  const token = process.env.BLOB_READ_WRITE_TOKEN;
  if (token) return { token };

  const storeId = process.env.BLOB_STORE_ID;
  if (storeId && process.env.VERCEL_OIDC_TOKEN) return { storeId };

  throw new Error(
    "The existing public Blob store is not configured for deletion. Set BLOB_READ_WRITE_TOKEN or connect its Vercel OIDC store.",
  );
}

async function deleteLegacyPublicUrl(url: string): Promise<void> {
  if (!isPublicVercelBlobUrl(url)) {
    throw new Error("A legacy document is not hosted on a supported public Vercel Blob URL.");
  }
  await del(url, getPublicBlobDeleteOptions());
}

async function setPrivatePath(
  tutorId: string,
  documentType: TutorDocumentType,
  pathname: string | null,
): Promise<void> {
  const field = privatePathFields[documentType];
  await prisma.tutorProfile.update({
    where: { id: tutorId },
    data: { [field]: pathname },
  });
}

async function clearLegacyUrl(
  tutorId: string,
  documentType: TutorDocumentType,
): Promise<void> {
  const field = legacyUrlFields[documentType];
  await prisma.tutorProfile.update({
    where: { id: tutorId },
    data: { [field]: null },
  });
}

async function migrateLegacyDocument(
  tutor: {
    id: string;
    [key: string]: unknown;
  },
  documentType: TutorDocumentType,
): Promise<void> {
  const legacyField = legacyUrlFields[documentType];
  const privateField = privatePathFields[documentType];
  const legacyUrl = tutor[legacyField];
  const existingPath = tutor[privateField];

  if (typeof legacyUrl !== "string" || legacyUrl.length === 0) return;
  if (!isPublicVercelBlobUrl(legacyUrl)) {
    throw new Error("A legacy document is not hosted on a supported public Vercel Blob URL.");
  }

  if (typeof existingPath !== "string" || existingPath.length === 0) {
    const response = await fetch(legacyUrl, { cache: "no-store", redirect: "error" });
    if (!response.ok) {
      throw new Error(`Could not read the legacy document (HTTP ${response.status}).`);
    }

    const bytes = Buffer.from(await response.arrayBuffer());
    const maxBytes = documentType === "cv" ? 5 * 1024 * 1024 : 10 * 1024 * 1024;
    if (bytes.length === 0 || bytes.length > maxBytes) {
      throw new Error("A legacy document is empty or exceeds its allowed size.");
    }
    const content = detectTutorDocumentContent(bytes, documentType);
    if (!content) {
      throw new Error("A legacy document has an unsupported or invalid file format.");
    }

    const pathname = getTutorDocumentPath(tutor.id, documentType, content.extension);
    const blob = await put(pathname, bytes, {
      access: "private",
      ...getTutorDocumentBlobOptions(),
      contentType: content.contentType,
      cacheControlMaxAge: 60,
    });
    try {
      await setPrivatePath(tutor.id, documentType, blob.pathname);
    } catch (error) {
      try {
        await del(blob.pathname, getTutorDocumentBlobOptions());
      } catch (cleanupError) {
        console.error("Failed to remove an unclaimed migrated tutor document", {
          tutorId: tutor.id,
          documentType,
          error: cleanupError,
        });
      }
      throw error;
    }
  } else if (!isTutorDocumentPath(existingPath, tutor.id, documentType)) {
    throw new Error("A stored private document path does not belong to this tutor.");
  }

  await deleteLegacyPublicUrl(legacyUrl);
  await clearLegacyUrl(tutor.id, documentType);
}

async function processTutor(tutor: {
  id: string;
  verificationStatus: TutorVerificationStatus;
  verificationDecisionAt: Date | null;
  legacyDbsLetterUrl: string | null;
  legacyCvUrl: string | null;
  legacyPhotoIdUrl: string | null;
  legacyProofOfAddressUrl: string | null;
  cvBlobPath: string | null;
  photoIdBlobPath: string | null;
  proofOfAddressBlobPath: string | null;
}) {
  const expiredDecision =
    (tutor.verificationStatus === TutorVerificationStatus.VERIFIED ||
      tutor.verificationStatus === TutorVerificationStatus.REJECTED ||
      tutor.verificationStatus === TutorVerificationStatus.SUSPENDED) &&
    tutor.verificationDecisionAt !== null &&
    tutor.verificationDecisionAt.getTime() <= Date.now() - retentionMs;

  if (tutor.legacyDbsLetterUrl) {
    await deleteLegacyPublicUrl(tutor.legacyDbsLetterUrl);
    await prisma.tutorProfile.update({
      where: { id: tutor.id },
      data: { legacyDbsLetterUrl: null },
    });
  }

  if (expiredDecision) {
    const privateDocuments = [
      { type: "cv", path: tutor.cvBlobPath },
      { type: "photoId", path: tutor.photoIdBlobPath },
      { type: "proofOfAddress", path: tutor.proofOfAddressBlobPath },
    ] as const;
    for (const { type, path } of privateDocuments) {
      if (path && !isTutorDocumentPath(path, tutor.id, type)) {
        throw new Error("A stored private document path does not belong to this tutor.");
      }
    }
    const privatePaths = privateDocuments
      .map((document) => document.path)
      .filter((path): path is string => path !== null);
    if (privatePaths.length > 0) {
      await del(privatePaths, getTutorDocumentBlobOptions());
    }
    for (const documentType of ["cv", "photoId", "proofOfAddress"] as const) {
      await setPrivatePath(tutor.id, documentType, null);
      const legacyUrl = tutor[legacyUrlFields[documentType]];
      if (legacyUrl) {
        if (typeof legacyUrl !== "string") {
          throw new Error("A legacy document URL has an invalid value.");
        }
        await deleteLegacyPublicUrl(legacyUrl);
        await clearLegacyUrl(tutor.id, documentType);
      }
    }
    return;
  }

  for (const documentType of ["cv", "photoId", "proofOfAddress"] as const) {
    await migrateLegacyDocument(tutor, documentType);
  }
}

async function main() {
  const tutors = await prisma.tutorProfile.findMany({
    where: {
      OR: [
        { legacyDbsLetterUrl: { not: null } },
        { legacyCvUrl: { not: null } },
        { legacyPhotoIdUrl: { not: null } },
        { legacyProofOfAddressUrl: { not: null } },
      ],
    },
    select: {
      id: true,
      verificationStatus: true,
      verificationDecisionAt: true,
      legacyDbsLetterUrl: true,
      legacyCvUrl: true,
      legacyPhotoIdUrl: true,
      legacyProofOfAddressUrl: true,
      cvBlobPath: true,
      photoIdBlobPath: true,
      proofOfAddressBlobPath: true,
    },
  });
  let failures = 0;

  for (const tutor of tutors) {
    try {
      await processTutor(tutor);
    } catch (error) {
      failures += 1;
      console.error("Legacy tutor document migration failed", { tutorId: tutor.id, error });
    }
  }

  console.info(`Processed legacy tutor documents for ${tutors.length} profile(s).`);
  if (failures > 0) {
    throw new Error(`Legacy tutor document migration failed for ${failures} profile(s).`);
  }
}

main()
  .catch((error: unknown) => {
    console.error("Tutor document migration did not complete.", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
