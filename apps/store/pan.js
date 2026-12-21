import { useLayoutEffect, useRef } from "preact/hooks";
import { FEEL } from "/_rt/comb.js";
import { haptic } from "/_rt/sensors.js";

const h = Math.sqrt(3) / 2;
const pitch = .402;
const enlarged = .39 * 1.46, small = .21 * .88;
const motion = () => document.documentElement.hasAttribute("data-mr-motion");
const directions = [[1, 0, 1], [-1, 0, -1], [-.5, h, 2], [.5, -h, -2], [.5, h, 3], [-.5, -h, -3]];
const center = [0, 0, 0];

function rest(g) {
  if (g.node && !g.moving) g.node.setAttribute("data-rested", "");
}

function capture(node) {
  const tiles = new Map();
  if (!node || !motion()) return tiles;
  for (const cell of node.children) {
    const face = cell.querySelector(".st-token");
    const box = face.getBoundingClientRect();
    tiles.set(cell.dataset.app, {
      el: face, x: box.x + box.width / 2, y: box.y + box.height / 2, size: box.width,
      width: parseFloat(getComputedStyle(face).width), center: cell.classList.contains("st-central"),
    });
  }
  return tiles;
}

function cancel(g) {
  for (const a of g.effects || []) a.cancel();
  g.effects = [];
}

function travel(g) {
  const before = g.before;
  g.before = null;
  cancel(g);
  if (!g.node || g.moving || !motion() || !g.node.animate) return;
  const after = capture(g.node);
  const css = getComputedStyle(g.node);
  const easing = css.getPropertyValue("--ease-out").trim();
  const duration = parseFloat(css.getPropertyValue("--t-move"));
  if (!(duration > 0) || !Number.isFinite(duration) || !easing) return;
  for (const [id, tile] of after) {
    const prev = before?.get(id);
    if (!tile.width || !tile.size) continue;
    const goal = tile.size / tile.width;
    const shift = prev && (prev.center || tile.center);
    const start = shift
      ? `translate3d(${prev.x - tile.x}px, ${prev.y - tile.y}px, 0) scale(${prev.size / tile.width})`
      : `scale(${tile.center ? 1 : goal * .95})`;
    g.effects.push(tile.el.animate([
      { transform: start, opacity: shift ? 1 : .35 },
      { transform: `translate3d(0, 0, 0) scale(${goal})`, opacity: 1 },
    ], { easing, duration, id: "store-focus" }));
  }
}
const wrap = (i, n) => ((i % n) + n) % n;

export function ring(apps, current) {
  const used = new Set([current]);
  const cells = [];
  for (const [i, [x, y, step]] of directions.entries()) {
    const index = wrap(current + step, apps.length);
    if (used.has(index)) continue;
    used.add(index);
    cells.push({
      app: apps[index],
      position: {
        "data-ray": i, "data-zone": y < 0 ? "top" : "rest",
        style: `left:${50 + 100 * pitch * x}%;top:${50 + 100 * pitch * y}%`,
      },
    });
  }
  return cells;
}

function advance(g, x, y, select) {
  g.x += x;
  g.y += y;
  const before = g.index;
  for (;;) {
    let best = .5001, axis;
    for (const dir of directions) {
      const distance = -(g.x * dir[0] + g.y * dir[1]);
      if (distance > best) { best = distance; axis = dir; }
    }
    if (!axis) break;
    g.x += axis[0];
    g.y += axis[1];
    g.index = wrap(g.index + axis[2], g.apps.length);
  }
  if (g.index !== before) {
    select(g.apps[g.index].id);
    const now = performance.now();
    if (now - g.tickAt >= FEEL.gap) {
      g.tickAt = now;
      haptic.buzz(FEEL.detent);
    }
  }
}

function paint(g) {
  const offset = `translate3d(calc(-50% + ${g.x * g.pitch}px), calc(-50% + ${g.y * g.pitch}px), 0)`;
  for (const el of g.node.children) {
    const [x, y] = directions[el.dataset.ray] || center;
    const d = Math.hypot(x + g.x, y + g.y);
    const t = Math.max(0, 1 - d);
    const size = small + (enlarged - small) * t * t * (3 - 2 * t);
    el.style.transform = offset;
    el.style.opacity = String(Math.max(0, Math.min(1, (1.3 - d) / .3)));
    el.firstElementChild.style.transform = `scale(${size / (x || y ? .21 : .39)})`;
  }
}

