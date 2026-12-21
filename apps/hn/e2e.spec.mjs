const load = async (h) => { for (let i = 0; i < 24; i++) { if ((await h.count("[data-fav]")) > 0) break; await h.wait(500); } };

export default [
  {
    name: "стрічка HN завантажується з бейджами", run: async (h) => {
      await load(h);
      h.expect((await h.count(".card")) > 3, "немає карток");
      h.expect((await h.count('iconify-icon[icon="lucide:arrow-up"]')) >= 3, "немає бейджів очок");
    },
  },
  {
    name: "пошук лишається при поверненні із сот", run: async (h) => {
      const field = ".mr-search textarea";
      await h.type(field, "WebGPU");
      h.expect(await h.until('document.querySelectorAll("[data-results] [data-item]").length === 1'), "пошук не звузив стрічку");
      await h.click('[data-catalog-mode="list"]');
      h.expect(await h.until('!!document.querySelector("[data-comb]")'), "соти не відкрились");
      await h.click('[data-catalog-mode="comb"]');
      h.expect(await h.until('document.querySelector(".mr-search textarea")?.value === "WebGPU" && document.querySelectorAll("[data-results] [data-item]").length === 1'), "пошук скинувся");
      await h.type(field, "");
      h.expect(await h.until('document.querySelectorAll("[data-results] [data-item]").length > 3'), "стрічка не відновилась");
    },
  },
  {
    name: "картка → деталі → кнопка відкрити", run: async (h) => {
      await load(h);
      h.expect((await h.count(".card[href]")) === 0, "картка — зовнішнє посилання; тап має вести в деталі");
      await h.click(".aw-tap"); await h.wait(350);
      h.expect((await h.count("#detail-back")) === 1, "деталі не відкрились");
      h.expect(/^https?:/.test(await h.attr("a.btn-primary", "href")), "у деталях немає кнопки відкрити джерело");
      const t = await h.bodyText();
      h.expect(/сьогодні|вчора|тому|today|ago/.test(t), "немає відносного часу");
      await h.back(); await h.wait(250);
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
    name: "збереження: bookmark → тост + вкладка «Збережені»", run: async (h) => {
      await load(h);
      await h.click("[data-fav]"); await h.wait(200);
      h.expect(/Збережено|Saved/.test(await h.text("[data-toast]")), "немає тосту");
      await h.click('[data-tab="saved"]'); await h.wait(200);
      h.expect((await h.attr('[data-tab="saved"]', "aria-current")) === "page", "вкладка не активна");
      h.expect((await h.count(".card")) >= 1, "у «Збережені» порожньо");
      await h.click('[data-tab="feed"]'); await h.wait(150);
    },
  },
  {
    name: "i18n EN/UA міняє текст", run: async (h) => {
      await h.click('[data-tab="me"]'); await h.wait(150);
      await h.click('[data-loc="en"]'); await h.wait(250);
      h.expect(/Front page|Saved|Language/.test(await h.bodyText()), "не EN");
      await h.click('[data-loc="uk"]'); await h.wait(250);
      h.expect(/Головна|Збережені|Мова/.test(await h.bodyText()), "не UA");
      await h.click('[data-tab="feed"]'); await h.wait(120);
    },
  },
  {
    name: "PWA: профіль → модалка, Back закриває", run: async (h) => {
      await h.click('[data-tab="me"]'); await h.wait(150);
      h.expect((await h.count("#p-install")) === 1, "немає кнопки встановлення");
      await h.click("#p-install"); await h.wait(150);
      h.expect((await h.prop("#install", "open")) === true, "модалка не відкрилась");
      await h.back(); await h.wait(200);
      h.expect((await h.prop("#install", "open")) !== true, "Back не закрив модалку");
    },
  },
];
