export function audioStart(now, next) {
  return next > now + 0.005 && next <= now + 0.35 ? next : now + 0.14;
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
