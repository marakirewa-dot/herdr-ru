const percent = (value) => typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 100;
const validReset = (value) => typeof value === "string" && Number.isFinite(Date.parse(value)) ? value : null;

export function codexGroups(snapshot) {
  const groups = Object.values(snapshot?.rateLimitsByLimitId ?? {});
  if (groups.length === 0 && snapshot?.rateLimits) groups.push(snapshot.rateLimits);
  return groups.map((group) => ({
    label: group.limitName || (group.limitId === "codex" || !group.limitId ? "Codex" : group.limitId),
    items: [group.primary, group.secondary].filter((w) => percent(w?.usedPercent)).map((w) => ({
      minutes: w.windowDurationMins,
      remaining: 100 - w.usedPercent,
      reset: Number.isFinite(w.resetsAt) && w.resetsAt > 0 ? validReset(new Date(w.resetsAt * 1000).toJSON()) : null,
    })).sort((a, b) => (a.minutes || 0) - (b.minutes || 0)),
  })).filter((group) => group.items.length > 0);
}

export function antigravityGroups(reply) {
  if (reply?.status !== "SUCCESS" || reply.command?.name !== "usage") return [];
  return (reply.command.data?.groups ?? []).map((g) => ({
    label: g.name === "Gemini Models" ? "Модели Gemini" : g.name === "Claude and GPT models" ? "Модели Claude и GPT" : g.name,
    items: (g.buckets ?? []).filter((b) => percent(b.remaining_fraction * 100) && typeof b.remaining_fraction === "number").map((b) => ({
      minutes: b.window === "5h" ? 300 : b.window === "weekly" ? 10080 : undefined,
      remaining: b.remaining_fraction * 100,
      reset: validReset(b.reset_time),
    })).sort((a, b) => (a.minutes || 0) - (b.minutes || 0)),
  })).filter((g) => g.items.length > 0);
}

export function zcodeGroups(reply) {
  if (reply?.status !== "ready" || !Array.isArray(reply.limits)) return [];
  const items = [];
  for (const [unit, number, minutes] of [[3, 5, 300], [6, 1, 10080]]) {
    const limit = reply.limits.find((item) => ["TOKENS_LIMIT", "CREDIT_LIMIT"].includes(item?.type) &&
      item.unit === unit && item.number === number && percent(item.percentage));
    if (!limit) continue;
    const reset = Number.isFinite(limit.nextResetTime) && limit.nextResetTime > 0
      ? validReset(new Date(limit.nextResetTime).toJSON()) : null;
    items.push({ minutes, remaining: 100 - limit.percentage, reset });
  }
  return items.length ? [{ label: "Z.ai Coding Plan", items }] : [];
}

export function windowName(minutes) {
  if (minutes === 300) return "5 часов";
  if (minutes === 10080) return "Неделя";
  if (Number.isInteger(minutes) && minutes > 0) return minutes % 60 === 0 ? minutes / 60 + " ч" : minutes + " мин";
  return "Текущий лимит";
}

export function moneyRows(balance) {
  if (balance?.status !== "ready") return [];
  const decimals = /^(?:-?\d+(?:\.\d*)?|-?\.\d+)(?:e[+-]?\d+)?$/i;
  return [
    ...(balance.value ?? []).map((wallet) => [wallet, "Основной баланс"]),
    ...(balance.bonusWallets ?? []).map((wallet) => [wallet, "Бонусный баланс"]),
  ].filter(([wallet]) => ["USD", "CNY"].includes(wallet?.currency) && typeof wallet.balance === "string"
    && decimals.test(wallet.balance) && Number.isFinite(Number(wallet.balance))).map(([wallet, title]) => ({
    title, currency: wallet.currency, amount: wallet.balance,
  }));
}

export function moneyLabel(amount) {
  if (Number(amount) === 0 && /^[+-]?0*(?:\.0*)?(?:e[+-]?\d+)?$/i.test(amount)) return "0";
  return amount.replace(/(\.\d*?[1-9])0+$|\.0+$/, "$1").replace(".", ",");
}
