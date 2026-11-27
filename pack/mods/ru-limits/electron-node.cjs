const { spawn } = require("node:child_process");

const [exe, script] = process.argv.slice(2);
const child = spawn(exe, [script], {
  windowsHide: true,
  env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" },
  stdio: ["ignore", "inherit", "ignore"],
});
const timer = setTimeout(() => child.kill(), 14000);
child.on("error", () => {
  clearTimeout(timer);
  process.exitCode = 1;
});
child.on("exit", (code) => {
  clearTimeout(timer);
  process.exitCode = code ?? 1;
});
