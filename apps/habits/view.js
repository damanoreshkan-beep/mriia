import { html } from "htm/preact";
import { Fragment } from "preact";
import { useEffect, useState } from "preact/hooks";
import { useStore } from "@nanostores/preact";
import { atom } from "nanostores";
import { T } from "/_rt/i18n.js";
import { haptic } from "/_rt/sensors.js";
import { collection, idbSupported } from "/_rt/db.js";
import { downloadBlob } from "/_rt/apk.js";
import { Panel, Sheet } from "/_rt/ui.js";
import { ORGANIC, shapeOf, pathOf } from "/_rt/shape.js";
import { Effect } from "/_rt/fx.js";
import { pipe, map, filter, range, reverse, sortBy, fromEntries, omitBy } from "/_rt/remeda.js";
import { CONFIG } from "./config.js";

const Icon = (icon, cls) => html`<iconify-icon icon=${icon} class=${cls || ""}></iconify-icon>`;
const LABEL = "font-mono uppercase tracking-wide font-semibold text-[length:var(--ms-label)] text-base-content/70";

const habitsColl = collection("habits");
const marksColl = collection("marks");

const $habits = atom([]);
const $marks = atom({});
const $read = atom("loading");
const $draft = atom({ name: "", icon: "lucide:check", color: "#10b981" });

const COLORS = ["#10b981", "#f59e0b", "#3b82f6", "#ef4444", "#8b5cf6", "#ec4899", "#14b8a6", "#f97316"];
const ICONS = ["lucide:check", "lucide:dumbbell", "lucide:book-open", "lucide:droplets", "lucide:moon", "lucide:footprints", "lucide:apple", "lucide:brain", "lucide:pencil", "lucide:heart-pulse", "lucide:leaf", "lucide:music"];

const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const addDays = (d, n) => { const x = new Date(d); x.setHours(12, 0, 0, 0); x.setDate(x.getDate() + n); return x; };
const today = () => ymd(new Date());
const weekdayMon = (d) => (d.getDay() + 6) % 7;
const between = (a, b) => Math.round((new Date(b + "T12:00") - new Date(a + "T12:00")) / 864e5);

function streak(id, marks) {
  let n = 0; const start = marks[id + "|" + today()] ? 0 : 1;
  for (let i = start; ; i++) { if (marks[id + "|" + ymd(addDays(new Date(), -i))]) n++; else break; }
  return n;
}
function longest(id, marks) {
  const days = Object.keys(marks).filter((k) => k.startsWith(id + "|")).map((k) => k.slice(id.length + 1)).sort();
  let max = 0, run = 0, prev = null;
  for (const d of days) { run = (prev && between(prev, d) === 1) ? run + 1 : 1; if (run > max) max = run; prev = d; }
  return max;
}
function monthRate(id, marks) {
  const now = new Date();
  const done = pipe(range(0, now.getDate()), filter((i) => !!marks[id + "|" + ymd(addDays(now, -i))]));
  return Math.round((done.length / now.getDate()) * 100);
}

function formsOf(hs) {
  const used = new Set(), out = {};
  for (const h of hs) {
    let i = ORGANIC.indexOf(shapeOf(h.id));
    for (let n = 0; n < ORGANIC.length && used.has(ORGANIC[i]); n++) i = (i + 1) % ORGANIC.length;
    out[h.id] = ORGANIC[i]; used.add(ORGANIC[i]);
  }
  return out;
}

