import { beforeEach, describe, expect, it, vi } from "vitest";
import { requireTutorBookingIdentity } from "@/shared/lib/permissions";

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  parentProfileFindUnique: vi.fn(),
  childProfileFindFirst: vi.fn(),
}));

vi.mock("react", () => ({ cache: (callback: unknown) => callback }));
vi.mock("@/features/auth/auth", () => ({ auth: mocks.auth }));
vi.mock("@/shared/lib/env", () => ({ getSuperAdminEmails: () => [] }));
vi.mock("@/shared/lib/prisma", () => ({
  prisma: {
    parentProfile: { findUnique: mocks.parentProfileFindUnique },
    childProfile: { findFirst: mocks.childProfileFindFirst },
  },
}));

describe("requireTutorBookingIdentity", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("allows a self-managed learner only when their learner profile belongs to their account", async () => {
    mocks.auth.mockResolvedValue({
      user: { id: "adult_user_1", role: "CHILD" },
    });
    mocks.childProfileFindFirst.mockResolvedValue({
      id: "adult_learner_1",
      parentId: "adult_parent_1",
    });

    await expect(requireTutorBookingIdentity()).resolves.toMatchObject({
      parentProfileId: "adult_parent_1",
      selfLearnerId: "adult_learner_1",
      user: { id: "adult_user_1" },
    });
    expect(mocks.childProfileFindFirst).toHaveBeenCalledWith({
      where: {
        userId: "adult_user_1",
        parent: { userId: "adult_user_1" },
      },
      select: { id: true, parentId: true },
    });
  });

  it("rejects a household child without a self-owned learner profile", async () => {
    mocks.auth.mockResolvedValue({
      user: { id: "minor_user_1", role: "CHILD" },
    });
    mocks.childProfileFindFirst.mockResolvedValue(null);

    await expect(requireTutorBookingIdentity()).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  });

  it("returns the parent profile for a parent account", async () => {
    mocks.auth.mockResolvedValue({
      user: { id: "parent_user_1", role: "PARENT" },
    });
    mocks.parentProfileFindUnique.mockResolvedValue({ id: "parent_1" });

    await expect(requireTutorBookingIdentity()).resolves.toMatchObject({
      parentProfileId: "parent_1",
      selfLearnerId: null,
      user: { id: "parent_user_1" },
    });
    expect(mocks.childProfileFindFirst).not.toHaveBeenCalled();
  });
});
