export function audioStart(now, next) {
  return next > now + 0.005 && next <= now + 0.35 ? next : now + 0.14;
}

export function createTuner({ tune, stream, scan, seek, reset, post }) {
  let action = { type: "stream" }, pending = null;
  function request(m) {
    if (action.type === "stop") return;
    if (m.type === "tune") {
      pending = m.freq;
      action = { type: "stream" };
    } else if (m.type === "stop" || (action.type === "stream" && (m.type === "scan" || m.type === "seek"))) action = m;
  }
  async function run(freq) {
    while (action.type !== "stop") {
      const task = action;
      const active = () => action === task;
      try {
        if (pending !== null) {
          const next = pending;
          await tune(next);
          if (action.type === "stop" || pending !== next) continue;
          pending = null;
          freq = next;
          reset(freq);
        } else if (task.type === "stream") await stream(freq, active);
        else {
          const result = task.type === "scan" ? await scan(active) : await seek(freq, task.dir, active);
          if (!active()) continue;
          const next = result.freq ?? freq;
          await tune(next);
          if (!active()) continue;
          freq = next;
          post(result);
          reset(freq);
          action = { type: "stream" };
        }
      } catch (error) {
        if (active()) throw error;
      }
    }
  }
  return { request, run };
}

export async function playBlocks(read, depth, active, process) {
  const next = () => read().catch((error) => ({ error }));
  const queue = Array.from({ length: depth }, next);
  let misses = 0;
  try {
    while (active()) {
      const block = await queue.shift();
      if (!active()) return;
      if (block.error || !block.length) {
        if (++misses > 1 || (block.error && block.error.code !== "failed")) throw block.error || new Error("empty USB read");
        queue.push(next());
        continue;
      }
      misses = 0;
      queue.push(next());
      process(block);
    }
  } finally {
    await Promise.allSettled(queue);
  }
}
