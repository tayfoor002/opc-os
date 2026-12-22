import type { WorkBook } from "xlsx";
export const depots = ["MITA", "Mansouriah"];
export type Item = {
  code: string;
  name: string;
  unit: string;
  qty: number;
  zone: string;
  palette: string;
};
export type EventDM = {
  kind: "link" | "field" | "receive" | "photo" | "sent";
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
export const code = (n: number) => "DM-" + String(n).padStart(4, "0");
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
    const stock = depots.map((d) => round(sum("receive", d) - sum("field", d)));
    return {
      item,
      idx,
      dm,
      stock,
      waiting: round(item.qty - sum("receive")),
      received: sum("receive"),
      field: sum("field"),
      moves,
    };
  });
}
export function status(dm: DM) {
  const rows = lines(dm);
  if (rows.every((r) => r.field === r.item.qty)) return "Sur terrain";
  if (rows.every((r) => !r.waiting)) return "Réceptionnée";
  if (rows.some((r) => r.received)) return "Réception partielle";
  if (dm.events.some((e) => e.kind === "link")) return "Liée DACHSER";
  return dm.events.some((e) => e.kind === "sent")
    ? "Transmise à Aziz"
    : "Créée";
}
export async function readBook(file: File) {
  const x = await import("xlsx");
  const wb = x.read(await file.arrayBuffer(), {
    type: "array",
    sheetRows: 5000,
  }) as WorkBook;
  return wb.SheetNames.map((sheet) => {
    const rows = x.utils
      .sheet_to_json<unknown[]>(wb.Sheets[sheet], {
        header: 1,
        defval: "",
        blankrows: false,
        raw: false,
      })
      .map((row) => row.map(clean));
    const header = rows.findIndex(
      (r) => key(r[1]) === "CODE ARTICLE" && key(r[3]).includes("DEMANDEE"),
    );
    const find = (prefix: string) =>
      rows.find((r) => key(r[0]).startsWith(prefix))?.[1] || "";
    const ref = find("DEMANDE D");
    const items =
      header < 0
        ? []
        : rows
            .slice(header + 1)
            .filter((r) => r[1] || r[3] || (r[2] && !/^(SIGNATURE|DATE|DESTINATAIRE)\s*:?$/i.test(r[2])))
            .map((r) => ({
              palette: r[0] || "",
              code: r[1] || "",
              name: r[2] || "",
              qty: Number((r[3] || "").replace(/\s/g, "").replace(",", ".")),
              hint: key(rows[header][4]).includes("GARE") ? r[4] : "",
            }));
    return {
      sheet,
      ref,
      items,
      recipient: find("DESTINATAIRE"),
      zone: find("GARE"),
      date: find("DATE"),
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
      dm.events
        .filter((e) => e.kind === "link")
        .map((e) => e.ref)
        .join(", "),
    ],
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
