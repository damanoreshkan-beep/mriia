const root = "[data-shyp]";
const ready = (h) => h.until(`document.querySelector("${root}")?.dataset.ready === "yes"`, 45000, 100);
const pressed = (id) => `document.querySelector('[data-cell="${id}"]')?.getAttribute("aria-pressed") === "true"`;

export default [
  {
    name: "соти: двадцять вісім клітин, звуки завантажені й розкладені, тональність названа, полотно малює",
    run: async (h) => {
      h.expect(await ready(h), `заготовки не готові: ${await h.attr(root, "data-ready")}`);
      h.expect((await h.count("[data-cell]")) === 28, "не 28 сот");
      h.expect(/^[A-G]#?$/.test(await h.attr(root, "data-key")), `тональність: ${await h.attr(root, "data-key")}`);
      h.expect((await h.count("[data-stage]")) === 1, "немає полотна");
      if ((await h.attr("[data-stage]", "data-haswebgl")) === "yes") {
        h.expect(await h.until('document.querySelector("[data-stage]")?.dataset.render === "webgl"'), `поле не малюється: ${await h.attr("[data-stage]", "data-err")}`);
        h.expect(await h.until('document.querySelector("[data-stage]")?.dataset.buf === "yes"'), "дані звуку не дійшли до шейдера");
      }
    },
  },
  {
    name: "дотик: бочка і скріч вмикаються, повторний дотик вимикає, удар звучить раз, тиша гасить усе",
    run: async (h) => {
      h.expect(await ready(h), "заготовки не готові");
      await h.click('[data-cell="gabber"]');
      h.expect(await h.until(pressed("gabber")), "бочка не ввімкнулась");
      await h.click('[data-cell="screech"]');
      h.expect(await h.until(pressed("screech")), "скріч не ввімкнувся");
      h.expect(/gabber/.test(await h.attr(root, "data-on")) && /screech/.test(await h.attr(root, "data-on")), "стан не містить обидві частини");
      await h.click('[data-cell="gabber"]');
      h.expect(await h.until(`!(${pressed("gabber")})`), "бочка не вимкнулась");
      await h.click('[data-cell="impact"]');
      h.expect(await h.until(pressed("impact")), "удар не прозвучав");
      await h.click("[data-stopall]");
      h.expect(await h.until(`document.querySelector("${root}")?.dataset.on === ""`), "тиша не погасила соти");
    },
  },
  {
    name: "новий трек: кнопка рендерить нові заготовки й повертається",
    run: async (h) => {
      h.expect(await ready(h), "заготовки не готові");
      await h.click("[data-new]");
      h.expect(await h.until('document.querySelector("[data-new]")?.disabled === false', 45000, 100), "новий трек не відрендерився");
      h.expect(/^[A-G]#?$/.test(await h.attr(root, "data-key")), "тональність зникла");
    },
  },
  {
    name: "запис: кнопка починає і зупиняє кліп або чесно каже, що браузер не вміє",
    run: async (h) => {
      h.expect(await ready(h), "заготовки не готові");
      await h.click('[data-cell="gabber"]');
      await h.click("[data-recbtn]");
      h.expect(await h.until(`["rec","fail"].includes(document.querySelector("${root}")?.dataset.rec)`), `запис не стартував: ${await h.attr(root, "data-rec")}`);
      if ((await h.attr(root, "data-rec")) === "rec") {
        await h.click("[data-recbtn]");
        h.expect(await h.until(`["saved","fail"].includes(document.querySelector("${root}")?.dataset.rec)`, 15000), `запис не зупинився: ${await h.attr(root, "data-rec")}`);
      }
      await h.click("[data-stopall]");
    },
  },
  {
    name: "i18n EN/UA",
    run: async (h) => {
      await h.click('[data-tab="me"]');
      await h.click('[data-loc="en"]');
      h.expect(await h.until('/Language|Dark theme/i.test(document.body.innerText)'), "англійська не застосувалась");
      await h.click('[data-loc="uk"]');
      h.expect(await h.until('/Мова|Темна тема/.test(document.body.innerText)'), "українська не застосувалась");
      await h.click('[data-tab="field"]');
    },
  },
  {
    name: "PWA: профіль → модалка встановлення, Back закриває",
    run: async (h) => {
      await h.click('[data-tab="me"]');
      h.expect(await h.until('!!document.querySelector("#p-install")'), "немає кнопки встановлення");
      await h.click("#p-install");
      h.expect(await h.until('document.querySelector("#install")?.open === true'), "модалка не відкрилась");
      await h.back();
      h.expect(await h.until('document.querySelector("#install")?.open !== true'), "Back не закрив модалку");
    },
  },
];