const tried = (fx) => Effect.tryPromise({ try: async () => fx(), catch: (e) => e });
const quietly = Effect.catchCause(() => Effect.void);
const wantsSeed = () => typeof location !== "undefined" && location.search.includes(CONFIG.seedQuery);
const seeded = Effect.forEach(CONFIG.seedHabits, ([name, icon, color], i) => tried(() => habitsColl.put("seed" + i, { name, icon, color, createdAt: Date.now() + i })).pipe(
  Effect.andThen(Effect.forEach(pipe(range(0, CONFIG.seedDays), filter((d) => (d * 3 + i * 5) % 4 !== 0)),
    (d) => tried(() => marksColl.put("seed" + i + "|" + ymd(addDays(new Date(), -d)), { d: 1 })), { discard: true })),
), { discard: true });
const readHabits = Effect.gen(function* () {
  const hs = yield* tried(() => habitsColl.all());
  const ms = yield* tried(() => marksColl.all());
  return { hs, ms };
});
const shelf = Effect.gen(function* () {
  let { hs, ms } = yield* readHabits;
  if (!hs.length && !ms.length && wantsSeed()) {
    yield* seeded;
    ({ hs, ms } = yield* readHabits);
  }
  const marks = pipe(ms, map((m) => [m.id, 1]), fromEntries());
  $habits.set(pipe(hs, sortBy((h) => h.createdAt || 0)));
  $marks.set(marks);
});
let reading = false;
async function loadAll() {
  if (!idbSupported) { $read.set("ready"); return; }
  if (reading) return;
  reading = true;
  try { await Effect.runPromise(shelf); $read.set("ready"); }
  catch { $read.set("error"); }
  finally { reading = false; }
}
async function addHabit(name, icon, color) {
  const id = "h" + Date.now().toString(36) + Math.floor(performance.now()).toString(36);
  const h = { name: name.trim(), icon, color, createdAt: Date.now() };
  $habits.set([...$habits.get(), { id, ...h }]);
  try { await habitsColl.put(id, h); } catch { }
  return id;
}
async function removeHabit(id) {
  $habits.set($habits.get().filter((h) => h.id !== id));
  $marks.set(pipe($marks.get(), omitBy((_, k) => k.startsWith(id + "|"))));
  await Effect.runPromise(purged(id));
}
const purged = (id) => tried(() => habitsColl.remove(id)).pipe(
  Effect.andThen(tried(() => marksColl.all())),
  Effect.flatMap((all) => Effect.forEach(all.filter((r) => r.id.startsWith(id + "|")), (r) => tried(() => marksColl.remove(r.id)), { concurrency: "unbounded", discard: true })),
  quietly,
);
async function toggle(id, day) {
  const key = id + "|" + day, m = { ...$marks.get() };
  if (m[key]) { delete m[key]; $marks.set(m); haptic.tick(); try { await marksColl.remove(key); } catch { } }
  else { m[key] = 1; $marks.set(m); haptic.bump(); try { await marksColl.put(key, { d: 1 }); } catch { } }
}
function exportData() {
  const blob = new Blob([JSON.stringify({ habits: $habits.get(), marks: Object.keys($marks.get()) }, null, 2)], { type: "application/json" });
  downloadBlob(blob, "habits.json");
}
async function importData(file) {
  await Effect.runPromise(tried(() => file.text()).pipe(
    Effect.map((text) => JSON.parse(text)),
    Effect.tap((d) => Effect.forEach(d.habits || [], (h) => tried(() => habitsColl.put(h.id, { name: h.name, icon: h.icon, color: h.color, createdAt: h.createdAt || Date.now() })), { discard: true })),
    Effect.tap((d) => Effect.forEach(d.marks || [], (k) => tried(() => marksColl.put(k, { d: 1 })), { discard: true })),
    Effect.andThen(tried(loadAll)),
    quietly,
  ));
}

const Dots = ({ h, marks, onToggle, t }) => {
  const days = pipe(range(1, 8), reverse(), map((i) => ymd(addDays(new Date(), -i))));
  return html`<div class="overflow-x-auto -mx-0.5 px-0.5"><div class="flex gap-1.5 w-max pt-0.5" role="group" aria-label=${T(t, "week")}>${days.map((d) => {
    const on = !!marks[h.id + "|" + d];
    return html`<button key=${d} type="button" onClick=${() => onToggle(h.id, d)} aria-pressed=${on}
      aria-label=${`${d} ${on ? T(t, "done") : T(t, "notDone")}`}
      class=${`hb-cell ms-press w-6 h-6 rounded-[var(--ms-r-in)] shrink-0 ${on ? "sf-e2" : "sf-inset"}`}
      style=${on ? `background:${h.color}` : ""}></button>`;
  })}</div></div>`;
};

