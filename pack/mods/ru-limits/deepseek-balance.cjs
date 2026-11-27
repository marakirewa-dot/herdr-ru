const { createRequire } = require("node:module");
const path = require("node:path");

// Run with the installed Harness Electron runtime. Its account service owns
// the signed-in session and exposes only the wallet projection used here.
async function balance() {
  const root = path.join(path.dirname(process.execPath), "resources", "app.asar");
  const use = createRequire(path.join(root, "dsh", "package.json"));
  const { Context } = use("@deepseek-ai/cordis");
  const { LocalCredentialProvider } = use("@deepseek-ai/dsh-credentials-local");
  const { AuthorizationService } = use("@deepseek-ai/dsh-authorization");
  const { DeepSeekAccount } = use("@deepseek-ai/dsh-deepseek-account");

  const ctx = new Context();
  ctx.plugin(LocalCredentialProvider, { watch: false });
  ctx.plugin(AuthorizationService);
  ctx.plugin(DeepSeekAccount, { desktopPlatform: "win32" });
  for (let attempt = 0; attempt < 50 && !ctx.get("deepseekAccount"); attempt++) {
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  const service = ctx.get("deepseekAccount");
  if (!service) return { status: "unavailable" };
  const answer = await service.getBalance({
    version: use(path.join(root, "package.json")).version,
    locale: "en-US",
    timezoneOffsetSeconds: -60 * new Date().getTimezoneOffset(),
  });
  if (!answer) return { status: "signed-out" };
  if (answer.status !== "ready") return { status: "unavailable" };
  const wallet = ({ currency, balance }) => ({ currency, balance });
  return {
    status: "ready",
    value: answer.value.map(wallet),
    bonusWallets: answer.bonusWallets.map(wallet),
  };
}

let finished = false;
function finish(result) {
  if (finished) return;
  finished = true;
  clearTimeout(timer);
  process.stdout.write(JSON.stringify(result) + "\n", () => process.exit(0));
}
const timer = setTimeout(() => finish({ status: "unavailable" }), 12000);
balance().then(finish, () => finish({ status: "unavailable" }));
