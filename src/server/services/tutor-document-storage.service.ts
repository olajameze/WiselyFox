import { randomUUID } from "crypto";
import { env } from "@/shared/lib/env";
import {
  TUTOR_DOCUMENT_TYPES,
  type TutorDocumentType,
} from "@/features/tutors/lib/tutor-document-policy";

export { TUTOR_DOCUMENT_TYPES, type TutorDocumentType };

export type TutorDocumentContent = {
  contentType: "application/pdf" | "image/jpeg" | "image/png" | "image/webp";
  extension: "pdf" | "jpg" | "png" | "webp";
};

const signatures: TutorDocumentContent[] = [
  { contentType: "application/pdf", extension: "pdf" },
  { contentType: "image/jpeg", extension: "jpg" },
  { contentType: "image/png", extension: "png" },
  { contentType: "image/webp", extension: "webp" },
];

export function detectTutorDocumentContent(
  bytes: Uint8Array,
  documentType: TutorDocumentType,
): TutorDocumentContent | null {
  const isPdf = bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 &&
    bytes[3] === 0x46 && bytes[4] === 0x2d;
  const isJpeg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  const pngSignature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  const isPng = pngSignature.every((byte, index) => bytes[index] === byte);
  const isWebp =
    bytes.length >= 12 &&
    String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" &&
    String.fromCharCode(...bytes.slice(8, 12)) === "WEBP";

  const detected = isPdf
    ? signatures[0]
    : isJpeg
      ? signatures[1]
      : isPng
        ? signatures[2]
        : isWebp
          ? signatures[3]
          : null;

  return documentType === "cv" && detected?.contentType !== "application/pdf"
    ? null
    : detected;
}

export function getTutorDocumentPath(
  tutorId: string,
  documentType: TutorDocumentType,
  extension: TutorDocumentContent["extension"],
): string {
  return `tutor-documents/${tutorId}/${documentType}/${randomUUID()}.${extension}`;
}

export function isTutorDocumentPath(
  pathname: string,
  tutorId: string,
  documentType: TutorDocumentType,
): boolean {
  const prefix = `tutor-documents/${tutorId}/${documentType}/`;
  const filename = pathname.startsWith(prefix) ? pathname.slice(prefix.length) : "";
  const isOwnedDocument =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(pdf|jpg|png|webp)$/i.test(
      filename,
    );
  return isOwnedDocument && (documentType !== "cv" || filename.endsWith(".pdf"));
}

export function getTutorDocumentBlobOptions():
  | { token: string }
  | { storeId: string } {
  const token = env.TUTOR_DOCUMENTS_BLOB_READ_WRITE_TOKEN;
  if (token) return { token };

  const storeId = env.TUTOR_DOCUMENTS_BLOB_STORE_ID;
  if (storeId && process.env.VERCEL_OIDC_TOKEN) return { storeId };

  throw new Error(
    "Private tutor document storage is not configured. Connect a private Blob store or set TUTOR_DOCUMENTS_BLOB_READ_WRITE_TOKEN.",
  );
}

