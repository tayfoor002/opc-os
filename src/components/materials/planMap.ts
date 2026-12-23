import { key, type EventDM } from "./dm";
import type { Row } from "./stock";

export function currentPin(
  row: Row,
  path: string | undefined,
  site: string,
  name: string,
) {
  if (!path) return;
  const point = row.moves.findLast(
    (e) =>
      e.path === path &&
      e.zone === site &&
      e.marker === name &&
      (e.kind === "pin" || e.kind === "identify") &&
      !e.paletteAction,
  );
  return point?.removed ? undefined : point;
}

export function palette(rows: Row[], path: string | undefined) {
  const latest = new Map<string, EventDM>();
  for (const r of rows)
    for (const e of r.moves) {
      if (!path || e.kind !== "pin" || e.path !== path || !e.paletteAction)
        continue;
      const ref = key(r.item.code),
        prev = latest.get(ref);
      if (!prev || (prev.at || "") <= (e.at || "")) latest.set(ref, e);
    }
  return new Map(
    [...latest]
      .filter(([, e]) => e.paletteAction === "apply" && e.color)
      .map(([ref, e]) => [ref, e.color!]),
  );
}

// Bound memory by rasterising the visible rectangle, independent of the PDF page dimensions.
export function visibleArea(
  width: number,
  height: number,
  left: number,
  top: number,
  viewWidth: number,
  viewHeight: number,
  dpr: number,
) {
  const x = Math.max(0, Math.floor(left - 96)),
    y = Math.max(0, Math.floor(top - 96));
  const w = Math.min(width - x, Math.ceil(left + viewWidth + 96) - x),
    h = Math.min(height - y, Math.ceil(top + viewHeight + 96) - y);
  if (w <= 0 || h <= 0) return;
  const scale = Math.min(
    Math.max(2, dpr),
    8192 / Math.max(w, h),
    Math.sqrt(16000000 / (w * h)),
  );
  return { x, y, w, h, scale };
}
