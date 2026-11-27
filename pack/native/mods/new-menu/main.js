// Modified for Herdr RU. The original module is from Herdr Desktop v0.1.18 (Apache-2.0).
import { View, div, svg, image } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { appHome, exec, readTextFile, theme, spaces, panes, knownAgents, run, openOverlay, closeOverlay, props, window, keys, shared, setShared } from "herdr";

// The last agents each machine reported, shown at once while knownAgents() checks again.
const KNOWN = "new-menu.agents";

function shortcut(name) {
  const k = keys().find(b => b.section === "global" && b.action === name);
  if (!k?.keys.trim()) return "";
  const mac = window()?.platform === "macos";
  const names = mac ? { ctrl: "⌃", alt: "⌥", shift: "⇧", cmd: "⌘", fn: "fn" } : { ctrl: "Ctrl", alt: "Alt", shift: "Shift", cmd: "Super", fn: "Fn" };
  const alias = { secondary: mac ? "cmd" : "ctrl", super: "cmd", win: "cmd" };
  return k.keys.trim().split(/\s+/).map(stroke => {
    const parts = stroke.split("-");
    let key = parts.pop();
    if (key === "") { key = "-"; parts.pop(); }
    const held = new Set(parts.map(m => alias[m.toLowerCase()] ?? m.toLowerCase()));
    if (/^[A-Z]$/.test(key)) held.add("shift");
    const label = key.length === 1 ? key.toUpperCase() : key[0].toUpperCase() + key.slice(1).toLowerCase();
    return [...Object.keys(names).filter(m => held.has(m)).map(m => names[m]), label].join(mac ? "" : "+");
  }).join(" ");
}

async function accountPaths() {
  try { return JSON.parse(await readTextFile(appHome() + "/ru-agent-paths.json") || "{}"); }
  catch { return {}; }
}

async function zcodeArgv(machine, paths) {
  const args = ["tui", "--mode", "guarded"];
  if (!machine) {
    if (paths.zcodeTerminal) return [paths.zcodeTerminal, ...args];
    return paths.node && paths.zcodeDist ? [paths.node, paths.zcodeDist, ...args] : null;
  }
  try {
    const result = await exec("sh", ["-c",
      'helper="$HOME/.local/bin/herdr-zcode"; if [ -x "$helper" ]; then printf "%s\\n" "$helper"; else root="${ZCODE_DIST_HOME:-$HOME/.zcode/runtime}"; command -v node >/dev/null && [ -d "$root" ] && command -v zcode; fi',
    ], { on: machine, timeout: 4500 });
    const bin = result.stdout.trim();
    return result.code === 0 && bin.startsWith("/") && !/[\r\n]/.test(bin) ? [bin, ...args] : null;
  } catch { return null; }
}

function openAccountClient(file) {
  exec("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command",
    "Start-Process -FilePath '" + file.replaceAll("'", "''") + "'",
  ], { timeout: 8000 }).catch(() => {});
}

