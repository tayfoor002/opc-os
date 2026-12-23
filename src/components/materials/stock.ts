import { key, round, lines } from "./dm";
export type Row = ReturnType<typeof lines>[number];
export function balance(rows: Row[]) {
  const sum = (fn: (r: Row) => number) => total(rows, fn);
  const installed = sum(
    (r) => r.moves.filter((e) => e.kind === "install").length,
  );
  const checks = rows.flatMap((r) => {
    const latest = new Map<string, string>();
    for (const e of r.moves)
      if (e.kind === "vt")
        latest.set(JSON.stringify([e.zone, e.marker]), e.result!);
    return [...latest.values()];
  });
  const free = sum((r) => r.free[0] + r.free[1]),
    mita = sum((r) => r.stock[0]),
    mansouriah = sum((r) => r.stock[1]);
  const waiting = sum((r) => r.waiting),
    transit = sum((r) => r.transit),
    site = sum((r) => r.field);
  return {
    requested: sum((r) => r.item.qty),
    received: sum((r) => r.received),
    waiting,
    transit,
    pending: round(waiting - transit),
    mita,
    mansouriah,
    free,
    reserved: round(mita + mansouriah - free),
    unsplit: sum((r) => r.unassigned),
    site,
    remaining: round(site - installed),
    installed,
    unchecked: installed - checks.length,
    passed: checks.filter((v) => v === "Conforme").length,
    flagged: checks.filter((v) => v === "Réserve").length,
    surplus: sum((r) => r.surplus),
  };
}
export function positions(r: Row, zone: (id: string) => string) {
  const result: {
    place: string;
    state: string;
    qty: number;
    marker: string;
  }[] = [];
  function add(place: string, state: string, qty: number, marker = "") {
    if (qty > 0) result.push({ place, state, qty, marker });
  }
  add(r.dm.origin, "En demande", round(r.waiting - r.transit));
  add(r.dm.origin, "En expédition", r.transit);
  add("Dépôt à préciser", "Reçu", r.unassigned);
  r.free.forEach((n, i) => add(["MITA", "Mansouriah"][i], "Libre", n));
  const reserved = r.moves.filter((e) => e.kind === "reserve");
  for (const e of reserved) {
    if (!r.moves.some((f) => f.kind === "field" && f.ticket === e.ticket))
      add(e.depot!, "Réservé → " + zone(e.zone!), e.qty!, e.marker);
  }
  for (const site of new Set(
    r.moves.filter((e) => e.kind === "field").map((e) => e.zone!),
  )) {
    const events = r.moves.filter((e) => e.zone === site);
    let rest = terrain(r, site);
    for (const a of events.filter((e) => e.kind === "assign")) {
      const latest = (kind: string) =>
        events.findLast((e) => e.kind === kind && e.marker === a.marker);
      const vt = latest("vt");
      add(
        zone(site),
        vt
          ? "VT · " + vt.result
          : latest("install")
            ? "Installé · VT à faire"
            : "À installer",
        1,
        a.marker,
      );
      rest = round(rest - 1);
    }
    for (const f of events.filter((e) => e.kind === "field" && e.ticket)) {
      const hold = reserved.find((e) => e.ticket === f.ticket);
      if (
        !hold ||
        (hold.needId === "primary" &&
          events.some((e) => e.kind === "assign" && e.marker === hold.marker))
      )
        continue;
      const n = Math.min(rest, f.qty!);
      add(
        zone(site),
        hold.needId === "primary"
          ? "Retiré · affectation à confirmer"
          : "Composant retiré",
        n,
        hold.marker,
      );
      rest = round(rest - n);
    }
    add(zone(site), "Sur site · sans repère", rest);
  }
  return result;
}
// Pickups on a plan are earmarked. Only anonymous field movements form a shared pool.
export function assignable(r: Row, site: string, marker: string) {
  const local = r.moves.filter((e) => e.zone === site);
  const held = local.filter(
    (e) => e.kind === "reserve" && e.needId === "primary",
  );
  const picked = held.filter((e) =>
    local.some((f) => f.kind === "field" && f.ticket === e.ticket),
  );
  if (held.some((e) => e.marker === marker))
    return picked.some((e) => e.marker === marker) ? 1 : 0;
  return round(
    local.reduce((n, e) => {
      if (e.kind === "field" && !e.ticket) return n + Number(e.qty);
      if (e.kind === "assign" && !picked.some((p) => p.marker === e.marker))
        return n - 1;
      return n;
    }, 0),
  );
}
export function byReference(rows: Row[]) {
  const groups = new Map<string, Row[]>();
  for (const row of rows) {
    const ref = key(row.item.code);
    if (!groups.has(ref)) groups.set(ref, []);
    groups.get(ref)!.push(row);
  }
  return groups;
}
export function byUnit(rows: Row[]) {
  return units(rows).map((unit) => rows.filter((r) => r.item.unit === unit));
}
export type Need = {
  quantity: number;
  tasks: { title: string; start_date: string | null; zone_id: string | null };
  project_equipment: { code: string; unit: string; name: string };
};
export const units = (rows: Row[]) =>
  Array.from(new Set(rows.map((r) => r.item.unit)));
export const total = (rows: Row[], get: (r: Row) => number) =>
  round(rows.reduce((s, r) => s + get(r), 0));
export const terrain = (r: Row, id: string) =>
  round(
    r.moves.reduce(
      (s, e) => s + (e.kind === "field" && e.zone === id ? Number(e.qty) : 0),
      0,
    ),
  );
export function breakdown(rows: Row[]) {
  return [
    total(rows, (r) => r.waiting),
    total(rows, (r) => r.stock[0]),
    total(rows, (r) => r.stock[1]),
    total(rows, (r) => r.field),
    total(rows, (r) => r.unassigned),
  ];
}
export function planning(rows: Row[], needs: Need[]) {
  const pools = new Map<string, number>();
  return [...needs]
    .sort((a, b) =>
      (a.tasks.start_date || "9999").localeCompare(
        b.tasks.start_date || "9999",
      ),
    )
    .map((n) => {
      const { code, unit } = n.project_equipment,
        id = n.tasks.zone_id;
      const same = rows.filter(
        (r) => key(r.item.code) === key(code) && r.item.unit === unit,
      );
      const k = JSON.stringify([key(code), unit, id]);
      if (!id || !same.length) return { ...n, available: null, missing: null };
      const available =
        pools.get(k) ??
        total(
          same,
          (r) =>
            (r.item.zone === id ? r.stock[0] + r.stock[1] : 0) + terrain(r, id),
        );
      const remaining = round(available - Number(n.quantity));
      pools.set(k, Math.max(0, remaining));
      return { ...n, available, missing: Math.max(0, -remaining) };
    });
}
