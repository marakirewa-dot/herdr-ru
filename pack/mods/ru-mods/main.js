import { View, div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { appHome, checking, exec, layouts, run, shared, theme } from "herdr";

const gallery = "https://herdr.dev/gallery/?type=mods";
const layoutNames = { main: "Основная", terminals: "Терминалы", win98: "Herdr 98" };
const modNames = {
  agents: "Агенты", changes: "Изменения", confirm: "Подтверждения", files: "Файлы", help: "Справка",
  "machine-add": "Подключение машины", menu: "Контекстное меню", "new-menu": "Новая вкладка",
  pane: "Заголовок панели", peek: "Предпросмотр терминала", picker: "Навигация", prompt: "Диалоги",
  "ru-agent": "Русские команды", "ru-limits": "Лимиты и баланс", "ru-mods": "Каталог модов",
  spaces: "Пространства", tabs: "Вкладки", "terminals-bar": "Панель терминалов", "terminals-pane": "Терминалы",
  toast: "Уведомления", "workspace-chrome": "Оформление пространства", "workspace-status": "Строка состояния",
  worktree: "Рабочие деревья",
};

function button(t, id, label, action) {
  return h_flex().id(id).h(30).items_center().px(9).rounded(7).bg(t.raised)
    .cursor_pointer().text_size(12).text_color(t.foreground).hover((style) => style.bg(t.hover))
    .on_click(action).child(label);
}

export default class ModLibrary extends View {
  init(_props, cx) {
    this.rows = [];
    this.message = "";
    if (!checking()) this.refresh(cx);
  }

  async refresh(cx) {
    try {
      const script = "Get-ChildItem -LiteralPath 'mods' -Directory | Where-Object { Test-Path -LiteralPath (Join-Path $_.FullName 'mod.json') } | Select-Object -ExpandProperty Name";
      const reply = await exec("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script], { cwd: appHome(), timeout: 5000 });
      if (reply.code !== 0) throw new Error("Cannot list mods");
      this.rows = reply.stdout.split(/\r?\n/).map((row) => row.trim()).filter((row) => /^[\w.-]+$/.test(row));
      this.message = "";
    } catch { this.message = "Не удалось прочитать каталог модов."; }
    cx.notify();
  }

  render() {
    const t = theme();
    const heading = (label) => div().text_size(14).font_semibold().text_color(t.foreground).child(label);
    const body = v_flex().id("ru-mods-list").w_full().h_full().p(18).gap(9).overflow_y_scroll().bg(t.background)
      .child(div().text_size(21).font_semibold().text_color(t.foreground).child("Моды"))
      .child(h_flex().gap(7)
        .child(button(t, "ru-mod-gallery", "Галерея", () => exec("explorer.exe", [gallery]).catch(() => {})))
        .child(button(t, "ru-mod-folder", "Папка модов", () => exec("explorer.exe", [appHome() + "\\mods"]).catch(() => {})))
        .child(button(t, "ru-mod-refresh", "Обновить", (_e, cx) => this.refresh(cx))))
      .child(heading("Раскладки"));
    for (const layout of layouts()) {
      const selected = shared("layout") === layout;
      body.child(button(t, "ru-layout:" + layout, (selected ? "✓  " : "") + (layoutNames[layout] ?? layout),
        () => run("layout.switch", { name: layout })));
    }
    body.child(heading("Установленные моды"));
    if (this.message) body.child(div().text_size(12).text_color(t.dim).child(this.message));
    for (const name of this.rows) {
      body.child(h_flex().h(33).gap(10).items_center().px(9).rounded(7).bg(t.raised)
        .child(div().flex_1().text_size(12).text_color(t.foreground).child(modNames[name] ?? name))
        .when(Boolean(modNames[name]), (row) => row.child(div().text_size(11).text_color(t.dim).child(name)))
        .child(button(t, "ru-edit:" + name, "Папка", () => exec("explorer.exe", [appHome() + "\\mods\\" + name]).catch(() => {}))));
    }
    return body;
  }
}
