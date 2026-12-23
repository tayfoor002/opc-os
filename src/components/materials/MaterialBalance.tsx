import { useState } from "react";
import { code, links, key } from "./dm";
import { balance, byReference, byUnit, positions, type Row } from "./stock";
import { marks, Positions } from "./Operations";
import { openIssues } from "./FollowUp";
import "./balance.css";

const labels = {
  requested: "Demandé",
  received: "Reçu",
  waiting: "Reste à recevoir",
  pending: "En demande",
  transit: "En transit",
  mita: "MITA",
  mansouriah: "Mansouriah",
  free: "Libre en dépôt",
  reserved: "Réservé",
  unsplit: "À répartir",
  site: "Sur site",
  remaining: "Installation à confirmer",
  installed: "Installé",
  unchecked: "VT à faire",
  passed: "VT conforme",
  flagged: "VT avec réserve",
  surplus: "Surplus isolé",
};
type Metric = keyof typeof labels;
const metrics = Object.keys(labels) as Metric[];
const display = (n: number) =>
  n.toLocaleString("fr-FR", { maximumFractionDigits: 6 });
const unique = (items: string[]) => [...new Set(items)].join(" · ");
const requests = (rows: Row[]) => [...new Set(rows.map((r) => r.dm))];
const unit = (r: Row) =>
  r.item.unit === "?" ? "Unité à confirmer" : r.item.unit;
const format = (rows: Row[]) => {
  const b = balance(rows);
  return metrics.map((k) => b[k]);
};
function summary(rows: Row[]) {
  const b = balance(rows);
  return (
    <div className="mb-numbers">
      {metrics.map((k) => (
        <span
          key={k}
          data-alert={b[k] > 0 && ["flagged", "unsplit", "surplus"].includes(k)}
        >
          {labels[k]}
          <strong>{display(b[k])}</strong>
        </span>
      ))}
    </div>
  );
}
type Zone = (id: string) => string;
const refList = (r: Row) =>
  unique(
    links(r.dm)
      .map((e) => e.ref || "")
      .filter(Boolean),
  );
