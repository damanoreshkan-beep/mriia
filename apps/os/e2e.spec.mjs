async function openSection(h, id) {
  await h.click('[data-tab="home"]');
  h.expect(await h.until(`!!document.querySelector("[data-flower] [data-go=${id}]")`), `missing petal ${id}`);
  await h.click(`[data-go=${id}]`);
  h.expect(await h.until(`!!document.querySelector("[data-enter=${id}]")`), `cannot select ${id}`);
  await h.click(`[data-enter=${id}]`);
  h.expect(await h.until(`!!document.querySelector("[data-screen=${id}]")`), `cannot enter ${id}`);
}

export default [
  {
    name: "home: the device reads itself, and every fact has a line", run: async (h) => {
      await h.click('[data-tab="home"]');
      await h.until(`!!document.querySelector("[data-home] details:not([open])")`);
      await h.click("[data-home] summary");
      await h.until(`!!document.querySelector("[data-home] details[open] [data-hero]") && /gate device/i.test(document.querySelector("[data-state]").textContent)`);
      const state = await h.text("[data-state]");
      for (const want of [/gate device/i, /android/i, /%/, /bridge \d+/]) {
        h.expect(want.test(state), `панель пристрою без ${want}: ${state.slice(0, 200)}`);
      }
      await h.click("[data-home] summary");
      h.expect(await h.until('document.querySelectorAll("[data-go][data-form]").length === 8'), "немає восьми форм");
      h.expect((await h.count("[data-tiles] [data-go]")) === 8, "очікував вісім плиток входу");
      h.expect((await h.count('[data-go="gear"]')) === 1, "немає плитки пристроїв");
      h.expect((await h.count("[data-go][data-store]")) === 1, "немає плитки магазину");
    },
  },
  {
    name: "flower selects every section, wraps, and keeps the selected section on return", run: async (h) => {
      for (const id of ["scenes", "gear", "perms", "store", "audit", "station", "ports", "console"]) {
        await h.click(`[data-go=${id}]`);
        h.expect(await h.until(`!!document.querySelector("[data-flower=${id}] [data-enter=${id}]")`), `selection lost for ${id}`);
        h.expect((await h.count("[data-go][aria-pressed=true]")) === 1, "expected exactly one selection");
        h.expect((await h.attr(`[data-go=${id}]`, "aria-pressed")) === "true", `missing selection state for ${id}`);
      }
      await h.click("[data-next]");
      h.expect(await h.until('!!document.querySelector("[data-enter=scenes]")'), "next does not wrap");
      await h.click("[data-previous]");
      h.expect(await h.until('!!document.querySelector("[data-enter=console]")'), "previous does not wrap");
      await h.click("[data-all-sections]");
      h.expect(await h.until('document.querySelectorAll("[data-comb] [data-go]").length === 8'), "incomplete section list");
      await h.click("[data-back-to-flower]");
      h.expect(await h.until('!!document.querySelector("[data-enter=console]")'), "selection lost on return");
      await h.click("[data-next]");
      h.expect(await h.until('!!document.querySelector("[data-enter=scenes]")'), "scenes unavailable");
      await h.click("[data-section-action]");
      h.expect(await h.until('!!document.querySelector("[data-scenes-count]")'), "section action did not open scenes");
      await h.back();
      h.expect(await h.until('!!document.querySelector("[data-enter=scenes]")'), "back lost the current section");
    },
  },
  {
    name: "sections keep their own back step", run: async (h) => {
      await h.click("[data-all-sections]");
      h.expect(await h.until('!!document.querySelector("[data-comb] [data-go=scenes]")'), "scenes missing from the list");
      await h.click("[data-comb] [data-go=scenes]");
      h.expect(await h.until('!!document.querySelector("[data-scenes-count]")'), "scenes did not open from the list");
      await h.back();
      h.expect(await h.until('!!document.querySelector("[data-back-to-flower]")'), "back skipped all sections");
      await h.back();
      h.expect(await h.until('!!document.querySelector("[data-enter=scenes]")'), "back skipped the flower");
    },
  },
  {
    name: "lite retains every destination and opens scenes", run: async (h) => {
      h.expect((await h.count("[data-home] [data-lite]")) === 0, "Home should not contain a mode switch");
      await h.click('[data-tab="me"]');
      h.expect(await h.until('document.querySelectorAll("[data-appearance] [data-display]").length === 3'), "appearance controls missing");
      await h.click("[data-display=lite]");
      h.expect(await h.until('document.querySelector("[data-display=lite] input")?.checked && document.documentElement.hasAttribute("data-ms-lite")'), "Lite not selected");
      await h.click('[data-tab="home"]');
      h.expect(await h.until('document.querySelectorAll("[data-comb=lite] [data-go]").length === 8'), "неповні соти");
      h.expect((await h.count("[data-machine]")) === 0, "активна графіка у легкому режимі");
      await h.click("[data-go=scenes]");
      h.expect(await h.until('!!document.querySelector("[data-scenes-count]")'), "сцени недоступні");
      await h.back();
      h.expect(await h.until('!!document.querySelector("[data-comb=lite]")'), "скинувся режим");
      await h.click('[data-tab="me"]');
      h.expect(await h.until('document.querySelector("[data-display=lite] input")?.checked'), "Lite was not retained");
      await h.click("[data-display=auto]");
      h.expect(await h.until('document.querySelector("[data-display=auto] input")?.checked'), "Auto not restored");
      await h.click('[data-tab="home"]');
      h.expect(await h.until('document.querySelectorAll("[data-flower] [data-go]").length === 8'), "flower did not return");
    },
  },
  {
    name: "console: one level down, and one press walks the whole checklist", run: async (h) => {
      await openSection(h, "console");
      h.expect((await h.count("[data-tiles]")) === 0, "консоль не зайняла екран");
      const rows = await h.count("[data-action]");
      h.expect(rows >= 6, `очікував рядок на кожну дію каталогу, знайшов ${rows}`);
      h.expect(/bridge \d+/i.test(await h.text("[data-bridge]")), "панель мосту не показує версію");

      await h.click("#run-all"); await h.wait(1200);
      h.expect(/\d+\s*\/\s*\d+/.test(await h.text("[data-tally]")), "лічильник не показує прогін");
      h.expect((await h.count("[data-result]")) >= 6, "результати не записались");
      const rep = await h.text("[data-report]");
      h.expect(/sdk/i.test(rep) && /model/i.test(rep), "звіт без sdk/model");

      await h.back(); await h.wait(300);
      h.expect((await h.count("[data-tiles]")) === 1, "Back не повернув до панелі пристрою");
    },
  },
  {
    name: "station: the capability that had no home now has an address", run: async (h) => {
      await openSection(h, "station");
      h.expect((await h.count("[data-station]")) === 1, "екран станції не відкрився");
      await h.click("#srv-toggle"); await h.wait(400);
      h.expect(/http:\/\//.test(await h.text("[data-station]")), "станція не показала адресу");
      await h.back(); await h.wait(300);
      h.expect((await h.count("[data-tiles]")) === 1, "Back не повернув до панелі пристрою");
    },
  },
  {
    name: "bridge: starting the control bridge shows its MCP address", run: async (h) => {
      await openSection(h, "audit");
      await h.until(`!!document.querySelector('#bridge-toggle')`);
      await h.click("#bridge-toggle");
      await h.until(`document.querySelector('[data-audit]').textContent.includes('127.0.0.1:8765/mcp')`);
      await h.until(`document.querySelector('[data-audit]').textContent.includes('0123456789abcdef')`);
      h.expect((await h.count("#bridge-copy")) === 1, "немає кнопки копіювання токена");
      await h.back();
      await h.until(`!!document.querySelector('[data-tiles]')`);
    },
  },
  {
    name: "mesh: creating the BLE mesh bridge shows the mesh ID and the peers", run: async (h) => {
      await openSection(h, "audit");
      await h.until(`!!document.querySelector('#mesh-toggle') && !document.querySelector('#mesh-toggle').disabled`);
      await h.click("#mesh-toggle");
      await h.until(`document.querySelector('[data-audit]').textContent.includes('anon4f2a')`);
      h.expect((await h.count("#bridge-copy")) === 1, "немає кнопки копіювання токена mesh");
      await h.back();
      await h.until(`!!document.querySelector('[data-tiles]')`);
    },
  },
  {
    name: "permissions: every capability is a tile, and a tile carries its state", run: async (h) => {
      await openSection(h, "perms");
      const tiles = await h.count("[data-perm]");
      h.expect(tiles >= 6, `очікував плитку на кожен дозвіл реєстру, знайшов ${tiles}`);
      h.expect((await h.count("[data-perm][data-state]")) === tiles, "є плитки без стану");
      await h.back(); await h.wait(300);
      h.expect((await h.count("[data-tiles]")) === 1, "Back не повернув до панелі пристрою");
    },
  },
  {
    name: "radar: three radios on one circle, and the counters filter it", run: async (h) => {
      await h.click('[data-tab="radar"]'); await h.wait(400);
      h.expect((await h.count("[data-radar]")) === 1, "радар не намальовано");
      h.expect((await h.count("[data-dev]")) >= 5, "поле пристроїв порожнє під гейтом");
      h.expect((await h.count('[data-dev][data-kind="wifi"]')) >= 2, "мереж на радарі немає");
      h.expect((await h.count('[data-dev][data-kind="cell"]')) >= 2, "сот на радарі немає");
      h.expect((await h.count('[data-dev][data-kind="ble"]')) >= 5, "BLE зник зі спільного списку");
      h.expect((await h.count("[data-host]")) >= 1, "у мережі нічого не знайдено");
      h.expect((await h.count('[data-dev][data-kind="lan"]')) === 0, "хости протекли у список радара");

      h.expect((await h.count("[data-kind-toggle]")) === 4, "фільтр не показує всі чотири види");
      const before = await h.count('[data-dev][data-kind="wifi"]');
      await h.click('[data-kind-toggle="wifi"]'); await h.wait(200);
      h.expect((await h.count('[data-dev][data-kind="wifi"]')) === 0, `фільтр не сховав Wi-Fi (було ${before})`);
      h.expect((await h.count('[data-dev][data-kind="ble"]')) >= 5, "фільтр Wi-Fi зачепив BLE");
      await h.click('[data-kind-toggle="wifi"]'); await h.wait(200);
      h.expect((await h.count('[data-dev][data-kind="wifi"]')) === before, "повторний тап не повернув Wi-Fi");
      h.expect((await h.count("#radar-toggle")) === 1, "немає кнопки сканування");
    },
  },
  {
    name: "files: a tab of its own, and a file opens its preview", run: async (h) => {
      await h.click('[data-tab="files"]'); await h.wait(500);
      h.expect((await h.count("[data-fs-list]")) === 1, "провідник не відкрився на своїй вкладці");
      h.expect((await h.count("[data-fs-entry]")) >= 2, "тека порожня під гейтом");
      await h.click('[data-fs-entry="notes"]'); await h.wait(300);
      h.expect((await h.text("[data-fs-trail]")).includes("notes"), "шлях не показує вкладену теку");
      await h.back(); await h.wait(300);
      h.expect((await h.count("[data-fs-list]")) === 1, "Back вийшов із провідника замість теки вгору");
      await h.click('[data-fs-entry="readme.txt"]'); await h.wait(300);
      h.expect((await h.count("[data-fs-preview]")) === 1, "файл не відкрив перегляд");
      h.expect((await h.text("[data-fs-preview]")).includes("gate sample"), "перегляд не показав вміст");
      await h.back(); await h.wait(300);
      h.expect((await h.count("[data-fs-preview]")) === 0, "Back не закрив перегляд");
    },
  },
  {
    name: "alarms: the shell owns the list, and scheduling reads it back", run: async (h) => {
      await h.click('[data-tab="alarms"]'); await h.wait(300);
      h.expect((await h.count("[data-alarm]")) >= 1, "список запланованого порожній під гейтом");
      h.expect((await h.count("[data-alarm-empty]")) === 0, "показано порожній стан попри наявний будильник");
      await h.click('[data-min="15"]'); await h.wait(120);
      h.expect((await h.prop('[data-min="15"]', "ariaPressed")) === "true", "вибір інтервалу не тримається");
      await h.click("#al-set"); await h.wait(300);
      h.expect((await h.count("[data-alarm]")) >= 1, "після постановки список зник");
    },
  },
  {
    name: "i18n EN/UA", run: async (h) => {
      await h.click('[data-tab="me"]');
      const labels = async (locale, expected) => {
        await h.click(`[data-loc="${locale}"]`);
        const shown = `Array.from(document.querySelectorAll("nav[data-dock] [data-tab]"), el => {
          const label = el.querySelector("span");
          return label && label.textContent === el.getAttribute("aria-label") ? label.textContent : null;
        })`;
        h.expect(await h.until(`JSON.stringify(${shown}) === '${JSON.stringify(expected)}'`), `підписи вкладок ${locale} не збігаються`);
      };
      await labels("en", ["Home", "Radar", "Files", "Alarms", "Me"]);
      h.expect(/Files|Language/i.test(await h.bodyText()), "не EN");
      await labels("uk", ["Огляд", "Радар", "Файли", "Сигнали", "Я"]);
      h.expect(/Файли|Мова/.test(await h.bodyText()), "не UA");
    },
  },
  {
    name: "ports: a claim carries the evidence that earned it", run: async (h) => {
      await openSection(h, "ports");
      h.expect(await h.until(`!!document.querySelector('[data-port="8080"]')`), "підписка не оновила список");
      const rows = await h.count("[data-port]");
      h.expect(rows >= 5, `очікував заповнений список портів під гейтом, знайшов ${rows}`);
      h.expect((await h.count('[data-port="8080"]')) === 1, "кадр із каталогу не дійшов через subscribe");

      const tally = (await h.text("[data-ports-tally]")).trim();
      h.expect(String(rows) === tally, `лічильник ${tally} не збігається з ${rows} рядками`);
      const scope = await h.text("[data-ports-scope]");
      h.expect(/127\.0\.0\.1/.test(scope) && /\d{4,}/.test(scope), `панель обсягу без адрес і числа: ${scope}`);
      const text = await h.bodyText();
      h.expect(/OpenSSH_9\.6/.test(text), "банер SSH не показано як доказ");
      h.expect((await h.count('[data-port="5432"][data-conf="conventional"]')) === 1,
        "мовчазний порт подано не як здогад");
      h.expect((await h.count('[data-port="22"][data-conf="product"]')) === 1, "банер не дав найвищої певності");
      h.expect((await h.count('[data-port="21"][data-conf="ambiguous"]')) === 1, "спільний банер розв’язано на один протокол");
      h.expect(/SMTP \/ FTP/.test(text), "неоднозначність не названо обома іменами");

      await h.back(); await h.wait(300);
      h.expect((await h.count("[data-tiles]")) === 1, "Back не повернув до панелі пристрою");
    },
  },
  {
    name: "routing: permissions screen opens and Back closes it", run: async (h) => {
      await h.click('[data-tab="me"]'); await h.wait(150);
      await h.click("#p-perms"); await h.wait(200);
      h.expect((await h.count('[role="dialog"]')) === 1, "екран дозволів не відкрився");
      await h.back(); await h.wait(250);
      h.expect((await h.count('[role="dialog"]')) === 0, "Back не закрив екран дозволів");
      await h.click('[data-tab="home"]'); await h.wait(150);
    },
  },
];
