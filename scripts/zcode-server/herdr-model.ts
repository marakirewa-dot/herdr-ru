import {
  NodeModelSelectionConfigRepository,
  NodePersonalProviderConfigRepository,
} from "./packages/provider-node/src/index.js";

const filePath = process.env.ZCODE_PERSONAL_PROVIDER_CONFIG_FILE;
if (!filePath) throw new Error("Herdr ZCode provider configuration path is missing.");

const personalRepository = new NodePersonalProviderConfigRepository({
  filePath,
  pollingIntervalMs: false,
});
const models = new NodeModelSelectionConfigRepository({ personalRepository });
const desired = { providerId: "account:zai-individual-coding-plan", modelId: "GLM-5.4" };

try {
  const current = await models.read();
  if (current?.providerId !== desired.providerId || current.modelId !== desired.modelId) {
    await models.saveConfiguredDefault(desired);
  }
} finally {
  models.dispose();
  personalRepository.dispose();
}