function Heatmap({ h, marks, onToggle, t }) {
  const now = new Date(), WEEKS = 13;
  const start = addDays(now, -weekdayMon(now) - 7 * (WEEKS - 1));
  const cols = [];
  for (let w = 0; w < WEEKS; w++) {
    const cells = [];
    for (let r = 0; r < 7; r++) {
      const d = ymd(addDays(start, w * 7 + r)), future = between(today(), d) > 0, on = !!marks[h.id + "|" + d];
      cells.push(html`<button key=${d} type="button" disabled=${future} onClick=${() => onToggle(h.id, d)}
        aria-label=${`${d} ${on ? T(t, "done") : T(t, "notDone")}`}
        class=${`hb-cell w-3.5 h-3.5 rounded-[3px] ${future ? "opacity-0" : "ms-press"} ${on ? "" : "sf-inset"}`}
        style=${`${on ? "background:" + h.color + ";" : ""}${d === today() ? "outline:1px solid " + h.color + ";outline-offset:1px" : ""}`}></button>`);
    }
    cols.push(html`<div class="flex flex-col gap-[3px]" key=${w}>${cells}</div>`);
  }
  return html`<div class="overflow-x-auto -mx-1 px-1"><div class="flex gap-[3px] w-max">${cols}</div></div>`;
}

const Stat = ({ n, label }) => html`<div class="flex-1 text-center">
  <div class="text-2xl font-bold tabular-nums">${n}</div>
  <div class=${`${LABEL} mt-0.5`}>${label}</div></div>`;

function AddSheet({ open, onClose, t }) {
  const draft = useStore($draft);
  const save = async () => { if (!draft.name.trim()) return; await addHabit(draft.name, draft.icon, draft.color); $draft.set({ name: "", icon: "lucide:check", color: "#10b981" }); onClose(); };
  return html`<${Sheet} id="h-add" open=${open} onClose=${onClose} title=${T(t, "newHabit")} icon="lucide:plus">
    <textarea rows="1" data-line id="h-name" class="input w-full" placeholder=${T(t, "namePh")} value=${draft.name}
      maxlength="40" onInput=${(e) => $draft.set({ ...draft, name: e.target.value })}></textarea>
    <div class="flex flex-col gap-1.5">
      <div class=${LABEL}>${T(t, "icon")}</div>
      <div class="sf-inset rounded-[var(--ms-r-in)] p-2 flex flex-wrap gap-2" id="h-icons">${ICONS.map((ic) => html`<button key=${ic} type="button" aria-label=${ic} aria-pressed=${draft.icon === ic}
        onClick=${() => $draft.set({ ...draft, icon: ic })}
        class="hb-pick ms-press w-10 h-10 rounded-[var(--ms-r-in)] flex items-center justify-center"
        style=${draft.icon === ic ? `color:${draft.color}` : ""}>${Icon(ic, "text-lg")}</button>`)}</div>
    </div>
    <div class="flex flex-col gap-1.5">
      <div class=${LABEL}>${T(t, "color")}</div>
      ${""}
      <div class="sf-inset rounded-[var(--ms-r-in)] p-2 flex flex-wrap gap-2">${COLORS.map((c) => html`<button key=${c} type="button" aria-label=${c} aria-pressed=${draft.color === c}
        onClick=${() => $draft.set({ ...draft, color: c })}
        class="hb-pick ms-press w-8 h-8 rounded-full"
        style=${`background:${c};${draft.color === c ? `outline:2px solid ${c};outline-offset:2px` : ""}`}></button>`)}</div>
    </div>
    <button id="h-save" class="btn btn-primary mt-1" disabled=${!draft.name.trim()} onClick=${save}>${T(t, "add")}</button>
  </${Sheet}>`;
}

