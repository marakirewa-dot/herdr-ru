import { View, div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { checking, machines, props, theme } from "herdr";
import { loadProvider, localConfig, openDesktop } from "./providers.js";
import { moneyLabel, windowName } from "./normalize.js";

const cards = [
  ["codex", "Codex"],
  ["agy", "Antigravity"],
  ["zcode", "ZCode"],
  ["deepseek", "DeepSeek Harness"],
];
const fmt = (value) => String(Math.round(value * 10) / 10).replace(".", ",");
const two = (value) => String(value).padStart(2, "0");
const clock = (time) => two(time.getHours()) + ":" + two(time.getMinutes());
const timeLabel = (time) => two(time.getDate()) + "." + two(time.getMonth() + 1) + " " + clock(time);

function button(t, id, caption, selected, click) {
  return h_flex().id(id).px(10).h(30).rounded(7).items_center().cursor_pointer()
    .bg(selected ? t.hover : t.raised).text_size(12).text_color(selected ? t.accent : t.foreground)
    .hover((style) => style.bg(t.hover)).on_click(click).child(caption);
}

export default class UsageTab extends View {
  init(_props, cx) {
    this.target = props()?.machine ?? null;
    this.results = {};
    this.refreshId = 0;
    this.busy = false;
    this.paths = {};
    if (!checking()) {
      this.refresh(cx);
      localConfig().then((paths) => {
        this.paths = paths;
        cx.notify();
      });
    }
  }

  async refresh(cx) {
    const current = ++this.refreshId;
    const target = this.target;
    this.results = {};
    this.launchError = "";
    this.busy = true;
    cx.notify();
    await Promise.all(cards.map(async ([id]) => {
      const result = await loadProvider(id, target);
      if (current === this.refreshId) {
        this.results[id] = result;
        cx.notify();
      }
    }));
    if (current === this.refreshId) {
      this.busy = false;
      this.last = new Date();
      cx.notify();
    }
  }

  render() {
    const t = theme();
    const sub = (value) => div().text_size(12).text_color(t.dim).child(value);
    const pane = v_flex().w_full().h_full().p(18).gap(11).bg(t.background)
      .child(h_flex().gap(12).items_center()
        .child(div().flex_1().text_size(21).font_semibold().text_color(t.foreground).child("Лимиты и баланс"))
        .child(button(t, "ru-usage-reload", this.busy ? "Проверяем…" : "Обновить", false, (_event, cx) => {
          if (!this.busy) this.refresh(cx);
        })));
    const choices = h_flex().gap(6);
    for (const choice of machines()) {
      const name = choice.name ?? "Этот ПК";
      choices.child(button(t, "ru-location:" + name, name, choice.name === this.target, (_event, cx) => {
        if (this.target === choice.name) return;
        this.target = choice.name;
        this.refresh(cx);
      }));
    }
    pane.child(choices);
    if (this.last && !this.busy) pane.child(sub("Обновлено в " + clock(this.last)));
    const results = v_flex().id("ru-usage-list").flex_1().min_h(0).overflow_y_scroll().gap(9);
    for (const [id, label] of cards) {
      const value = this.results[id];
      const desktop = id === "zcode" || id === "deepseek" ? this.paths[id] : null;
      const section = v_flex().p(13).gap(6).rounded(9).bg(t.raised)
        .child(h_flex().gap(8).items_center()
          .child(div().flex_1().text_size(14).font_semibold().text_color(t.foreground).child(label))
          .when(Boolean(desktop), (row) => row.child(button(t, "ru-desktop:" + id, "Открыть на ПК", false, async (_event, cx) => {
            this.launchError = "";
            try {
              const result = await openDesktop(desktop);
              if (result.code !== 0) this.launchError = "Не удалось открыть " + label + ".";
            } catch { this.launchError = "Не удалось открыть " + label + "."; }
            cx.notify();
          }))));
      if (this.target && (id === "zcode" || id === "deepseek")) section.child(sub("Аккаунт на этом ПК"));
      if (!value || value.message) section.child(sub(value?.message ?? "Получаем данные…"));
      for (const group of value?.groups ?? []) {
        if (group.label !== label) section.child(sub(group.label));
        for (const item of group.items) {
          const reset = item.reset ? timeLabel(new Date(item.reset)) : "";
          section.child(h_flex().items_center().gap(8)
            .child(div().flex_1().text_size(12).text_color(t.foreground).child(windowName(item.minutes)))
            .child(sub(reset ? "Сброс " + reset : ""))
            .child(div().text_size(13).font_semibold().text_color(t.accent).child(fmt(item.remaining) + "% осталось")));
        }
      }
      for (const wallet of value?.wallets ?? []) {
        section.child(h_flex().gap(8).items_center()
          .child(div().flex_1().text_size(12).text_color(t.foreground).child(wallet.title))
          .child(div().text_size(14).font_medium().text_color(t.accent).child(moneyLabel(wallet.amount) + " " + wallet.currency)));
      }
      results.child(section);
    }
    return pane.when(Boolean(this.launchError), (view) => view.child(sub(this.launchError))).child(results);
  }
}
