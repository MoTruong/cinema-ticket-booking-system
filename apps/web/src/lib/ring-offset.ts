/** Signed distance from `pos` to item `i` going the short way round a ring of `count` items. */
export function ringOffset(i: number, pos: number, count: number): number {
  const d = (((i - pos) % count) + count) % count;
  return d > count / 2 ? d - count : d;
}
