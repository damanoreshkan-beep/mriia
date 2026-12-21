import { html } from "htm/preact";
import { useState, useRef, useEffect } from "preact/hooks";
import { useStore } from "@nanostores/preact";
import { T } from "/_rt/i18n.js";
import { gate } from "/_rt/gate.js";
import { VPS_PROXY } from "/_rt/feed.js";
import { shell } from "/_rt/shell.js";
import { buildApk, apkFilename, downloadBlob } from "/_rt/apk.js";
import { report } from "/_rt/telemetry.js";
import { Effect, Cause } from "/_rt/fx.js";
import { CONFIG } from "./config.js";

const Icon = (icon, cls) => html`<iconify-icon icon=${icon} class=${cls || ""}></iconify-icon>`;

const FW_URL = VPS_PROXY + CONFIG.firmwareRoute;
const FLASH_ADDR = CONFIG.flashAddress;
const tried = (fx) => Effect.tryPromise({ try: async () => fx(), catch: (e) => e });
const squashed = (handle) => Effect.catchCause((cause) => handle(Cause.squash(cause)));
const flashed = tried(() => shell.call("flash.run", { url: FW_URL, address: FLASH_ADDR }));
const selfApk = (name) => tried(() => buildApk({ url: location.href.split("#")[0].split("?")[0], name, power: "flash" }));

const R = 54, C = 2 * Math.PI * R;
const inApk = () => shell.has("flash.run");

const Stick = ({ t }) => html`<svg class="isk-stick" viewBox="0 0 340 350" aria-hidden="true" fill="none">
  ${Array.from({ length: 8 }, (_, i) => html`<ellipse key=${i} rx=${143 - 4 * i} ry=${43 + 3 * i}
    transform=${`rotate(${i * 4.4 - 32} 170 185) translate(170 185)`} stroke="var(--color-secondary)" stroke-width=".65" opacity=${.16 + i * .043} />`)}
  <g transform="rotate(13 170 172)" stroke="#341700" stroke-width="1.2">
    <path d="M98 54L115 37H222L235 290L221 307H103Q93 306 93 296V64Q94 57 98 54Z" fill="#9d4907"/>
    <rect x="95" y="61" height="226" width="31" rx="8" fill="#f58920"/>
    <rect x="100" y="99" height="39" width="11" rx="4" fill="#383027"/>
    <rect x="108" y="39" width="126" height="255" rx="12" fill="#ff962c"/>
    <rect x="113" y="43" width="116" height="247" rx="9" stroke="#ffcb76" fill="#ff9d33"/>
    <rect x="120" y="52" width="101" height="199" rx="6" fill="#131211"/>
    <rect x="126" y="61" width="89" height="174" rx="4" fill="#050504" stroke="#393424"/>
    ${Array.from({ length: 17 }, (_, i) => html`<path key=${i} d="M167 130q-6 -22 3 -32q9 10 3 32" transform=${`rotate(${i * 360 / 17} 170 150)`} stroke="#ffcd6a" stroke-width=".92"/>`)}
    <path d="M173 132l-14 21h10l-2 15 15-22h-11Z" fill="#ffcb65" stroke="#ffcb65"/>
    <text x="170" y="82" text-anchor="middle" stroke="none" fill="#fbf2da" font-size="10">M5</text>
    <text x="170" y="216" text-anchor="middle" stroke="none" fill="#ffcf80" font-size="11">${T(t, "title").toUpperCase()}</text>
    <text x="170" y="272" text-anchor="middle" stroke="none" fill="#5a2400" font-size="10">M5</text>
    <rect x="133" y="296" width="45" height="8" rx="4" fill="#2a251e"/>
  </g>
</svg>`;

