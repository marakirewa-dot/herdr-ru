const writeResult = process.stdout.write.bind(process.stdout);
process.stdout.write = process.stderr.write.bind(process.stderr);
Object.assign(globalThis, { __ZCODE_VERSION__: "4.0.0" });

// Use ZCode's own account and usage services. Only model windows leave the process.
async function readQuota() {
  const zcodeBuiltinProviderConfigFilePath = process.env.ZCODE_BUILTIN_PROVIDER_CONFIG_FILE;
  if (!zcodeBuiltinProviderConfigFilePath) return { status: "unavailable" };
  const [{ IOAuthService }, { IUsageStatsService }, { disposeServiceResourcesAndWait }, { createStdioServices }] = await Promise.all([
    import("./packages/services/src/oauth/oauth.js"),
    import("./packages/services/src/usage-stats/usageStats.js"),
    import("./packages/services/src/node.js"),
    import("./packages/server/src/stdioServices.js"),
  ]);
  const { services } = await createStdioServices({ zcodeBuiltinProviderConfigFilePath });
  try {
    if (!await services.get(IOAuthService).getActiveProvider()) return { status: "needs-login" };
    const snapshot = await services.get(IUsageStatsService).getCodingPlanUsageSnapshot({
      range: "today",
      preferredProviderId: "account:zai-individual-coding-plan",
      accountAccess: {
        type: "zhipu-account",
        family: "zai",
        planKind: "individual-coding-plan",
      },
    });
    if (!snapshot.quota) return { status: "plan-unavailable" };
    const limits = snapshot.quota.limits
      .filter((limit) => limit.type === "TOKENS_LIMIT" || limit.type === "CREDIT_LIMIT")
      .map(({ type, unit, number, percentage, nextResetTime }) => ({ type, unit, number, percentage, nextResetTime }));
    return { status: "ready", limits };
  } finally {
    await disposeServiceResourcesAndWait(services);
  }
}

try {
  writeResult(JSON.stringify(await readQuota()) + "\n");
} catch {
  writeResult(JSON.stringify({ status: "unavailable" }) + "\n");
}
