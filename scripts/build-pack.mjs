import * as fs from "node:fs";
import * as path from "node:path";
import { createHash } from "node:crypto";
import { parse } from "acorn";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const upstream = process.argv[2];
if (!upstream) throw new Error("Usage: npm run build -- <Herdr v0.1.18 checkout>");
const fromRoot = (...parts) => path.join(root, ...parts);
const normal = (value) => value.replaceAll("\r\n", "\n");
const sha = (value) => createHash("sha256").update(normal(value)).digest("hex");
const listStrings = process.argv.includes("--list");

function readDictionary() {
  const rows = fs.readFileSync(fromRoot("locale", "ru.tsv"), "utf8").split(/\r?\n/);
  const values = new Map();
  for (const row of rows) {
    if (!row || row.startsWith("#")) continue;
    const index = row.indexOf("\t");
    if (index < 0) throw new Error("Expected key and translation: " + row);
    values.set(row.slice(0, index), row.slice(index + 1));
  }
  return values;
}

const dictionary = readDictionary();
const commandLabels = JSON.parse(fs.readFileSync(fromRoot("locale", "commands.json"), "utf8"));
const paletteGroups = ["Recent", "Tab", "Pane", "Space", "Layout", "Terminal", "Agent", "Window", "Mod", "App"];
const literalSamples = new Set();
const actions = new Set([
  "run", "shared", "setShared", "prop", "readTextFile", "writeTextFile",
  "svg", "image", "playSound", "listen", "includes", "startsWith", "endsWith",
  "id", "get", "matches", "on", "case", "split", "import",
]);

function shouldTranslate(node, parent, role) {
  if (!parent) return true;
  if (role === "key" || parent.type.startsWith("Import") || parent.type === "ExportNamedDeclaration") return false;
  if (parent.type === "BinaryExpression" && /^(===?|!==?|<=?|>=?)$/.test(parent.operator)) return false;
  if (parent.type === "SwitchCase" && role === "test") return false;
  if (parent.type === "MemberExpression" || parent.type === "AssignmentExpression" && role === "left") return false;
  if (parent.type === "Property" && ["id", "kind", "icon", "command", "section", "mod", "name"].includes(parent.key.name)) {
    return parent.key.name === "name" && /[ ]/.test(node.value);
  }
  if (parent.type === "CallExpression") {
    const target = parent.callee.name ?? parent.callee.property?.name;
    if (actions.has(target) && parent.arguments[0] === node) return false;
  }
  return true;
}

function translate(source, relative) {
  const tree = parse(source, { ecmaVersion: "latest", sourceType: "module" });
  const changes = [];
  const scan = (node, parent, role) => {
    if (!node || typeof node.type !== "string") return;
    if (node.type === "Literal" && typeof node.value === "string" && shouldTranslate(node, parent, role)) {
      const value = node.value;
      if (listStrings && /[a-z]/i.test(value) && value.length > 2 && (/^[A-Z]/.test(value) || value.includes(" "))) {
        literalSamples.add(value.replaceAll("\n", " ").trim());
      }
      const groupId = relative === "frame/palette/main.js" && paletteGroups.includes(value);
      if (dictionary.has(value) && !groupId) changes.push([node.start, node.end, JSON.stringify(dictionary.get(value))]);
    }
    if (node.type === "TemplateElement" && node.value.cooked) {
      const value = node.value.cooked;
      const trimmed = value.trim();
      if (listStrings && /[a-z]/i.test(trimmed) && trimmed.length > 2 && (/^[A-Z]/.test(trimmed) || trimmed.includes(" "))) {
        literalSamples.add(trimmed.replaceAll("\n", " "));
      }
      const ru = dictionary.get(value) ?? (dictionary.has(trimmed) ? value.replace(trimmed, dictionary.get(trimmed)) : undefined);
      if (ru !== undefined) {
        changes.push([node.start, node.end, ru.replaceAll("\\", "\\\\").replaceAll("`", "\\`").replaceAll("${", "\\${")]);
      }
    }
    for (const [childRole, child] of Object.entries(node)) {
      if (Array.isArray(child)) child.forEach((entry) => scan(entry, node, childRole));
      else if (child && typeof child === "object") scan(child, node, childRole);
    }
  };
  scan(tree, null, null);
  let output = source;
  for (const [start, end, replacement] of changes.sort((a, b) => b[0] - a[0])) {
    output = output.slice(0, start) + replacement + output.slice(end);
  }
  return output;
}

