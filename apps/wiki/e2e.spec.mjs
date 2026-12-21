const search = async (h, q) => {
  if ((await h.prop(".mr-search textarea", "value"))?.toLowerCase() !== q.toLowerCase()) {
    for (const c of q) await h.keyDown(c);
  }
  h.expect(await h.until('document.querySelectorAll("[data-fav]").length > 0'), "пошук не повернув статей");
};

export default [
  {
    name: "старт: підказка пошуку, без карток", run: async (h) => {
      h.expect((await h.count(".card")) === 0, "не мало бути карток до запиту");
      h.expect(/Пошук у Вікіпедії/.test(await h.bodyText()), "немає підказки пошуку");
    },
  },
  {
    name: "кожна картка має мініатюру або плейсхолдер", run: async (h) => {
      await search(h, "Київ");
      const cards = await h.count(".card");
      h.expect(cards > 3, "пошук не повернув статей");
      h.expect((await h.count(".card img")) === cards, "є картки без зображення (мініатюра/плейсхолдер)");
      h.expect(await h.until("/Читати/.test(document.body.textContent)"), "немає афордансу «Читати»");
    },
  },
  {
    name: "Back зі статті й сот повертає пошук, наступний Back очищує запит", run: async (h) => {
      await search(h, "Київ");
      await h.click(".aw-tap");
      h.expect(await h.until('document.querySelectorAll("[role=dialog]").length === 1'), "деталі не відкрились");
      h.expect(/Про що стаття|Читати у Вікіпедії/.test(await h.bodyText()), "немає вмісту статті");
      h.expect(/wikipedia\.org/.test(await h.attr('[role="dialog"] a', "href")), "немає посилання");
      await h.back();
      h.expect(await h.until('document.querySelectorAll("[role=dialog]").length === 0'), "Back не закрив деталі");
      h.expect((await h.count(".card")) > 0, "Back вийшов замість закрити деталі");
      h.expect((await h.prop(".mr-search textarea", "value")).toLowerCase() === "київ", "після статті втрачено запит");
      await h.click("[data-catalog-mode=list]");
      h.expect(await h.until('!!document.querySelector("[data-comb]")'), "соти не відкрились");
      await h.back();
      h.expect(await h.until('document.querySelector(".mr-search textarea")?.value.toLowerCase() === "київ" && !!document.querySelector(".card")'), "після сот втрачено запит або знайдені статті");
      await h.back();
      h.expect(await h.until('document.querySelector(".mr-search textarea")?.value === "" && !document.querySelector(".card") && /Пошук у Вікіпедії/.test(document.body.textContent)'), "Back мав скинути весь запит і повернути підказку");
    },
  },
  {
    name: "збереження → тост + вкладка «Збережені»", run: async (h) => {
      await search(h, "Київ");
      await h.click("[data-fav]"); await h.wait(200);
      h.expect(/Збережено|Saved/.test(await h.text("[data-toast]")), "немає тосту");
      await h.click('[data-tab="saved"]'); await h.wait(200);
      h.expect((await h.count(".card")) >= 1, "у «Збережені» порожньо");
      await h.click('[data-tab="search"]'); await h.wait(150);
    },
  },
  {
    name: "фільтр мови: сегмент", run: async (h) => {
      await h.click("#filter-btn"); await h.wait(200);
      h.expect((await h.count("#f-lang")) === 1, "немає сегмента мови");
      h.expect(/EN/.test(await h.bodyText()) && /PL/.test(await h.bodyText()), "немає мовних опцій");
    },
  },
  {
    name: "i18n EN/UA", run: async (h) => {
      await h.click('[data-tab="me"]'); await h.wait(150);
      await h.click('[data-loc="en"]'); await h.wait(250);
      h.expect(/Search|Saved|Wikipedia/.test(await h.bodyText()), "не EN");
      await h.click('[data-loc="uk"]'); await h.wait(250);
      h.expect(/Пошук|Збережені/.test(await h.bodyText()), "не UA");
      await h.click('[data-tab="search"]'); await h.wait(120);
    },
  },
];
