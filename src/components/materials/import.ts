import { type Sheet, type DM, links, key, clean, isDTR } from "./dm";
type Zone = { name: string; id: string };
export function draft(s: Sheet, zones: Zone[]) {
  const match = (name: string) => {
    const normalized = key(name)
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/^PHASE\s*\d+[- ]*/, "")
      .replace(/^INSTALLATIONS?\//, "")
      .replace(/[- ]/g, "");
    const target =
      (
        {
          TRIANGLE: "TRIANGLECASA",
          TRIANGLECASABLANCA: "TRIANGLECASA",
          CSP: "CASAPORT",
        } as Record<string, string>
      )[normalized] || normalized;
    return (
      zones.find(
        (z) =>
          key(z.name)
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "")
            .replace(/[- ]/g, "") === target,
      )?.id || ""
    );
  };
  return {
    s,
    chosen: false,
    family: "Équipements",
    ref: s.ref === s.sheet ? s.ref : "",
    date: s.date,
    requester: s.requester,
    zone: match(s.zone) || match(s.recipient),
    origin: "",
    depot: /^MITA(\/|$)/i.test(s.recipient)
      ? "MITA"
      : /\/MANSOURIAH$/i.test(s.recipient)
        ? "Mansouriah"
        : "",
    number: "",
    unit: "",
    items: s.items.map((i) => ({
      ...i,
      dtr: isDTR(i.code) ? i.code : "",
      zone: match(i.hint),
      unit: "",
    })),
  };
}
export type Draft = ReturnType<typeof draft>;
export function issues(d: Draft, all: Draft[], list: DM[]) {
  const errors: string[] = [];
  const ref = key(d.ref);
  if (!d.items.length) errors.push("Aucun article reconnu");
  if (!ref) errors.push("N° DACHSER à confirmer");
  else if (
    list.some((v) => links(v).some((e) => key(e.ref || "") === ref)) ||
    all.some((v) => v !== d && v.chosen && key(v.ref) === ref)
  )
    errors.push("N° DACHSER déjà utilisé");
  if (
    d.number &&
    (list.some((v) => v.number === Number(d.number)) ||
      all.some((v) => v !== d && v.chosen && v.number === d.number))
  )
    errors.push("N° DM déjà utilisé");
  if (!d.date || !d.requester.trim()) errors.push("Date ou demandeur manquant");
  if (!d.zone || !d.depot || !d.origin.trim())
    errors.push("Zone, provenance ou dépôt à compléter");
  if (!d.unit.trim() && d.items.some((i) => !i.unit.trim()))
    errors.push("Unité à préciser");
  const bad = d.items.filter(
    (i) =>
      !i.name ||
      !(i.code || clean(i.dtr)) ||
      !Number.isFinite(i.qty) ||
      i.qty <= 0 ||
      (clean(i.dtr) && !isDTR(i.dtr)),
  );
  if (bad.length)
    errors.push("Vérifier les lignes " + bad.map((i) => i.excelRow).join(", "));
  return errors;
}
export async function payload(d: Draft, project: string) {
  const s = d.s,
    ref = key(d.ref);
  // Re-uploading the same reference must collide even in concurrent sessions.
  const bytes = new Uint8Array(
    await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(JSON.stringify([project, "DACHSER", ref])),
    ),
  );
  const hex = Array.from(bytes.slice(0, 16), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
  const id = [
    hex.slice(0, 8),
    hex.slice(8, 12),
    "8" + hex.slice(13, 16),
    "a" + hex.slice(17, 20),
    hex.slice(20),
  ].join("-");
  const source = {
    family: d.family,
    file: s.file,
    sheet: s.sheet,
    ref,
    originalRef: s.ref,
    recipient: s.recipient,
    station: s.zone,
    truck: s.truck,
    date: s.date || s.rawDate,
    requester: s.requester,
  };
  return {
    id,
    project_id: project,
    number: d.number ? Number(d.number) : null,
    requested: d.date,
    requester: d.requester.trim(),
    zone: d.zone,
    origin: d.origin.trim(),
    depot: d.depot,
    items: d.items.map((i, j) => ({
      ...(j === 0 ? { source } : {}),
      code: key(clean(i.dtr) || i.code),
      originalCode: i.code,
      name: i.name,
      qty: i.qty,
      unit: i.unit.trim() || d.unit.trim(),
      palette: i.palette,
      zone: i.zone || d.zone,
      hint: i.hint,
      stockExcel: i.stockExcel,
      excelRow: i.excelRow,
      page: i.page,
    })),
  };
}