function DetailSheet({ open, id, t, onClose, confirm }) {
  const habits = useStore($habits), marks = useStore($marks);
  const h = habits.find((x) => x.id === id);
  const askDelete = () => h && confirm({
    title: T(t, "delHabitTitle", { name: h.name }),
    body: T(t, "delHabitBody", { n: Object.keys(marks).filter((k) => k.startsWith(h.id + "|")).length }),
    verb: T(t, "delete"),
    onConfirm: async () => { await removeHabit(h.id); onClose(); },
  });
  const form = h ? formsOf(habits)[h.id] : null, done = h ? !!marks[h.id + "|" + today()] : false;
  return html`<${Sheet} id="h-detail" open=${open && !!h} onClose=${onClose} title=${h ? h.name : null} icon=${h ? h.icon : null}>
    ${h ? html`<${Fragment}>
      <div data-orb data-form=${form} data-done=${done ? "true" : "false"} class="hb-orb" style=${`--hb:${h.color}`} aria-hidden="true">
        <svg class="hb-defs" width="0" height="0"><clipPath id="hb-clip" clipPathUnits="objectBoundingBox"><path d=${pathOf(form)} /></clipPath></svg>
        <div class="hb-fill"></div>
        <svg class="hb-rim" viewBox="0 0 1 1"><path class="b1" d=${pathOf(form)} /><path class="b2" d=${pathOf(form)} /><path class="e" d=${pathOf(form)} /></svg>
      </div>
      <${Panel}><div class="flex">
        <${Stat} n=${streak(h.id, marks)} label=${T(t, "streak")} />
        <${Stat} n=${longest(h.id, marks)} label=${T(t, "best")} />
        <${Stat} n=${monthRate(h.id, marks) + "%"} label=${T(t, "month")} />
      </div></${Panel}>
      <${Panel} title=${T(t, "week")}>
        <${Dots} h=${h} marks=${marks} onToggle=${toggle} t=${t} />
      </${Panel}>
      <${Panel} title=${T(t, "last13")}>
        <${Heatmap} h=${h} marks=${marks} onToggle=${toggle} t=${t} />
      </${Panel}>
      <button id="d-del" data-haptic="bump" class="btn text-error gap-2" onClick=${askDelete}>${Icon("lucide:trash-2")} ${T(t, "delete")}</button>
    </${Fragment}>` : null}
  </${Sheet}>`;
}