function customize(relative, source) {
  if (relative === "mods/tabs/main.js") {
    const anchor = /(\s*\.when\(enabled\.includes\("changes"\).*?\n)/;
    if (!anchor.test(source)) throw new Error("Unsupported tab bar source");
    return source.replace(anchor, "$1" + [
      ["ru-agent", "Команды", 'run("mod.open", { name: "ru-agent" })'],
      ["ru-mods", "Моды", 'toolTab("Моды", "ru-mods")'],
      ["ru-limits", "Лимиты", 'toolTab("Лимиты", "ru-limits")'],
    ].map(([id, label, action]) =>
      `      .child(h_flex().id("${id}").h(26).px(7).items_center().rounded(6).cursor_pointer().text_size(12).text_color(t.dim).hover(s => s.bg(t.hover).text_color(t.foreground)).on_click(() => ${action}).child("${label}"))\n`
    ).join("")).replace("function find(node, id)", [
      "function toolTab(name, mod) {",
      "  const space = spaces().find(item => item.active);",
      "  const tab = space?.tabs.find(item => panes().some(pane => pane.tab === item.id && pane.mod === mod));",
      "  return tab ? run('tab.select', { id: tab.id }) : run('tab.new', { name, mod, props: { machine: space?.machine ?? null } });",
      "}",
      "",
      "function find(node, id)",
    ].join("\n"));
  }
  if (relative === "frame/palette/main.js") {
    const groupLabels = Object.fromEntries(paletteGroups.map((key) => [key, dictionary.get(key) ?? key]));
    const header = "const ruCommandLabels = " + JSON.stringify(commandLabels) + ";\n"
      + "const ruGroupLabels = " + JSON.stringify(groupLabels) + ";\n";
    return header + source
      .replace(/\bcommands\(\)/g, '(commands().map(c => ({ ...c, about: ruCommandLabels[c.name] ?? c.about })))')
      .replace(".child(r.head)", ".child(ruGroupLabels[r.head] ?? r.head)")
      .replace('title: `${verb.replace(/_/g, " ")} ${noun}`', 'title: ruCommandLabels[name] ?? `${verb.replace(/_/g, " ")} ${noun}`')
      .replace('`Focus pane ${d}`', '`Перейти к панели ${ruDirection[d]}`')
      .replace('`Swap pane ${d}`', '`Поменять с панелью ${ruDirection[d]}`')
      .replace("const NAMED", 'const ruDirection = { left: "слева", right: "справа", up: "сверху", down: "снизу" };\nconst NAMED');
  }
  if (relative === "mods/new-menu/main.js") return addAccountLaunchers(source);
  if (relative === "mods/pane/main.js") {
    return source.replace("const name = p.name ||", 'const name = p.name || ({ "ru-limits": "Лимиты", "ru-mods": "Моды" })[p.mod] ||');
  }
  if (relative === "mods/agents/main.js") {
    return source.replace('`${m}m`', '`${m} мин`').replace('`${h}h`', '`${h} ч`')
      .replace('`${Math.floor(h / 24)}d`', '`${Math.floor(h / 24)} д`');
  }
  if (relative === "mods/workspace-status/main.js") {
    return source
      .replace('list.length === 1 ? "agent" : "agents"', "agentCountLabel(list.length)")
      .replace('${needs} ${needs === 1 ? "needs" : "need"} you', "Требуют ответа: ${needs}")
      .replace("export default class", [
        "function agentCountLabel(count) {",
        "  if (count % 100 >= 11 && count % 100 <= 14) return 'агентов';",
        "  if (count % 10 === 1) return 'агент';",
        "  return count % 10 >= 2 && count % 10 <= 4 ? 'агента' : 'агентов';",
        "}",
        "",
        "export default class",
      ].join("\n"));
  }
  return source;
}

function addAccountLaunchers(source) {
  const beforeChoices = "    const installed = this.agents.filter(a => a.installed);";
  const firstChoice = "        .children(choices.map";
  if (!source.includes(beforeChoices) || !source.includes(firstChoice)) throw new Error("Unsupported agent menu source");
  const supplemental = fs.readFileSync(fromRoot("scripts", "account-launchers.txt"), "utf8");
  return source
    .replace("theme, spaces, panes, knownAgents", "appHome, exec, readTextFile, theme, spaces, panes, knownAgents")
    .replace("export default class", supplemental.trimEnd() + "\n\nexport default class")
    .replace("    this.handle = cx.focus_handle();", [
      "    this.paths = {};",
      "    this.zcode = null;",
      "    cx.spawn(async cx => {",
      "      this.paths = await accountPaths();",
      "      this.zcode = await zcodeArgv(machine, this.paths);",
      "      cx.notify();",
      "    });",
      "    this.handle = cx.focus_handle();",
    ].join("\n"))
    .replace(beforeChoices, [
      "    const isLegacy = a => a.run?.[0] === 'opencode' && (",
      "      (a.key === 'glm-5-4' && (this.zcode || this.paths.zcode)) || (a.key === 'deepseek-v4-pro' && this.paths.deepseek)",
      "    );",
      "    const agents = this.agents.filter(a => !isLegacy(a));",
      "    const installed = agents.filter(a => a.installed);",
      "    const nativeApps = [];",
      "    const glm = this.zcode?.[0].endsWith('/herdr-zcode');",
      "    if (this.zcode && (glm || !installed.some(a => a.key === 'zcode'))) nativeApps.push(this.row('ru-zcode', svg('icons/shell.svg').size(14), glm ? 'ZCode · GLM-5.4' : 'ZCode',",
      "      () => run('tab.new', { name: glm ? 'ZCode · GLM-5.4' : 'ZCode', space: space?.id, argv: this.zcode }), 'Аккаунт Z.ai'));",
      "    if (!this.zcode && this.paths.zcode) nativeApps.push(this.row('ru-zcode-desktop', svg('icons/shell.svg').size(14), 'ZCode',",
      "      () => openAccountClient(this.paths.zcode), 'Открыть на ПК'));",
      "    if (this.paths.deepseek) nativeApps.push(this.row('ru-deepseek', svg('icons/shell.svg').size(14), 'DeepSeek Harness',",
      "      () => openAccountClient(this.paths.deepseek), 'Открыть на ПК'));",
    ].join("\n"))
    .replace("...this.agents.filter(a => !a.installed)", "...agents.filter(a => !a.installed)")
    .replace("choices.length + (this.failed ? 1 : 0)", "nativeApps.length + choices.length + (this.failed ? 1 : 0)")
    .replace(firstChoice, "        .children(nativeApps)\n" + firstChoice);
}

function filesIn(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(dir, entry.name);
    return entry.isDirectory() ? filesIn(file) : [file];
  });
}

