import { html } from "htm/preact";
import { Fragment } from "preact";
import { useRef, useEffect, useLayoutEffect, useState } from "preact/hooks";
import { useStore } from "@nanostores/preact";
import { useBackLayer } from "/_rt/overlay.js";
import { T } from "/_rt/i18n.js";
import { gate } from "/_rt/gate.js";
import { Dust } from "/_rt/dust.js";
import { GlStage } from "/_rt/glstage.js";
import { Segmented, Island, Sheet, Stage } from "/_rt/ui.js";
import { suggestPrompt } from "/_rt/ai-text.js";
import { downloadUrl, shareFile } from "/_rt/apk.js";
import { Lightbox } from "./lightbox.js";
import { edgeStep } from "/_rt/edgetap.js";
import { usePromptHistory, HistorySheet, useOpens } from "./history.js";
import { Chooser, Camera } from "/_rt/intake.js";
import { STYLES, styleOf, styleThumb } from "./styles.js";
import { ORGANIC, shapeOf, pathOf, shaper } from "/_rt/shape.js";
import * as M from "./state.js";

const Icon = (icon, cls) => html`<iconify-icon icon=${icon} class=${cls || ""}></iconify-icon>`;
const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.max(0, s) % 60).padStart(2, "0")}`;
const SPARKS = {
  make: ["a lighthouse in a storm", "an empty station at dawn", "a garden under snow", "a city seen through rain", "a whale above a desert", "a room where the light is wrong"],
  edit: ["turn it into an oil painting", "golden-hour light", "make it snow", "black-and-white film", "turn day into night", "a pencil sketch"],
};
const GATE_EDIT = "add falling snow, cinematic";
const ICONS = { make: "lucide:sparkles", edit: "lucide:wand-sparkles", read: "lucide:scan-eye", blend: "lucide:blend", style: "lucide:palette" };
SPARKS.blend = ["put the second picture into the first", "dress the person in the second picture's outfit", "merge both into one scene", "the style of the second on the first"];
SPARKS.style = ["a woman on a balcony at dusk", "a quiet street after rain", "a cat on a windowsill", "a portrait against a wide sky"];
const tool = "btn btn-ghost btn-sm btn-circle text-base-content/70";
const SHIMMER = `.mg-sh{background:linear-gradient(90deg,rgba(255,255,255,.45) 0%,#fff 50%,rgba(255,255,255,.45) 100%);background-size:200% 100%;-webkit-background-clip:text;background-clip:text;color:transparent;animation:mgSweep 2.2s linear infinite}
@keyframes mgSweep{from{background-position:200% 0}to{background-position:-200% 0}}
@media (prefers-reduced-motion:reduce){.mg-sh{animation:none}}`;

const FORMS = ORGANIC.filter((n) => !["Flower", "PuffyDiamond", "Puffy"].includes(n));
const Forms = () => html`<svg aria-hidden="true" class="mg-forms" width="0" height="0"><defs>${FORMS.map((n) => html`<clipPath key=${"c" + n} id=${`mg-c-${n}`} clipPathUnits="objectBoundingBox"><path d=${pathOf(n)} /></clipPath><path key=${"p" + n} id=${`mg-p-${n}`} d=${pathOf(n)} vector-effect="non-scaling-stroke" />`)}</defs></svg>`;
const StyleForm = (id, src, cls, lit = false) => { const f = shapeOf(id, FORMS); return html`<span data-form=${f} class=${`mg-form ${lit ? "lit" : ""} ${src ? "" : "none"} ${cls}`}>
  ${src ? html`<span class="mg-form-art" style=${`clip-path:url(#mg-c-${f})`}><img src=${src} alt="" loading="lazy" decoding="async" /></span>` : Icon("lucide:ban", "text-xl text-base-content/40")}
  <svg aria-hidden="true" class="mg-rim" viewBox="0 0 1 1"><use href=${`#mg-p-${f}`} /></svg>
</span>`; };
const GO_IDLE = "Cookie7Sided", GO_BUSY = "Cookie4Sided";

export function mirage({ S, toast }) {
  const t = useStore(S.t), loc = useStore(S.locale), screen = useStore(S.screen);
  const mode = useStore(M.$mode);
  const make = useStore(M.$make), edit = useStore(M.$edit), read = useStore(M.$read), blendSt = useStore(M.$blend), styleSt = useStore(M.$style), opts = useStore(M.$opts);
  const st = mode === "make" ? make : mode === "edit" ? edit : mode === "blend" ? blendSt : mode === "style" ? styleSt : read;
  const twoSlot = M.TWO_SLOT.includes(mode);
  const closeCamera = () => M.patch(mode, { phase: twoSlot ? "ready" : "empty", cam: null });
  useBackLayer(mode !== "make" && st.phase === "camera", closeCamera);
  const slides = mode === "read" ? [] : st.slides, cur = slides[st.idx] || slides[0] || null;
  const working = st.phase === "working";
  const goPath = useRef(), goForm = useRef();
  useLayoutEffect(() => { const f = shaper(working ? GO_BUSY : GO_IDLE, (d) => goPath.current?.setAttribute("d", d)); goForm.current = f; return () => f.stop(); }, []);
  useLayoutEffect(() => { goForm.current?.to(working ? GO_BUSY : GO_IDLE); }, [working]);
  const styleOpens = useOpens(screen === "styles");
  const anyBusy = [make, edit, read, blendSt, styleSt].some((s) => s.phase === "working");
  const shown = cur?.url || st.src || st.a || null;
  const text = mode === "read" ? st.question : st.prompt;
  const setText = (v) => M.patch(mode, mode === "read" ? { question: v } : { prompt: v });
  const [hist, remember] = usePromptHistory(mode);
  const [hold, setHold] = useState(false);
  const [compareAll, setCompareAll] = useState(false);
  useBackLayer(compareAll && slides.length > 1, () => setCompareAll(false));
  const album = useRef(null);
  const lite = document.documentElement.hasAttribute("data-ms-lite");
  useEffect(() => { setCompareAll(false); }, [mode, st.phase]);
  const pickVariant = (i) => {
    M.patch(mode, { idx: i });
    if (album.current) album.current.scrollLeft = i * album.current.clientWidth;
    setCompareAll(false);
  };
  const ctx = { t, loc };

  useEffect(() => { M.resume(ctx); }, []);
  const [, tick] = useState(0);
  useEffect(() => { if (!anyBusy) return; const id = setInterval(() => tick((n) => n + 1), 1000); return () => clearInterval(id); }, [anyBusy]);

  const chan = useRef({ busy: 0, arrive: 0, ready: 0 }).current;
  useEffect(() => { chan.busy = anyBusy ? 1 : 0; }, [anyBusy]);
  useEffect(() => {
    if (!shown) { chan.arrive = 0; return; }
    chan.arrive = 1; const t0 = Date.now(); let raf = 0;
    const ease = () => { chan.arrive = Math.max(0, 1 - (Date.now() - t0) / 1400); if (chan.arrive > 0) raf = requestAnimationFrame(ease); };
    raf = requestAnimationFrame(ease);
    return () => cancelAnimationFrame(raf);
  }, [shown]);
  const vary = () => [chan.busy, chan.arrive, M.MODES.indexOf(mode) / M.MODES.length, chan.ready];

  const go = async () => {
    if (working) return M.cancel(mode);
    if (mode === "make") { remember(st.prompt); return M.conjure(ctx); }
    if (mode === "edit") { remember(st.prompt); return M.rework(ctx); }
    if (mode === "blend") { remember(st.prompt); return M.blend(ctx); }
    if (mode === "style") { remember(st.prompt); return M.stylize(ctx); }
    if (st.question.trim()) remember(st.question);
    if (await M.readPhoto(ctx)) S.screen.set("read");
  };
  const dream = async () => {
    if (working) return;
    if (gate) { setText(mode === "make" ? M.GATE_PROMPT : GATE_EDIT); return; }
    const list = SPARKS[mode];
    try { const p = await suggestPrompt(mode === "make" ? "dream" : "edit", list[Math.floor(Math.random() * list.length)], loc); if (p) setText(p.local); } catch { }
  };
  const save = async () => { if (!shown) return; try { await downloadUrl(shown, `mirage-${cur?.seed || Date.now()}.${cur?.ext || "jpg"}`); toast?.(T(t, "saved")); } catch { toast?.(T(t, "eNetwork")); } };
  const share = async () => { if (!shown) return; try { const r = await shareFile(await (await fetch(shown)).blob(), `mirage-${cur?.seed || Date.now()}.${cur?.ext || "jpg"}`); if (r === "saved") toast?.(T(t, "saved")); } catch { toast?.(T(t, "eNetwork")); } };
  const copy = async () => { try { await navigator.clipboard.writeText(read.text); toast?.(T(t, "copied")); } catch { toast?.(T(t, "eNetwork")); } };
  const onScroll = (e) => { const el = e.currentTarget; const n = Math.round(el.scrollLeft / Math.max(1, el.clientWidth)); if (n !== st.idx && n >= 0 && n < slides.length) M.patch(mode, { idx: n }); };
  const onSlidesTap = (e) => {
    const el = e.currentTarget, r = el.getBoundingClientRect();
    const step = slides.length > 1 ? edgeStep(e.clientX ? e.clientX - r.left : null, r.width) : 0;
    if (!step) { S.screen.set("view"); return; }
    const n = st.idx + step;
    if (n >= 0 && n < slides.length) el.scrollTo({ left: n * el.clientWidth, behavior: "smooth" });
  };
  const onKey = (e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); go(); } };
  const canGo = working || (mode === "make" ? !!st.prompt.trim() : mode === "edit" ? !!(st.prompt.trim() && st.src) : twoSlot ? !!(st.prompt.trim() && st.a && st.b) : !!st.src);
  const goIcon = working ? "lucide:square" : ICONS[mode];
  const goLabel = working ? T(t, "stop") : mode === "make" ? T(t, "go") : mode === "edit" ? T(t, "rework") : mode === "blend" ? T(t, "blendGo") : mode === "style" ? T(t, "styleGo") : T(t, st.question.trim() ? "answer" : "tell");
  const placeholder = T(t, mode === "make" ? "promptPlaceholder" : mode === "edit" ? "editPlaceholder" : mode === "blend" ? "blendPlaceholder" : mode === "style" ? "stylePlaceholder" : "askPlaceholder");
  const live = M.liveOf(st.live);
  const elapsed = st.t0 ? Math.round((Date.now() - st.t0) / 1000) : 0;
  const models = useStore(M.$models);
  const enh = useStore(M.$enhance);
  const modelList = M.modelsFor(mode);
  const chosen = opts.model?.[mode] || "auto";
  const modelSel = chosen !== "auto" && !modelList.some((m) => m.id === chosen) && models.at && !models.error ? "auto" : chosen;
  const shortName = (id) => { const n = id.split("/").pop(); return n.length > 20 ? n.slice(0, 19) + "…" : n; };
  const niceName = (id) => id.split("/").pop().replace(/[-_]+/g, " ").trim();
  const optsMeta = modelSel !== "auto" ? shortName(modelSel) : mode === "make" ? T(t, opts.quality === "2k" ? "q2k" : "qFast") : null;
  const styleSel = styleOf(opts.style);
  const label = "font-mono uppercase tracking-wide font-semibold text-[length:var(--ms-label)] text-base-content/70";
  const [body, tags] = (() => { const lines = read.text.trim().split(/\n+/); const last = lines[lines.length - 1] || ""; const isTags = lines.length > 1 && last.split(",").length >= 3 && last.length < 120; return isTags ? [lines.slice(0, -1).join("\n"), last.split(",").map((s) => s.trim()).filter(Boolean)] : [read.text, []]; })();

  const full = "w-full h-full object-cover";
  const bleed = () => {
    if (slides.length) return html`<${Fragment}>
      <div data-slides ref=${album} tabindex="0" role="region" aria-label=${T(t, "slides")} class="ms-stage z-[1] flex overflow-x-auto overflow-y-hidden snap-x snap-mandatory outline-none" style="scrollbar-width:none" onScroll=${onScroll} onClick=${onSlidesTap}>
        ${slides.map((s, i) => html`<div key=${s.url} class="w-full h-full shrink-0 snap-center">
          <img data-result data-slide=${i} src=${s.url} alt=${st.prompt} class=${full} loading=${i > 1 ? "lazy" : "eager"} />
        </div>`)}
      </div>
      ${mode === "edit" && hold ? html`<div class="ms-stage z-[2] pointer-events-none"><img src=${st.original} alt=${T(t, "original")} class=${full} /></div>` : null}
    </${Fragment}>`;
    if (working && !lite) return html`<div class="ms-stage z-[1] pointer-events-none"><${Dust} active=${true} progress=${live.pct ?? Math.min(0.9, elapsed / 40)} /></div>`;
    if (!twoSlot && mode !== "make" && st.src && st.phase !== "camera") return html`<div class="ms-stage z-[1]" onClick=${() => S.screen.set("view")}><img data-result src=${st.src} alt="" class=${full} /></div>`;
    return null;
  };
  const on = (inner) => html`<div class="absolute inset-0 pointer-events-auto">${inner}</div>`;
  const stage = () => {
    if (mode !== "make" && st.phase === "empty") return on(html`<${Chooser} loc=${loc} onPick=${(u) => M.setSource(mode, u)} onCamera=${() => M.patch(mode, { phase: "camera" })} />`);
    if (mode !== "make" && st.phase === "camera") return on(html`<${Camera} loc=${loc} privacy=${T(t, "primePrivacy")} onSettings=${() => S.screen.set("perms")} reason=${T(t, mode === "read" ? "primeReasonRead" : mode === "blend" ? "primeReasonBlend" : mode === "style" ? "primeReasonStyle" : "primeReason")}
      onCapture=${(u) => twoSlot ? M.setSlot(mode, st.cam || "a", u) : M.setSource(mode, u)} onClose=${closeCamera} />`);
    const caption = working ? html`<div data-working class="absolute inset-x-0 bottom-[var(--ms-pad)] flex flex-col items-center gap-1 pointer-events-none text-white">
      <div class=${`font-mono text-[0.72rem] uppercase tracking-[0.18em] tabular-nums ${gate ? "" : "mg-sh"}`}>${T(t, mode === "read" ? "reading" : live.key)} · ${fmt(elapsed)}</div>
      ${live.step ? html`<div class="font-mono text-[0.68rem] text-white/70 tabular-nums">${live.step}</div>` : null}
    </div>` : null;
    if (slides.length) return html`<${Fragment}>
      ${slides.length > 1 ? html`<button data-variants aria-pressed=${compareAll} onClick=${() => setCompareAll(!compareAll)}>
        ${Icon(compareAll ? "lucide:expand" : "lucide:layout-grid")}${T(t, compareAll ? "fullPhoto" : "variants")}
      </button>` : null}
      ${compareAll && slides.length > 1 ? html`<div data-variant-grid class="mg-grid">
        ${slides.map((slide, i) => html`<button key=${slide.url} aria-pressed=${i === st.idx} onClick=${() => pickVariant(i)} aria-label=${T(t, "variant", { n: i + 1 })}>
          <img src=${slide.url} alt="" loading="lazy" decoding="async" />
        </button>`)}
      </div>` : null}
      ${mode === "edit" ? html`<button data-compare aria-label=${T(t, "compare")} class="absolute top-3 left-3 z-10 pointer-events-auto btn btn-sm rounded-full gap-1.5 bg-black/50 text-white border-0 font-mono uppercase tracking-wide text-[0.68rem] select-none"
        onPointerDown=${() => setHold(true)} onPointerUp=${() => setHold(false)} onPointerLeave=${() => setHold(false)} onPointerCancel=${() => setHold(false)} onContextMenu=${(e) => e.preventDefault()}>${Icon("lucide:eye", "text-sm")}${T(t, "original")}</button>` : null}
      ${slides.length > 1 || st.more ? html`<div data-dots class="absolute inset-x-0 bottom-1.5 flex justify-center items-center gap-1.5 pointer-events-none">
        ${slides.map((s, i) => html`<span key=${s.url} class=${`rounded-full shadow-[0_0_4px_rgba(0,0,0,.5)] transition-[width,background-color] duration-[var(--t-state)] ease-[var(--ease-out)] ${i === st.idx ? "w-4 h-1.5 bg-white/90" : "w-1.5 h-1.5 bg-white/45"}`}></span>`)}
        ${st.more ? html`<span class="w-1.5 h-1.5 rounded-full bg-white/45 animate-pulse"></span>` : null}
      </div>` : null}
    </${Fragment}>`;
    if (working) return caption;
    if (twoSlot) return html`<div class="absolute inset-0 pointer-events-auto flex flex-col gap-0.5">
      ${["a", "b"].map((sl) => html`<div key=${sl} data-slot=${sl} class="relative flex-1 min-h-0 flex items-center justify-center overflow-hidden">
        ${st[sl] ? html`<${Fragment}>
          <img data-result src=${st[sl]} alt="" class=${full} onClick=${() => S.screen.set("view")} />
          <button data-slot-clear=${sl} aria-label=${T(t, "clearSlot")} class="absolute top-2 left-2 btn btn-circle btn-xs bg-black/50 text-white border-0" onClick=${() => M.clearSlot(mode, sl)}>${Icon("lucide:x", "text-sm")}</button>
        </${Fragment}>` : html`<${Chooser} loc=${loc} compact onPick=${(u) => M.setSlot(mode, sl, u)} onCamera=${() => M.patch(mode, { phase: "camera", cam: sl })} />`}
        <span data-slot-label=${sl} class="absolute top-2 right-2 rounded-full bg-black/50 px-2 py-0.5 font-mono uppercase tracking-wide text-[0.62rem] text-white">${T(t, mode === "style" ? (sl === "a" ? "slotPhoto" : "slotStyle") : (sl === "a" ? "firstPhoto" : "secondPhoto"))}</span>
      </div>`)}
    </div>`;
    if (st.src && mode === "read" && read.text) return html`<button data-read-open class="absolute bottom-[var(--ms-pad)] left-1/2 -translate-x-1/2 pointer-events-auto btn btn-sm rounded-full gap-1.5 bg-black/50 text-white border-0" onClick=${() => S.screen.set("read")}>${Icon("lucide:scan-eye", "text-base")}${T(t, "readTitle")}</button>`;
    return null;
  };

  const act = (id, icon, label, onClick) => html`<button data-act=${id} class="btn btn-sm btn-circle shrink-0 ms-press" aria-label=${label} title=${label} onClick=${onClick}>${Icon(icon, "text-base")}</button>`;
  const handoff = (id, icon, label, onClick) => html`<button data-act=${id} class="btn btn-sm rounded-full flex-1 min-w-0 gap-1.5 ms-press" aria-label=${label} onClick=${onClick}>${Icon(icon, "text-base shrink-0")}<span class="truncate @max-[15rem]:hidden">${label}</span></button>`;
  const hasResult = !!cur && st.phase === "done";
  const modeItems = M.MODES.map((m) => ({ id: m, label: T(t, "mode" + m[0].toUpperCase() + m.slice(1)), icon: ICONS[m] }));

  return html`<${Fragment}>
    <style>${SHIMMER}</style>
    <${Forms} />
    ${lite ? null : html`<${GlStage} shader=${new URL("mirage.frag", import.meta.url)} seed=${((cur?.seed || 3) % 97) / 97}
      tex=${shown} vary=${vary} texReady=${(r) => { chan.ready = r; }} zClass="z-0" />`}

    <${Lightbox} open=${screen === "view" && !!shown} slides=${slides.length ? slides : null} src=${slides.length ? null : (st.src || st.a)} index=${st.idx}
      onIndex=${(i) => M.patch(mode, { idx: i })} alt=${st.prompt || ""} onClose=${() => S.screen.set(null)} />
    <${HistorySheet} id="hist-mirage" open=${screen === "hist"} onClose=${() => S.screen.set(null)} items=${hist} onPick=${setText} t=${t} locale=${loc} />

    <${Sheet} id="opts" open=${screen === "opts"} onClose=${() => S.screen.set(null)} title=${T(t, "options")} icon="lucide:sliders-horizontal" locale=${loc}>
      <div class="flex flex-col gap-[var(--ms-gap)]">
        ${mode === "make" ? html`<${Fragment}>
          <div class=${label}>${T(t, "quality")}</div>
          <${Segmented} attr="data-q" label=${T(t, "quality")} value=${opts.quality} onChange=${(q) => M.setOpts({ quality: q })}
            items=${[{ id: "fast", label: T(t, "qFast"), icon: "lucide:zap" }, { id: "2k", label: T(t, "q2k"), icon: "lucide:gem" }]} />
          <div class=${label}>${T(t, "aspect")}</div>
          <div role="group" aria-label=${T(t, "aspect")} class="grid grid-cols-4 gap-2">
            ${M.ASPECTS.map((id) => {
              const [a, b] = id.split(":").map(Number), sel = opts.aspect === id, side = 30;
              const w = a >= b ? side : Math.round(side * a / b), h = a >= b ? Math.round(side * b / a) : side;
              return html`<button key=${id} data-aspect=${id} aria-pressed=${sel ? "true" : "false"} onClick=${() => M.setOpts({ aspect: id })}
                class=${`ms-press flex flex-col items-center justify-end gap-1.5 h-[4.5rem] pb-2 rounded-[var(--ms-r)] border transition-colors duration-[var(--t-state)] ease-[var(--ease-out)] ${sel ? "border-primary bg-primary/10" : "border-base-content/10 bg-base-content/[0.03]"}`}>
                <span aria-hidden="true" class=${`rounded-[3px] border-2 ${sel ? "border-primary" : "border-base-content/50"}`} style=${`width:${w}px;height:${h}px`}></span>
                <span class=${`font-mono text-[0.72rem] tabular-nums ${sel ? "text-primary" : "text-muted"}`}>${id}</span>
              </button>`;
            })}
          </div>
        </${Fragment}>` : null}
        ${""}
        <div class="flex items-center justify-between gap-2">
          <div class=${label}>${T(t, "model")}</div>
          <button data-models-check aria-label=${T(t, "modelCheck")} class="btn btn-ghost btn-xs btn-circle text-base-content/70" disabled=${models.loading} onClick=${() => M.loadModels(true)}>${Icon("lucide:refresh-cw", `text-base ${models.loading ? "animate-spin" : ""}`)}</button>
        </div>
        <div role="group" aria-label=${T(t, "model")} class="flex flex-col gap-1.5">
          ${[{ id: "auto" }, ...modelList].map((m) => {
            const on = modelSel === m.id, auto = m.id === "auto", good = !auto && (m.quality ?? m.tier === "2k");
            return html`<button key=${m.id} data-model=${m.id} aria-pressed=${on ? "true" : "false"} title=${auto ? "" : m.id} onClick=${() => M.setModel(mode, m.id)}
              class=${`ms-press flex items-center gap-3 min-h-12 px-3 py-2 text-left rounded-[var(--ms-r)] border transition-colors duration-[var(--t-state)] ease-[var(--ease-out)] ${on ? "border-primary bg-primary/10" : "border-base-content/10 bg-base-content/[0.03]"}`}>
              ${auto ? Icon("lucide:sparkles", `text-lg shrink-0 ${on ? "text-primary" : "text-base-content/70"}`)
                : html`<span aria-hidden="true" class="w-2 h-2 mx-[5px] rounded-full shrink-0" style=${`background:${m.alive ? "var(--color-success)" : "color-mix(in oklch, var(--color-base-content) 30%, transparent)"}`}></span>`}
              <span class="flex-1 min-w-0">
                <span class="block truncate font-medium">${auto ? T(t, "modelAuto") : niceName(m.id)}</span>
                <span class="block truncate text-xs text-muted">${auto ? T(t, "modelAutoHint") : m.id.split("/")[0]}</span>
              </span>
              ${good ? html`<span data-model-quality class="shrink-0 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[0.68rem] font-mono uppercase tracking-wide text-secondary bg-secondary/10">${Icon("lucide:gem", "text-xs")}${T(t, "modelQuality")}</span>` : null}
              ${on ? Icon("lucide:check", "text-lg shrink-0 text-primary") : null}
            </button>`;
          })}
        </div>
        ${models.error && !modelList.length ? html`<p data-models-none class="text-sm text-error">${T(t, "modelsNone")}</p>` : null}
      </div>
    <//>

    ${""}
    <${Sheet} id="styles" open=${screen === "styles"} onClose=${() => S.screen.set(null)} title=${T(t, "styleSheet")} icon="lucide:paintbrush" locale=${loc}>
      ${styleOpens ? html`<div key=${styleOpens} class="grid grid-cols-3 gap-2.5 ms-stagger">
        <button data-style="none" aria-pressed=${!styleSel} onClick=${() => { M.setOpts({ style: "none" }); S.screen.set(null); }}
            class="mg-style ms-press flex flex-col items-center gap-1.5 p-1.5" style="--i:0">
          ${StyleForm("none", null, "w-full", !styleSel)}
          <span class="text-[0.68rem] leading-tight text-center">${T(t, "styleNone")}</span>
        </button>
        ${STYLES.map((s, i) => html`<button data-style=${s.id} key=${s.id} aria-pressed=${opts.style === s.id} onClick=${() => { M.setOpts({ style: s.id }); S.screen.set(null); }}
            class="mg-style ms-press flex flex-col items-center gap-1.5 p-1.5" style=${`--i:${i + 1}`}>
          ${StyleForm(s.id, styleThumb(s.id), "w-full", opts.style === s.id)}
          <span class="text-[0.68rem] leading-tight text-center">${T(t, s.key)}</span>
        </button>`)}
      </div>` : null}
    <//>

    <${Sheet} id="read" open=${screen === "read"} onClose=${() => S.screen.set(null)} title=${T(t, "readTitle")} icon="lucide:scan-eye" locale=${loc}>
      <p data-text class="text-[0.95rem] leading-relaxed whitespace-pre-line">${body}</p>
      ${tags.length ? html`<div data-tags class="flex flex-wrap gap-1.5">${tags.map((tg) => html`<span key=${tg} class="badge badge-ghost rounded-lg font-mono text-[0.68rem] uppercase tracking-wide">${tg}</span>`)}</div>` : null}
      <div class="flex gap-2">
        <button data-to-make class="btn btn-primary flex-1 min-w-0 rounded-full gap-2" onClick=${() => { S.screen.set(null); M.readToMake(); }}>${Icon("lucide:sparkles", "text-lg shrink-0")}<span class="truncate">${T(t, "toMake")}</span></button>
        <button data-to-edit class="btn flex-1 min-w-0 rounded-full gap-2" onClick=${() => { S.screen.set(null); M.readToEdit(); }}>${Icon("lucide:wand-sparkles", "text-lg shrink-0")}<span class="truncate">${T(t, "toEdit")}</span></button>
      </div>
      <div class="flex justify-center gap-2">
        <button data-copy class="btn btn-ghost btn-sm rounded-full gap-2" onClick=${copy}>${Icon("lucide:copy", "text-base")}${T(t, "copy")}</button>
        <button data-ask class="btn btn-ghost btn-sm rounded-full gap-2" onClick=${() => { S.screen.set(null); M.patch("read", { question: "", phase: "ready" }); }}>${Icon("lucide:message-circle-question", "text-base")}${T(t, "askMore")}</button>
      </div>
    <//>

    ${bleed()}
    <div class="mg-compose relative z-10 h-full min-h-0 flex flex-col gap-[var(--ms-gap)] ms-side pointer-events-none">
      <${Stage}>${stage()}<//>

      ${""}
      <div class="ms-side-main shrink-0 flex flex-col justify-center pointer-events-auto">
      <${Island} className="w-full max-w-xl mx-auto flex flex-col gap-[var(--ms-gap)]">
        ${!working && !hasResult && st.phase !== "camera" ? html`<div class="mg-instructions">
          <strong>${modeItems.find((v) => v.id === mode)?.label}</strong>
          <span>${T(t, ({ make: "makeHint", read: "readHint", style: "styleHint", blend: "blendHint", edit: "editHint" })[mode])}</span>
        </div>` : null}
        <${Segmented} attr="data-mode" label=${T(t, "tabStage")} items=${modeItems} value=${mode} onChange=${(m) => M.$mode.set(m)} />

        ${hasResult ? html`<div data-actions class="@container flex items-center gap-1.5">
          ${mode === "edit" ? handoff("keep", "lucide:wand-sparkles", T(t, "keep"), M.keepEditing) : handoff("to-edit", "lucide:wand-sparkles", T(t, "toEdit"), () => M.toEdit(cur.url))}
          ${""}
          ${(() => { const busy = enh.phase === "working" && enh.mode === mode; const hd = !!cur?.hd; const eta = busy && enh.live?.eta ? Math.max(0, Math.round(enh.live.eta - (enh.live.elapsed || 0))) : null;
            return html`<button data-act="enhance" aria-busy=${busy ? "true" : null} aria-pressed=${hd ? "true" : "false"} disabled=${hd || busy || working} class="btn btn-sm rounded-full flex-1 min-w-0 gap-1.5 ms-press"
              aria-label=${T(t, hd ? "enhanced" : busy ? "enhancing" : "enhance")} onClick=${() => M.enhance(mode)}>${Icon(hd ? "lucide:check" : "lucide:scan-eye", "text-base shrink-0")}<span class="truncate @max-[15rem]:hidden">${T(t, hd ? "enhanced" : busy ? "enhancing" : "enhance")}${eta != null ? html` <span class="tabular-nums font-mono text-xs opacity-70">${eta} s</span>` : ""}</span></button>`; })()}
          ${act("save", "lucide:download", T(t, "save"), save)}
          ${act("share", "lucide:share-2", T(t, "share"), share)}
        </div>` : null}
        ${enh.phase === "error" && enh.mode === mode ? html`<div data-enhance-error class="text-sm text-error">${T(t, enh.error || "eFailed")}</div>` : null}

        <div data-field class="sf-inset rounded-[var(--ms-r-in)] p-2 flex flex-col gap-1 focus-within:ring-1 focus-within:ring-base-content/25">
          <textarea id="prompt" rows="2" aria-label=${placeholder}
            class="w-full resize-none bg-transparent border-0 outline-none px-2 pt-1 text-[0.95rem] leading-snug text-base-content placeholder:text-muted"
            placeholder=${placeholder} value=${text}
            onInput=${(e) => setText(e.target.value)} onKeyDown=${onKey}></textarea>
          <div class="flex items-center gap-0.5">
            ${mode !== "read" ? html`<button data-dream aria-label=${T(t, "surprise")} class=${tool} disabled=${working} onClick=${dream}>${Icon("lucide:dices", "text-lg")}</button>` : null}
            <button data-history aria-label=${T(t, "history")} class=${tool} onClick=${() => S.screen.set("hist")}>${Icon("lucide:history", "text-lg")}</button>
            ${mode === "make" ? html`<button data-styles aria-label=${T(t, "styleSheet")} title=${styleSel ? T(t, styleSel.key) : T(t, "styleSheet")} class=${`${tool} ${styleSel ? "ring-1 ring-[var(--app-accent)]" : ""}`} disabled=${working} onClick=${() => S.screen.set("styles")}>
              ${styleSel ? StyleForm(styleSel.id, styleThumb(styleSel.id), "w-5 h-5") : Icon("lucide:paintbrush", "text-lg")}
            </button>` : null}
            <button data-opts aria-label=${T(t, "options")} class="btn btn-ghost btn-sm rounded-full gap-1.5 text-base-content/70 px-2.5" onClick=${() => { M.loadModels(); S.screen.set("opts"); }}>${Icon("lucide:sliders-horizontal", "text-lg")}${optsMeta ? html`<span class="font-mono text-[0.68rem] uppercase tracking-wide">${optsMeta}</span>` : null}</button>
            ${mode !== "make" && st.src ? html`<button data-new aria-label=${T(t, "newPhoto")} class=${tool} disabled=${working} onClick=${() => M.clearSource(mode)}>${Icon("lucide:image-plus", "text-lg")}</button>` : null}
            <div class="flex-1"></div>
            <button data-go aria-label=${goLabel} aria-busy=${working ? "true" : null} class="tp-form ms-press w-12 h-12 shrink-0" disabled=${!canGo} onClick=${go}><svg aria-hidden="true" viewBox="0 0 1 1"><path ref=${goPath} d=${pathOf(GO_IDLE)} /></svg>${Icon(goIcon, "text-xl")}</button>
          </div>
        </div>
        ${st.error ? html`<p data-error role="alert" class="text-sm text-error px-1">${T(t, st.error)}</p>` : null}
      <//>
      </div>
    </div>
  </${Fragment}>`;
}
