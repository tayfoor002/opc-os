import { round } from "./dm";
import type { Row } from "./stock";
export const cableFamily = "Câbles et parois / PEHD";
export const controls = ["Continuité", "Mégohmmètre"];
export function reels(row: Row) {
  return row.moves
    .filter((e) => e.reel && (e.kind === "split" || e.kind === "receive"))
    .map((start) => {
      const history = row.moves.filter((e) => e.reel === start.reel);
      const fields = history.filter((e) => e.kind === "field");
      const used = round(fields.reduce((n, e) => n + Number(e.qty), 0));
      const left = round(Number(start.qty) - used);
      const latest = history
        .slice(history.lastIndexOf(fields[fields.length - 1]) + 1)
        .reverse();
      const tests = controls.map(
        (c) =>
          latest.find((e) => e.kind === "reel_test" && e.category === c)
            ?.result,
      );
      const status = tests.includes("Non conforme")
        ? "Non conforme"
        : tests.every((t) => t === "Conforme")
          ? "VT conforme"
          : used
            ? "VT à faire"
            : "En stock";
      return { row, start, history, used, left, tests, status };
    });
}