export default class NewMenu extends View {
  init(_props, cx) {
    const machine = spaces().find(s => s.active)?.machine;
    const where = machine ?? "";
    this.agents = shared(KNOWN)?.[where] ?? [];
    this.paths = {};
    this.zcode = null;
    cx.spawn(async cx => {
      this.paths = await accountPaths();
      this.zcode = await zcodeArgv(machine, this.paths);
      cx.notify();
    });
    this.handle = cx.focus_handle();
    this.handle.focus();
    cx.spawn(async cx => {
      try {
        this.agents = await knownAgents({ on: machine });
        setShared(KNOWN, { ...shared(KNOWN), [where]: this.agents });
      }
      catch { this.failed = true; }
      cx.notify();
    });
  }
  row(id, icon, name, action, hint = "", enabled = true) {
    const t = theme();
    return h_flex().id(id).h(31).px(9).gap(10).rounded(7).items_center().flex_none()
      .text_color(enabled ? t.foreground : t.dim).when(enabled, el => el.hover(s => s.bg(t.selected)))
      .on_click(() => { if (enabled) { closeOverlay(props().overlay); action(); } })
      .child(icon).child(div().flex_1().child(name)).child(div().text_size(11).text_color(t.dim).child(hint));
  }
  render() {
    const t = theme();
    const space = spaces().find(s => s.active);
    const isLegacy = a => a.run?.[0] === 'opencode' && (
      (a.key === 'glm-5-4' && (this.zcode || this.paths.zcode)) || (a.key === 'deepseek-v4-pro' && this.paths.deepseek)
    );
    const agents = this.agents.filter(a => !isLegacy(a));
    const installed = agents.filter(a => a.installed);
    const nativeApps = [];
    const glm = this.zcode?.[0].endsWith('/herdr-zcode');
    if (this.zcode && (glm || !installed.some(a => a.key === 'zcode'))) nativeApps.push(this.row('ru-zcode', svg('icons/shell.svg').size(14), glm ? 'ZCode · GLM-5.4' : 'ZCode',
      () => run('tab.new', { name: glm ? 'ZCode · GLM-5.4' : 'ZCode', space: space?.id, argv: this.zcode }), 'Аккаунт Z.ai'));
    if (!this.zcode && this.paths.zcode) nativeApps.push(this.row('ru-zcode-desktop', svg('icons/shell.svg').size(14), 'ZCode',
      () => openAccountClient(this.paths.zcode), 'Открыть на ПК'));
    if (this.paths.deepseek) nativeApps.push(this.row('ru-deepseek', svg('icons/shell.svg').size(14), 'DeepSeek Harness',
      () => openAccountClient(this.paths.deepseek), 'Открыть на ПК'));
    const choices = this.failed ? installed : [...installed, ...agents.filter(a => !a.installed).slice(0, 2)];
    return v_flex().min_h(0).w_full().h(Math.min(491, 167 + Math.max(1, nativeApps.length + choices.length + (this.failed ? 1 : 0)) * 31)).bg(t.popover).p(5).text_size(12.8)
      .id("new-menu").track_focus(this.handle)
      .on_key_down((e) => {
        if (e.modifiers.control || e.modifiers.platform || e.modifiers.alt) return;
        const agent = /^[1-9]$/.test(e.key) ? installed[Number(e.key) - 1] : null;
        if (!agent) return;
        closeOverlay(props().overlay);
        run("tab.new", { name: agent.name, space: space?.id, argv: agent.run });
      })
      .child(this.row("terminal", svg("icons/shell.svg").size(14), "Терминал", () => run("tab.new", { space: space?.id }), shortcut("tab.new")))
      .child(div().px(9).pt(8).pb(4).text_size(11).text_color(t.dim).child("Запустить агента"))
      .child(v_flex().flex_1().min_h(0).overflow_y_scrollbar()
        .children(nativeApps)
        .children(choices.map((a, i) => this.row(a.key, a.tint ? svg(a.icon).size(14).text_color(t.foreground) : image(a.icon).size(14), a.name,
          () => run("tab.new", { name: a.name, space: space?.id, argv: a.run }), a.installed ? (i < 9 ? String(i + 1) : "") : "не установлен", a.installed)))
        .when(this.failed || this.agents.length === 0, el => el.child(div().px(9).py(6).text_color(t.dim).child(this.failed ? "Не удалось проверить агентов" : "Проверяем установленных агентов…"))))
      .child(div().h(1).mx(4).my(5).bg(t.border))
      .child(this.row("space", div().w(14).child("+"), "Новое пространство", () => run("space.new"), shortcut("space.new")))
      .child(this.row("worktree", svg("mods/workspace-chrome/branch.svg").size(14), "Создать рабочее дерево…", () => openOverlay({ mod: "worktree", kind: "dialog", width: 460, height: 280, props: { space: space?.id, folder: panes().find(p => p.focused)?.cwd, action: "new" } }), "", Boolean(space)))
      .child(this.row("worktree-open", svg("mods/workspace-chrome/branch.svg").size(14), "Открыть рабочее дерево…", () => openOverlay({ mod: "worktree", kind: "dialog", width: 560, height: 480, props: { space: space?.id, folder: panes().find(p => p.focused)?.cwd, action: "open" } }), "", Boolean(space)));
  }
}