function stop(g) {
  cancel(g);
  if (g.frame) cancelAnimationFrame(g.frame);
  if (g.moving && g.node) {
    g.node.removeAttribute("data-panning");
    for (const cell of g.node.children) {
      cell.style.removeProperty("transform");
      cell.style.removeProperty("opacity");
      cell.firstElementChild.style.removeProperty("transform");
    }
  }
  g.frame = 0;
  g.id = null;
  g.moving = false;
}

export function usePan(apps, current, select, compact, category) {
  const g = useRef({ id: null }).current;
  const wheel = useRef(null);
  useLayoutEffect(() => {
    g.node = wheel.current;
    if (!g.moving) {
      rest(g);
      travel(g);
    }
  }, [apps[current]?.id, compact, category]);
  useLayoutEffect(() => () => stop(g), [compact, category]);
  useLayoutEffect(() => { if (g.moving) paint(g); });
  const pick = (id) => {
    if (g.id != null) return;
    g.before = capture(g.node);
    stop(g);
    select(id);
  };
  const start = (e) => {
    if (e.button !== 0 || !e.isPrimary || g.id != null || apps.length < 2) return;
    if (g.moving) { stop(g); rest(g); }
    const node = e.currentTarget;
    Object.assign(g, {
      node, id: e.pointerId, apps, index: current, pitch: Math.max(1, node.clientWidth * pitch),
      x: 0, y: 0, px: e.clientX, py: e.clientY, time: e.timeStamp, vx: 0, vy: 0, tickAt: -Infinity, dragged: false,
    });
  };
  const move = (e) => {
    if (e.pointerId !== g.id) return;
    const dx = e.clientX - g.px, dy = e.clientY - g.py;
    if (!g.moving) {
      if (Math.hypot(dx, dy) < 7) return;
      cancel(g);
      g.moving = g.dragged = true;
      g.node.removeAttribute("data-rested");
      if (e.isTrusted && e.type === "pointermove") g.node.setPointerCapture(g.id);
      g.node.setAttribute("data-panning", "");
    }
    if (!dx && !dy) return;
    const dt = Math.max(8, e.timeStamp - g.time);
    g.vx = dx / dt;
    g.vy = dy / dt;
    g.px = e.clientX;
    g.py = e.clientY;
    g.time = e.timeStamp;
    advance(g, dx / g.pitch, dy / g.pitch, select);
    if (!g.frame) g.frame = requestAnimationFrame(() => { g.frame = 0; paint(g); });
  };
  const end = (e) => {
    if (e.pointerId !== g.id) return;
    const released = e.type === "pointerup";
    if (released) move(e);
    g.id = null;
    if (!g.moving) { rest(g); return; }
    if (g.frame) cancelAnimationFrame(g.frame);
    const duration = motion() ? parseFloat(getComputedStyle(g.node).getPropertyValue("--t-state")) : 0;
    if (!(duration > 0) || !Number.isFinite(duration)) {
      if (released && performance.now() - g.tickAt >= FEEL.gap) haptic.buzz(FEEL.land);
      stop(g);
      return rest(g);
    }
    if (released && e.timeStamp - g.time < 75) {
      const f = Math.min(68 / g.pitch, .32 / (Math.hypot(g.vx, g.vy) || 1));
      const x = f * g.vx, y = f * g.vy;
      advance(g, x, y, select);
      g.x -= x;
      g.y -= y;
    }
    const start = performance.now(), x = g.x, y = g.y;
    const settle = (now) => {
      const t = Math.min(1, Math.max(0, (now - start) / duration));
      if (t === 1 || !motion()) {
        if (released && !document.hidden) haptic.buzz(FEEL.land);
        stop(g);
        return rest(g);
      }
      g.x = x * (1 - t) ** 3;
      g.y = y * (1 - t) ** 3;
      paint(g);
      g.frame = requestAnimationFrame(settle);
    };
    g.frame = requestAnimationFrame(settle);
  };
  return {
    pick,
    bindings: {
      ref: wheel, onPointerDown: start, onPointerMove: move, onPointerUp: end, onPointerCancel: end,
      onLostPointerCapture: (e) => { if (e.target === e.currentTarget) end(e); },
      onDragStart: (e) => e.preventDefault(),
      onClickCapture: (e) => {
        if (!g.dragged || !e.detail) return;
        e.preventDefault();
        e.stopPropagation();
      },
    },
  };
}
