const load = async (h) => h.expect(await h.until('document.querySelector("[data-fav]") && !document.querySelector("[data-skel]")'), "курси не завантажились");

export default [
  {
    name: "курси завантажуються (row-картки)", run: async (h) => {
      await load(h);
      h.expect((await h.count(".card")) > 3, "немає карток курсів");
      h.expect(/EUR|GBP|JPY/.test(await h.bodyText()), "немає кодів валют");
      h.expect(/UAH/.test(await h.bodyText()), "немає гривні");
      h.expect(/гривн/i.test(await h.bodyText()), "немає української назви гривні");
      h.expect(/\d,\d{4} USD/.test(await h.text(".mr-ticker b")), "формат ціни не відповідає мові");
    },
  },
  {
    name: "дзвінок: з панелі курсів", run: async (h) => {
      await load(h);
      h.expect(await h.until('!!document.querySelector("#watch-btn")'), "немає дзвіночка в шапці");
      await h.click("#watch-btn");
      h.expect(await h.until(`document.querySelectorAll('[data-watch="uah"]').length === 1`), "немає картки сповіщень");
      h.expect((await h.count("[data-watch-value]")) === 1, "немає поля порогу");
      await h.back(); await h.wait(250);
    },
  },
  {
    name: "літери звужують соти валют і ⌫ повертає всі", run: async (h) => {
      await load(h);
      const base = await h.count("[data-item]");
      h.expect(base > 3, `нема з чого фільтрувати — ${base} сот`);
      await h.click(".ms-letters-hit");
      h.expect(await h.until('!!document.querySelector("[data-letters][data-open]")'), "літери не розгорнулись");
      await h.click('.ms-lk[data-lit]:not([data-k="⇄"]):not([data-k="⌫"])');
      h.expect(await h.until(`document.querySelectorAll("[data-item]").length < ${base} && document.querySelectorAll("[data-item]").length > 0`), "літера не звузила соти");
      await h.click('.ms-lk[data-k="⌫"]');
      h.expect(await h.until(`document.querySelectorAll("[data-item]").length === ${base}`), "⌫ не повернув усі соти");
    },
  },
  {
    name: "конвертер рахує + swap", run: async (h) => {
      await h.click('[data-tab="convert"]'); await h.wait(250);
      h.expect((await h.count("#conv-amount")) === 1, "немає поля суми");
      const res1 = (await h.text("#conv-result")).trim();
      h.expect(res1.length > 0 && /\d/.test(res1), "порожній результат");
      await h.click("#conv-swap"); await h.wait(200);
      const res2 = (await h.text("#conv-result")).trim();
      h.expect(res2 !== res1, "swap не змінив результат");
      await h.select("#conv-from", "USD");
      await h.select("#conv-to", "UAH");
      await h.type("#conv-amount", "100");
      h.expect(await h.until('document.querySelector("#conv-result").textContent.replace(/[^0-9]/g, "") === "447071"'), "округлено до завершення конвертації");
      await h.click('[data-tab="rates"]'); await h.wait(150);
    },
  },
  {
    name: "quick-суми задають значення", run: async (h) => {
      await h.click('[data-tab="convert"]'); await h.wait(200);
      await h.click(".btn-outline.rounded-full"); await h.wait(150);
      h.expect(/\d/.test(await h.prop("#conv-amount", "value")), "quick не задав суму");
      await h.click('[data-tab="rates"]'); await h.wait(150);
    },
  },
  {
    name: "i18n EN/UA", run: async (h) => {
      await h.click('[data-tab="me"]'); await h.wait(150);
      await h.click('[data-loc="en"]'); await h.wait(250);
      h.expect(/Rates|Convert|Language/.test(await h.bodyText()), "не EN");
      await h.click('[data-loc="uk"]'); await h.wait(250);
      h.expect(/Курси|Конвертер|Мова/.test(await h.bodyText()), "не UA");
      await h.click('[data-tab="rates"]'); await h.wait(120);
    },
  },
  {
    name: "PWA: профіль → модалка, Back закриває", run: async (h) => {
      await h.click('[data-tab="me"]'); await h.wait(150);
      h.expect(await h.until(`document.querySelector(".mr-portrait img[src='./icon.svg']")?.naturalWidth > 0`), "немає іконки застосунку в профілі");
      await h.click("#p-install"); await h.wait(150);
      h.expect((await h.prop("#install", "open")) === true, "модалка не відкрилась");
      await h.back(); await h.wait(200);
      h.expect((await h.prop("#install", "open")) !== true, "Back не закрив");
    },
  },
  {
    name: "завантаження зберігає геометрію курсів і конвертера", run: async (h) => {
      await h.goto("?__hold=1", 0);
      h.expect(await h.until('!document.querySelector("#boot") && !!document.querySelector(".mr-wait .mr-ticker")'), "немає рядків скелетона");
      h.expect(await h.count(".mr-wait :is(button,input,textarea,select,[data-item])") === 0, "фіктивні дії завантаження");
      const top = await h.prop(".mr-search", "offsetTop");
      const row = await h.prop(".mr-wait .mr-card", "offsetHeight");
      const list = await h.prop(".mr-wait", "offsetTop");
      await h.click('[data-tab="convert"]');
      h.expect(await h.until('document.querySelectorAll("[data-skel] [data-conv-pair]").length === 2'), "замість двох полів зʼявилися чужі картки");
      h.expect(await h.count("[data-skel] :is(button,select,textarea)") === 0, "скелетон приймає ввід");
      const height = await h.prop("[data-converter]", "offsetHeight");
      await h.click("#refresh");
      h.expect(await h.until('!!document.querySelector("#conv-amount") && !document.querySelector("[data-skel]")'), "не відкрилась форма");
      h.expect(Math.abs(await h.prop("[data-converter]", "offsetHeight") - height) <= 1, "стрибок конвертера");
      await h.click('[data-tab="rates"]');
      await load(h);
      h.expect(Math.abs(await h.prop(".mr-search", "offsetTop") - top) <= 1, "стрибок пошуку");
      h.expect(Math.abs(await h.prop(".mr-results", "offsetTop") - list) <= 1, "стрибок таблиці");
      h.expect(Math.abs(await h.prop(".mr-results .mr-card", "offsetHeight") - row) <= 1, "інша висота першого рядка");
      await h.goto("", 0);
      await load(h);
    },
  },
];
