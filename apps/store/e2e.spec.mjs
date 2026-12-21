const ready = async (h) => { for (let i = 0; i < 12; i++) { if ((await h.count("[data-app]")) > 0) break; await h.wait(200); } };
const machine = async (h) => { for (let i = 0; i < 40; i++) { if ((await h.attr("[data-machine]", "data-machine")) === "ready") break; await h.wait(250); } };

export default [
  {
    name: "вітрина: рух у шести напрямках змінює центр без запуску", run: async (h) => {
      const wheel = ".st-wheel";
      h.expect(await h.until('document.querySelectorAll(".st-neighbor").length === 6'), "бракує сусідів");
      const first = await h.attr(".st-central", "data-app");
      const placement = async () => [await h.prop(".st-arrow", "offsetTop"), await h.prop("[data-store-open]", "offsetTop")].join("/");
      const initial = await placement();
      h.expect(await h.until('document.querySelector(".st-wheel[data-rested] .st-central .st-token")?.getBoundingClientRect().width > document.querySelector(".st-central")?.offsetWidth * 1.33'), "активна картка не виросла");
      const drag = async (x, y, id) => {
        await h.drag(wheel, x, y);
        h.expect(await h.until(`document.querySelector(".st-wheel:not([data-panning]) .st-central")?.dataset.app === ${JSON.stringify(id)}`),
          `жест ${x},${y} не перемістив ${id} в центр`);
        h.expect(await placement() === initial, "стрілки або кнопка відкриття змістилися");
      };
      for (const [i, [x, y]] of [[-98, 0], [98, 0], [49, -85], [-49, 85], [-49, -85], [49, 85]].entries()) {
        const neighbor = await h.attr(`[data-ray="${i}"]`, "data-app");
        h.expect(!!neighbor, `немає напрямку ${i}`);
        await drag(x, y, neighbor);
        await drag(-x, -y, first);
      }
    },
  },
  {
    name: "вітрина змінює фокус, шукає за назвою, фільтрує категорії і відкриває соти", run: async (h) => {
      h.expect(await h.until('document.querySelectorAll(".st-neighbor").length === 6'), "немає шести сусідів");
      const first = await h.attr("[data-showcase]", "data-showcase");
      await h.click('[data-step="1"]');
      h.expect(await h.until(`document.querySelector("[data-showcase]").dataset.showcase !== ${JSON.stringify(first)}`), "фокус не змінився");
      await h.click('[data-step="-1"]');
      h.expect(await h.attr("[data-showcase]", "data-showcase") === first, "стрілка не повернула застосунок");
      await h.click("[data-store-preview]");
      h.expect(await h.until(`document.querySelector("[data-store-shots]")?.dataset.storeShots === ${JSON.stringify(first)} &&
        document.querySelector(".st-strip img")?.naturalWidth > 0`), "знімки застосунку не відкрились");
      await h.click("[data-store-search]");
      h.expect(await h.until('document.querySelectorAll(".st-line").length >= 70'), "список не показав усіх");
      const total = await h.count(".st-line");
      await h.type("[data-store-query]", "Handpan");
      h.expect(await h.until('document.querySelectorAll(".st-line").length === 1 && document.querySelector(".st-line").dataset.app === "handpan"'), "застосунку немає в пошуку");
      await h.back();
      h.expect(await h.until(`document.querySelector("[data-store-shots]")?.dataset.storeShots === ${JSON.stringify(first)} &&
        document.documentElement.dataset.msOverlays === "1"`), "Back не повернув перегляд екранів");
      await h.back();
      h.expect(await h.until(`document.querySelector(".st-central")?.dataset.app === ${JSON.stringify(first)} && document.documentElement.dataset.msOverlays === "0"`), "Back не повернув вибрану картку");
      await h.click("[data-store-search]");
      h.expect(await h.until('document.querySelector("[data-store-query]")?.value === ""'), "попередній запит залишився");
      await h.select("[data-collection]", "tools");
      h.expect(await h.until(`document.querySelectorAll(".st-line").length > 1 && document.querySelectorAll(".st-line").length < ${total}`), "фільтр категорії не спрацював");
      await h.select("[data-collection]", "");
      h.expect(await h.until(`document.querySelectorAll(".st-line").length === ${total}`), "категорії приховали застосунки");
      await h.click("[data-store-wheel]");
      h.expect(await h.until('!!document.querySelector(".st-central")'), "вітрина не повернулася");
      await h.click("[data-store-comb]");
      h.expect(await h.until('!!document.querySelector("[data-comb]")'), "немає переходу до сот");
      await h.back();
      h.expect(await h.until(`document.querySelector(".st-central")?.dataset.app === ${JSON.stringify(first)}`), "Back із сот не повернув картку");
      await h.click("[data-store-comb]");
      h.expect(await h.until('!!document.querySelector("[data-comb]")'), "повторне відкриття сот не спрацювало");
    },
  },
  {
    name: "стор: соти + літери; перший візит не позначає нічого як нове", run: async (h) => {
      await ready(h); await h.wait(200);
      h.expect((await h.count("[data-app]")) >= 10, "замало комірок застосунків");
      h.expect((await h.count(".input, #search-btn, #store-filter")) === 0, "класичний пошук повернувся");
      h.expect((await h.count("header [data-letters]")) === 1, "немає літер у кутку шапки");
      const badges = await h.count(".badge-primary");
      h.expect(badges === 0, `перший візит позначив ${badges} застосунків як нові — базова лінія не записалась`);
      h.expect(!/НОВЕ|NEW/.test(await h.text('[data-app="rave"]')), "бейдж НОВЕ на першому візиті");
    },
  },
  {
    name: "літери: світяться лише живі, літера звужує соти, ⌫ повертає всі", run: async (h) => {
      await ready(h);
      const base = await h.count("[data-app]");
      h.expect((await h.count("[data-letters][data-open]")) === 0, "клавіатура розгорнута до дотику");
      await h.click(".ms-letters-hit");
      h.expect(await h.until('!!document.querySelector("[data-letters][data-open]")'), "дотик не розгорнув літери");
      h.expect((await h.count(".ms-lk[aria-disabled]")) > 0, "світяться всі літери — мертвих немає");
      h.expect((await h.count('.ms-lk[data-k="⌫"][aria-disabled]')) === 1, "стерти світиться без набраних літер");
      await h.click('.ms-lk[data-lit]:not([data-k="⇄"])');
      h.expect(await h.until(`document.querySelectorAll("[data-app]").length < ${base} && document.querySelectorAll("[data-app]").length > 0`), "літера не звузила соти");
      h.expect((await h.count("header [data-prefix]")) === 1, "набрані літери не стоять на місці назви");
      h.expect((await h.count("[data-comb]")) === 1, "соти зникли під літерами");
      await h.click('.ms-lk[data-k="⌫"]');
      h.expect(await h.until(`document.querySelectorAll("[data-app]").length === ${base}`), "⌫ не повернув усі соти");
      h.expect((await h.count("header [data-prefix]")) === 0, "назва не повернулась");
      await h.back();
      h.expect(await h.until('!document.querySelector("[data-letters][data-open]") && document.querySelector("[data-comb]")'), "Back не закрив тільки клавіатуру");
    },
  },
  {
    name: "одне поле: уся ферма в сотах, без категорій і без скролу", run: async (h) => {
      await ready(h);
      h.expect((await h.count("[data-app]")) >= 70, "соти не показують всю ферму");
      h.expect((await h.count("[data-cat]")) === 0, "перемикач категорій повернувся — Back із нього не працює");
      h.expect((await h.count("[data-comb]")) === 1, "немає сот");
    },
  },
  {
    name: "тап по застосунку відкриває його одразу — без шитика опису; стор пам'ятає, що його відкривали", run: async (h) => {
      await ready(h);
      await h.click('[data-cell][data-app="rave"]'); await h.wait(250);
      h.expect((await h.count("#appsheet")) === 0, "шитик опису повернувся");
      h.expect((await h.count('[data-cell][data-app="rave"][data-seen="1"]')) === 1, "стор не запам'ятав відкритий застосунок");
    },
  },
  {
    name: "i18n EN/UA міняє chrome", run: async (h) => {
      await h.click('[data-tab="me"]'); await h.wait(150);
      await h.click('[data-loc="en"]'); await h.wait(250);
      h.expect(/Apps|Language|Me/.test(await h.bodyText()), "не EN");
      await h.click('[data-loc="uk"]'); await h.wait(250);
      h.expect(/Застосунки|Мова|Я/.test(await h.bodyText()), "не UA");
      await h.click('[data-tab="apps"]'); await h.wait(120);
    },
  },
  {
    name: "соти: машина ядра готова, полотно малює, атлас і пам'ять дійшли до шейдера; центр = Фонотека на першому візиті", run: async (h) => {
      await ready(h);
      h.expect((await h.attr("[data-comb]", "data-comb")) === "gl", `соти не на GPU: ${await h.attr("[data-comb]", "data-comb")}`);
      await machine(h);
      h.expect((await h.attr("[data-machine]", "data-machine")) === "ready", `машина не готова: ${await h.attr("[data-machine]", "data-err")}`);
      h.expect((await h.count("[data-stage]")) === 1, "немає полотна");
      h.expect((await h.attr("[data-store-lead]", "data-store-lead")) === "fonoteka", "Фонотека не в центрі на першому візиті");
      for (let i = 0; i < 20; i++) { if (await h.attr("[data-comb]", "data-comb-focus")) break; await h.wait(200); }
      h.expect((await h.attr("[data-comb]", "data-comb-focus")) === "fonoteka", `під лінзою не Фонотека: ${await h.attr("[data-comb]", "data-comb-focus")}`);
      h.expect((await h.attr("[data-comb]", "data-comb-group")) === "picks", `під лінзою не кластер добірки: ${await h.attr("[data-comb]", "data-comb-group")}`);
      h.expect((await h.attr("[data-comb]", "data-comb-zoom")) === "0", "поле не на єдиному рівні (картки)");
      h.expect((await h.count("[data-store-island]")) === 0, "острівець лишився у сторі");
      h.expect((await h.count("#appcard")) === 0, "у сторі є шторка картки — соти мають два стани, не шторки");
      await h.drag("[data-machine]", 24, 12);
      h.expect(await h.until(`document.querySelector("[data-comb-open]") &&
        document.querySelector("[data-open-caption] h3")?.innerText.trim().length > 1 &&
        document.querySelectorAll("[data-open-caption] [data-card-open]").length === 1`, 20000), "велика сота без назви чи кнопки «Відкрити»");
      await h.drag("[data-machine]", 30, 0);
      h.expect(await h.until('!document.querySelector("[data-comb-open]")', 6000), "дотик не закрив велику соту");
      const has = await h.attr("[data-stage]", "data-haswebgl");
      if (has === "yes") {
        h.expect((await h.attr("[data-stage]", "data-render")) === "webgl", `WebGL є, а поле не малюється: err=${await h.attr("[data-stage]", "data-err")}`);
        h.expect((await h.attr("[data-stage]", "data-buf")) === "yes", "памʼять машини не дійшла до шейдера");
        for (let i = 0; i < 30; i++) { if ((await h.attr("[data-stage]", "data-cam")) === "yes") break; await h.wait(300); }
        h.expect((await h.attr("[data-stage]", "data-cam")) === "yes", "атлас форм і назв не дійшов до шейдера");
      }
    },
  },
  {
    name: "двійник сот: кожна комірка має ім'я й один тап; порядок — центр перший, далі добірка", run: async (h) => {
      await ready(h);
      const cells = await h.count("[data-comb-twin] > [data-cell][data-app]");
      h.expect(cells >= 70, `у двійнику ${cells} комірок`);
      h.expect((await h.attr("[data-comb-twin] > [data-cell]:nth-child(1)", "data-app")) === "fonoteka", "перша комірка не Фонотека");
      h.expect((await h.attr("[data-comb-twin] > [data-cell]:nth-child(2)", "data-app")) === "reel", "друга комірка не Reel");
      h.expect((await h.text('[data-comb-twin] > [data-app="rave"]')).trim().length > 1, "комірка без назви — іконка без підпису");
      h.expect((await h.count("[data-comb-twin] > [data-cell] button")) === 0, "у комірці друга кнопка");
    },
  },
  {
    name: "PWA: профіль → модалка встановлення, Back закриває", run: async (h) => {
      await h.click('[data-tab="me"]');
      h.expect(await h.until('!!document.querySelector("#p-install")'), "немає кнопки встановлення");
      await h.click("#p-install");
      h.expect(await h.until('document.querySelector("#install")?.open === true'), "модалка не відкрилась");
      await h.back();
      h.expect(await h.until('document.querySelector("#install")?.open !== true'), "Back не закрив модалку");
    },
  },
  {
    name: "тема: профіль → віджет → «Просто» перемикає лист стилів, «Сяйво» повертає, день/ніч у тій же картці", run: async (h) => {
      await h.click('[data-tab="me"]'); await h.wait(300);
      h.expect((await h.count("#p-material")) === 1, "немає віджета «Тема»");
      h.expect(await h.until('document.querySelectorAll("#p-tone [data-form] clipPath").length === 4 && document.querySelectorAll("[data-material-id] [data-form] clipPath").length > 1'), "кольори та теми без форм");
      await h.click('[data-tone-id="green"]');
      h.expect(await h.until('document.documentElement.dataset.tone === "green" && document.querySelector(\'[data-tone-id="green"][aria-checked="true"]\')'), "відтінок не змінився");
      await h.click('[data-tone-id=""]');
      h.expect(await h.until('!document.documentElement.dataset.tone'), "відтінок не скинувся");
      h.expect((await h.count('#p-material [data-material-id="plain"]')) === 1, "у стрічці немає картинки «Просто»");
      const bundled = (await h.count('script[type="module"][src="app.js"]')) === 1;
      const base = bundled ? 'link[rel="stylesheet"][href="app.css"]' : 'link[rel="stylesheet"][href*="daisyui"][href$="themes.css"]';
      h.expect((await h.count(base)) === 1, "немає базового стилю");
      const stylesheet = await h.attr(base, "href");
      await h.click('[data-material-id="plain"]'); await h.wait(300);
      h.expect((await h.attr("html", "data-material")) === "plain", "html[data-material] не став plain");
      h.expect((await h.count('link[rel="stylesheet"][href$="/_rt/theme-plain.css"]')) === 1, "лінк теми не переключився на theme-plain.css");
      h.expect((await h.count(base)) === 1 && (await h.attr(base, "href")) === stylesheet, "базовий стиль змінився");
      await h.click('[data-material-id="lum"]'); await h.wait(300);
      h.expect((await h.attr("html", "data-material")) === "lum", "повернення до «Сяйва» не спрацювало");
      h.expect((await h.count('link[rel="stylesheet"][href$="/_rt/theme-lum.css"]')) === 1, "лінк теми не повернувся до theme-lum.css");
      await h.click('#p-theme [data-mode="day"]'); await h.wait(200);
      h.expect((await h.attr("html", "data-theme")) === "signal-light", "«День» не перемкнув html[data-theme]");
      await h.click('#p-theme [data-mode="night"]'); await h.wait(200);
      h.expect((await h.attr("html", "data-theme")) === "signal", "«Ніч» не повернула html[data-theme]");
    },
  },
  {
    name: "Lite у зовнішньому вигляді показує список без втрати пошуку", run: async (h) => {
      await h.click('[data-tab="me"]');
      await h.click('[data-appearance] [data-display="lite"] input');
      h.expect(await h.until('document.documentElement.hasAttribute("data-ms-lite")'), "Lite не ввімкнувся");
      await h.click('[data-tab="apps"]');
      if (await h.count("[data-store-return]")) await h.click("[data-store-return]");
      h.expect(await h.until('document.querySelectorAll(".st-line").length >= 70'), "Lite не показав увесь список");
      h.expect((await h.count(".st-wheel")) === 0, "залишилася об'ємна вітрина");
      await h.type("[data-store-query]", "handpan");
      h.expect(await h.until('document.querySelectorAll(".st-line").length === 1 && document.querySelector(".st-line").dataset.app === "handpan"'), "у Lite не працює пошук");
      await h.click('[data-tab="me"]');
      await h.click('[data-display="auto"] input');
      h.expect(await h.until('!!document.querySelector(\'[data-display="auto"] input:checked\')'), "Авто не відновлено");
    },
  },
  {
    name: "рух: сусідня картка росте, попередня зменшується, у спокої рух припиняється", run: async (h) => {
      await h.goto("?__anim=1", 0);
      h.expect(await h.until('!!document.querySelector("nav [data-tab=apps]")'), "немає острівця");
      await h.click("nav [data-tab=apps]");
      h.expect(await h.until('!!document.querySelector("html[data-mr-motion] .st-wheel[data-rested]") && !document.getAnimations().some(a => a.id === "store-focus")'), "вітрина не готова до руху");
      const first = await h.attr(".st-central", "data-app");
      const next = await h.attr('[data-ray="0"]', "data-app");
      await h.click('[data-step="1"]');
      h.expect(await h.until(`(() => {
        const sizes = id => {
          const motion = document.querySelector('[data-app="' + id + '"] .st-token')?.getAnimations().find(a => a.id === "store-focus");
          return motion?.effect.getKeyframes().map(f => new DOMMatrix(f.transform).a) || [];
        };
        const incoming = sizes(${JSON.stringify(next)}), outgoing = sizes(${JSON.stringify(first)});
        return incoming[0] < incoming[1] && outgoing[0] > outgoing[1];
      })()`, 2000), "немає одночасної зміни розмірів");
      h.expect(await h.until(`document.querySelector(".st-central")?.dataset.app === ${JSON.stringify(next)} &&
        !document.getAnimations().some(a => a.id === "store-focus")`), "рух не завершився на вибраній картці");
    },
  },
];
