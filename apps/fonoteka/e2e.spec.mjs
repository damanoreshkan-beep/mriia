const ready = async (h) => { for (let i = 0; i < 20; i++) { if ((await h.count("[data-song]")) > 0) break; await h.wait(300); } };

export default [
  {
    name: "полиця: три пісні з фікстури, зчитування місця, транспорт без крутилок", run: async (h) => {
      await ready(h); await h.wait(300);
      h.expect((await h.attr("[data-fonoteka]", "data-songs")) === "3", "не три пісні під гейтом");
      h.expect(/Never Gonna Give You Up \(slowed \+ reverb\)/.test(await h.bodyText()), "немає назви з тегу");
      h.expect(/Польова пісня/.test(await h.bodyText()), "немає назви з імені файлу");
      h.expect(/3 пісень · 17\.9 MB з 3 GB|3 songs · 17\.9 MB of 3 GB/.test(await h.text("[data-usage]")), "немає зчитування місця");
      h.expect(/На телефоні 2 з 3|2 of 3 on this phone/.test(await h.text("[data-onphone]")), "немає зчитування «на телефоні 2 з 3»");
      h.expect((await h.count("[data-transport]")) === 1 && (await h.count("#play")) === 1, "немає одного транспорту");
      h.expect((await h.count("[data-add]")) === 1 && (await h.count('[data-picker][type="file"]')) === 1, "немає кнопки «Додати mp3» з вибором файлу");
      h.expect((await h.count(".loading")) === 0, "крутилка на екрані");
    },
  },
  {
    name: "соти: пісні на GPU-полі ядра (машина готова, атлас і памʼять у шейдері); двійник — три комірки з назвами, обкладинка позначена там, де вона є", run: async (h) => {
      await ready(h);
      h.expect((await h.attr("[data-comb]", "data-comb")) === "gl", `соти не на GPU: ${await h.attr("[data-comb]", "data-comb")}`);
      for (let i = 0; i < 40; i++) { if ((await h.attr("[data-machine]", "data-machine")) === "ready") break; await h.wait(250); }
      h.expect((await h.attr("[data-machine]", "data-machine")) === "ready", `машина не готова: ${await h.attr("[data-machine]", "data-err")}`);
      h.expect((await h.count("[data-comb-twin] > [data-song]")) === 3, "не три пісні у двійнику сот");
      h.expect((await h.count("[data-comb-twin] [data-song] .fk-name")) === 3, "комірка без назви пісні");
      h.expect((await h.count('[data-comb-twin] [data-song][data-cover="true"]')) === 1, "обкладинка з файлу не позначена");
      h.expect((await h.count("[data-mini]")) === 0, "міні-острів повернувся — плеєр завжди над полем");
      if ((await h.attr("[data-stage]", "data-haswebgl")) === "yes") {
        h.expect((await h.attr("[data-stage]", "data-buf")) === "yes", "памʼять машини не дійшла до шейдера");
        for (let i = 0; i < 30; i++) { if ((await h.attr("[data-stage]", "data-cam")) === "yes") break; await h.wait(300); }
        h.expect((await h.attr("[data-stage]", "data-cam")) === "yes", "атлас форм і назв не дійшов до шейдера");
      }
    },
  },
  {
    name: "літери: у кутку шапки, літера звужує соти пісень, ⌫ повертає всі", run: async (h) => {
      await ready(h);
      const twin = 'document.querySelectorAll("[data-comb-twin] > *").length';
      const base = await h.count("[data-comb-twin] > *");
      h.expect((await h.count("header [data-letters]")) === 1, "немає літер у кутку шапки");
      await h.click(".ms-letters-hit");
      h.expect(await h.until('!!document.querySelector("[data-letters][data-open]")'), "дотик не розгорнув літери");
      await h.click('.ms-lk[data-lit]:not([data-k="⇄"])');
      h.expect(await h.until(`${twin} > 0 && ${twin} < ${base}`), "літера не звузила соти");
      await h.click('.ms-lk[data-k="⌫"]');
      h.expect(await h.until(`${twin} === ${base}`), "⌫ не повернув усі соти");
    },
  },
  {
    name: "плеєр: тап на пісню грає її (aria-pressed, data-playing, назва в транспорті), play/pause, next по колу", run: async (h) => {
      await ready(h);
      await h.tap('[data-play="b2c3d4e5f6071829"]'); await h.wait(200);
      h.expect((await h.attr('[data-play="b2c3d4e5f6071829"]', "aria-pressed")) === "true", "пісня не вибрана");
      h.expect((await h.attr("[data-fonoteka]", "data-playing")) === "true", "гра не почалась");
      h.expect(/Never Gonna Give You Up/.test(await h.text("[data-transport]")), "транспорт не показує пісню");
      h.expect(/Rick Astley · 3:33 · 5\.3 MB/.test(await h.text("[data-transport]")), "транспорт без рядка виконавець · довжина · розмір");
      await h.tap("#play"); await h.wait(150);
      h.expect((await h.attr("[data-fonoteka]", "data-playing")) !== "true", "пауза не спрацювала");
      await h.tap("#next"); await h.wait(200);
      h.expect((await h.attr('[data-play="c3d4e5f607182930"]', "aria-pressed")) === "true", "next не перейшов на наступну");
      await h.tap("#next"); await h.wait(200);
      h.expect((await h.attr('[data-play="a1b2c3d4e5f60718"]', "aria-pressed")) === "true", "після останньої — не перша");
    },
  },
  {
    name: "видалення: дія плеєра для поточної пісні; конфірм-шторка називає пісню, Back скасовує, підтвердження прибирає комірку і каже «Видалено»", run: async (h) => {
      await ready(h);
      h.expect((await h.count("[data-albums] [data-del]")) === 0, "кошик повернувся в комірку — дії живуть у плеєрі");
      await h.tap('[data-play="c3d4e5f607182930"]');
      h.expect(await h.until('document.querySelector("[data-transport] [data-del]") && !document.querySelector("[data-transport] [data-del]").disabled'), "дія видалення не з'явилась у плеєрі");
      const quiet = (open) => `(d => !!d && d.open === ${open})(document.querySelector("#confirm")) && document.documentElement.dataset.msOverlays === "${open ? 1 : 0}" && document.documentElement.dataset.msOverlayPending === "0"`;
      await h.tap("[data-transport] [data-del]");
      h.expect(await h.until(quiet(true)), "конфірм не відкрився");
      h.expect(/Польова пісня/.test(await h.text("#confirm")), "конфірм не називає пісню, яку видаляє");
      await h.back();
      h.expect(await h.until(quiet(false)), "Back не закрив конфірм");
      h.expect((await h.count('[data-song="c3d4e5f607182930"]')) === 1, "пісня зникла без підтвердження");
      await h.tap("[data-transport] [data-del]");
      h.expect(await h.until(quiet(true)), `конфірм не відкрився вдруге (del disabled=${await h.prop("[data-transport] [data-del]", "disabled")}, open=${await h.prop("#confirm", "open")}, overlays=${await h.attr("html", "data-ms-overlays")}/${await h.attr("html", "data-ms-overlay-pending")})`);
      await h.click("#confirm-go");
      h.expect(await h.until('!document.querySelector(\'[data-song="c3d4e5f607182930"]\')'), "пісня лишилась після підтвердження");
      h.expect(/Видалено|Deleted/.test(await h.bodyText()), "немає підтвердження");
      h.expect((await h.attr("[data-fonoteka]", "data-songs")) === "2", "лічильник не зменшився");
      h.expect((await h.attr("[data-onphone]", "data-all")) === "true", "лишились дві збережені — має бути «усі на телефоні»");
    },
  },
  {
    name: "YT Music: кнопка додає вподобані соти без скачування; сота має Скачати · Ремікс · Радіо; радіо провалюється вглиб, Back — на крок, дім — на головний шар", run: async (h) => {
      await ready(h);
      const yt = (sel = "") => `document.querySelectorAll('[data-comb-twin] [data-yt]${sel}').length`;
      h.expect((await h.count("[data-comb-twin] [data-yt]")) === 0, "соти YT до підключення");
      const shelf = await h.attr("[data-fonoteka]", "data-songs");
      await h.tap("[data-yt-music]");
      h.expect(await h.until(`${yt()} === 4`), `не чотири вподобані соти: ${await h.count("[data-comb-twin] [data-yt]")}`);
      h.expect((await h.attr("[data-yt-music]", "aria-pressed")) === "true", "кнопка YT Music не увімкнена");
      h.expect((await h.attr("[data-fonoteka]", "data-songs")) === shelf, "вподобані потрапили на полицю без скачування");
      for (const a of ["keep", "mix", "radio"]) h.expect((await h.count(`[data-comb-twin] [data-${a}="dQw4w9WgXcQ"]`)) === 1, `немає дії ${a} на соті`);
      await h.click('[data-comb-twin] [data-keep="dQw4w9WgXcQ"]');
      h.expect(await h.until(`document.querySelector('[data-comb-twin] [data-keep="dQw4w9WgXcQ"]').disabled`), "Скачати не спрацювало");
      h.expect(/Пісня у Фонотеці|The song is in Fonoteka/.test(await h.bodyText()), "немає «Пісня у Фонотеці»");
      await h.click('[data-comb-twin] [data-radio="dQw4w9WgXcQ"]');
      h.expect(await h.until(`document.querySelector("[data-radio-nav]")?.dataset.depth === "1" && ${yt()} === 5 && document.documentElement.dataset.msOverlays === "1"`), "радіо не провалилось на перший рівень");
      h.expect((await h.count("[data-home]")) === 0, "дім на першому рівні дублює Назад");
      h.expect((await h.count('[data-save-list="dQw4w9WgXcQ"]')) === 1, "на шарі радіо немає «Зберегти»");
      await h.tap('[data-save-list="dQw4w9WgXcQ"]');
      h.expect(await h.until('document.querySelector("[data-save-list]")?.disabled === true'), "«Зберегти» не зберегло радіо");
      await h.click('[data-comb-twin] [data-radio="EdSz0PeLVgY"]');
      h.expect(await h.until(`document.querySelector("[data-radio-nav]")?.dataset.depth === "2" && ${yt()} === 4 && document.documentElement.dataset.msOverlays === "2"`), "радіо не провалилось на другий рівень");
      await h.back();
      h.expect(await h.until(`document.querySelector("[data-radio-nav]")?.dataset.depth === "1" && ${yt()} === 5 && document.documentElement.dataset.msOverlayPending === "0"`), "Back не підняв на один рівень");
      await h.click('[data-comb-twin] [data-radio="iJF2vlu0308"]');
      h.expect(await h.until('!!document.querySelector("[data-home]")'), "немає кнопки на головний шар");
      await h.click("[data-home]");
      h.expect(await h.until(`!document.querySelector("[data-radio-nav]") && ${yt()} === 4 && document.documentElement.dataset.msOverlays === "0" && document.documentElement.dataset.msOverlayPending === "0"`), "дім не повернув на головний шар");
      await h.tap("[data-yt-music]");
      h.expect(await h.until(`${yt()} === 0`), "кнопка не сховала соти YT");
    },
  },
  {
    name: "плейліст: сота з назвою на полиці; дотик відкриває його пісні шаром, Back повертає; на соті Грати · Перемішати · Видалити", run: async (h) => {
      await ready(h);
      h.expect((await h.count("[data-comb-twin] [data-playlist]")) === 1, "немає соти плейліста");
      h.expect((await h.count('[data-comb-twin] [data-list] .fk-name')) === 1 && (await h.count('[data-list][aria-label*="Нічна повільна хвиля"]')) === 1, "у соти плейліста немає назви");
      for (const a of ["listplay", "shuffle", "listdel"]) h.expect((await h.count(`[data-comb-twin] [data-${a}="f1x2t3u4r5e6l7s8"]`)) === 1, `немає дії ${a} на соті плейліста`);
      await h.click('[data-comb-twin] [data-list="f1x2t3u4r5e6l7s8"]');
      h.expect(await h.until(`document.querySelector("[data-radio-nav]")?.dataset.depth === "1" && document.querySelectorAll('[data-comb-twin] [data-yt]').length === 3`), "плейліст не відкрився шаром із трьох пісень");
      h.expect((await h.count("[data-save-list]")) === 0, "у плейліста зайва кнопка «Зберегти»");
      await h.back();
      h.expect(await h.until('!document.querySelector("[data-radio-nav]") && document.documentElement.dataset.msOverlayPending === "0"'), "Back не повернув на полицю");
      await h.click('[data-comb-twin] [data-listplay="f1x2t3u4r5e6l7s8"]');
      h.expect(await h.until('document.querySelector("[data-fonoteka]")?.dataset.playing === "true"'), "Грати не запустило плейліст");
    },
  },
  {
    name: "по колу чи далі: перемикач у плеєрі ходить між «далі» і «одна по колу»", run: async (h) => {
      await ready(h);
      h.expect((await h.count("[data-fonoteka] #repeat")) === 1, "немає перемикача");
      const was = await h.attr("[data-fonoteka] #repeat", "data-repeat");
      await h.tap("[data-fonoteka] #repeat"); await h.wait(150);
      const now = await h.attr("[data-fonoteka] #repeat", "data-repeat");
      h.expect(["off", "one"].includes(was) && ["off", "one"].includes(now) && was !== now, `перемикач не перемкнувся (${was} → ${now})`);   
      await h.tap("[data-fonoteka] #repeat"); await h.wait(150);
      h.expect((await h.attr("[data-fonoteka] #repeat", "data-repeat")) === was, "другий тап не повернув режим");
    },
  },
  {
    name: "i18n EN/UA", run: async (h) => {
      await h.click('[data-tab="me"]'); await h.wait(150);
      await h.click('[data-loc="en"]'); await h.wait(250);
      h.expect(/Fonoteka|Songs|Language/i.test(await h.bodyText()), "не EN");
      await h.click('[data-loc="uk"]'); await h.wait(250);
      h.expect(/Фонотека|Пісні|Мова/.test(await h.bodyText()), "не UA");
      await h.click('[data-tab="songs"]'); await h.wait(120);
    },
  },
  {
    name: "PWA: профіль → модалка, Back закриває", run: async (h) => {
      await h.click('[data-tab="me"]');
      h.expect(await h.until('!!document.querySelector("#p-install")'), "немає кнопки встановлення");
      await h.click("#p-install");
      h.expect(await h.until('document.querySelector("#install")?.open === true'), "модалка не відкрилась");
      await h.back();
      h.expect(await h.until('document.querySelector("#install")?.open !== true && document.documentElement.dataset.msOverlayPending === "0"'), "Back не закрив");
    },
  },
];