const defaults = path.join(upstream, "defaults");
const files = ["frame", "mods"].flatMap((name) => filesIn(path.join(defaults, name))).filter((file) => file.endsWith(".js"));
const entries = [];
for (const file of files) {
  const relative = path.relative(defaults, file).split(path.sep).join("/");
  const source = normal(fs.readFileSync(file, "utf8"));
  const localized = customize(relative, translate(source, relative));
  if (localized === source || listStrings) continue;
  const output = "// Modified for Herdr RU. The original module is from Herdr Desktop v0.1.18 (Apache-2.0).\n" + localized;
  parse(output, { ecmaVersion: "latest", sourceType: "module" });
  const dest = fromRoot("pack", "native", relative);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, output);
  entries.push({ path: relative, original: sha(source), translated: sha(output) });
}

if (listStrings) {
  console.log([...literalSamples].filter((value) => !dictionary.has(value)).sort().join("\n"));
} else {
  fs.writeFileSync(fromRoot("pack", "manifest.json"), JSON.stringify({
    upstreamVersion: "0.1.18", upstreamCommit: "9a9ae13d998e6ed74c76e8eb13bdeb2e1420f50c",
    files: entries.sort((a, b) => a.path.localeCompare(b.path)),
  }, null, 2) + "\n");
  console.log("Localized modules:", entries.length);
}
