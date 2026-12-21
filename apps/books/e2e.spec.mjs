const load = async (h) => { for (let i = 0; i < 24; i++) { if ((await h.count("[data-fav]")) > 0) break; await h.wait(500); } };
export default [
  { name: "стрічка вантажиться з картками", run: async (h) => { await load(h);
    h.expect((await h.count(".card")) > 3, "немає карток"); } },
  { name: "Back із сот відновлює пошук, наступний Back повертає каталог", run: async (h) => {
    const field = ".mr-search textarea";
    h.expect(await h.until('document.querySelectorAll("[data-results] [data-item]").length > 3'), "каталог не завантажився");
    const title = (await h.prop(".mr-results .mr-open strong", "textContent")).trim();
    const count = await h.attr("[data-results]", "data-results");
    await h.scrollTo(120);
    const y = await h.scrollY();
    await h.type(field, title.slice(0, 1));
    await h.type(field, title);
    const match = `document.querySelector(".mr-search textarea")?.value === ${JSON.stringify(title)} && document.querySelectorAll("[data-results] [data-item]").length === 1`;
    h.expect(await h.until(match), "запит не знайшов книжку");
    await h.click("[data-catalog-mode=list]");
    h.expect(await h.until('!!document.querySelector("[data-comb]")'), "соти не відкрились");
    await h.back();
    h.expect(await h.until(match), "після сот втрачено запит або його результат");
    await h.back();
    h.expect(await h.until(`document.querySelector(".mr-search textarea")?.value === "" && document.querySelector("[data-results]")?.dataset.results === "${count}" && Math.abs(scrollY - ${y}) <= 1`), "один Back мав скинути весь запит і повернути список на місце");
  } },
  { name: "картка відкриває деталі, а не викидає з апки", run: async (h) => { await load(h);
    h.expect((await h.count(".card[href]")) === 0, "картка — зовнішнє посилання; тап має вести в деталі");
    await h.click(".aw-tap"); await h.wait(350);
    h.expect((await h.count("#detail-back")) === 1, "деталі не відкрились");
    h.expect(/^https?:/.test(await h.attr("a.btn-primary", "href")), "у деталях немає кнопки відкрити джерело");
    await h.back(); await h.wait(250);
    h.expect((await h.count("#detail-back")) === 0, "Back не закрив деталі"); } },
  { name: "літери звужують соти і ⌫ повертає всі", run: async (h) => { await load(h);
    const base = await h.count("[data-item]"); await h.click(".ms-letters-hit");
    h.expect(await h.until('!!document.querySelector("[data-letters][data-open]")'), "літери не розгорнулись");
    await h.click('.ms-lk[data-lit]:not([data-k="⇄"]):not([data-k="⌫"])');
    h.expect(await h.until(`document.querySelectorAll("[data-item]").length < ${base} && document.querySelectorAll("[data-item]").length > 0`), "літера не звузила соти");
    const filtered = await h.count("[data-item]");
    await h.back();
    h.expect(await h.until(`!document.querySelector("[data-letters][data-open]") && document.querySelectorAll("[data-item]").length === ${filtered}`), "Back мав згорнути лише клавіатуру");
    await h.click(".ms-letters-hit");
    h.expect(await h.until('!!document.querySelector("[data-letters][data-open]")'), "літери не відкрились повторно");
    await h.click('.ms-lk[data-k="⌫"]');
    h.expect(await h.until(`document.querySelectorAll("[data-item]").length === ${base}`), "⌫ не повернув усі соти"); } },
  { name: "збереження: закладка → Збережені", run: async (h) => { await load(h);
    await h.click("[data-fav]"); await h.wait(150); await h.click('[data-tab="saved"]'); await h.wait(200);
    h.expect((await h.count("[data-fav]")) >= 1, "не зберігся"); await h.click('[data-tab="feed"]'); await h.wait(120); } },
  { name: "i18n EN/UA", run: async (h) => {
    await h.click('[data-tab="me"]'); await h.wait(150); await h.click('[data-loc="en"]'); await h.wait(250);
    h.expect(/Language|Saved/i.test(await h.bodyText()), "не EN");
    await h.click('[data-loc="uk"]'); await h.wait(250); h.expect(/Мова|Збережені/.test(await h.bodyText()), "не UA");
    await h.click('[data-tab="feed"]'); await h.wait(120); } },
  { name: "PWA: install-модалка, Back закриває", run: async (h) => {
    await h.click('[data-tab="me"]'); await h.wait(150); await h.click("#p-install"); await h.wait(150);
    h.expect((await h.prop("#install", "open")) === true, "не відкрилась");
    await h.back(); await h.wait(200); h.expect((await h.prop("#install", "open")) !== true, "Back не закрив"); } },
];
