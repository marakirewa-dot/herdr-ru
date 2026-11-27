const { spawn } = require("node:child_process");
const { createInterface } = require("node:readline");

const env = { ...process.env };
for (const key of ["CODEX_APP_RUNTIME_CLI_PATH", "CODEX_APP_TOOLS_PIPE_PATH",
  "CODEX_WINDOWS_REGISTERED_CORE", "CODEX_WINDOWS_SANDBOX_PACKAGE_FAMILY",
  "CODEX_THREAD_ID", "CODEX_SESSION_ID", "CODEX_PERMISSION_PROFILE", "CODEX_CI"]) delete env[key];

const child = spawn(process.argv[2] || "codex", ["app-server", "--listen", "stdio://"], {
  windowsHide: true, env, stdio: ["pipe", "pipe", "ignore"],
});
const lines = createInterface({ input: child.stdout });
const write = (event) => child.stdin.write(JSON.stringify(event) + "\n");
let finished = false;
const timer = setTimeout(() => finish({ error: "timeout" }), 12500);
function finish(result) {
  if (finished) return;
  finished = true;
  clearTimeout(timer);
  console.log(JSON.stringify(result));
  lines.close();
  child.stdin.end();
  child.kill();
}
child.stdin.on("error", () => finish({ error: "closed" }));
child.on("error", () => finish({ error: "unavailable" }));
child.on("exit", () => finish({ error: "closed" }));
lines.on("line", (line) => {
  let message;
  try { message = JSON.parse(line); } catch { return; }
  if (message.id === 1 && !message.error) {
    write({ method: "initialized" });
    write({ id: 2, method: "account/rateLimits/read" });
  } else if (message.id === 2 && message.result) {
    finish(message.result);
  } else if (message.error && (message.id === 1 || message.id === 2)) {
    finish({ error: "account-unavailable" });
  }
});
write({ id: 1, method: "initialize", params: {
  clientInfo: { name: "herdr-ru", title: "Herdr RU", version: "0.1.0" },
} });
