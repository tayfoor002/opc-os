import type { Sheet } from "./dm";
export type Token = { text: string; x: number; y: number; width: number };
const normalize = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/\s+/g, " ")
    .trim();
const join = (r: Token[]) =>
  r
    .map((t) => t.text)
    .join(" ")
    .trim();
function group(tokens: Token[]) {
  const rows: Token[][] = [];
  for (const t of [...tokens].sort((a, b) => b.y - a.y)) {
    if (!t.text.trim()) continue;
    const last = rows[rows.length - 1];
    if (last && Math.abs(last[0].y - t.y) < 2.6) last.push(t);
    else rows.push([t]);
  }
  return rows.map((r) => r.sort((a, b) => a.x - b.x));
}
function dateISO(s: string) {
  const m = s.match(/(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})/);
  return /^\d{4}-\d{2}-\d{2}$/.test(s)
    ? s
    : m
      ? [
          m[3].length === 2 ? "20" + m[3] : m[3],
          m[2].padStart(2, "0"),
          m[1].padStart(2, "0"),
        ].join("-")
      : "";
}
export function parsePages(pages: Token[][], file: string): Sheet[] {
  const sheets: Sheet[] = [];
  let current: Sheet | undefined,
    starts: number[] | undefined,
    stock = false;
  for (const [page, tokens] of pages.entries()) {
    const rows = group(tokens);
    if (!rows.length)
      throw Error(
        "Page " +
          (page + 1) +
          " sans texte. Utilisez un PDF avec texte ou le classeur Excel. Les scans peuvent être joints au dossier.",
      );
    const h = rows.findIndex(
      (r) =>
        /CODE ARTICLE/.test(normalize(join(r))) &&
        /DESIGNATION/.test(normalize(join(r))),
    );
    const title = rows.find((r) =>
      /DEMANDE D.?ENLEVEMENT/.test(normalize(join(r))),
    );
    const ref = title ? join(title).match(/\d+(?:\s*&\s*\d+)?/)?.[0] : "";
    if (!current || (ref && ref !== current.ref)) {
      if (h < 0) throw Error("En-tête DACHSER introuvable page " + (page + 1));
      const field = (rx: RegExp) => {
        const row = rows
          .slice(0, h)
          .map(join)
          .find((s) => rx.test(normalize(s)));
        if (!row) return "";
        const head = normalize(row).match(rx)?.[0] || "";
        return row
          .slice(head.length)
          .replace(/^\s*[:°º-]?\s*/, "")
          .trim();
      };
      const rawDate = field(/^DATE/);
      current = {
        file,
        sheet: ref || "Page " + (page + 1),
        ref: ref || "",
        date: dateISO(rawDate),
        rawDate,
        zone: field(/^GARE/),
        truck: field(/^CAMION\s*N?/),
        recipient: field(/^DESTINATAIRE/),
        requester: field(/^DEMANDEUR/),
        items: [],
      };
      sheets.push(current);
    }
    if (h >= 0) {
      const header = rows[h];
      const ix = (s: RegExp) =>
        header.find((t) => s.test(normalize(t.text)))?.x;
      const q = header.filter((t) => /^(QTE|QUANTITE)/.test(normalize(t.text)));
      const b = ix(/^CODE/),
        c = ix(/^DESIGNATION/),
        d = q[0]?.x,
        e = ix(/^(PHASE|GARE)/) ?? q[1]?.x;
      if (b === undefined || c === undefined || d === undefined)
        throw Error(
          "Colonnes non reconnues page " +
            (page + 1) +
            ". Vérifiez le format ou utilisez Excel.",
        );
      starts = [
        -Infinity,
        b - 5,
        c - 5,
        d - 6,
        e === undefined ? Infinity : e - 6,
      ];
      stock = /STOCK/.test(normalize(join(header)));
    }
    if (!starts) throw Error("En-tête manquant");
    const before = current.items.length;
    for (const [index, r] of rows.entries()) {
      if (index <= h) continue;
      const text = normalize(join(r));
      if (/^(SIGNATURE|DESTINATAIRE|DEMANDEUR|TOTAL|DATE\b)/.test(text)) break;
      if (/^PAGE |^\d+\s*\/\s*\d+$/.test(text)) continue;
      const cells = starts.map((start, i) =>
        join(
          r.filter((t) => t.x >= start && t.x < (starts![i + 1] ?? Infinity)),
        ).replace(/^'+/, ""),
      );
      const [palette, code, name, amount, extra] = cells;
      if (!amount && !code && name && current.items.length > before) {
        current.items[current.items.length - 1].name += " " + name;
        continue;
      }
      const qty = Number(amount.replace(/\s/g, "").replace(",", "."));
      if (!code || !name || !(qty > 0) || !Number.isFinite(qty))
        throw Error(
          "Ligne PDF ambiguë page " +
            (page + 1) +
            ", ligne " +
            (index + 1) +
            ". Import interrompu pour éviter une perte de données.",
        );
      current.items.push({
        palette,
        code,
        name,
        qty,
        hint: stock ? "" : extra,
        stockExcel: stock ? extra : "",
        excelRow: index + 1,
        page: page + 1,
      });
    }
    if (current.items.length === before)
      throw Error("Aucune ligne reconnue page " + (page + 1));
  }
  return sheets;
}
