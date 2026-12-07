import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TutorVerificationStatus } from "@prisma/client";
import { prisma } from "@/shared/lib/prisma";
import { del } from "@vercel/blob";
import { processTutorDocumentRetention } from "@/server/services/tutor-document-retention.service";

const mocks = vi.hoisted(() => ({
  findMany: vi.fn(),
  updateMany: vi.fn(),
  del: vi.fn(),
}));

vi.mock("@vercel/blob", () => ({ del: mocks.del }));
vi.mock("@/shared/lib/prisma", () => ({
  prisma: {
    tutorProfile: {
      findMany: mocks.findMany,
      updateMany: mocks.updateMany,
    },
  },
}));
vi.mock("@/server/services/tutor-document-storage.service", () => ({
  getTutorDocumentBlobOptions: () => ({ token: "private-store-token" }),
  isTutorDocumentPath: (path: string, tutorId: string, documentType: string) =>
    path.startsWith(`tutor-documents/${tutorId}/${documentType}/`),
}));

describe("tutor document retention", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.findMany.mockResolvedValue([]);
    mocks.updateMany.mockResolvedValue({ count: 1 });
    mocks.del.mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("deletes private files only after the 48-hour decision threshold and preserves verification status", async () => {
    const now = new Date("2026-12-10T12:00:00.000Z");
    const decisionAt = new Date(now.getTime() - 48 * 60 * 60 * 1000);
    mocks.findMany.mockResolvedValue([
      {
        id: "tutor_123",
        verificationStatus: TutorVerificationStatus.VERIFIED,
        verificationDecisionAt: decisionAt,
        cvBlobPath: "tutor-documents/tutor_123/cv/12345678-1234-1234-1234-123456789012.pdf",
        photoIdBlobPath: null,
        proofOfAddressBlobPath:
          "tutor-documents/tutor_123/proofOfAddress/12345678-1234-1234-1234-123456789012.pdf",
      },
    ]);

    const deleted = await processTutorDocumentRetention(now);

    expect(deleted).toBe(2);
    expect(mocks.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          verificationDecisionAt: { lte: decisionAt },
        }),
      }),
    );
    expect(del).toHaveBeenCalledWith(
      [
        "tutor-documents/tutor_123/cv/12345678-1234-1234-1234-123456789012.pdf",
        "tutor-documents/tutor_123/proofOfAddress/12345678-1234-1234-1234-123456789012.pdf",
      ],
      { token: "private-store-token" },
    );
    expect(prisma.tutorProfile.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: "tutor_123",
          cvBlobPath:
            "tutor-documents/tutor_123/cv/12345678-1234-1234-1234-123456789012.pdf",
          photoIdBlobPath: null,
          proofOfAddressBlobPath:
            "tutor-documents/tutor_123/proofOfAddress/12345678-1234-1234-1234-123456789012.pdf",
        }),
        data: {
          cvBlobPath: null,
          photoIdBlobPath: null,
          proofOfAddressBlobPath: null,
        },
      }),
    );
  });

  it("leaves files alone until they meet the cutoff query", async () => {
    const now = new Date("2026-12-10T12:00:00.000Z");

    expect(await processTutorDocumentRetention(now)).toBe(0);
    expect(del).not.toHaveBeenCalled();
    expect(prisma.tutorProfile.updateMany).not.toHaveBeenCalled();
  });

  it("deletes documents after a suspension decision", async () => {
    const now = new Date("2026-12-10T12:00:00.000Z");
    const decisionAt = new Date(now.getTime() - 48 * 60 * 60 * 1000);
    mocks.findMany.mockResolvedValue([
      {
        id: "tutor_123",
        verificationStatus: TutorVerificationStatus.SUSPENDED,
        verificationDecisionAt: decisionAt,
        cvBlobPath: null,
        photoIdBlobPath:
          "tutor-documents/tutor_123/photoId/12345678-1234-1234-1234-123456789012.jpg",
        proofOfAddressBlobPath: null,
      },
    ]);

    expect(await processTutorDocumentRetention(now)).toBe(1);
    expect(prisma.tutorProfile.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          verificationStatus: {
            in: [
              TutorVerificationStatus.VERIFIED,
              TutorVerificationStatus.REJECTED,
              TutorVerificationStatus.SUSPENDED,
            ],
          },
        }),
      }),
    );
  });

  it("surfaces deletion failures without clearing the database paths", async () => {
    mocks.findMany.mockResolvedValue([
      {
        id: "tutor_123",
        verificationStatus: TutorVerificationStatus.REJECTED,
        verificationDecisionAt: new Date("2026-12-08T12:00:00.000Z"),
        cvBlobPath: "tutor-documents/tutor_123/cv/12345678-1234-1234-1234-123456789012.pdf",
        photoIdBlobPath: null,
        proofOfAddressBlobPath: null,
      },
    ]);
    mocks.del.mockRejectedValue(new Error("storage unavailable"));
    vi.spyOn(console, "error").mockImplementation(() => {});

    await expect(processTutorDocumentRetention(new Date("2026-12-10T12:00:00.000Z"))).rejects.toThrow(
      "Could not complete private document retention",
    );
    expect(prisma.tutorProfile.updateMany).not.toHaveBeenCalled();
  });

  it("does not delete a private path belonging to another tutor", async () => {
    mocks.findMany.mockResolvedValue([
      {
        id: "tutor_123",
        verificationStatus: TutorVerificationStatus.REJECTED,
        verificationDecisionAt: new Date("2026-12-08T12:00:00.000Z"),
        cvBlobPath:
          "tutor-documents/tutor_456/cv/12345678-1234-1234-1234-123456789012.pdf",
        photoIdBlobPath: null,
        proofOfAddressBlobPath: null,
      },
    ]);
    vi.spyOn(console, "error").mockImplementation(() => {});

    await expect(processTutorDocumentRetention(new Date("2026-12-10T12:00:00.000Z"))).rejects.toThrow(
      "Could not complete private document retention",
    );
    expect(del).not.toHaveBeenCalled();
    expect(prisma.tutorProfile.updateMany).not.toHaveBeenCalled();
  });
});
