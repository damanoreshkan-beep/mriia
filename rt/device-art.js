import { html } from "htm/preact";
import { useMemo } from "preact/hooks";

const gold = "var(--color-secondary)";
const cool = "var(--color-accent)";
const ink = "var(--color-base-content)";
const paper = "var(--color-base-100)";
const repeat = (size, f) => Array.from({ length: size }, (_, i) => f(i));
const fixed = (x) => Math.round(x * 100) / 100;

function grid() {
  return html`<g opacity=".64">
    <path d="M8 140H332M170 23V257" stroke-dasharray=".65 5" />
    ${repeat(4, i => html`<circle key=${i} cx="170" cy="140" r=${114 - i * 24} opacity=${.57 - i * .11}
      stroke-dasharray=${i % 2 ? "2 3" : "1 1"} />`)}
  </g>`;
}

function arcs() {
  return repeat(8, i => {
    const d = i * 12;
    return html`<path key=${i} d=${`M${134-d} ${85-i*5}Q${89-d*.76} 140 ${134-d} ${195+i*5} M${206+d} ${85-i*5}Q${251+d*.76} 140 ${206+d} ${195+i*5}`}
      stroke=${i === 3 ? cool : gold} stroke-width=${i === 3 ? 1.52 : 1.04} opacity=${.8-i*.05} />`;
  });
}

function orbit() {
  return repeat(3, i => html`<ellipse key=${i} cx="170" cy="140" rx="123" ry="48" stroke=${i ? gold : cool} stroke-width="1.18"
    transform=${`rotate(${i*60+17} 170 140)`} />`);
}

function wave() {
  return html`<g>${grid()}<path d=${repeat(42, i => {
    const d = fixed(14 * Math.cos(i * .32));
    return `M${23+i*7} ${fixed(140-d)}v${fixed(2*d)}`;
  }).join("")} stroke=${gold} stroke-width="2.1" opacity=".8"/></g>`;
}

function dial() {
  return html`<g transform="translate(0 43)">
    <path d="M23 171A147 147 0 0 1 317 171" stroke=${gold}/>
    <path d="M63 171A107 107 0 0 1 277 171" stroke-dasharray="1 5"/>
    ${repeat(61, i => html`<path key=${i} d=${`M170 27v${i%6 ? i%3 ? 7 : 13 : 23}`} stroke-width=${i%6 ? 1 : 1.75}
      stroke=${i % 6 ? ink : gold} transform=${`rotate(${3*i-90} 170 171)`}/>`)}
    <text x="170" y="115" fill=${ink} stroke="none" text-anchor="middle" font-size="16">FM</text>
    <text x="170" y="157" fill=${gold} stroke="none" text-anchor="middle" font-size="36">—.—</text>
    <path d="M10 196H330" stroke-dasharray=".8 4" opacity=".65"/>
  </g>`;
}

function lock() {
  const shape = "M0 -44L38 -22V22L0 44L-38 22V-22Z";
  return html`<g stroke=${gold} transform="translate(170 140)">
    ${repeat(6, i => html`<g key=${i} transform=${`rotate(${i*60}) translate(79 0)`}>
      <path d=${shape} opacity=".58"/><path d=${shape} opacity=".22" transform="scale(.9)"/>
    </g>`)}
    <path d=${shape} stroke-width="1.4"/>
    <rect x="-15" y="-4" width="30" height="22" rx="5" stroke=${ink} stroke-width="2"/>
    <path d="M-9 -4v-6a9 9 0 0 1 18 0v6M0 5V10" stroke=${ink} stroke-width="2.3"/>
  </g>`;
}

function ridges() {
  return html`<g transform="translate(0 18)">
    ${repeat(19, i => {
      const y = 25 + i * 11;
      return html`<path key=${i} d=${`M6 ${y+2}Q56 ${y-38} 116 ${fixed(y+Math.sin(i*.22)*30)}T206 ${y-9}Q257 ${fixed(y+i*1.6)} 329 ${y-36}`}
        stroke=${i % 5 ? ink : gold} stroke-width=${i%5 ? .62 : 1.1} opacity=".42"/>`;
    })}
    <path d="M2 194Q63 87 130 127T227 152Q275 152 338 51" stroke=${paper} stroke-width="11"/>
    <path d="M2 194Q63 87 130 127T227 152Q275 152 338 51" stroke=${cool} stroke-width="2.8" opacity=".8"/>
  </g>`;
}

function measure() {
  return html`<g>${ridges()}
    <g transform="rotate(-32 170 140)" stroke=${gold}>
      <rect x="50" y="113" width="240" height="54" rx="7" fill=${paper}/>
      <path d=${repeat(47, i => `M${55+i*5} 113v${i%5===4 ? 21 : 8}`).join("")}/>
      <path d="M65 150H275" stroke-width=".8" opacity=".66" stroke-dasharray="1 3"/>
    </g>
  </g>`;
}

function folded() {
  return html`<g transform="translate(5 26)">
    <path d="M18 45l98 -31 98 32 98 -32v158l-98 31-98 -32-98 31z" stroke=${gold}/>
    <path d="M116 14V171M214 46V203" opacity=".47"/>
    <path d="M31 122Q113 57 167 119T297 73" stroke-dasharray="3 5"/>
  </g>`;
}

const figures = { grid, arcs, orbit, wave, dial, lock, ridges, measure, folded };

export function DeviceArt({ kind = "grid", icon }) {
  const mark = useMemo(() => figures[kind](), [kind]);
  return html`<div data-device-art=${kind} aria-hidden="true" class="relative w-full mx-auto" style="max-width:min(100%,40dvh);aspect-ratio:340/280">
    <svg viewBox="0 0 340 280" class="w-full h-full" fill="none" stroke=${ink}>
      ${mark}
      ${icon ? html`<rect x="130" y="96" width="80" height="88" rx="18" stroke=${gold} fill=${paper} stroke-width="1.2"/>` : null}
    </svg>
    ${icon ? html`<span class="absolute inset-0 grid place-items-center">
      <iconify-icon icon=${icon} class="text-base-content" style="font-size:min(10vw,4.7dvh,2.55rem)"></iconify-icon>
    </span>` : null}
  </div>`;
}

export function DeviceIntro({ kind, icon, title, status, children }) {
  return html`<div data-device-intro class="w-full flex flex-col gap-3 text-left">
    <h1 class="font-semibold text-xl tracking-tight">${title}</h1>
    <${DeviceArt} kind=${kind} icon=${icon} />
    <div role="status" class="font-medium text-base-content text-lg leading-snug">${status}</div>
    ${children}
  </div>`;
}
