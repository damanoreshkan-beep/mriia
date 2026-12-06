const load = async (h) => { for (let i = 0; i < 24; i++) { if ((await h.count("[data-fav]")) > 0) break; await h.wait(500); } };

export default [
  {
    name: "фронтир вантажиться з бейджами", run: async (h) => {
      await load(h);
      h.expect((await h.count(".card")) > 3, "немає карток репозиторіїв");
      h.expect((await h.count('iconify-icon[icon="lucide:star"]')) >= 3, "немає бейджів зірок");
    },
  },
  {
    name: "картка → деталі з описом і посиланням на GitHub, Back закриває", run: async (h) => {
      await load(h);
      await h.click(".aw-tap"); await h.wait(250);
      h.expect((await h.count("#detail-back")) === 1, "деталі не відкрились");
      h.expect(/Опис|Мова|Зорі/.test(await h.bodyText()), "немає полів деталей");
      h.expect((await h.count('a[href^="https://github.com/"]')) >= 1, "немає посилання на GitHub");
      await h.back(); await h.wait(200);
      h.expect((await h.count("#detail-back")) === 0, "Back не закрив деталі");
    },
  },
  {
    name: "літери звужують соти і ⌫ повертає всі", run: async (h) => {
      await load(h);
      const base = await h.count("[data-item]");
      await h.click(".ms-letters-hit");
      h.expect(await h.until('!!document.querySelector("[data-letters][data-open]")'), "літери не розгорнулись");
      await h.click('.ms-lk[data-lit]:not([data-k="⇄"]):not([data-k="⌫"])');
      h.expect(await h.until(`document.querySelectorAll("[data-item]").length < ${base} && document.querySelectorAll("[data-item]").length > 0`), "літера не звузила соти");
      await h.click('.ms-lk[data-k="⌫"]');
      h.expect(await h.until(`document.querySelectorAll("[data-item]").length === ${base}`), "⌫ не повернув усі соти");
    },
  },
  {
    name: "період перемикається й перезавантажує", run: async (h) => {
      await load(h);
      await h.click("#filter-btn"); await h.wait(150);
      await h.click('#f-period [data-val="quarter"]'); await h.wait(120);
      await h.click("#f-apply"); await h.wait(500);
      await load(h);
      h.expect((await h.count(".card")) > 3, "після зміни періоду немає карток");
    },
  },
  {
    name: "категорія: локалізовані інлайн-опції", run: async (h) => {
      await load(h);
      const opts = await h.prop("#f-category", "textContent");
      h.expect(/Машинне навчання/.test(opts) && /Робототехніка/.test(opts), "інлайн-опції категорії не локалізовані");
    },
  },
  {
    name: "збереження: закладка додає в Збережені", run: async (h) => {
      await load(h);
      await h.click("[data-fav]"); await h.wait(150);
      await h.click('[data-tab="saved"]'); await h.wait(200);
      h.expect((await h.count("[data-fav]")) >= 1, "збережений проєкт не зʼявився");
      await h.click('[data-tab="catalog"]'); await h.wait(150);
    },
  },
  {
    name: "i18n EN/UA", run: async (h) => {
      await h.click('[data-tab="me"]'); await h.wait(150);
      await h.click('[data-loc="en"]'); await h.wait(250);
      h.expect(/Frontier|Language|Quarter/i.test(await h.bodyText()), "не EN");
      await h.click('[data-loc="uk"]'); await h.wait(250);
      h.expect(/Фронтир|Мова|Квартал/.test(await h.bodyText()), "не UA");
      await h.click('[data-tab="catalog"]'); await h.wait(120);
    },
  },
  {
    name: "PWA: профіль → модалка встановлення, Back закриває", run: async (h) => {
      await h.click('[data-tab="me"]'); await h.wait(150);
      await h.click("#p-install"); await h.wait(150);
      h.expect((await h.prop("#install", "open")) === true, "модалка не відкрилась");
      await h.back(); await h.wait(200);
      h.expect((await h.prop("#install", "open")) !== true, "Back не закрив");
    },
  },
];
