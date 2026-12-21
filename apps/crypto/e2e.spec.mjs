const seed = async (h) => { for (let i = 0; i < 24; i++) { if (/BTC/.test(await h.bodyText())) break; await h.wait(300); } };

export default [
  {
    name: "живий ринок наповнює список + ціни/зміни", run: async (h) => {
      await seed(h);
      h.expect((await h.count(".card")) > 5, "замало рядків");
      const t = await h.bodyText();
      h.expect(/\$[\d.,]+/.test(t), "немає цін");
      h.expect(/[+-]?\d+(\.\d+)?%/.test(t), "немає 24г змін");
    },
  },
  {
    name: "соти без кнопок сортування: ринок лежить від центру", run: async (h) => {
      await seed(h);
      h.expect((await h.count("#sort, [data-sort]")) === 0, "кнопки сортування повернулись");
      h.expect(await h.until('document.querySelectorAll("[data-results] [data-item]").length > 3'), "немає списку");
      await h.click('[data-catalog-mode="list"]');
      h.expect(await h.until('document.querySelectorAll("[data-comb]").length === 1'), "немає сот");
      h.expect((await h.count("[data-item]")) > 3, "у сотах замало монет");
      await h.click('[data-catalog-mode="comb"]');
      h.expect(await h.until('document.querySelectorAll("[data-results] [data-item]").length > 3'), "не повернувся список");
    },
  },
  {
    name: "літери з клавіатури знаходять монету, ⌫ повертає всі", run: async (h) => {
      await seed(h);
      const base = await h.count("[data-item]");
      for (const c of "sol") await h.keyDown(c);
      h.expect(await h.until(`document.querySelectorAll("[data-item]").length < ${base} && document.querySelectorAll("[data-item]").length > 0`), "літери не звузили соти");
      h.expect(/Solana|SOL/.test(await h.text("[data-results]") || await h.bodyText()), "не знайшов Solana");
      for (let i = 0; i < 3; i++) await h.keyDown("Backspace");
      h.expect(await h.until(`document.querySelectorAll("[data-item]").length === ${base}`), "⌫ не повернув усі соти");
    },
  },
  {
    name: "i18n EN/UA міняє chrome", run: async (h) => {
      await h.click('[data-tab="me"]'); await h.wait(150);
      await h.click('[data-loc="en"]'); await h.wait(250);
      h.expect(/Market|Language|Me/.test(await h.bodyText()), "не EN");
      await h.click('[data-loc="uk"]'); await h.wait(250);
      h.expect(/Ринок|Мова|Я/.test(await h.bodyText()), "не UA");
      await h.click('[data-tab="market"]'); await h.wait(150);
    },
  },
  {
    name: "PWA: профіль → модалка встановлення, Back закриває", run: async (h) => {
      await h.click('[data-tab="me"]'); await h.wait(150);
      h.expect((await h.count("#p-install")) === 1, "немає кнопки встановлення");
      await h.click("#p-install"); await h.wait(150);
      h.expect((await h.prop("#install", "open")) === true, "модалка не відкрилась");
      await h.back(); await h.wait(200);
      h.expect((await h.prop("#install", "open")) !== true, "Back не закрив модалку");
    },
  },
];
