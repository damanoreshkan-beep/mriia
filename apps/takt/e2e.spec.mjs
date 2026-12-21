const ready = async (h) => { for (let i = 0; i < 20; i++) { if ((await h.count("[data-takt]")) > 0) break; await h.wait(300); } };
const wrap = "[data-takt]";

export default [
  {
    name: "ефір: поле + одна кнопка, під гейтом грає без мережі, панель на місці", run: async (h) => {
      await ready(h); await h.wait(400);
      h.expect((await h.count("[data-stage]")) === 1, "немає полотна поля");
      h.expect(!(await h.attr("[data-stage]", "data-err")), "шейдер не зібрався: " + (await h.attr("[data-stage]", "data-err")));
      h.expect((await h.count("#play")) === 1, "немає кнопки відтворення");
      h.expect((await h.count("#play.tp-form svg path")) === 1, "кнопка не на своїй формі (<Transport form>)");
      h.expect(parseFloat(await h.css("#play", "width")) >= 80, "кнопка зменшилась до рядкової: " + (await h.css("#play", "width")));
      h.expect((await h.count("#prev")) + (await h.count("#next")) === 0, "зайві клавіші транспорту");
      h.expect((await h.attr(wrap, "data-state")) === "live", "стан не live під гейтом");
      h.expect((await h.attr("#play", "data-playing")) === "true", "не грає під гейтом");
      h.expect((await h.attr(wrap, "data-immersive")) === "no", "панель сховалась під гейтом");
      h.expect((await h.count("[data-island]")) === 0, "на екрані є щось крім кнопки");
    },
  },
  {
    name: "кнопка: стоп зупиняє, повторний тап знову вмикає", run: async (h) => {
      await ready(h);
      await h.tap("#play"); await h.wait(250);
      h.expect((await h.attr("#play", "data-playing")) !== "true", "не зупинився");
      h.expect((await h.attr(wrap, "data-state")) === "idle", "після стопу стан не idle");
      await h.tap("#play"); await h.wait(250);
      h.expect((await h.attr("#play", "data-playing")) === "true", "не відновив гру");
      h.expect((await h.attr(wrap, "data-state")) === "live", "після відновлення не live");
    },
  },
  {
    name: "запис: кнопка в куточку з назвою, «Грати» лишається по центру", run: async (h) => {
      await ready(h);
      h.expect(await h.until('document.querySelector("[data-takt]")?.dataset.state === "live"'), "не live під гейтом");
      h.expect(await h.until('!!document.querySelector("[data-rec-corner] #rec[data-rec=off]")'), "немає кнопки запису в куточку");
      h.expect(((await h.attr("#rec", "aria-label")) || "").length > 0, "кнопка запису без назви");
      h.expect((await h.count("[data-rec-left]")) === 0, "таймер видно до запису");
      h.expect(await h.until('(() => { const p = document.querySelector("#play").getBoundingClientRect(), w = document.querySelector("[data-takt]").getBoundingClientRect(); return Math.abs(p.left + p.width / 2 - (w.left + w.width / 2)) < 2; })()'), "«Грати» не по центру");
      h.expect(await h.until('(() => { const r = document.querySelector("#rec").getBoundingClientRect(), w = document.querySelector("[data-takt]").getBoundingClientRect(); return r.right > w.right - 40 && r.bottom > w.bottom - 40; })()'), "запис не в правому нижньому куточку");
    },
  },
  {
    name: "дашборд, чергування: десять плиток, превʼю тапнутого, черга і крок, один шар «Чергування»", run: async (h) => {
      await h.click('[data-tab="dash"]');
      h.expect(await h.until('document.querySelectorAll("[data-visual]").length === 10'), "не десять візуалів");
      h.expect((await h.count("[data-stage]")) === 1, "немає живого превʼю");
      h.expect(!(await h.attr("[data-stage]", "data-err")), "шейдер не зібрався: " + (await h.attr("[data-stage]", "data-err")));
      h.expect(await h.until('document.querySelector("[data-stage]")?.dataset.buf === "yes"'), "шари не дійшли до шейдера");
      h.expect((await h.count("[data-layer]")) === 1 && (await h.count('[data-layer="auto"]')) === 1, "у чергуванні не один шар");
      await h.click('[data-preview="lasers"]');
      h.expect(await h.until('document.querySelector("[data-visual=lasers]")?.dataset.seen === "yes"'), "превʼю не перемкнулось на лазери");
      h.expect(await h.until('window.__takt?.ink[0] === 8'), "поле не малює лазери");
      await h.click('[data-pool="lasers"]');
      h.expect(await h.until('document.querySelector("[data-pool=lasers]")?.getAttribute("aria-pressed") === "false"'), "лазери не вийшли з черги");
      await h.click('[data-pool="lasers"]');
      await h.click('[data-every="8"]');
      h.expect(await h.until('document.querySelector("[data-every=\\"8\\"]")?.getAttribute("aria-pressed") === "true"'), "крок не змінився");
      await h.click('[data-every="16"]');
      await h.click('[data-tab="air"]');
    },
  },
  {
    name: "дашборд, ручний вибір: до чотирьох шарів, налаштування шару, порядок, макет з рамкою кліпу", run: async (h) => {
      await h.click('[data-tab="dash"]');
      await h.click('[data-vmode="pick"]');
      h.expect(await h.until('document.querySelector("[data-dash]")?.dataset.mode === "pick"'), "режим не ручний");
      h.expect(await h.until('document.querySelectorAll("[data-pick][aria-pressed=true]").length === 1'), "ручний вибір почався не з одного шару");
      for (const id of ["flow", "cells", "grid", "kaleido", "tunnel", "burst", "scope", "bars", "lasers", "comb"]) {
        if ((await h.attr(`[data-pick="${id}"]`, "aria-pressed")) === "true") await h.click(`[data-pick="${id}"]`);
      }
      h.expect(await h.until('document.querySelectorAll("[data-pick][aria-pressed=true]").length === 0'), "шари не знялись");
      for (const id of ["burst", "scope", "comb", "bars"]) {
        await h.click(`[data-pick="${id}"]`);
        h.expect(await h.until(`document.querySelector('[data-pick="${id}"]')?.getAttribute("aria-pressed") === "true"`), `${id} не став шаром`);
      }
      h.expect(await h.until('document.querySelectorAll("[data-pick][aria-pressed=true]").length === 4'), "не чотири шари");
      h.expect(await h.until('[...document.querySelectorAll("[data-pick][aria-pressed=false]")].every((b) => b.disabled)'), "п'ятий шар можна додати");
      h.expect((await h.count("[data-layer]")) === 4, "у списку не чотири шари");
      await h.click('[data-layer-open="vis-bars"]');
      h.expect(await h.until('!!document.querySelector("[data-layer=vis-bars] [data-layer-cfg]")'), "налаштування шару не розгорнулись");
      h.expect((await h.count("[data-layer=vis-bars] [data-ldiv]")) === 4, "немає вибору такту");
      await h.click('[data-layer=vis-bars] [data-ldiv="2"]');
      h.expect(await h.until('JSON.parse(localStorage.getItem("takt:dash")).layers.find((l) => l.id === "vis-bars").div === 2'), "такт шару не зберігся");
      await h.click('[data-layer-down="vis-bars"]');
      h.expect(await h.until('[...document.querySelectorAll("[data-layer]")][1]?.dataset.layer === "vis-bars"'), "шар не опустився");
      await h.click("[data-layout-open]");
      h.expect(await h.until('!!document.querySelector("[data-layout] [data-frame]")'), "макет без рамки кліпу");
      h.expect((await h.count("[data-lrect]")) === 4, "у макеті не чотири шари");
      await h.back();
      h.expect(await h.until('!document.querySelector("[data-layout]") && document.querySelector("[data-dash]")?.dataset.mode === "pick" && !document.documentElement.hasAttribute("data-immersive")'), "Back не повернув ручний режим панелі");
      h.expect((await h.count("[data-layer]")) === 4, "після Back змінилася кількість шарів");
      h.expect((await h.attr("[data-layer-open=vis-bars]", "aria-expanded")) === "true", "після Back загубився вибраний шар");
      await h.click("[data-layout-open]");
      h.expect(await h.until('document.querySelectorAll("[data-layout] [data-lrect]").length === 4'), "макет не відкрився повторно з усіма шарами");
      await h.click("[data-layout-done]");
      h.expect(await h.until('!document.querySelector("[data-layout]") && !!document.querySelector("[data-dash]")'), "«Готово» не повернуло панель");
      await h.click('[data-vmode="mix"]');
      h.expect(await h.until('document.querySelector("[data-dash]")?.dataset.mode === "mix"'), "не повернулось чергування");
      await h.click('[data-tab="air"]');
    },
  },
  {
    name: "дашборд, кольори: кільце, пад, два фейдери, колесо тону, палітра вмикає скидання", run: async (h) => {
      await h.click('[data-tab="dash"]');
      await h.click('[data-dsec="colors"]');
      h.expect(await h.until('!!document.querySelector("[data-hue-ring]") && !!document.querySelector("[data-light-pad]") && !!document.querySelector("[data-tint-wheel]") && document.querySelectorAll("[data-fader]").length === 2'), "немає контролів кольору");
      h.expect(await h.until('document.querySelectorAll("[data-palette]").length === 6'), "не шість палітр");
      h.expect((await h.prop("[data-grade-reset]", "disabled")) === true, "скидання активне на нейтралі");
      await h.click('[data-palette="acid"]');
      h.expect(await h.until('document.querySelector("[data-palette=acid]")?.getAttribute("aria-pressed") === "true" && !document.querySelector("[data-grade-reset]").disabled'), "палітра не стала");
      await h.click("[data-grade-reset]");
      h.expect(await h.until('document.querySelector("[data-grade-reset]").disabled'), "скидання не повернуло нейтраль");
      await h.click('[data-dsec="layers"]');
      await h.click('[data-tab="air"]');
    },
  },
  {
    name: "танцюристи: кнопка додає шар, одинадцять облич додають ще, вигляд перемикається, «Прибрати всіх» знімає шар", run: async (h) => {
      await h.click('[data-tab="dash"]');
      await h.click("[data-add-dancer]");
      h.expect(await h.until('!!document.querySelector("[data-layer=dance]") && JSON.parse(localStorage.getItem("takt:dash")).dancers.length === 1'), "шар танцюристів не з'явився");
      h.expect(await h.until('!!document.querySelector("[data-layer=dance] [data-layer-cfg]")'), "налаштування танцюристів не відкрились");
      h.expect((await h.count("[data-cast]")) === 11, "не одинадцять персонажів");
      await h.click('[data-cast="eve"]');
      h.expect(await h.until('JSON.parse(localStorage.getItem("takt:dash")).dancers.length === 2'), "обличчя не додало танцюриста");
      await h.click('[data-dlook="shadow"]');
      h.expect(await h.until('JSON.parse(localStorage.getItem("takt:dash")).look === "shadow"'), "вигляд не став тінями");
      h.expect(await h.until('document.querySelectorAll("[data-move-list] [data-move]").length >= 36'), "немає 36 танців");
      h.expect(await h.until('JSON.parse(localStorage.getItem("takt:dash")).moves.length === 14'), "старт не з топу");
      await h.click('[data-move="108850901"]');
      h.expect(await h.until('JSON.parse(localStorage.getItem("takt:dash")).moves.length === 13 && document.querySelector("[data-move=\\"108850901\\"]").getAttribute("aria-pressed") === "false"'), "танець не вимкнувся");
      await h.click('[data-move="121410901"]');
      h.expect(await h.until('JSON.parse(localStorage.getItem("takt:dash")).moves.includes("121410901")'), "танець не ввімкнувся");
      await h.click("[data-stars]");
      h.expect(await h.until('JSON.parse(localStorage.getItem("takt:dash")).moves.length === 14 && document.querySelector("[data-stars]").getAttribute("aria-pressed") === "true"'), "топ не повернувся");
      await h.click('[data-lremove="dance"]');
      h.expect(await h.until('!document.querySelector("[data-layer=dance]") && JSON.parse(localStorage.getItem("takt:dash")).dancers.length === 0'), "танцюристи не прибрались");
      await h.click('[data-tab="air"]');
    },
  },
  {
    name: "станції: картки зі списку, лого і монограма, одна обрана, вибір переходить", run: async (h) => {
      await h.click('[data-tab="stations"]');
      h.expect(await h.until('document.querySelectorAll("[data-station]").length === 3'), "не три станції списку гейту");
      h.expect((await h.count('[data-station][aria-checked="true"]')) === 1, "обрана не одна");
      h.expect(await h.until('[...document.querySelectorAll("[data-station] img")].length === 2 && [...document.querySelectorAll("[data-station] img")].every((i) => i.complete && i.naturalWidth > 0)'), "лого не завантажились");
      await h.click('[data-station="hardtekk"]');
      h.expect(await h.until('document.querySelector("[data-station=hardtekk]")?.getAttribute("aria-checked") === "true"'), "хардтек не обрався");
      await h.click('[data-station="techno"]');
      h.expect(await h.until('document.querySelector("[data-station=techno]")?.getAttribute("aria-checked") === "true"'), "техно не повернулось");
      await h.click('[data-tab="air"]');
    },
  },
  {
    name: "i18n EN/UA", run: async (h) => {
      await h.click('[data-tab="me"]'); await h.wait(150);
      await h.click('[data-loc="en"]'); await h.wait(250);
      h.expect(/Takt|On air|Language/i.test(await h.bodyText()), "не EN");
      await h.click('[data-loc="uk"]'); await h.wait(250);
      h.expect(/Такт|Ефір|Мова/.test(await h.bodyText()), "не UA");
      await h.click('[data-tab="air"]'); await h.wait(120);
    },
  },
  {
    name: "PWA: профіль → модалка, Back закриває", run: async (h) => {
      await h.click('[data-tab="me"]'); await h.wait(150);
      await h.click("#p-install"); await h.wait(150);
      h.expect((await h.prop("#install", "open")) === true, "модалка не відкрилась");
      await h.back(); await h.wait(200);
      h.expect((await h.prop("#install", "open")) !== true, "Back не закрив");
    },
  },
];
