/**
 * For readings that take a while. Each call returns the latest finished value at once and
 * starts a new reading when the last one is older than `every` ms. Nothing runs while
 * nobody has the dashboard open.
 */
export function background(read, every) {
  let value, startedAt = 0, busy = false;
  return () => {
    if (!busy && Date.now() - startedAt > every) {
      busy = true;
      startedAt = Date.now();
      read().then((v) => { value = v; }, () => {}).finally(() => { busy = false; });
    }
    return value;
  };
}
