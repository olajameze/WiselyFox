import { del, put } from "@vercel/blob";
import { TutorVerificationStatus } from "@prisma/client";
import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/shared/lib/prisma";
import { AppError } from "@/shared/lib/errors";
import { requireTutorProfile } from "@/shared/lib/permissions";
import {
  detectTutorDocumentContent,
  getTutorDocumentBlobOptions,
  getTutorDocumentPath,
  isTutorDocumentPath,
  TUTOR_DOCUMENT_TYPES,
  type TutorDocumentType,
} from "@/server/services/tutor-document-storage.service";

const MAX_BYTES = 10 * 1024 * 1024;
const MAX_CV_BYTES = 5 * 1024 * 1024;
const documentTypeSchema = z.enum(TUTOR_DOCUMENT_TYPES);

function getStoredPath(
  tutor: { photoIdBlobPath: string | null; proofOfAddressBlobPath: string | null; cvBlobPath: string | null },
  documentType: TutorDocumentType,
): string | null {
  switch (documentType) {
    case "photoId":
      return tutor.photoIdBlobPath;
    case "proofOfAddress":
      return tutor.proofOfAddressBlobPath;
    case "cv":
      return tutor.cvBlobPath;
  }
}

function getStoredPathField(
  documentType: TutorDocumentType,
): "photoIdBlobPath" | "proofOfAddressBlobPath" | "cvBlobPath" {
  switch (documentType) {
    case "photoId":
      return "photoIdBlobPath";
    case "proofOfAddress":
      return "proofOfAddressBlobPath";
    case "cv":
      return "cvBlobPath";
  }
}

export async function POST(request: Request) {
  let tutor: Awaited<ReturnType<typeof requireTutorProfile>>["tutor"];
  try {
    ({ tutor } = await requireTutorProfile());
  } catch (error) {
    if (error instanceof AppError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    throw error;
  }

  if (tutor.isVerified) {
    return NextResponse.json(
      { error: "Your tutor verification is complete. Contact support if a review is needed." },
      { status: 409 },
    );
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json({ error: "Upload must use multipart form data." }, { status: 400 });
  }

  const file = formData.get("file");
  const parsedType = documentTypeSchema.safeParse(formData.get("documentType"));
  if (!parsedType.success) {
    return NextResponse.json({ error: "Choose a supported verification document." }, { status: 400 });
  }
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "No document file provided." }, { status: 400 });
  }

  const documentType = parsedType.data;
  const maxBytes = documentType === "cv" ? MAX_CV_BYTES : MAX_BYTES;
  if (file.size === 0 || file.size > maxBytes) {
    return NextResponse.json(
      { error: `File size must be between 1 byte and ${maxBytes / 1024 / 1024}MB.` },
      { status: 413 },
    );
  }

  const bytes = Buffer.from(await file.arrayBuffer());
  const content = detectTutorDocumentContent(bytes, documentType);
  if (!content) {
    return NextResponse.json(
      {
        error:
          documentType === "cv"
            ? "CV must be a valid PDF file."
            : "Document must be a valid PDF, JPEG, PNG, or WEBP file.",
      },
      { status: 400 },
    );
  }

  const previousPath = getStoredPath(tutor, documentType);
  const pathField = getStoredPathField(documentType);
  const pathname = getTutorDocumentPath(tutor.id, documentType, content.extension);
  let blobOptions: ReturnType<typeof getTutorDocumentBlobOptions>;
  try {
    blobOptions = getTutorDocumentBlobOptions();
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("Private tutor document storage is not configured.")) {
      return NextResponse.json(
        { error: "Private document storage is not configured. Please contact support." },
        { status: 503 },
      );
    }
    throw error;
  }

  let uploadedPath: string | null = null;
  try {
    const blob = await put(pathname, bytes, {
      access: "private",
      ...blobOptions,
      contentType: content.contentType,
      cacheControlMaxAge: 60,
    });
    uploadedPath = blob.pathname;

    const documentData =
      documentType === "photoId"
        ? { photoIdBlobPath: uploadedPath }
        : documentType === "proofOfAddress"
          ? { proofOfAddressBlobPath: uploadedPath }
          : { cvBlobPath: uploadedPath };

    const updated = await prisma.tutorProfile.updateMany({
      where: { id: tutor.id, isVerified: false, [pathField]: previousPath },
      data: {
        ...documentData,
        isVerified: false,
        published: false,
        verificationStatus: TutorVerificationStatus.DRAFT,
        verificationDecisionAt: null,
      },
    });
    if (updated.count === 0) {
      await del(uploadedPath, blobOptions);
      uploadedPath = null;
      return NextResponse.json(
        { error: "Your profile changed during upload. Please try again." },
        { status: 409 },
      );
    }
  } catch (error) {
    if (uploadedPath && uploadedPath !== previousPath) {
      try {
        await del(uploadedPath, blobOptions);
      } catch (cleanupError) {
        console.error("Failed to remove an unclaimed private tutor document", {
          tutorId: tutor.id,
          documentType,
          error: cleanupError,
        });
      }
    }
    console.error("Private tutor document upload failed", {
      tutorId: tutor.id,
      documentType,
      error,
    });
    return NextResponse.json(
      {
        error: "Private document upload failed. Please try again.",
      },
      { status: 500 },
    );
  }

  if (previousPath && previousPath !== uploadedPath && isTutorDocumentPath(previousPath, tutor.id, documentType)) {
    try {
      await del(previousPath, blobOptions);
    } catch (error) {
      console.error("Failed to remove a replaced private tutor document", {
        tutorId: tutor.id,
        documentType,
        error,
      });
      return NextResponse.json(
        { error: "The new document was saved, but the previous private copy could not be removed." },
        { status: 500 },
      );
    }
  }

  return NextResponse.json({ uploaded: true });
}