export function iskra({ S, toast }) {
  const t = useStore(S.t);
  const [phase, setPhase] = useState("idle");
  const [pct, setPct] = useState(0);
  const [msg, setMsg] = useState(null);
  const busyRef = useRef(false);
  const [apkBusy, setApkBusy] = useState(false);

  useEffect(() => {
    if (gate || !inApk()) return;
    return shell.subscribe("flash.progress", {}, (f) => {
      if (typeof f?.pct === "number") setPct(f.pct / 100);
      if (f?.line) setMsg(String(f.line));
    }, () => { });
  }, []);

  useEffect(() => {
    if (gate || !inApk()) return;
    if (!/[?&]autoflash=1/.test(location.search)) return;
    const id = setTimeout(() => flash(), 900);
    return () => clearTimeout(id);
  }, []);

  const flash = async () => {
    if (busyRef.current || !inApk()) return;
    busyRef.current = true;
    setPhase("flashing"); setPct(0); setMsg(T(t, "connecting"));
    report("flash.start", { via: "native" }, "info");
    await Effect.runPromise(flashed.pipe(
      Effect.tap((r) => Effect.sync(() => {
        report("flash.done", { bytes: r?.bytes || 0 }, "info");
        setPct(1); setMsg(null); setPhase("done"); toast?.(T(t, "toastDone"));
      })),
      squashed((e) => Effect.sync(() => {
        setMsg(String(e?.detail || e?.message || e));
        setPhase("error");
        report("flash.error", { code: e?.code || "", msg: String(e?.detail || e?.message || e).slice(0, 160) });
      })),
      Effect.ensuring(Effect.sync(() => { busyRef.current = false; })),
    ));
  };

  const getApk = async () => {
    if (apkBusy) return;
    setApkBusy(true);
    await Effect.runPromise(Effect.suspend(() => {
      const name = T(t, "title");
      return selfApk(name).pipe(Effect.tap((blob) => Effect.sync(() => downloadBlob(blob, apkFilename(name)))));
    }).pipe(
      squashed((e) => Effect.sync(() => toast?.(String(e?.message || e)))),
      Effect.ensuring(Effect.sync(() => setApkBusy(false))),
    ));
  };

  if (!gate && !inApk()) {
    return html`<div class="isk-stage">
      <div data-dev data-phase="browser" class="isk-device">
        <h1>${T(t, "myDevice")}<span>${T(t, "browser")}</span></h1>
        <${Stick} t=${t} />
      </div>
      <div class="isk-card">
        <div class="isk-model">${T(t, "deviceName")}</div>
        <div class="isk-msg">${T(t, "unsupportedTitle")}</div>
        <div class="isk-hint">${T(t, "unsupportedHint")}</div>
        <button id="apk-btn" disabled=${apkBusy} onClick=${getApk} class="btn btn-primary rounded-2xl isk-go">
          ${Icon("lucide:download", "")}${apkBusy ? T(t, "apkBuilding") : T(t, "getApk")}
        </button>
      </div>
    </div>`;
  }

  const busy = phase === "flashing", done = phase === "done", err = phase === "error";
  const devCls = `isk-dev ${busy ? "is-busy" : done ? "is-done" : err ? "is-err" : ""}`.trim();
  const showPct = busy;
  const glyph = done ? "lucide:check" : err ? "lucide:zap-off" : "lucide:zap";
  const btnLabel = busy ? T(t, "flashing", { p: Math.round(pct * 100) })
    : done ? T(t, "flashAgain") : err ? T(t, "retry") : T(t, "flash");
  const btnIcon = done ? "lucide:check" : err ? "lucide:rotate-ccw" : "lucide:zap";
  const phaseLine = busy ? T(t, "flashingLine")
    : done ? T(t, "doneTitle") : err ? T(t, "errorTitle") : "";
  const hintLine = idleHint(t, phase);

  return html`<div class="isk-stage">
    <h1>${T(t, "myDevice")}<span>${T(t, "deviceName")}</span></h1>
    <div data-dev data-phase=${phase} class=${devCls}>
      <svg class="isk-ring" viewBox="0 0 120 120" aria-hidden="true">
        <circle class="isk-track" cx="60" cy="60" r=${R}></circle>
        <circle class="isk-fill" cx="60" cy="60" r=${R}
          style=${`stroke-dasharray:${C};stroke-dashoffset:${C * (1 - (done ? 1 : pct))}`}></circle>
      </svg>
      <div class="isk-core">
        ${showPct
          ? html`<div class="isk-pct">${Math.round(pct * 100)}<span>%</span></div>`
          : Icon(glyph, "isk-glyph")}
      </div>
    </div>

    <div class="isk-status" role="status">
      ${phaseLine ? html`<div class=${`isk-phase ${err ? "isk-bad" : ""}`.trim()}>${phaseLine}</div>` : null}
      ${hintLine ? html`<div class="isk-hint">${hintLine}</div>` : null}
      ${msg && (busy || err) ? html`<div class=${`isk-chip ${err ? "isk-bad" : ""}`.trim()}>${msg}</div>` : null}
    </div>

    <div class="isk-actions">
      <button id="flash-btn" disabled=${busy} onClick=${flash} class="btn btn-primary rounded-2xl isk-go">
        ${Icon(btnIcon, "")}${btnLabel}
      </button>
      <div class="isk-dev-name">${T(t, "firmwareName")}</div>
    </div>
  </div>`;
}

function idleHint(t, phase) {
  if (phase === "idle") return T(t, "hint");
  if (phase === "done") return T(t, "doneHint");
  if (phase === "error") return T(t, "errorHint");
  return "";
}
