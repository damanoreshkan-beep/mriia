const load = async (h) => { for (let i = 0; i < 24; i++) { if ((await h.count("[data-fav]")) > 0) break; await h.wait(500); } };

export default [
  {
    name: "стрічка DOU + банер бронювання", run: async (h) => {
      await load(h);
      h.expect((await h.count(".card")) > 3, "немає карток вакансій");
      h.expect(/бронюванн/i.test(await h.bodyText()), "немає згадки бронювання (банер)");
    },
  },
  {
    name: "картка → деталі → кнопка відкрити вакансію", run: async (h) => {
      await load(h);
      h.expect((await h.count(".card[href]")) === 0, "картка — зовнішнє посилання; тап має вести в деталі");
      await h.click(".aw-tap"); await h.wait(350);
      h.expect((await h.count("#detail-back")) === 1, "деталі не відкрились");
      h.expect(/jobs\.dou\.ua/.test(await h.attr("a.btn-primary", "href")), "у деталях немає кнопки відкрити джерело");
      await h.back(); await h.wait(250);
      h.expect((await h.count("#detail-back")) === 0, "Back не закрив деталі");
    },
  },
  {
    name: "фільтр: категорія + бронь-тогл + досвід", run: async (h) => {
      await h.click("#filter-btn"); await h.wait(200);
      h.expect((await h.prop("#sheet", "open")) === true, "шторка не відкрилась");
      h.expect((await h.count("#f-category")) === 1, "немає селекта категорії");
      h.expect((await h.count("#f-fbron")) === 1, "немає тоглу бронь");
      h.expect((await h.count("#f-exp")) === 1, "немає сегмента досвіду");
      await h.click("#f-apply"); await h.wait(150);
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
    name: "збереження → тост + вкладка «Збережені»", run: async (h) => {
      await load(h);
      await h.click("[data-fav]"); await h.wait(200);
      h.expect(/Збережено|Saved/.test(await h.text("[data-toast]")), "немає тосту");
      await h.click('[data-tab="saved"]'); await h.wait(200);
      h.expect((await h.count(".card")) >= 1, "у «Збережені» порожньо");
      await h.click('[data-tab="feed"]'); await h.wait(150);
    },
  },
  {
    name: "i18n EN/UA", run: async (h) => {
      await h.click('[data-tab="me"]'); await h.wait(150);
      await h.click('[data-loc="en"]'); await h.wait(250);
      h.expect(/Feed|Saved|Deferment/.test(await h.bodyText()), "не EN");
      await h.click('[data-loc="uk"]'); await h.wait(250);
      h.expect(/Стрічка|Збережені|Бронюванн/.test(await h.bodyText()), "не UA");
      await h.click('[data-tab="feed"]'); await h.wait(120);
    },
  },
];
