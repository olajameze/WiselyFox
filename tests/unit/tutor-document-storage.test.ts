import { describe, expect, it } from "vitest";
import {
  detectTutorDocumentContent,
  getTutorDocumentPath,
  isTutorDocumentPath,
} from "@/server/services/tutor-document-storage.service";

describe("private tutor document storage", () => {
  it("detects PDF files from their signature and limits CVs to PDF", () => {
    const pdf = Buffer.from("%PDF-1.7");
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

    expect(detectTutorDocumentContent(pdf, "cv")).toEqual({
      contentType: "application/pdf",
      extension: "pdf",
    });
    expect(detectTutorDocumentContent(png, "cv")).toBeNull();
    expect(detectTutorDocumentContent(png, "photoId")).toEqual({
      contentType: "image/png",
      extension: "png",
    });
  });

  it("rejects unrecognized document bytes", () => {
    expect(detectTutorDocumentContent(Buffer.from("not a document"), "proofOfAddress")).toBeNull();
  });

  it("creates and validates a document path scoped to its tutor and document type", () => {
    const path = getTutorDocumentPath("tutor_123", "photoId", "jpg");

    expect(isTutorDocumentPath(path, "tutor_123", "photoId")).toBe(true);
    expect(isTutorDocumentPath(path, "tutor_456", "photoId")).toBe(false);
    expect(isTutorDocumentPath(path, "tutor_123", "proofOfAddress")).toBe(false);
    expect(isTutorDocumentPath("../other/document.pdf", "tutor_123", "photoId")).toBe(false);
  });
});
