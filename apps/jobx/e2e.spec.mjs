export default [
  {
    name: "Map tab: a single post island, no clutter",
    async run(h) {
      await h.waitFor(/3D-карт|3D map/);
      h.expect((await h.count("[data-post]")) === 1, "немає острівця «Додати» на карті");
      h.expect((await h.count("[data-map],[data-stage]")) >= 1, "немає сцени карти");
    },
  },
  {
    name: "the post island opens a big routed page (not a sheet)",
    async run(h) {
      await h.tap("[data-post]");
      await h.wait(250);
      h.expect((await h.count("[data-page]")) === 1, "пост не відкрився сторінкою");
      h.expect((await h.count("[data-form]")) === 1, "немає форми");
      h.expect((await h.count("[data-f-title]")) === 1 && (await h.count("[data-f-district]")) === 1 && (await h.count("[data-f-contact]")) === 1, "бракує полів форми");
      await h.tap("[data-back]");
      await h.wait(200);
    },
  },
  {
    name: "List tab: rows newest first with an age label, the search folded behind its icon",
    async run(h) {
      await h.tap("[data-tab=list]");
      await h.wait(250);
      h.expect((await h.count("[data-job-row]")) >= 5, "список порожній");
      h.expect((await h.count("[data-search-btn]")) === 1, "немає іконки пошуку");
      h.expect((await h.count("[data-search]")) === 0, "поле пошуку розгорнуте без тапу");
      h.expect(/Frontend/.test(await h.text("[data-job-title]")), "найновіша вакансія не перша");
      h.expect((await h.count("[data-job-age]")) >= 5, "рядки без віку");
      h.expect((await h.count("[data-job-new]")) >= 1, "жодної позначки «нове»");
      h.expect((await h.count("[data-job-pay-text]")) >= 1, "текстова зарплата не показана у рядку");
      await h.waitFor(/Кухар-універсал/);
      h.expect(!/Оболонь\)/.test(await h.text("[data-list]")), "адреса у дужках лишилась у заголовку рядка");
    },
  },
  {
    name: "Back returns from a job and the city picker to the same search, then closes it",
    async run(h) {
      await h.tap("[data-tab=list]");
      h.expect(await h.until('document.querySelectorAll("[data-job-row]").length >= 5'), "список не завантажився");
      await h.tap("[data-search-btn]");
      h.expect(await h.until('!!document.querySelector("[data-search]")'), "поле пошуку не розгорнулось");
      await h.type("[data-search]", "Бариста");
      const filtered = 'document.querySelector("[data-search]")?.value === "Бариста" && document.querySelectorAll("[data-job-row]").length === 1 && document.querySelector("[data-job-title]")?.textContent.includes("Бариста")';
      h.expect(await h.until(filtered), "пошук не відфільтрував");
      await h.tap("[data-job-row]");
      h.expect(await h.until('document.querySelector("[data-page] h1")?.textContent === "Бариста"'), "вакансія не відкрилась");
      await h.back();
      h.expect(await h.until(`!document.querySelector("[data-page]") && ${filtered}`), "після вакансії втрачено пошук");
      await h.tap("[data-city]");
      h.expect(await h.until('!!document.querySelector("[data-city-opt]")'), "вибір міста не відкрився");
      await h.back();
      h.expect(await h.until(`!document.querySelector("[data-page]") && ${filtered}`), "після вибору міста втрачено пошук");
      await h.back();
      h.expect(await h.until('!document.querySelector("[data-search]") && document.querySelectorAll("[data-job-row]").length >= 5'), "Back не згорнув пошук і не відновив вакансії");
    },
  },
  {
    name: "the employment strip filters the rows",
    async run(h) {
      await h.tap("[data-tab=list]");
      await h.wait(200);
      h.expect((await h.count("[data-emp-filter]")) === 4, "смужка зайнятості не з чотирьох");
      await h.tap("[data-emp-filter=remote]");
      await h.wait(250);
      h.expect((await h.attr("[data-emp-filter=remote]", "aria-pressed")) === "true", "фільтр не активний");
      h.expect((await h.count("[data-job-row]")) === 2, "фільтр «віддалено» не застосовано");
      await h.tap("[data-emp-filter=all]");
      await h.wait(250);
      h.expect((await h.count("[data-job-row]")) >= 5, "«усі» не повернув рядки");
    },
  },
  {
    name: "a job opens its own detail page with the apply action pinned in an island",
    async run(h) {
      await h.tap("[data-tab=list]");
      await h.wait(200);
      await h.tap("[data-job-row]");
      await h.wait(250);
      h.expect((await h.count("[data-page]")) === 1, "деталь не відкрилась сторінкою");
      h.expect((await h.count("[data-island] [data-apply]")) >= 1, "кнопка відгуку не в острівці");
      h.expect((await h.count("[data-job-where]")) === 1, "немає рядка адреси");
      await h.tap("[data-back]");
      await h.wait(200);
    },
  },
];
