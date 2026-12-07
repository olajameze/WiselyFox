import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppError } from "@/shared/lib/errors";
import { get } from "@vercel/blob";
import { prisma } from "@/shared/lib/prisma";
import { GET } from "@/app/api/admin/tutors/[tutorId]/documents/[documentType]/route";

const mocks = vi.hoisted(() => ({
  requireSuperAdmin: vi.fn(),
  findUnique: vi.fn(),
  get: vi.fn(),
  logAudit: vi.fn(),
}));

vi.mock("@vercel/blob", () => ({ get: mocks.get }));
vi.mock("@/shared/lib/permissions", () => ({
  requireSuperAdmin: mocks.requireSuperAdmin,
}));
vi.mock("@/shared/lib/prisma", () => ({
  prisma: {
    tutorProfile: {
      findUnique: mocks.findUnique,
    },
  },
}));
vi.mock("@/server/services/audit.service", () => ({
  logAudit: mocks.logAudit,
}));
vi.mock("@/server/services/tutor-document-storage.service", () => ({
  TUTOR_DOCUMENT_TYPES: ["photoId", "proofOfAddress", "cv"],
  getTutorDocumentBlobOptions: () => ({ token: "private-store-token" }),
  isTutorDocumentPath: (path: string, tutorId: string, documentType: string) =>
    path.startsWith(`tutor-documents/${tutorId}/${documentType}/`),
}));

describe("private tutor document access", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("denies unauthenticated reviewers before reading document metadata", async () => {
    mocks.requireSuperAdmin.mockRejectedValue(new AppError("Unauthorized", "UNAUTHORIZED", 401));

    const response = await GET(new Request("https://example.test/document"), {
      params: Promise.resolve({ tutorId: "tutor_123", documentType: "photoId" }),
    });

    expect(response.status).toBe(401);
    expect(prisma.tutorProfile.findUnique).not.toHaveBeenCalled();
    expect(get).not.toHaveBeenCalled();
  });

  it("denies non-reviewers before reading document metadata", async () => {
    mocks.requireSuperAdmin.mockRejectedValue(new AppError("Super admin access required", "FORBIDDEN", 403));

    const response = await GET(new Request("https://example.test/document"), {
      params: Promise.resolve({ tutorId: "tutor_123", documentType: "photoId" }),
    });

    expect(response.status).toBe(403);
    expect(prisma.tutorProfile.findUnique).not.toHaveBeenCalled();
    expect(get).not.toHaveBeenCalled();
  });

  it("serves a private attachment only after reviewer authorization", async () => {
    mocks.requireSuperAdmin.mockResolvedValue({ id: "admin_123" });
    mocks.findUnique.mockResolvedValue({
      photoIdBlobPath:
        "tutor-documents/tutor_123/photoId/12345678-1234-1234-1234-123456789012.pdf",
      proofOfAddressBlobPath: null,
      cvBlobPath: null,
    });
    mocks.get.mockResolvedValue({
      statusCode: 200,
      stream: new ReadableStream(),
      blob: { contentType: "application/pdf", size: 12 },
    });
    mocks.logAudit.mockResolvedValue(undefined);

    const response = await GET(new Request("https://example.test/document"), {
      params: Promise.resolve({ tutorId: "tutor_123", documentType: "photoId" }),
    });

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store, max-age=0");
    expect(response.headers.get("content-disposition")).toBe('attachment; filename="photoId.pdf"');
    expect(get).toHaveBeenCalledWith(
      "tutor-documents/tutor_123/photoId/12345678-1234-1234-1234-123456789012.pdf",
      expect.objectContaining({ access: "private", token: "private-store-token", useCache: false }),
    );
    expect(mocks.logAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        actorId: "admin_123",
        action: "admin.tutor.document.view",
        metadata: { documentType: "photoId" },
      }),
    );
  });
});
