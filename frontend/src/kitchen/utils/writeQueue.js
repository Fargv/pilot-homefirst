// Whole-list responses must be applied in click order. An error must not stall later saves.
export function createWriteQueue() {
  let tail = Promise.resolve();
  let closed = false;
  const enqueue = task => {
    const next = tail.then(() => closed ? null : task());
    tail = next.then(() => undefined, () => undefined);
    return next;
  };
  enqueue.close = () => { closed = true; };
  enqueue.drain = () => tail;
  return enqueue;
}
