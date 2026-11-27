import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { parse } from "acorn";
import { antigravityGroups, codexGroups, moneyLabel, moneyRows, zcodeGroups } from "../pack/mods/ru-limits/normalize.js";
import { commandsByAgent, identifyAgent } from "../pack/mods/ru-agent/commands.js";

const read = (path) => readFileSync(new URL("../" + path, import.meta.url), "utf8").replaceAll("\r\n", "\n");
const reset = "2026-11-28T03:00:00.000Z";

test("Codex keeps a weekly-only response and orders both windows when present", () => {
  const weekly = { usedPercent: 20, windowDurationMins: 10080, resetsAt: Date.parse(reset) / 1000 };
  const fiveHours = { usedPercent: 10, windowDurationMins: 300 };
  const groups = (primary, secondary) => codexGroups({ rateLimits: { limitId: "codex", primary, secondary } });
  assert.deepEqual(groups(weekly, null), [{ label: "Codex", items: [{ minutes: 10080, remaining: 80, reset }] }]);
  assert.deepEqual(groups(weekly, fiveHours)[0].items.map((item) => item.minutes), [300, 10080]);
  assert.deepEqual(groups({ windowDurationMins: 300, usedPercent: -1 }, null), []);
});

test("Antigravity maps the provider's remaining fractions and reset times", () => {
  const reply = { status: "SUCCESS", command: { name: "usage", data: { groups: [{
    name: "Gemini Models",
    buckets: [
      { window: "weekly", remaining_fraction: 0.875, reset_time: reset },
      { window: "5h", remaining_fraction: 0, reset_time: "invalid" },
      { window: "5h", remaining_fraction: "0.3" },
    ],
  }] } } };
  assert.deepEqual(antigravityGroups(reply), [{ label: "Модели Gemini", items: [
    { minutes: 300, remaining: 0, reset: null },
    { minutes: 10080, remaining: 87.5, reset },
  ] }]);
  assert.deepEqual(antigravityGroups({ ...reply, status: "FAILED" }), []);
});

test("Harness keeps distinct currency wallets and represents an exact zero", () => {
  assert.deepEqual(moneyRows({
    status: "ready", value: [{ currency: "USD", balance: "0E-16" }],
    bonusWallets: [{ currency: "CNY", balance: "2.2500" }, { currency: "USD", balance: "unavailable" }],
  }), [
    { title: "Основной баланс", currency: "USD", amount: "0E-16" },
    { title: "Бонусный баланс", currency: "CNY", amount: "2.2500" },
  ]);
  assert.equal(moneyLabel("0E-16"), "0");
  assert.equal(moneyLabel("2.2500"), "2,25");
  assert.deepEqual(moneyRows(null), []);
});

test("ZCode shows only confirmed 5-hour and weekly model quota windows", () => {
  const weekly = { type: "CREDIT_LIMIT", unit: 6, number: 1, percentage: 12, nextResetTime: Date.parse(reset) };
  const short = { type: "TOKENS_LIMIT", unit: 3, number: 5, percentage: 100, nextResetTime: 0 };
  const tools = { ...short, type: "TIME_LIMIT", percentage: 5 };
  assert.deepEqual(zcodeGroups({ status: "ready", limits: [tools, weekly, short] }), [{
    label: "Z.ai Coding Plan", items: [
      { minutes: 300, remaining: 0, reset: null },
      { minutes: 10080, remaining: 88, reset },
    ],
  }]);
  assert.deepEqual(zcodeGroups({ status: "ready", limits: [tools, weekly] })[0].items.map((item) => item.minutes), [10080]);
  assert.deepEqual(zcodeGroups({ status: "needs-login", limits: [short] }), []);
});

test("Russian aliases map to provider-specific commands", () => {
  const alias = (agent, name) => commandsByAgent[agent].find(([value]) => value === name)?.[1];
  assert.equal(alias("codex", "/статус"), "/status");
  assert.equal(alias("agy", "/лимиты"), "/usage");
  assert.equal(alias("opencode", "/модели"), "/models");
  assert.equal(alias("zcode", "/вход"), "/login");
  assert.equal(identifyAgent("zcode.cjs"), "zcode");
  assert.equal(identifyAgent("PowerShell"), null);
  for (const commands of Object.values(commandsByAgent)) {
    assert.equal(new Set(commands.map(([name]) => name)).size, commands.length);
  }
});

test("all translated native modules match the manifest and parse as JavaScript", () => {
  const manifest = JSON.parse(read("pack/manifest.json"));
  assert.equal(manifest.upstreamVersion, "0.1.18");
  assert.ok(manifest.files.length > 20);
  for (const { path, translated } of manifest.files) {
    const content = read("pack/native/" + path);
    assert.equal(createHash("sha256").update(content).digest("hex"), translated, path);
    assert.doesNotThrow(() => parse(content, { ecmaVersion: "latest", sourceType: "module" }), path);
  }
});
