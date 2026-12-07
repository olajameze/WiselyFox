export function assertDemoSeedEnvironment(environment: {
  nodeEnv?: string;
  vercelEnv?: string;
}): void {
  if (environment.nodeEnv === "production" || environment.vercelEnv === "production") {
    throw new Error("Demo data seeding is disabled in production.");
  }
}
