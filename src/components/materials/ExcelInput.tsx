import { useState } from "react";
import { FileSpreadsheet, CheckCircle2, TriangleAlert } from "lucide-react";
import { draft, issues, type Draft } from "./import";
import { Badge } from "./FollowUp";
import { readRequest } from "./readRequest";
import { type DM, depots, code, isDTR, key, links } from "./dm";
import "./excel.css";
type Props = {
  zones: { name: string; id: string; district: string }[];
  list: DM[];
  busy: boolean;
  save: (chosen: Draft[]) => Promise<void>;
};
export function ExcelInput({ zones, list, busy, save }: Props) {
  const [book, setBook] = useState<Draft[]>([]),
    [index, select] = useState(0),
    [error, fail] = useState(""),
    [reading, setReading] = useState(false),
    [check, confirm] = useState(false);
  const d = book[index],
    chosen = book.filter((v) => v.chosen),
    rows = book.flatMap((v) => v.items);
  const invalid = chosen.filter((v) => issues(v, book, list).length);
  function existingDM(v: Draft) {
    return list.find((dm) =>
      links(dm).some(
        (l) => key(l.ref || "") === key(v.s.sheet) || l.sheet === v.s.sheet,
      ),
    );
  }
  const options = zones.map((z) => (
    <option value={z.id} key={z.id}>
      {z.district} · {z.name}
    </option>
  ));
  function update(p: Partial<Draft>) {
    confirm(false);
    setBook(book.map((v, i) => (i === index ? { ...v, ...p } : v)));
  }
  function line(j: number, p: Partial<Draft["items"][number]>) {
    update({ items: d.items.map((i, k) => (k === j ? { ...i, ...p } : i)) });
  }
  async function read(file: File) {
    setReading(true);
    fail("");
    confirm(false);
    setBook([]);
    select(0);
    try {
      const sheets = await readRequest(file);
      if (!sheets.some((s) => s.items.length))
        throw Error(
          "Format non reconnu. Utilisez le classeur de demandes DACHSER avec CODE ARTICLE et QTE DEMANDEE.",
        );
      setBook(sheets.map((s) => draft(s, zones)));
    } catch (e) {
      fail((e as Error).message);
    } finally {
      setReading(false);
    }
  }
  return (
    <div className="xl-input">
      <div className="xl-source">
        <FileSpreadsheet />
        <label>
          Demande DACHSER · Excel ou PDF texte
          <input
            type="file"
            accept=".xlsx,.pdf"
            disabled={reading || busy}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void read(f);
              e.target.value = "";
            }}
          />
        </label>
        {d && (
          <div>
            <b>{d.s.file}</b>
            <small>
              {book.length} feuilles · {rows.length} lignes ·{" "}
              {rows.filter((i) => isDTR(i.code)).length} avec DTR
            </small>
          </div>
        )}
      </div>
      <p>
        Seules les feuilles cochées seront intégrées à PDD. La quantité demandée
        ne crée aucune entrée en stock.
      </p>
      {reading && <p>Lecture des feuilles…</p>}
      {error && (
        <p role="alert" className="dm-warning">
          {error}
        </p>
      )}
      {d && (
        <>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              confirm(false);
              setBook(
                book.map((v) => ({
                  ...v,
                  chosen: !chosen.length && !!v.items.length && !existingDM(v),
                })),
              );
            }}
          >
            {chosen.length
              ? "Désélectionner tout"
              : "Sélectionner les nouvelles feuilles"}
          </button>
          {chosen.length > 1 && d.chosen && (
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                confirm(false);
                setBook(
                  book.map((v) =>
                    v.chosen
                      ? {
                          ...v,
                          zone: v.zone || d.zone,
                          depot: v.depot || d.depot,
                          origin: v.origin || d.origin,
                          unit: v.unit || d.unit,
                        }
                      : v,
                  ),
                );
              }}
            >
              Compléter les zones, dépôts, provenances et unités vides avec la
              feuille {d.s.sheet}
            </button>
          )}
          <div className="xl-split">
            <aside>
              {book.map((v, i) => {
                const existing = existingDM(v);
                return (
                  <div
                    key={v.s.sheet}
                    className={i === index ? "xl-current" : ""}
                  >
                    <input
                      type="checkbox"
                      aria-label={"Inclure " + v.s.sheet}
                      checked={v.chosen}
                      disabled={!!existing || !v.items.length || busy}
                      onChange={() => {
                        select(i);
                        confirm(false);
                        setBook(
                          book.map((t, j) =>
                            j === i ? { ...v, chosen: !v.chosen } : t,
                          ),
                        );
                      }}
                    />
                    <button type="button" onClick={() => select(i)}>
                      <b>
                        {v.s.sheet} · {v.items.length} lignes
                      </b>
                      <small>{v.s.recipient || "Sans destinataire"}</small>
                      <small>{v.s.date}</small>
                      {existing ? (
                        <strong>Liée à {code(existing.number)}</strong>
                      ) : v.s.sheet !== v.s.ref && !v.ref ? (
                        <span>⚠ N° interne {v.s.ref}</span>
                      ) : v.chosen ? (
                        issues(v, book, list).length ? (
                          <span>À compléter</span>
                        ) : (
                          <strong>Prête</strong>
                        )
                      ) : null}
                    </button>
                  </div>
                );
              })}
            </aside>
            <section key={d.s.sheet}>
              <h3>
                Feuille {d.s.sheet} · {d.s.recipient}
              </h3>
              <p>
                Gare · {d.s.zone || "—"}　 Camion · {d.s.truck || "—"}　{" "}
                {d.items.filter((i) => isDTR(i.code)).length} ligne(s) avec DTR
              </p>
              {d.s.sheet !== d.s.ref && (
                <p className="dm-warning">
                  <TriangleAlert size={16} /> Le n° {d.s.ref} dans le document
                  diffère du nom de feuille {d.s.sheet}. Saisissez la référence
                  vérifiée.
                </p>
              )}
              <div className="dm-fields">
                <label>
                  N° DACHSER
                  <input
                    value={d.ref}
                    onChange={(e) => update({ ref: e.target.value })}
                  />
                </label>
                <label>
                  DM interne
                  <select
                    value={d.number}
                    onChange={(e) => update({ number: e.target.value })}
                  >
                    <option value="">Nouveau code automatique</option>
                    {Array.from({ length: 8 }, (_, i) => i + 1)
                      .filter((n) => !list.some((dm) => dm.number === n))
                      .map((n) => (
                        <option key={n} value={n}>
                          {code(n)} · historique
                        </option>
                      ))}
                  </select>
                </label>
                <label>
                  Famille de la demande
                  <select
                    value={d.family}
                    onChange={(e) => update({ family: e.target.value })}
                  >
                    <option>Équipements</option>
                    <option>Câbles et parois / PEHD</option>
                    <option>Échantillons</option>
                  </select>
                </label>
                <label>
                  Demandeur
                  <input
                    value={d.requester}
                    onChange={(e) => update({ requester: e.target.value })}
                  />
                </label>
                <label>
                  Date
                  <input
                    type="date"
                    value={d.date}
                    onChange={(e) => update({ date: e.target.value })}
                  />
                </label>
                <label>
                  Zone principale
                  <select
                    value={d.zone}
                    onChange={(e) => update({ zone: e.target.value })}
                  >
                    <option value="">Choisir</option>
                    {options}
                  </select>
                </label>
                <label>
                  Provenance
                  <input
                    list="xl-origin"
                    value={d.origin}
                    placeholder="Choisir ou saisir"
                    onChange={(e) => update({ origin: e.target.value })}
                  />
                </label>
                <datalist id="xl-origin">
                  {[
                    "DACHSER Mohammedia",
                    "DACHSER Sidi Hajjaj",
                    "DACHSER Mansouriah",
                  ].map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </datalist>
                <label>
                  Dépôt prévu
                  <select
                    value={d.depot}
                    onChange={(e) => update({ depot: e.target.value })}
                  >
                    <option value="">Choisir</option>
                    {depots.map((v) => (
                      <option key={v}>{v}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Unité par défaut
                  <input
                    placeholder="u, m, kg…"
                    value={d.unit}
                    onChange={(e) => update({ unit: e.target.value })}
                  />
                </label>
              </div>
              <p>
                Les références sans DTR restent utilisables. Vérifiez les zones
                et unités de chaque ligne.
              </p>
              <div className="dm-table">
                <table>
                  <thead>
                    <tr>
                      {[
                        "Ligne",
                        "Palette / Réf.",
                        "Code source",
                        "DTR",
                        "Désignation",
                        "Qté",
                        "Unité",
                        "Phase / Gare",
                        "Stock Excel",
                        "Zone prévue",
                      ].map((h) => (
                        <th key={h}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {d.items.map((v, j) => (
                      <tr key={j}>
                        <td>
                          {v.page && "p. " + v.page + " · "}
                          {v.excelRow}
                        </td>
                        <td>{v.palette}</td>
                        <td>
                          {v.code}
                          <Badge
                            value={v.dtr || v.code}
                            list={list}
                            repeat={book.some(
                              (other, k) =>
                                (k === index || other.chosen) &&
                                other.items.some(
                                  (a, i) =>
                                    (k !== index || i < j) &&
                                    key(a.dtr || a.code) ===
                                      key(v.dtr || v.code),
                                ),
                            )}
                          />
                        </td>
                        <td>
                          {isDTR(v.code) ? (
                            <b>{v.code}</b>
                          ) : (
                            <input
                              aria-label={"DTR ligne " + v.excelRow}
                              placeholder="Facultatif"
                              value={v.dtr}
                              onChange={(e) => line(j, { dtr: e.target.value })}
                            />
                          )}
                        </td>
                        <td>{v.name}</td>
                        <td>{v.qty}</td>
                        <td>
                          <input
                            aria-label={"Unité ligne " + v.excelRow}
                            placeholder={d.unit || "Unité"}
                            value={v.unit}
                            onChange={(e) => line(j, { unit: e.target.value })}
                          />
                        </td>
                        <td>{v.hint}</td>
                        <td>{v.stockExcel}</td>
                        <td>
                          <select
                            aria-label={"Zone ligne " + v.excelRow}
                            value={v.zone}
                            onChange={(e) => line(j, { zone: e.target.value })}
                          >
                            <option value="">Principale</option>
                            {options}
                          </select>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {issues(d, book, list).map((t) => (
                <div key={t} className="xl-missing">
                  {t}
                </div>
              ))}
            </section>
          </div>
          <footer>
            <div>
              <b>
                {chosen.length} demande(s) ·{" "}
                {chosen.reduce((a, v) => a + v.items.length, 0)} lignes
              </b>
              {invalid.length > 0 && (
                <p>À compléter · {invalid.map((v) => v.s.sheet).join(", ")}</p>
              )}
              <label className="dm-check">
                <input
                  type="checkbox"
                  checked={check}
                  disabled={!chosen.length || !!invalid.length || busy}
                  onChange={(e) => confirm(e.target.checked)}
                />{" "}
                Je confirme les feuilles PDD, numéros DM, zones et unités.
              </label>
            </div>
            <button
              className="dm-primary"
              disabled={busy || !check || !!invalid.length || !chosen.length}
              onClick={() => save(chosen)}
            >
              <CheckCircle2 size={17} />
              Intégrer la sélection
            </button>
          </footer>
        </>
      )}
    </div>
  );
}
