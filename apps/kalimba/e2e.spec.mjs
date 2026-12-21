const ready = async (h) => { for (let i = 0; i < 20; i++) { if ((await h.count("[data-tine]")) > 0) break; await h.wait(500); } };

export default [
  {
    name: "калімба: 17 пелюсток + 6 ладів + пісні + Flow", run: async (h) => {
      await ready(h); await h.wait(200);
      h.expect((await h.count("[data-tine]")) === 17, "немає 17 пелюсток");
      h.expect((await h.count("[data-scale]")) === 6, "немає 6 ладів");
      h.expect((await h.count("[data-song]")) === 6, "немає 5 пісень + Flow у рейлі");
      h.expect((await h.count('[data-song="flow"]')) === 1, "немає Flow");
      h.expect((await h.count("[data-voice]")) === 6, "немає 6 голосів");
      h.expect((await h.attr('[data-tine="8"]', "aria-label")) === "C4", "центральна пелюстка не C4 (tonic)");
      h.expect((await h.count("[data-voice-form] path")) === 1, "у голосу немає своєї форми");
    },
  },
  {
    name: "форма голосу перетікає у форму обраного голосу", run: async (h) => {
      await ready(h);
      h.expect((await h.attr("[data-voice-form]", "data-voice-form")) === "SoftBurst", "класик не у своїй формі");
      const before = await h.attr("[data-voice-form] path", "d");
      h.expect(!!before, "форма голосу не намальована");
      await h.tap('[data-voice="bell"]'); await h.wait(450);
      h.expect((await h.attr("[data-voice-form]", "data-voice-form")) === "PuffyDiamond", "форма не змінилась на дзвін");
      h.expect((await h.attr("[data-voice-form] path", "d")) !== before, "контур форми не перетік");
      await h.tap('[data-voice="classic"]'); await h.wait(450);
      h.expect((await h.attr("[data-voice-form]", "data-voice-form")) === "SoftBurst", "форма не повернулась до класика");
    },
  },
  {
    name: "перемикач голосу обирається", run: async (h) => {
      await ready(h);
      await h.tap('[data-voice="bell"]'); await h.wait(120);
      h.expect((await h.attr('[data-voice="bell"]', "aria-pressed")) === "true", "голос не обрався");
      await h.tap('[data-voice="classic"]'); await h.wait(90);
      h.expect((await h.attr('[data-voice="classic"]', "aria-pressed")) === "true", "не повернувся класик");
    },
  },
  {
    name: "Flow генерує і грає, потім зупиняється", run: async (h) => {
      await ready(h);
      await h.tap('[data-song="flow"]'); await h.wait(120);
      h.expect((await h.attr('[data-song="flow"]', "aria-pressed")) === "true", "Flow не почав грати");
      await h.tap('[data-song="flow"]'); await h.wait(120);
      h.expect(!(await h.attr('[data-song="flow"]', "aria-pressed")) || (await h.attr('[data-song="flow"]', "aria-pressed")) === "false", "Flow не зупинився");
    },
  },
  {
    name: "пісня Аватара перебудовує лад у мажор", run: async (h) => {
      await ready(h);
      await h.click('[data-scale="minor"]'); await h.wait(150);
      h.expect((await h.attr('[data-tine="9"]', "aria-label")) === "Eb4", "не перейшло в мінор");
      await h.tap('[data-song="avatarLeaves"]'); await h.wait(160);
      h.expect((await h.attr('[data-tine="9"]', "aria-label")) === "E4", "пісня не перебудувала лад у мажор");
      await h.tap('[data-song="avatarLeaves"]'); await h.wait(90);
    },
  },
  {
    name: "тап по пелюстці підсвічує її", run: async (h) => {
      await ready(h);
      const key = '[data-tine="8"]';
      const idle = `!!document.querySelector('${key}:not([data-hit])')`;
      h.expect(await h.until(idle), "пелюстка не згасла після пісні");
      const background = await h.css(key, "background-color");
      await h.click(key);
      h.expect(await h.until(`(() => {
        const tine = document.querySelector('${key}[data-hit="1"]');
        return !!tine && getComputedStyle(tine).backgroundColor !== ${JSON.stringify(background)};
      })()`), "пелюстка не підсвітилась при тапі");
      h.expect(await h.until(idle), "підсвітка не згасла");
    },
  },
  {
    name: "перемикач ладу перебудовує пелюстки", run: async (h) => {
      await ready(h);
      await h.click('[data-scale="minor"]'); await h.wait(150);
      h.expect((await h.attr('[data-scale="minor"]', "aria-pressed")) === "true", "лад не обрався");
      h.expect((await h.attr('[data-tine="9"]', "aria-label")) === "Eb4", "ноти не перебудувались під мінор");
      await h.click('[data-scale="major"]'); await h.wait(150);
      h.expect((await h.attr('[data-tine="9"]', "aria-label")) === "E4", "не повернувся мажор");
    },
  },
  {
    name: "демо-мелодія вмикається і зупиняється", run: async (h) => {
      await ready(h);
      await h.click('[data-song="twinkle"]'); await h.wait(90);
      h.expect((await h.attr('[data-song="twinkle"]', "aria-pressed")) === "true", "мелодія не почала грати");
      await h.click('[data-song="twinkle"]'); await h.wait(90);
      h.expect((await h.attr('[data-song="twinkle"]', "aria-pressed")) !== "true", "мелодія не зупинилась");
    },
  },
  {
    name: "i18n EN/UA", run: async (h) => {
      await h.click('[data-tab="me"]'); await h.wait(150);
      await h.click('[data-loc="en"]'); await h.wait(250);
      h.expect(/Play|Language/i.test(await h.bodyText()), "не EN");
      await h.click('[data-loc="uk"]'); await h.wait(250);
      h.expect(/Грати|Мова/.test(await h.bodyText()), "не UA");
      await h.click('[data-tab="play"]'); await h.wait(120);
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
