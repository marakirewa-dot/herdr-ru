import { appHome, exec, readTextFile } from "herdr";
import { antigravityGroups, codexGroups, moneyRows, zcodeGroups } from "./normalize.js";

const mod = appHome() + "/mods/ru-limits";
const noData = "Аккаунт или квота недоступны на этой машине.";

function json(output) {
  if (output.code !== 0) throw new Error(noData);
  return JSON.parse(output.stdout.trim());
}

export async function localConfig() {
  try { return JSON.parse(await readTextFile(appHome() + "/ru-agent-paths.json") || "{}"); }
  catch { return {}; }
}

async function readCodex(target, paths) {
  let result;
  if (target) {
    const source = await readTextFile(mod + "/codex-rpc.py");
    result = await exec("python3", ["-c", source], { on: target, timeout: 15000 });
  } else {
    result = await exec(paths.node || "node", [mod + "/codex-rpc.cjs", paths.codex || "codex"], { timeout: 15000 });
  }
  const snapshot = json(result);
  const groups = codexGroups(snapshot);
  if (snapshot.error === "account-unavailable") return { message: "Codex не вернул квоту аккаунта на этой машине." };
  return groups.length ? { groups } : { message: noData };
}

async function readAntigravity(target, paths) {
  const result = await exec(target ? "agy" : paths.agy || "agy", ["--print", "/usage", "--output-format", "json"],
    { on: target, timeout: 18000 });
  const groups = antigravityGroups(json(result));
  return groups.length ? { groups } : { message: noData };
}

async function readDeepSeek(paths) {
  if (!paths.deepseek) return { message: "На этом ПК не найден DeepSeek Harness." };
  const reply = json(await exec(paths.node || "node",
    [mod + "/electron-node.cjs", paths.deepseek, mod + "/deepseek-balance.cjs"], { timeout: 18000 }));
  const wallets = moneyRows(reply);
  if (wallets.length) return { wallets };
  if (reply.status === "signed-out") return { message: "Войдите в DeepSeek Harness и обновите вкладку." };
  return { message: reply.status === "ready" ? "Harness не вернул кошельки в USD или CNY." : "Harness не вернул баланс." };
}

async function readZCode(target) {
  if (!target) return { message: "Выберите сервер с подключённой подпиской Z.ai. На ПК остатки есть в «Статистика использования» → «Личный тариф»." };
  const reply = await exec("sh", ["-c",
    'command="$HOME/.local/bin/herdr-zcode"; [ -x "$command" ] || exit 69; exec "$command" quota',
  ], { on: target, timeout: 26000 });
  if (reply.code === 69) return { message: "На этой машине ещё не установлен ZCode для Herdr." };
  const snapshot = json(reply);
  if (snapshot.status === "needs-login") return { message: "Войдите в Z.ai в терминале ZCode на этой машине и обновите остатки." };
  if (snapshot.status === "plan-unavailable") return { message: "Z.ai не вернул активный личный тариф для этого аккаунта." };
  if (snapshot.status !== "ready") return { message: "ZCode не смог обновить квоту аккаунта." };
  const groups = zcodeGroups(snapshot);
  return groups.length ? { groups } : { message: "Z.ai не вернул окна остатка за 5 часов и неделю." };
}

export async function loadProvider(id, target) {
  const paths = await localConfig();
  try {
    if (id === "codex") return await readCodex(target, paths);
    if (id === "agy") return await readAntigravity(target, paths);
    if (id === "deepseek") return await readDeepSeek(paths);
    if (id === "zcode") return await readZCode(target);
    return { message: noData };
  } catch {
    return { message: noData };
  }
}

export function openDesktop(path) {
  return exec("powershell.exe", [
    "-NoProfile", "-NonInteractive", "-Command", "Start-Process -FilePath '" + path.replaceAll("'", "''") + "'",
  ], { timeout: 8000 });
}
