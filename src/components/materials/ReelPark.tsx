import { useState } from "react";
import type { TrackingProps } from "./EquipmentFlow";
import type { Row } from "./stock";
import { depots, code, round, type EventDM } from "./dm";
import { controls, reels } from "./reels";
import "./reels.css";

function Drum({ fill }: { fill: number }) {
  return (
    <svg viewBox="0 0 180 130" width="154" aria-hidden>
      <ellipse cx="91" cy="116" rx="77" ry="9" fill="#031324" />
      <ellipse
        cx="127"
        cy="61"
        rx="34"
        ry="54"
        fill="#ab602b"
        stroke="#ffce89"
        strokeWidth="6"
      />
      <path d="M48 46H127V78H48Z" fill="#9fadc3" />
      {fill > 0 &&
        Array.from({ length: 23 }, (_, i) => (
          <ellipse
            key={i}
            cx={124 - i * 3.3}
            cy="62"
            rx={11 + 16 * fill}
            ry={16 + 30 * fill}
            fill="#0e7794"
            stroke="#62e7ee"
            strokeWidth="1.4"
          />
        ))}
      <ellipse cx="51" cy="62" rx="35" ry="55" fill="#b76634" />
      <g className="spokes" transform="translate(44 62) scale(.64 1)">
        <circle r="52" fill="#e4a056" stroke="#ffe1ac" strokeWidth="5" />
        <g>
          {Array.from({ length: 8 }, (_, i) => (
            <path
              key={i}
              transform={"rotate(" + i * 45 + ")"}
              d="M0 -17V-49"
              stroke="#b57336"
              strokeWidth="2"
            />
          ))}
          <circle r="15" stroke="#fddba1" strokeWidth="6" fill="#142e41" />
        </g>
      </g>
    </svg>
  );
}
type Props = Pick<TrackingProps, "zones" | "busy" | "run" | "append"> & {
  rows: Row[];
};
const id = (r: Row) => r.dm.id + ":" + r.idx;
export function Reels({ rows, zones, busy, run, append }: Props) {
  const [line, setLine] = useState(""),
    [filter, setFilter] = useState(""),
    [search, setSearch] = useState("");
  const all = rows.flatMap(reels);
  const pending = rows.filter((r) => r.unassigned > 0 || r.waiting > 0);
  const r = pending.find((x) => id(x) === line) ?? pending[0];
  const max = r && (r.unassigned || r.waiting);
  const visible = all.filter(
    (a) =>
      (!filter ||
        [
          a.status,
          a.start.depot,
          a.left === 0 ? "Vide" : a.used ? "Entamé" : "Plein",
        ].includes(filter)) &&
      [a.start.reel, a.row.item.code, a.row.item.name, a.start.category]
        .join(" ")
        .toLowerCase()
        .includes(search.toLowerCase()),
  );
  function save(row: Row, event: EventDM, form: HTMLFormElement) {
    run(async () => {
      await append(row.dm, { ...event, idx: row.idx });
      form.reset();
      setLine("");
    });
  }
  return (
    <section className="reels">
      <header>
        <div>
          <small>LOGISTIQUE / CÂBLES · DOUBLE PAROI · PEHD</small>
          <h2>Parc des tourets</h2>
          <strong>
            {round(rows.reduce((s, x) => s + x.unassigned, 0)).toLocaleString(
              "fr-FR",
            )}{" "}
            m à répartir
          </strong>
          <p>
            {all.length} tourets identifiés ·{" "}
            {all.filter((a) => a.status === "VT conforme").length} VT conformes
          </p>
        </div>
        <div className="drums">
          {["Plein", "Entamé", "Vide"].map((f, i) => (
            <button
              key={f}
              aria-pressed={filter === f}
              onClick={() => setFilter(filter === f ? "" : f)}
            >
              <Drum fill={1 - i / 2} />
              {f} ·{" "}
              {
                all.filter((a) =>
                  i === 0 ? !a.used : i === 1 ? a.used && a.left : !a.left,
                ).length
              }
            </button>
          ))}
        </div>
      </header>
      {r && (
        <details>
          <summary>
            ＋ Identifier un touret · {pending.length} lignes disponibles
          </summary>
          <form
            key={id(r)}
            onSubmit={(e) => {
              e.preventDefault();
              const f = e.currentTarget,
                d = new FormData(f);
              save(
                r,
                {
                  kind: r.unassigned ? "split" : "receive",
                  reel: String(d.get("reel")).trim(),
                  qty: Number(d.get("qty")),
                  depot: String(d.get("depot")),
                  category: String(d.get("type")),
                  person: String(d.get("person")).trim(),
                },
                f,
              );
            }}
          >
            <select
              aria-label="Ligne DACHSER"
              value={id(r)}
              onChange={(e) => setLine(e.target.value)}
            >
              {pending.map((x) => (
                <option key={id(x)} value={id(x)}>
                  {code(x.dm.number)} · L{x.item.excelRow ?? x.idx + 1} ·{" "}
                  {x.item.code} · {x.item.name} · {x.unassigned || x.waiting}{" "}
                  {x.item.unit}
                </option>
              ))}
            </select>
            <input name="reel" required placeholder="N° unique du touret" />
            <select name="type" aria-label="Nature">
              <option>Câble</option>
              <option>Double paroi</option>
              <option>PEHD</option>
            </select>
            <select name="depot" required defaultValue="">
              <option value="">Dépôt</option>
              {depots.map((d) => (
                <option key={d}>{d}</option>
              ))}
            </select>
            <label>
              Longueur · max {max} {r.item.unit}
              <input
                type="number"
                required
                name="qty"
                min="0.000001"
                step="any"
                max={max}
              />
            </label>
            <input
              name="person"
              required
              placeholder={
                r.unassigned ? "Responsable répartition" : "Réceptionné par"
              }
            />
            <button disabled={busy}>Enregistrer</button>
          </form>
        </details>
      )}
      <nav>
        <input
          placeholder="Touret, DTR, article…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        {[
          "",
          ...depots,
          "En stock",
          "VT à faire",
          "Non conforme",
          "VT conforme",
        ].map((f) => (
          <button
            key={f}
            aria-pressed={filter === f}
            onClick={() => setFilter(f)}
          >
            {f || "Tous"}
          </button>
        ))}
      </nav>
      {!visible.length && (
        <p>
          {all.length
            ? "Aucun résultat"
            : "En attente des références réelles. Les longueurs non réparties restent sans dépôt ni zone."}
        </p>
      )}
      {visible.map(({ row, start, history, used, left, status, tests }) => (
        <article key={start.reel}>
          <header>
            <Drum fill={left / Number(start.qty)} />
            <div>
              <small>
                {code(row.dm.number)} / {row.item.code} · {start.category}
              </small>
              <h3>
                {start.reel} · {row.item.name}
              </h3>
              <b>
                {start.depot} · {left} / {start.qty} {row.item.unit} restants
              </b>
              <progress value={left} max={start.qty} />
            </div>
          </header>
          <nav>
            <b>{start.depot}</b> →{" "}
            <b>
              Déroulé · {used} {row.item.unit}
            </b>{" "}
            → <b data-status={status}>{status}</b>
            {controls.map((c, i) => (
              <span key={c}>
                {c} · {tests[i] || "En attente"}
              </span>
            ))}
          </nav>
          <details>
            <summary>Mouvements et vérification technique</summary>
            {history.map((m, i) => (
              <p key={i}>
                {m.at?.slice(0, 10)} · {m.category || "Déroulage"} {m.qty}{" "}
                {m.result} {zones.find((z) => z.id === m.zone)?.name} ·{" "}
                {m.person} {m.reason}
              </p>
            ))}
            {left > 0 && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const f = e.currentTarget,
                    d = new FormData(f);
                  save(
                    row,
                    {
                      kind: "field",
                      reel: start.reel,
                      depot: start.depot,
                      zone: String(d.get("zone")),
                      qty: Number(d.get("qty")),
                      person: String(d.get("person")),
                      reason: String(d.get("reason")),
                    },
                    f,
                  );
                }}
              >
                <select required name="zone" defaultValue="">
                  <option value="">Zone terrain</option>
                  {zones
                    .filter(
                      (z) =>
                        z.name !== "Site à confirmer" &&
                        z.district !== "À préciser",
                    )
                    .map((z) => (
                      <option key={z.id} value={z.id}>
                        {z.district} · {z.name}
                      </option>
                    ))}
                </select>
                <input
                  name="qty"
                  type="number"
                  required
                  step="any"
                  min="0.000001"
                  max={left}
                  placeholder={"Max " + left}
                />
                <input name="person" required placeholder="Intervenant" />
                <input required name="reason" placeholder="Tronçon / motif" />
                <button disabled={busy}>Dérouler</button>
              </form>
            )}
            {used > 0 && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const f = e.currentTarget,
                    d = new FormData(f);
                  save(
                    row,
                    {
                      kind: "reel_test",
                      reel: start.reel,
                      depot: start.depot,
                      category: String(d.get("category")),
                      result: String(d.get("result")),
                      person: String(d.get("person")),
                      reason: String(d.get("reason")),
                    },
                    f,
                  );
                }}
              >
                <select name="category">
                  {controls.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
                <select name="result" required defaultValue="">
                  <option value="">Résultat</option>
                  <option>Conforme</option>
                  <option>Non conforme</option>
                </select>
                <input name="person" required placeholder="Contrôlé par" />
                <input name="reason" placeholder="Mesure / observation" />
                <button disabled={busy}>Consigner le test</button>
              </form>
            )}
          </details>
        </article>
      ))}
    </section>
  );
}
