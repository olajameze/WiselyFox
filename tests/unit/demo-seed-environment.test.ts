import { describe, expect, it } from "vitest";
import { assertDemoSeedEnvironment } from "@/shared/lib/demo-seed-environment";

describe("demo seed environment", () => {
  it("allows local and test environments", () => {
    expect(() => assertDemoSeedEnvironment({ nodeEnv: "development" })).not.toThrow();
    expect(() => assertDemoSeedEnvironment({ nodeEnv: "test" })).not.toThrow();
    expect(() => assertDemoSeedEnvironment({})).not.toThrow();
  });

  it("rejects production environments before seeding", () => {
    expect(() => assertDemoSeedEnvironment({ nodeEnv: "production" })).toThrow(
      "Demo data seeding is disabled in production.",
    );
    expect(() => assertDemoSeedEnvironment({ vercelEnv: "production" })).toThrow(
      "Demo data seeding is disabled in production.",
    );
  });
});
