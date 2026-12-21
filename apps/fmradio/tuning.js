export const STEP_HZ = 100_000, LOW = 875, HIGH = 1080, PITCH = 10;
export const limit = (tick) => Math.min(HIGH, Math.max(LOW, tick));
export const clampHz = (hz) => Math.round(limit(hz / STEP_HZ)) * STEP_HZ;
export const fmMhz = (hz) => (hz / 1e6).toFixed(1);

export function keyTick(tick, key) {
  switch (key) {
    case "ArrowUp":
    case "ArrowRight": return limit(tick + 1);
    case "ArrowDown":
    case "ArrowLeft": return limit(tick - 1);
    case "PageUp": return limit(tick + 10);
    case "PageDown": return limit(tick - 10);
    case "Home": return LOW;
    case "End": return HIGH;
    default: return null;
  }
}

export function dialGesture(start, x, y) {
  let anchor = x, sliding = false, vertical = false;
  return (left, top, finish, centre) => {
    const dx = left - x, dy = top - y;
    if (!sliding && Math.max(Math.abs(dx), Math.abs(dy)) >= 5) {
      if (Math.abs(dx) <= Math.abs(dy)) vertical = true;
      else sliding = true;
    }
    if (vertical) return null;
    if (!sliding) return finish ? limit(start + (left - centre) / PITCH) : null;
    const raw = start + (anchor - left) / PITCH;
    const target = limit(raw);
    anchor += (target - raw) * PITCH;
    return target;
  };
}
