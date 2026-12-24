import type { WorkBook } from "xlsx";
export const depots = ["MITA", "Mansouriah"];
export type Source = {
  family?: string;
  pendingMITA?: boolean;
  file: string;
  sheet: string;
  ref: string;
  originalRef: string;
  recipient: string;
  station: string;
  truck: string;
  date: string;
  requester: string;
};
export type Item = {
  source?: Source;
  originalCode?: string;
  hint?: string;
  stockExcel?: string;
  excelRow?: number;
  page?: number;
  code: string;
  name: string;
  unit: string;
  qty: number;
  zone: string;
  palette: string;
};
export type EventDM = {
  reel?: string;
  removed?: boolean;
  paletteAction?: "apply" | "clear";
  note?: string;
  person?: string;
  result?: string;
  part?: string;
  needId?: string;
  page?: number;
  x?: number;
  y?: number;
  w?: number;
  h?: number;
  color?: string;
  names?: string[];
  marker?: string;
  qr?: string;
  plan?: string;
  reference?: string;
  version?: string;
  ticket?: string;
  category?: string;
  path?: string;
  unit?: string;
  kind:
    | "reel_test"
    | "ship"
    | "surplus"
    | "vt"
    | "plan"
    | "pin"
    | "reserve"
    | "need"
    | "identify"
    | "assign"
    | "install"
    | "split"
    | "attachment"
    | "issue"
    | "resolved"
    | "qualify"
    | "link"
    | "field"
    | "receive"
    | "photo"
    | "sent";
  idx?: number;
  qty?: number;
  zone?: string;
  reason?: string;
  depot?: string;
  url?: string;
  ref?: string;
  sheet?: string;
  at?: string;
};
export type DM = {
  id: string;
  archive_ref?: string;
  number: number;
  requested: string;
  requester: string;
  origin: string;
  depot: string;
  zone: string;
  items: Item[];
  events: EventDM[];
  revision: number;
};
export const code = (n: number) =>
  n < 0 ? "DACHSER " + Math.abs(n) : "DM-" + String(n).padStart(4, "0");
