const state = async (h, expr, message) => h.expect(await h.until(expr, 3000), message);
const has = (h, selector, message) => state(h, `document.querySelector(${JSON.stringify(selector)})`, message);
const ready = (h) => has(h, "[data-player]", "немає програвача");
const tuned = (h, mhz) => has(h, `[data-freq="${mhz}"] #band[data-band][role="slider"][aria-valuenow="${mhz}"]`, `шкала не показує ${mhz} МГц`);

async function settings(h) {
  await h.tap("[data-settings]");
  await has(h, "#rfsheet[open] [data-tc]", "налаштування не відкрились");
}

async function closeSettings(h) {
  await h.back();
  await state(h, '!document.querySelector("#rfsheet[open]") && document.querySelector("[data-player]")', "Back не закрив налаштування");
}

async function language(h, locale) {
  await h.click('[data-tab="me"]');
  const selector = `[data-loc="${locale}"]`;
  await has(h, selector, "немає вибору мови");
  await h.click(selector);
  await has(h, selector + '[aria-pressed="true"]', "мова не змінилась");
}

export default [
  {
    name: "head unit: readout, станція (RDS), жанр, стерео, сигнал, транспорт", run: async (h) => {
      await ready(h);
      await tuned(h, "100.0");
      h.expect((await h.count("[data-nowplaying][data-live]")) === 1, "немає живого now-playing");
      h.expect((await h.count("[data-stereo]")) === 1, "немає індикатора стерео");
      h.expect((await h.count("[data-signal]")) === 1, "немає індикатора сигналу");
      h.expect((await h.count("[data-band]")) === 1, "немає band-слайдера");
      h.expect((await h.count("#play")) === 1, "немає транспорту");
      const body = await h.bodyText();
      h.expect(/HIT FM/.test(body), "немає назви станції (RDS PS)");
      h.expect(/pop music/i.test(body), "немає жанру (PTY)");
      h.expect(/mhz|мгц/i.test(body), "немає одиниць частоти");
    },
  },
  {
    name: "шкала FM реагує на крок 0,1 МГц, стрілки та рух пальця", run: async (h) => {
      await ready(h);
      await state(h, `(() => {
        const band = document.getElementById("band");
        return band.clientWidth > band.clientHeight && band.clientHeight > 0 && band.getAttribute("aria-orientation") !== "vertical";
      })()`, "шкала не горизонтальна");
      for (const [direction, mhz] of [["up", "100.1"], ["down", "100.0"]]) {
        h.expect(await h.tap(`[data-tune-${direction}]`), "немає кнопки кроку");
        await tuned(h, mhz);
      }
      for (const [key, mhz] of [["ArrowRight", "100.1"], ["ArrowLeft", "100.0"]]) {
        h.expect(await h.until(`(() => {
          const band = document.getElementById("band");
          band.focus();
          band.dispatchEvent(new KeyboardEvent("keydown", { key: "${key}", code: "${key}", bubbles: true, cancelable: true }));
          return document.activeElement === band;
        })()`, 0), "шкала не отримала фокус");
        await tuned(h, mhz);
      }
      for (const [dx, mhz] of [[-40, "100.4"], [40, "100.0"]]) {
        h.expect(await h.drag("#band", dx, 0), "шкала не прийняла жест");
        await tuned(h, mhz);
      }
    },
  },
  {
    name: "список станцій: тап налаштовує частоту", run: async (h) => {
      await ready(h);
      h.expect((await h.count("[data-station]")) >= 4, "немає списку знайдених станцій");
      await h.tap('[data-station="96.0"]');
      await tuned(h, "96.0");
      h.expect(/96\.0/.test(await h.text(".fm-digits")), "тап по станції не змінив частоту");
      h.expect((await h.attr('[data-station="96.0"]', "aria-current")) === "true", "станція не позначилась активною");
    },
  },
  {
    name: "seek змінює частоту", run: async (h) => {
      await ready(h);
      const before = Number(await h.attr("#band", "aria-valuenow"));
      await h.tap("#next");
      await tuned(h, (before + 0.1).toFixed(1));
    },
  },
  {
    name: "транспорт перемикається (mute/listen)", run: async (h) => {
      await ready(h);
      await h.tap("#play");
      await has(h, '#play[data-playing="true"]', "не почав слухати");
      await h.tap("#play");
      await has(h, '#play:not([data-playing="true"])', "не стишився");
    },
  },
  {
    name: "налаштування: sheet із gains + деемфазисом, Back закриває", run: async (h) => {
      await ready(h);
      await settings(h);
      h.expect((await h.count("[data-tc]")) === 2, "немає двох режимів деемфазису");
      await h.tap('[data-tc="75"]');
      await has(h, '[data-tc="75"][aria-pressed="true"]', "75 мкс не обрався");
      await closeSettings(h);
    },
  },
  {
    name: "деемфазис переживає перезапуск", run: async (h) => {
      await ready(h);
      await settings(h);
      await h.tap('[data-tc="75"]');
      await has(h, '[data-tc="75"][aria-pressed="true"]', "75 мкс не обрався");
      await closeSettings(h);
      await h.reload();
      await ready(h);
      await settings(h);
      await has(h, '[data-tc="75"][aria-pressed="true"]', "деемфазис не зберігся");
      await h.tap('[data-tc="50"]');
      await has(h, '[data-tc="50"][aria-pressed="true"]', "50 мкс не обрався");
      await closeSettings(h);
    },
  },
  {
    name: "зірка зберігає/прибирає станцію", run: async (h) => {
      await ready(h);
      h.expect((await h.count("[data-save]")) === 1, "немає кнопки збереження");
      const before = await h.attr("[data-save]", "aria-pressed");
      await h.tap("[data-save]");
      await has(h, `[data-save][aria-pressed="${before !== "true"}"]`, "зірка не перемкнулась");
      await h.tap("[data-save]");
      await has(h, `[data-save][aria-pressed="${before}"]`, "зірка не повернулась до початкового стану");
    },
  },
  {
    name: "вкладка Збережені: список, відкрити на радіо, видалити", run: async (h) => {
      await h.click('[data-tab="saved"]');
      await has(h, "[data-saved] [data-open]", "немає збережених станцій");
      const n0 = await h.count("[data-saved]");
      h.expect(n0 >= 2, "немає збережених станцій");
      await h.tap("[data-saved] [data-open]");
      await ready(h);
      h.expect((await h.count("[data-player]")) === 1, "тап не відкрив станцію на радіо");
      await h.click('[data-tab="saved"]');
      await has(h, "[data-saved] [data-del]", "немає кнопки видалення");
      await h.tap("[data-saved] [data-del]");
      await state(h, `document.querySelectorAll("[data-saved]").length === ${n0 - 1}`, "видалення не спрацювало");
      await h.click('[data-tab="tune"]');
      await ready(h);
    },
  },
  {
    name: "i18n EN/UA", run: async (h) => {
      await language(h, "en");
      await h.click('[data-tab="tune"]');
      await ready(h);
      h.expect(/Signal|Stereo/i.test(await h.bodyText()), "не EN");
      await language(h, "uk");
      h.expect(/Сигнал|Стерео|Мова/.test(await h.bodyText()), "не UA");
      await h.click('[data-tab="tune"]');
      await ready(h);
    },
  },
  {
    name: "PWA: профіль → модалка, Back закриває", run: async (h) => {
      await h.click('[data-tab="me"]');
      await has(h, "#p-install", "немає кнопки встановлення");
      await h.click("#p-install");
      await has(h, "#install[open]", "модалка не відкрилась");
      await h.back();
      await state(h, '!document.querySelector("#install[open]")', "Back не закрив");
    },
  },
];
