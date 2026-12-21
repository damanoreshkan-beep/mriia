const ready = async (h) => { for (let i = 0; i < 20; i++) { if ((await h.count("[data-result]")) > 0) break; await h.wait(300); } };

export default [
  {
    name: "generator: result image + prompt + generate/save", run: async (h) => {
      await ready(h);
      h.expect((await h.count("[data-result]")) >= 1, "немає згенерованого зображення");
      h.expect((await h.count("[data-slide]")) === 4, "має бути 4 слайди на вибір");
      h.expect((await h.count("[data-dots] span")) === 4, "немає крапок слайдів");
      h.expect((await h.count("#prompt")) === 1, "немає поля опису");
      h.expect((await h.count("[data-go]")) === 1, "немає кнопки генерації");
      h.expect((await h.count("[data-save]")) === 1, "немає кнопки збереження");
      h.expect(await h.until(`(() => {
        const panel = document.querySelector(".im-composer")?.getBoundingClientRect();
        const go = document.querySelector("[data-go]")?.getBoundingClientRect();
        const dock = document.querySelector("[data-dock]")?.getBoundingClientRect();
        return panel && go && dock && panel.width > innerWidth * .6 && go.left >= panel.left && go.right <= panel.right && go.bottom <= dock.top + 1;
      })()`), "зона керування обрізана або перекрита навігацією");
    },
  },
  {
    name: "generate re-creates the image (no API in the gate)", run: async (h) => {
      await ready(h);
      const before = await h.attr("[data-result]", "src");
      await h.type("#prompt", "a quiet neon city in the rain");
      await h.click("[data-go]"); await h.wait(400);
      let after = before, ok = false;
      for (let i = 0; i < 12; i++) { after = await h.attr("[data-result]", "src"); if (after && after !== before) { ok = true; break; } await h.wait(200); }
      h.expect(ok, "нове зображення не згенерувалось");
    },
  },
  {
    name: "перемикач швидкість/якість перемикається", run: async (h) => {
      await ready(h);
      h.expect(await h.attr("[data-q=fast]", "aria-pressed") === "true", "швидкість не активна за замовчуванням");
      await h.click("[data-q='2k']");
      await h.wait(150);
      h.expect(await h.attr("[data-q='2k']", "aria-pressed") === "true", "якість не увімкнулась");
      h.expect(await h.attr("[data-q=fast]", "aria-pressed") === "false", "швидкість не вимкнулась після вибору якості");
    },
  },
  {
    name: "тап по зображенню відкриває повний розмір; Back закриває", run: async (h) => {
      await ready(h);
      await h.click('[data-slide="0"]'); await h.wait(250);
      h.expect((await h.count("[data-lightbox]")) === 1, "повноекранний перегляд не відкрився");
      await h.back(); await h.wait(300);
      h.expect((await h.count("[data-lightbox]")) === 0, "Back не закрив повноекранний перегляд");
    },
  },
  {
    name: "пропорції: екран за замовчуванням, перемикаються", run: async (h) => {
      await ready(h);
      h.expect(await h.attr("[data-aspect=screen]", "aria-pressed") === "true", "екран не активний за замовчуванням");
      await h.click("[data-aspect=landscape]"); await h.wait(150);
      h.expect(await h.attr("[data-aspect=landscape]", "aria-pressed") === "true", "пейзаж не увімкнувся");
      h.expect(await h.attr("[data-aspect=screen]", "aria-pressed") === "false", "екран не вимкнувся");
      await h.click("[data-aspect=screen]"); await h.wait(100);
    },
  },
  {
    name: "кнопка «Випадковий опис» заповнює поле (гейт: без мережі)", run: async (h) => {
      await ready(h);
      h.expect((await h.count("[data-dream]")) === 1, "немає кнопки автоопису");
      await h.type("#prompt", "");
      await h.wait(80);
      await h.click("[data-dream]"); await h.wait(150);
      h.expect((await h.prop("#prompt", "value")).trim().length > 0, "автоопис не заповнив поле");
    },
  },
  {
    name: "під час генерації є «Скасувати»; після нього — можна генерувати знову", run: async (h) => {
      await ready(h);
      await h.type("#prompt", "a lighthouse in a storm");
      await h.click("[data-go]");
      const seen = (await h.count("[data-cancel]")) === 1;
      if (seen) { await h.click("[data-cancel]"); await h.wait(150); }
      await h.wait(400);
      h.expect((await h.count("[data-go]")) === 1, "після скасування/завершення немає кнопки генерації");
    },
  },
  {
    name: "історія промптів: іконка → sheet, тап підставляє, Back закриває", run: async (h) => {
      await ready(h);
      await h.type("#prompt", "a lighthouse in a storm"); await h.click("[data-go]"); await h.wait(500);
      await h.type("#prompt", ""); await h.wait(80);
      await h.click("[data-history]"); await h.wait(250);
      h.expect((await h.prop("#hist-make", "open")) === true, "sheet історії не відкрився");
      h.expect((await h.count("#hist-make [data-hist-item]")) >= 1, "історія порожня після генерації");
      await h.click('#hist-make [data-hist-item="0"]'); await h.wait(250);
      h.expect((await h.prop("#hist-make", "open")) !== true, "sheet не закрився після вибору");
      h.expect(/lighthouse/.test(await h.prop("#prompt", "value")), "вибраний рядок не потрапив у поле");
      await h.click("[data-history]"); await h.wait(250);
      await h.back(); await h.wait(300);
      h.expect((await h.prop("#hist-make", "open")) !== true, "Back не закрив sheet історії");
    },
  },
  {
    name: "форма промпту: рядок історії у власній формі, ті самі слова — та сама форма", run: async (h) => {
      await ready(h);
      await h.type("#prompt", "a lighthouse in a storm"); await h.click("[data-go]"); await h.wait(500);
      await h.click("[data-history]"); await h.wait(250);
      const row = '#hist-make [data-hist-item="0"]';
      const was = await h.attr(`${row} [data-form]`, "data-form");
      h.expect(!!was, "у промпту немає форми");
      h.expect((await h.count(`#hist-make-c-${was} path`)) === 1, `немає обрису форми ${was}`);
      h.expect((await h.count(`${row} .im-form-rim path`)) === 1, "у форми немає краю світла");
      await h.back(); await h.wait(300);
      await h.type("#prompt", "a quiet neon city in the rain"); await h.click("[data-go]"); await h.wait(500);
      await h.click("[data-history]"); await h.wait(250);
      h.expect((await h.attr('#hist-make [data-hist-item="1"] [data-form]', "data-form")) === was, "форма промпту змінилась, коли він посунувся в списку");
      await h.back(); await h.wait(300);
    },
  },
  {
    name: "порожній опис не запускає генерацію", run: async (h) => {
      await ready(h);
      await h.type("#prompt", "");
      await h.wait(120);
      h.expect((await h.count("[data-go][disabled]")) === 1 || (await h.count("[data-go]:disabled")) === 1, "кнопка не задизейблена на порожньому описі");
    },
  },
  {
    name: "редактор: готове джерело, інструкція, кнопка редагування", run: async (h) => {
      await h.click('[data-tab="edit"]'); await h.wait(400);
      h.expect((await h.count("[data-result]")) === 1, "немає зображення на сцені редактора");
      h.expect((await h.count("#prompt")) === 1, "немає поля інструкції у вкладці редагування");
      h.expect((await h.count("[data-edit]")) === 1, "немає кнопки редагування");
    },
  },
  {
    name: "редагування змінює зображення і дає збереження (гейт: без мережі)", run: async (h) => {
      await h.click('[data-tab="edit"]'); await h.wait(400);
      const before = await h.attr("[data-result]", "src");
      await h.type("#prompt", "додай сніг");
      await h.click("[data-edit]");
      let after = before, changed = false;
      for (let i = 0; i < 15; i++) {
        after = await h.attr("[data-result]", "src");
        if (after && after !== before) { changed = true; break; }
        await h.wait(250);
      }
      h.expect(changed, "редагування не змінило зображення");
      h.expect((await h.count("[data-slide]")) === 4, "має бути 4 варіанти редагування");
      h.expect((await h.count("[data-save]")) === 1, "немає збереження після завершеного редагування");
      await h.click('[data-slide="0"]'); await h.wait(250);
      h.expect((await h.count("[data-lightbox]")) === 1, "повний розмір не відкрився з редактора");
      await h.back(); await h.wait(300);
      h.expect((await h.count("[data-lightbox]")) === 0, "Back не закрив повний розмір у редакторі");
    },
  },
  {
    name: "читання: фото на сцені, текст, теги, копіювати / спитати ще", run: async (h) => {
      await h.click('[data-tab="read"]'); await h.wait(400);
      h.expect((await h.count("[data-result]")) === 1, "немає зображення на сцені читання");
      h.expect((await h.count("[data-text]")) === 1, "немає прочитаного тексту");
      h.expect((await h.count("[data-tags] .badge")) >= 3, "немає тегів під текстом");
      h.expect((await h.count("[data-copy]")) === 1, "немає кнопки копіювання");
      h.expect((await h.count("[data-ask]")) === 1, "немає кнопки «спитати ще»");
      const description = await h.text("[data-text]");
      await h.click("[data-text-size]");
      h.expect(await h.until('document.querySelector("[data-text-size]")?.getAttribute("aria-expanded") === "true"', 3000), "опис не розгорнувся");
      await h.back();
      h.expect(await h.until('document.querySelector("[data-text-size]")?.getAttribute("aria-expanded") === "false"', 3000), "Back не згорнув опис");
      h.expect(await h.text("[data-text]") === description, "після Back змінився опис");
    },
  },
  {
    name: "«Використати в Твори» переносить опис у промпт генерації", run: async (h) => {
      await h.click('[data-tab="read"]'); await h.wait(400);
      await h.click("[data-to-make]"); await h.wait(400);
      h.expect((await h.count("[data-go]")) === 1, "не перейшло у Твори");
      h.expect(/Гірське озеро/.test(await h.prop("#prompt", "value")), "опис не став промптом");
    },
  },
  {
    name: "спитати ще → питання → відповідь (гейт: без мережі)", run: async (h) => {
      await h.click('[data-tab="read"]'); await h.wait(400);
      await h.click("[data-ask]"); await h.wait(200);
      h.expect((await h.count("#question")) === 1, "немає поля питання після «спитати ще»");
      await h.type("#question", "яка пора доби?");
      await h.click("[data-read-go]");
      let ok = false;
      for (let i = 0; i < 15; i++) { if ((await h.count("[data-text]")) === 1) { ok = true; break; } await h.wait(200); }
      h.expect(ok, "відповідь не з'явилась");
    },
  },
  {
    name: "«Використати в Онови» переносить фото як джерело й опис як інструкцію", run: async (h) => {
      await h.click('[data-tab="read"]'); await h.wait(400);
      const photo = await h.attr('[data-tab="read"]', "data-tab") && await h.attr("[data-result]", "src");
      await h.click("[data-to-edit]"); await h.wait(500);
      h.expect((await h.count("[data-edit]")) === 1, "не перейшло в Онови");
      h.expect((await h.attr("[data-result]", "src")) === photo, "фото з Опиши не стало джерелом в Онови");
      h.expect(/Гірське озеро/.test(await h.prop("#prompt", "value")), "опис не став інструкцією");
    },
  },
  {
    name: "Back повертає з камери до вибору фото в редакторі й читанні", run: async (h) => {
      for (const tab of ["edit", "read"]) {
        await h.click(`[data-tab="${tab}"]`);
        const panel = tab === "edit" ? "[data-edit]" : "[data-read]";
        h.expect(await h.until(`document.querySelector("${panel}") && document.querySelector("[data-new]")`, 3000), `не відкрився розділ ${tab}`);
        await h.click("[data-new]");
        h.expect(await h.until('document.querySelector("[data-src-camera]")', 3000), `${tab} не пропонує камеру`);
        await h.click("[data-src-camera]");
        h.expect(await h.until('document.querySelector("[data-prime]")', 3000), `${tab} не відкрив камеру`);
        await h.back();
        h.expect(await h.until('!document.querySelector("[data-prime]") && document.querySelector("[data-src-camera]")', 3000), `Back не закрив камеру в ${tab}`);
      }
    },
  },
  {
    name: "i18n EN/UA", run: async (h) => {
      await h.click('[data-tab="make"]'); await h.wait(150);
      await h.click('[data-tab="me"]'); await h.wait(150);
      await h.click('[data-loc="en"]'); await h.wait(250);
      h.expect(/Make|Language|Imagine/i.test(await h.bodyText()), "не EN");
      await h.click('[data-loc="uk"]'); await h.wait(250);
      h.expect(/Твори|Мова|Уяви/i.test(await h.bodyText()), "не UA");
      await h.click('[data-tab="make"]'); await h.wait(120);
    },
  },
  {
    name: "PWA: профіль → модалка, Back закриває", run: async (h) => {
      await h.click('[data-tab="me"]'); await h.wait(150);
      await h.click("#p-install"); await h.wait(150);
      h.expect((await h.prop("#install", "open")) === true, "модалка не відкрилась");
      await h.back(); await h.wait(200);
      h.expect((await h.prop("#install", "open")) !== true, "Back не закрив");
    },
  },
];
