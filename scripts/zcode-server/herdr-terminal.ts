import { access } from "node:fs/promises";
import type { ProviderRuntimeHeadersPort } from "./apps/zcode-cli/packages/core/src/runtime/types.js";

const version = "4.0.0";
const providerId = "account:zai-individual-coding-plan";
const modelId = "GLM-5.4";
const accountAccess = { type: "zhipu-account", family: "zai", planKind: "individual-coding-plan" } as const;
Object.assign(globalThis, { __ZCODE_VERSION__: version });

const [
  { createStdioServices },
  { disposeServiceResourcesAndWait, getAccountRequestAuthService },
  { getAppConfigDir },
  { IProviderSettingsService },
  { resolveZCodeBuiltinCachePaths, resolveZCodeBuiltinClientPlatform },
  { run },
  { startProcessProviderRegistryRuntime },
] = await Promise.all([
  import("./packages/server/src/stdioServices.js"),
  import("./packages/services/src/node.js"),
  import("./packages/services/src/paths.js"),
  import("./packages/services/src/model-provider/providerFacadeServices.js"),
  import("./packages/provider-node/src/zcode-builtin-cache-paths.js"),
  import("./apps/zcode-cli/packages/cli/src/run.js"),
  import("./apps/zcode-cli/packages/bootstrap/src/app/process-provider-registry-runtime.js"),
]);

const bundledCatalog = process.env.ZCODE_BUILTIN_PROVIDER_CONFIG_FILE;
if (!bundledCatalog) throw new Error("ZCode provider catalog is missing.");
const originalWrite = process.stdout.write;
process.stdout.write = process.stderr.write.bind(process.stderr);
const { services } = await createStdioServices({ zcodeBuiltinProviderConfigFilePath: bundledCatalog });
try {
  const settings = services.get(IProviderSettingsService);
  const hasModel = (view: Awaited<ReturnType<typeof settings.getView>>) =>
    view.providers.some((provider) => provider.providerId === providerId &&
      provider.models.some((model) => model.modelId === modelId));
  if (!hasModel(await settings.getView()) && !hasModel(await settings.refresh("herdr-launch"))) {
    throw new Error("GLM-5.4 is unavailable in the current Z.ai Coding Plan catalog.");
  }

  const { activeFilePath } = resolveZCodeBuiltinCachePaths({
    environmentConfigRoot: getAppConfigDir(),
    platform: resolveZCodeBuiltinClientPlatform(),
    appVersion: version,
    zcodeEndpointOrigin: "https://zcode.z.ai",
  });
  await access(activeFilePath);
  process.env.ZCODE_BUILTIN_PROVIDER_CONFIG_FILE = activeFilePath;
  const auth = getAccountRequestAuthService(services);
  if (!auth) throw new Error("ZCode account service is unavailable.");
  process.stdout.write = originalWrite;

  const argv = process.argv.slice(2);
  process.exitCode = await run({ argv, stdin: process.stdin, stdout: process.stdout, stderr: process.stderr }, {
    async startProcessProviderRegistryRuntime(env, options) {
      const registry = await startProcessProviderRegistryRuntime(env, options);
      const other = registry.providerRuntimeHeadersPort;
      const providerRuntimeHeadersPort: ProviderRuntimeHeadersPort = {
        shouldRefreshBeforeModelRequest(input) {
          return input.providerId === providerId || (other?.shouldRefreshBeforeModelRequest?.(input) ?? false);
        },
        async refreshBeforeModelRequest(input) {
          if (input.providerId !== providerId) {
            return other?.refreshBeforeModelRequest(input) ?? { headersApplied: false };
          }
          input.abortSignal?.throwIfAborted();
          const requestAuth = await auth.resolveCurrent({
            providerId,
            modelId: input.modelId,
            accountAccess,
            expectedAccountScope: input.expectedAccountScope,
            rejectedProjectTokenFingerprint: input.rejectedProjectTokenFingerprint,
            reason: input.reason,
          });
          input.abortSignal?.throwIfAborted();
          return { headersApplied: true, requestAuth };
        },
      };
      return { ...registry, providerRuntimeHeadersPort };
    },
  });
} finally {
  process.stdout.write = originalWrite;
  await disposeServiceResourcesAndWait(services);
}
