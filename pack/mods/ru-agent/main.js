import { View, div } from "gpui-kit";
import { h_flex, v_flex, InputState, Input } from "gpui-base";
import { agents, checking, closeOverlay, focused, hc, panes, props, theme } from "herdr";
import { agentNames, commandsByAgent, identifyAgent } from "./commands.js";

function activeTerminal() {
  const current = focused();
  const terminal = current?.terminal;
  if (!terminal) return {};
  const pane = panes().find((p) => p.pane === current.pane || p.terminal === terminal);
  const agent = agents().find((a) => a.address === terminal || a.terminal === terminal);
  const identities = [agent?.app, pane?.app, pane?.program?.name, agent?.program?.name];
  return { terminal, kind: identities.map(identifyAgent).find(Boolean), status: agent?.status ?? pane?.status };
}

export default class AgentCommands extends View {
  init(_props, cx) {
    this.active = activeTerminal();
    this.query = "";
    this.notice = "";
    this.input = InputState.new({ placeholder: "Например, /статус, /модель или /лимиты" });
    this.input.on("change", (_event, context) => {
      this.query = this.input.value().trim().toLowerCase();
      context.notify();
    });
    this.input.on("submit", (_event, context) => {
      const entry = this.entries().find(([alias, command]) => alias === this.query || command === this.query);
      if (entry) this.send(entry[1], context);
    });
    this.input.focus();
    if (!checking() && this.active.terminal) this.readHint(cx);
  }

  entries() { return commandsByAgent[this.active.kind] ?? []; }

  async readHint(cx) {
    try {
      const response = await hc(["read", this.active.terminal]);
      const screen = response.stdout;
      if (/Update available/.test(screen) && /Skip until next version/.test(screen)) {
        this.notice = "Доступно обновление Codex. 1 — обновить, 2 — пропустить, 3 — не напоминать до следующей версии. Enter подтверждает, Esc пропускает.";
      } else if (/token expired or incorrect/i.test(screen)) {
        this.notice = "Срок действия токена истёк или токен неверен. Для подписки Z.ai используйте вкладку ZCode.";
      } else if (/Ask Codex to do anything/i.test(screen)) {
        this.notice = "Опишите задачу Codex или выберите команду ниже.";
      } else if (this.active.kind === "agy" && /for shortcuts/i.test(screen)) {
        this.notice = "В Antigravity знак ? открывает сочетания клавиш. Команда /лимиты показывает квоты.";
      }
      if (this.notice) cx.notify();
    } catch { /* Terminal output is optional for the command list. */ }
  }

  async send(command, cx) {
    const now = activeTerminal();
    if (!this.active.kind || !this.active.terminal || now.terminal !== this.active.terminal || now.kind !== this.active.kind) {
      this.notice = "Сначала выберите вкладку нужного агента и снова откройте команды.";
      cx.notify();
      return;
    }
    try {
      if (now.status === "working" || now.status === "blocked") throw new Error("Agent is busy");
      const flags = now.status === "idle" ? ["--if", "idle"] : [];
      const response = await hc(["send", ...flags, this.active.terminal, command]);
      if (response.code !== 0) throw new Error("Agent is not idle");
      if (props()?.overlay) closeOverlay(props().overlay);
    } catch {
      this.notice = "Команда пока недоступна. Подождите, пока агент закончит или закроет свой диалог.";
      cx.notify();
    }
  }

  render() {
    const t = theme();
    const results = this.entries().filter((entry) => entry.join(" ").toLowerCase().includes(this.query));
    const panel = v_flex().w_full().h_full().p(16).gap(10).bg(t.popover)
      .child(div().text_size(17).font_semibold().text_color(t.foreground).child("Команды агента"))
      .child(div().text_size(12).text_color(t.dim).child(this.active.kind ? agentNames[this.active.kind] : "Выберите вкладку Codex, ZCode, OpenCode или Antigravity."))
      .when(!!this.notice, (view) => view.child(div().p(9).rounded(7).bg(t.raised).text_size(12).text_color(t.foreground).child(this.notice)))
      .child(Input.new(this.input).h(36).px(8).rounded(7).border_1().border_color(t.border).bg(t.background).text_color(t.foreground));
    const list = v_flex().id("ru-command-list").flex_1().min_h(0).overflow_y_scroll().gap(3);
    for (const [alias, command, description] of results) {
      list.child(h_flex().id("ru:" + command).h(34).gap(10).px(8).rounded(6).items_center().cursor_pointer()
        .hover((style) => style.bg(t.hover)).on_click((_event, cx) => this.send(command, cx))
        .child(div().w(127).text_size(12).font_medium().text_color(t.accent).child(alias))
        .child(div().flex_1().text_size(12).text_color(t.foreground).child(description))
        .child(div().text_size(11).text_color(t.dim).child(command)));
    }
    return panel.child(list);
  }
}