export const clean = (x: unknown) =>
  String(x ?? "")
    .trim()
    .replace(/^'+/, "")
    .trim();
export const key = (s: string) => clean(s).toUpperCase();
export const round = (n: number) => Math.round(n * 1e6) / 1e6;
export const emptyItem = (): Item => ({
  code: "",
  name: "",
  unit: "u",
  qty: 1,
  zone: "",
  palette: "",
});
export function lines(dm: DM) {
  return dm.items.map((item, idx) => {
    const moves = dm.events.filter((e) => e.idx === idx);
    const sum = (kind: string, depot?: string) =>
      round(
        moves.reduce(
          (a, e) =>
            a +
            (e.kind === kind && (!depot || depot === e.depot)
              ? Number(e.qty)
              : 0),
          0,
        ),
      );
    const stock = depots.map((d) =>
      round(sum("receive", d) + sum("split", d) - sum("field", d)),
    );
    return {
      item: {
        ...item,
        name: item.name
          ?.replace(/\bCilleton\b/gi, "Œilleton")
          .replace(/(\+\s*)Oeillet\b/gi, "$1Œilleton"),
      },
      idx,
      transit: round(
        moves.reduce(
          (n, e) =>
            Math.max(
              0,
              n +
                (e.kind === "ship"
                  ? Number(e.qty)
                  : e.kind === "receive"
                    ? -Number(e.qty)
                    : 0),
            ),
          0,
        ),
      ),
      surplus: sum("surplus"),
      free: depots.map((d, j) =>
        round(
          stock[j] -
            moves.reduce(
              (n, e) =>
                n +
                (e.kind === "reserve" &&
                e.depot === d &&
                !moves.some((v) => v.kind === "field" && v.ticket === e.ticket)
                  ? Number(e.qty)
                  : 0),
              0,
            ),
        ),
      ),
      dm,
      stock,
      unassigned: round(sum("receive", "À répartir") - sum("split")),
      waiting: round(item.qty - sum("receive")),
      received: sum("receive"),
      field: sum("field"),
      moves,
    };
  });
}
export function links(dm: DM) {
  const src = dm.items?.[0]?.source;
  return [
    ...(src ? [{ kind: "link" as const, ref: src.ref, sheet: src.sheet }] : []),
    ...dm.events.filter((e) => e.kind === "link"),
  ];
}
export function status(dm: DM) {
  const rows = lines(dm);
  if (rows.every((r) => r.field === r.item.qty)) return "Sur terrain";
  if (rows.some((r) => r.unassigned > 0))
    return "Reçu · répartition à préciser";
  if (rows.every((r) => !r.waiting)) return "Réceptionnée";
  if (rows.some((r) => r.received)) return "Réception partielle";
  if (dm.items[0]?.source?.pendingMITA) return "En attente · MITA";
  if (links(dm).length) return "Liée DACHSER";
  return dm.events.some((e) => e.kind === "sent")
    ? "Transmise à Aziz"
    : "Créée";
}
export function isDTR(s: string) {
  return /^DTR.+/i.test(clean(s));
}
export async function readBook(file: File) {
  const x = await import("xlsx");
  const wb = x.read(await file.arrayBuffer(), { type: "array" }) as WorkBook;
  return wb.SheetNames.map((sheet) => {
    const ws = wb.Sheets[sheet];
    const rows = x.utils
      .sheet_to_json<unknown[]>(ws, {
        header: 1,
        range: 0,
        defval: "",
        blankrows: true,
        raw: false,
      })
      .map((row) => row.map(clean));
    const header = rows.findIndex(
      (r) => key(r[1]) === "CODE ARTICLE" && key(r[3]).includes("DEMANDEE"),
    );
    const find = (prefix: string) =>
      rows
        .slice(0, header < 0 ? rows.length : header)
        .findIndex((r) => key(r[0]).startsWith(prefix));
    const text = (prefix: string) => rows[find(prefix)]?.[1] || "";
    const dateCell = ws["B" + (find("DATE") + 1)];
    const parsed =
      dateCell?.t === "n"
        ? x.SSF.parse_date_code(
            dateCell.v + (wb.Workbook?.WBProps?.date1904 ? 1462 : 0),
          )
        : null;
    const raw = text("DATE"),
      parts = raw.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/);
    const pad = (v: number) => String(v).padStart(2, "0");
    const iso = parsed
      ? [parsed.y, pad(parsed.m), pad(parsed.d)].join("-")
      : parts
        ? [parts[3], pad(+parts[2]), pad(+parts[1])].join("-")
        : /^\d{4}-\d{2}-\d{2}$/.test(raw)
          ? raw
          : "";
    const fifth = key(rows[header]?.[4]);
    const items =
      header < 0
        ? []
        : rows.flatMap((r, i) => {
            if (
              i <= header ||
              !(
                r[1] ||
                r[3] ||
                (r[2] && !/^(SIGNATURE|DATE|DESTINATAIRE)\s*:?$/i.test(r[2]))
              )
            )
              return [];
            const c = ws["D" + (i + 1)];
            return [
              {
                palette: r[0] || "",
                code: r[1] || "",
                name: r[2] || "",
                qty:
                  c?.t === "n"
                    ? Number(c.v)
                    : Number((r[3] || "").replace(/\s/g, "").replace(",", ".")),
                hint: fifth.includes("GARE") ? r[4] || "" : "",
                stockExcel: fifth.includes("STOCK") ? r[4] || "" : "",
                excelRow: i + 1,
                page: undefined as number | undefined,
              },
            ];
          });
    return {
      sheet,
      ref: text("DEMANDE D"),
      items,
      recipient: text("DESTINATAIRE"),
      zone: text("ZONE") || text("GARE"),
      date: iso,
      rawDate: raw,
      requester: text("DEMANDEUR"),
      truck: text("CAMION"),
      file: file.name,
    };
  });
}
export type Sheet = Awaited<ReturnType<typeof readBook>>[number];
export async function exportDM(dm: DM, zone: (id: string) => string) {
  const x = await import("xlsx");
  const wb = x.utils.book_new();
  const ws = x.utils.aoa_to_sheet([
    ["DEMANDE MATÉRIEL OPC", code(dm.number)],
    ["Date", dm.requested],
    ["Demandeur", dm.requester],
    ["Zone principale", zone(dm.zone)],
    ["Provenance", dm.origin],
    ["Dépôt prévu", dm.depot],
    ["Logistique", "Aziz"],
    [
      "Réf. DACHSER",
      links(dm)
        .map((e) => e.ref)
        .join(", "),
    ],
    ...(dm.items[0]?.source
      ? [
          ["Fichier source", dm.items[0].source.file],
          ["Feuille", dm.items[0].source.sheet],
          ["N° original", dm.items[0].source.originalRef],
          ["Destinataire", dm.items[0].source.recipient],
          ["Gare", dm.items[0].source.station],
          ["Camion", dm.items[0].source.truck],
          ["Date source", dm.items[0].source.date],
          ["Demandeur initial", dm.items[0].source.requester],
        ]
      : []),
    [],
    [
      "Palette / Référence",
      "Code article",
      "Désignation",
      "Qté demandée",
      "Unité",
      "Zone prévue",
      "Reçu",
      "MITA",
      "Mansouriah",
      "Terrain",
      "Reçu à répartir",
      "Code source",
      "Phase / Gare",
      "Stock Excel",
      "Ligne source",
    ],
    ...lines(dm).map((r) => [
      r.item.palette,
      r.item.code,
      r.item.name,
      r.item.qty,
      r.item.unit,
      zone(r.item.zone),
      r.received,
      ...r.stock,
      r.field,
      r.unassigned,
      r.item.originalCode,
      r.item.hint,
      r.item.stockExcel,
      r.item.excelRow,
    ]),
  ]);
  ws["!cols"] = [25, 26, 48, 18, 12, 28, 12, 12, 16, 12].map((wch) => ({
    wch,
  }));
  x.utils.book_append_sheet(wb, ws, code(dm.number));
  x.writeFile(wb, code(dm.number) + ".xlsx");
}
export async function photo(file: File) {
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement("canvas");
  const scale = Math.min(1, 420 / Math.max(bitmap.width, bitmap.height));
  canvas.width = bitmap.width * scale;
  canvas.height = bitmap.height * scale;
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL("image/jpeg", 0.72);
}
