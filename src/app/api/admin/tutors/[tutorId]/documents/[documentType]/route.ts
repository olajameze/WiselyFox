import { get } from "@vercel/blob";
import { NextResponse } from "next/server";
import { z } from "zod";
import { AppError } from "@/shared/lib/errors";
import { requireSuperAdmin } from "@/shared/lib/permissions";
import { prisma } from "@/shared/lib/prisma";
import { logAudit } from "@/server/services/audit.service";
import {
  getTutorDocumentBlobOptions,
  isTutorDocumentPath,
  TUTOR_DOCUMENT_TYPES,
  type TutorDocumentType,
} from "@/server/services/tutor-document-storage.service";

const documentTypeSchema = z.enum(TUTOR_DOCUMENT_TYPES);

const documentFields: Record<
  TutorDocumentType,
  "photoIdBlobPath" | "proofOfAddressBlobPath" | "cvBlobPath"
> = {
  photoId: "photoIdBlobPath",
  proofOfAddress: "proofOfAddressBlobPath",
  cv: "cvBlobPath",
};

const contentTypeExtensions: Record<string, string> = {
  "application/pdf": "pdf",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

type RouteContext = {
  params: Promise<{ tutorId: string; documentType: string }>;
};

export async function GET(_request: Request, { params }: RouteContext) {
  let reviewer: Awaited<ReturnType<typeof requireSuperAdmin>>;
  try {
    reviewer = await requireSuperAdmin();
  } catch (error) {
    if (error instanceof AppError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    throw error;
  }

  const { tutorId, documentType: rawType } = await params;
  const parsedType = documentTypeSchema.safeParse(rawType);
  if (!parsedType.success) {
    return NextResponse.json({ error: "Document not found." }, { status: 404 });
  }
  const documentType = parsedType.data;
  const field = documentFields[documentType];

  const tutor = await prisma.tutorProfile.findUnique({
    where: { id: tutorId },
    select: {
      photoIdBlobPath: true,
      proofOfAddressBlobPath: true,
      cvBlobPath: true,
    },
  });
  const pathname = tutor?.[field];
  if (!pathname || !isTutorDocumentPath(pathname, tutorId, documentType)) {
    return NextResponse.json({ error: "Document not found." }, { status: 404 });
  }

  let blob: Awaited<ReturnType<typeof get>>;
  try {
    blob = await get(pathname, {
      access: "private",
      ...getTutorDocumentBlobOptions(),
      useCache: false,
    });
  } catch (error) {
    console.error("Private tutor document retrieval failed", { tutorId, documentType, error });
    return NextResponse.json(
      { error: "Private document storage is unavailable. Please try again later." },
      { status: 503 },
    );
  }

  if (!blob || blob.statusCode !== 200) {
    return NextResponse.json({ error: "Document not found." }, { status: 404 });
  }

  await logAudit({
    actorId: reviewer.id,
    action: "admin.tutor.document.view",
    resource: "TutorProfile",
    resourceId: tutorId,
    metadata: { documentType },
  });

  const extension = contentTypeExtensions[blob.blob.contentType];
  const contentType = extension ? blob.blob.contentType : "application/octet-stream";
  return new NextResponse(blob.stream, {
    headers: {
      "Cache-Control": "private, no-store, max-age=0",
      "Content-Disposition": `attachment; filename="${documentType}.${extension ?? "bin"}"`,
      "Content-Length": String(blob.blob.size),
      "Content-Type": contentType,
      "X-Content-Type-Options": "nosniff",
    },
  });
}