export function habits({ S, closeScreen, confirm }) {
  const t = useStore(S.t), hs = useStore($habits), marks = useStore($marks), read = useStore($read), screen = useStore(S.screen), sheet = useStore(S.sheet);
  const [stamp, setStamp] = useState(today);
  useEffect(() => { if (!new URLSearchParams(location.search).has("__hold")) loadAll(); }, []);
  useEffect(() => {
    let timer;
    const sync = () => {
      clearTimeout(timer);
      setStamp(today());
      const next = new Date();
      next.setHours(24, 0, 0, 0);
      timer = setTimeout(sync, Math.max(100, next.getTime() - Date.now()));
    };
    sync();
    document.addEventListener("visibilitychange", sync);
    return () => { clearTimeout(timer); document.removeEventListener("visibilitychange", sync); };
  }, []);

  if (read === "loading") return html`<div data-skel role="status" aria-busy="true" aria-label=${T(t, "readStatus")} class="hb-skel">
    ${["Flower", "Cookie6Sided", "Clover8Leaf"].map((form) => html`<div aria-hidden="true" key=${form}>
      <svg viewBox="0 0 1 1"><path d=${pathOf(form)}/></svg><span><i/><i/></span><i/>
    </div>`)}
  </div>`;
  if (read === "error") return html`<div class="grid gap-4 py-10 text-center">
    <p role="alert">${T(t, "readError")}</p>
    <button type="button" class="btn btn-primary rounded-full" data-read-retry onClick=${() => location.reload()}>${T(t, "retry")}</button>
  </div>`;

  const detailId = typeof screen === "string" && screen.startsWith("habit:") ? screen.slice(6) : null;
  const forms = formsOf(hs);

  return html`<${Fragment}>
    ${hs.length === 0 ? html`
      <div data-habits="0" class="flex flex-col items-center justify-center text-center gap-3 py-16 px-6 text-muted">
        ${Icon("lucide:sprout", "text-5xl text-primary/70")}
        <div class="font-semibold text-base-content">${T(t, "emptyTitle")}</div>
        <button id="empty-add" class="btn btn-primary gap-2 mt-1" onClick=${() => S.sheet.set(true)}>${Icon("lucide:plus")} ${T(t, "addFirst")}</button>
        ${idbSupported ? null : html`<div class="text-sm text-muted mt-2">${T(t, "noStore")}</div>`}
      </div>` : html`
      <div data-habits=${hs.length} class="ms-stagger flex flex-col gap-2.5">
        
        ${hs.map((h, i) => { const done = !!marks[h.id + "|" + stamp]; const s = streak(h.id, marks); return html`<${Panel} key=${h.id} data-habit=${h.id} data-done=${done ? "true" : "false"} style=${`--i:${i}`}>
            <div class="flex items-center gap-3">
              <button data-open type="button" class="flex items-center gap-3 flex-1 min-w-0 text-left ms-press" aria-label=${`${h.name} — ${T(t, "open")}`} onClick=${() => S.screen.set("habit:" + h.id)}>
                
                <span data-form=${forms[h.id]} class="hb-form" style=${`--hb:${h.color}`}><svg aria-hidden="true" viewBox="0 0 1 1"><path d=${pathOf(forms[h.id])} /></svg>${Icon(h.icon, "text-lg")}</span>
                <span class="min-w-0"><span class="font-semibold block truncate">${h.name}</span>
                  <span class="text-sm text-muted flex items-center gap-1">${s > 0 ? html`${Icon("lucide:flame", "text-[0.9em]")} ${T(t, "dayStreak", { n: s })}` : T(t, "noStreak")}</span></span>
              </button>
              ${""}
              ${""}
              ${""}
              <button data-today type="button" class=${`hb-check ms-press w-9 h-9 rounded-full shrink-0 flex items-center justify-center ${done ? "sf-e3" : "sf-raised"}`}
                aria-pressed=${done} aria-label=${`${h.name} ${T(t, "todayToggle")}`}
                style=${done ? `background:${h.color};color:var(--color-base-100)` : `color:${h.color}`}
                data-haptic="off" onClick=${() => toggle(h.id, today())}>${Icon("lucide:check", "text-lg")}</button>
            </div>
          </${Panel}>`; })}

        <div class="flex items-center gap-2 mt-1" style=${`--i:${hs.length}`}>
          <button id="add-habit" class="btn btn-primary flex-1 gap-2" onClick=${() => S.sheet.set(true)}>${Icon("lucide:plus")} ${T(t, "newHabit")}</button>
          <button class="btn btn-square" aria-label=${T(t, "export")} onClick=${exportData}>${Icon("lucide:download")}</button>
          <label class="btn btn-square" aria-label=${T(t, "import")}>${Icon("lucide:upload")}
            <input type="file" accept="application/json" class="hidden" onChange=${(e) => e.target.files[0] && importData(e.target.files[0])} /></label>
        </div>
      </div>`}

    ${""}
    <${AddSheet} open=${!!sheet} onClose=${() => S.sheet.set(false)} t=${t} />
    <${DetailSheet} open=${!!detailId} id=${detailId} t=${t} onClose=${closeScreen} confirm=${confirm} />
  </${Fragment}>`;
}