async function download(rows: Row[], zone: Zone) {
  const x = await import("xlsx"),
    book = x.utils.book_new();
  function sheet(title: string, values: (string | number)[][]) {
    const s = x.utils.aoa_to_sheet(values);
    s["!cols"] = values[0].map((v, i) => ({
      wch: Math.max(i === 1 ? 32 : 16, String(v).length + 3),
    }));
    s["!autofilter"] = { ref: s["!ref"]! };
    x.utils.book_append_sheet(book, s, title);
  }
  const headers = metrics.map((k) => labels[k]);
  sheet("Totaux par unité", [
    ["Unité", "Demandes distinctes", ...headers],
    ...byUnit(rows).map((g) => [unit(g[0]), requests(g).length, ...format(g)]),
  ]);
  sheet("Par référence", [
    [
      "DTR / Code",
      "Désignation",
      "Unité",
      "Demandes",
      "Destinations prévues",
      ...headers,
    ],
    ...[...byReference(rows)].flatMap(([k, rs]) =>
      byUnit(rs).map((g) => [
        k,
        unique(g.map((r) => r.item.name)),
        unit(g[0]),
        unique(g.map((r) => code(r.dm.number))),
        unique(g.map((r) => zone(r.item.zone))),
        ...format(g),
      ]),
    ),
  ]);
  sheet("Demandes", [
    [
      "Code",
      "Article",
      "Demande",
      "DACHSER",
      "Ligne",
      "Palette",
      "Date",
      "Demandeur",
      "Origine",
      "Site prévu",
      "Unité",
      "Réceptions",
      "Incidents ouverts de la demande",
      ...headers,
    ],
    ...rows.map((r) => [
      r.item.code,
      r.item.name,
      code(r.dm.number),
      refList(r),
      r.item.excelRow || r.idx + 1,
      r.item.palette || "",
      r.dm.requested,
      r.dm.requester,
      r.dm.origin,
      zone(r.item.zone),
      unit(r),
      r.moves
        .filter((e) => e.kind === "receive")
        .map((e) => [e.depot, e.qty, e.person, e.at].join(" "))
        .join(" / "),
      openIssues(r.dm)
        .map((e) => e.reason)
        .join(" / "),
      ...format([r]),
    ]),
  ]);
  sheet("Localisations", [
    [
      "Code",
      "Demande",
      "Ligne",
      "Lieu",
      "Statut",
      "Repère",
      "Quantité",
      "Unité",
    ],
    ...rows.flatMap((r) =>
      positions(r, zone).map((p) => [
        r.item.code,
        code(r.dm.number),
        r.idx + 1,
        p.place,
        p.state,
        p.marker,
        p.qty,
        unit(r),
      ]),
    ),
  ]);
  sheet("Repères", [
    [
      "Code",
      "Demande",
      "Repère",
      "QR",
      "Site",
      "Plan",
      "Référence",
      "Version",
      "Statut",
      "Installateur",
      "Installation enregistrée",
      "Vérificateur",
      "VT enregistrée",
      "Observations",
    ],
    ...rows.flatMap((r) =>
      marks(r).map((m) => [
        r.item.code,
        code(r.dm.number),
        m.name,
        m.e.qr || "",
        zone(m.e.zone!),
        m.e.plan || "",
        m.e.reference || "",
        m.e.version || "",
        m.status,
        m.installed?.person || "",
        m.installed?.at || "",
        m.vt?.person || "",
        m.vt?.at || "",
        m.vt?.reason || "",
      ]),
    ),
  ]);
  x.writeFile(book, "PDD-Bilan-materiel.xlsx");
}
export function MaterialBalance({
  rows,
  zone,
  trace,
  open,
  run,
  busy,
}: {
  rows: Row[];
  zone: Zone;
  trace: (r: Row) => void;
  open: (id: string, idx: number) => void;
  run: (fn: () => Promise<void>) => Promise<void>;
  busy: boolean;
}) {
  const [query, Q] = useState(""),
    [metric, M] = useState<Metric>("requested");
  const groups = [...byReference(rows)]
    .flatMap(([ref, rs]) => byUnit(rs).map((g) => ({ ref, g, b: balance(g) })))
    .sort((a, b) => a.ref.localeCompare(b.ref, "fr", { numeric: true }));
  const shown = groups.filter(
    ({ g, b }) =>
      b[metric] > 0 &&
      g.some((r) =>
        key(
          [
            r.item.code,
            r.item.name,
            r.item.palette,
            code(r.dm.number),
            refList(r),
            r.dm.requester,
            r.dm.origin,
            zone(r.item.zone),
            ...positions(r, zone).flatMap((p) => [p.place, p.marker, p.state]),
            ...marks(r).flatMap((m) => [
              m.name,
              m.e.qr,
              m.e.plan,
              m.e.reference,
              zone(m.e.zone!),
            ]),
          ].join(" "),
        ).includes(key(query)),
      ),
  );
  const selected = shown.flatMap((v) => v.g);
  return (
    <section className="mb-global">
      <div className="mb-top">
        <div>
          <h2>Bilan global du matériel</h2>
          <p>
            PDD · {requests(rows).length} demandes · {byReference(rows).size}{" "}
            références · {rows.length} lignes
          </p>
        </div>
        <button
          disabled={busy || !selected.length}
          onClick={() => void run(() => download(selected, zone))}
        >
          Excel ·{" "}
          {query || metric !== "requested" ? "sélection" : "bilan complet"} ↓
        </button>
      </div>
      <p>
        Totaux du projet par unité · le transit est inclus dans le reste à
        recevoir. Les installations et les VT sont comprises dans les quantités
        sur site.
      </p>
      {byUnit(rows).map((g) => (
        <div className="mb-unit" key={g[0].item.unit}>
          <b>
            {unit(g[0])} · {display(balance(g).requested)} demandés
          </b>
          {summary(g)}
        </div>
      ))}
      <div className="mb-tools">
        <input
          aria-label="Recherche dans le bilan"
          placeholder="DTR, équipement, demande, site, QR, repère…"
          value={query}
          onChange={(e) => Q(e.target.value)}
        />
        <select
          aria-label="Filtrer les références par statut"
          value={metric}
          onChange={(e) => M(e.target.value as Metric)}
        >
          {metrics.map((k) => (
            <option key={k} value={k}>
              {k === "requested" ? "Toutes les références" : labels[k]}
            </option>
          ))}
        </select>
        <button
          onClick={() => {
            Q("");
            M("requested");
          }}
        >
          Réinitialiser
        </button>
      </div>
      <p>
        {shown.length} résultat(s) · chaque référence conserve toutes ses
        demandes. Cliquez pour voir la répartition.
      </p>
      <div className="mb-list">
        {shown.map(({ ref, g, b }) => (
          <details key={JSON.stringify([ref, g[0].item.unit])}>
            <summary>
              <span>
                <b>{ref}</b> · {requests(g).length} demande(s)
                <small>{unique(g.map((r) => r.item.name))}</small>
              </span>
              <span>
                <b>
                  {display(b.requested)} {unit(g[0])}
                </b>
                <small>Demandé</small>
              </span>
              <span>
                {display(b.received)} reçus
                <progress max={b.requested} value={b.received} />
                <small>{display(b.waiting)} à recevoir</small>
              </span>
              <span>
                MITA <b>{display(b.mita)}</b>
                <small>Mansouriah {display(b.mansouriah)}</small>
              </span>
              <span>
                Sur site <b>{display(b.site)}</b>
                <small>
                  {b.installed} installés · {b.passed} VT conformes
                </small>
              </span>
            </summary>
            {summary(g)}
            <Positions rows={g} zone={zone} trace={trace} />
            {g.map((r) => (
              <article key={r.dm.id + ":" + r.idx}>
                <b>
                  {code(r.dm.number)} · L{r.item.excelRow || r.idx + 1} ·{" "}
                  {r.item.qty} {unit(r)} → {zone(r.item.zone)}
                </b>
                <p>
                  {r.dm.requested} · {r.dm.requester} · {r.dm.origin}{" "}
                  {refList(r)} · {r.item.name} {r.item.palette}
                </p>
                {r.moves
                  .filter((e) => e.kind === "receive")
                  .map((e, i) => (
                    <p key={i}>
                      Réception · {e.depot} · {e.qty} {unit(r)} ·{" "}
                      {e.person || "Réceptionnaire non renseigné"}{" "}
                      {e.at &&
                        " · enregistré le " +
                          new Date(e.at).toLocaleDateString("fr-FR")}
                    </p>
                  ))}
                {marks(r).map((m) => (
                  <p key={JSON.stringify([m.name, m.e.zone])}>
                    <b>
                      {m.name} · {m.status}
                    </b>{" "}
                    · {zone(m.e.zone!)} · QR {m.e.qr} · {m.e.plan}{" "}
                    {m.e.reference} V{m.e.version}{" "}
                    {m.installed &&
                      " · Installation " +
                        (m.installed.person || "non renseignée")}{" "}
                    {m.vt && " · VT " + m.vt.person} {m.vt?.reason}
                  </p>
                ))}
                {openIssues(r.dm).map((e) => (
                  <p key={e.ticket}>Incident de la demande · {e.reason}</p>
                ))}
                <button onClick={() => trace(r)}>Flux et historique ↗</button>{" "}
                <button onClick={() => open(r.dm.id, r.idx)}>
                  Demande et justificatifs ↗
                </button>
              </article>
            ))}
          </details>
        ))}
      </div>
    </section>
  );
}
