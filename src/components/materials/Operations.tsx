import { useState, useEffect } from "react";
import { createClient } from "@/lib/supabase/client";
import { code, depots, round, key, type DM, type EventDM } from "./dm";
import {
  byUnit,
  byReference,
  total,
  terrain,
  positions,
  type Row,
} from "./stock";
import { ClipboardCheck } from "lucide-react";
import { Scene } from "./Scenes";
import type { TrackingProps } from "./EquipmentFlow";
type View = { zone: (id: string) => string; rows: Row[] };
export function marks(r: Row) {
  return r.moves
    .filter((e) => e.kind === "identify")
    .flatMap((e) =>
      e.names!.map((name) => {
        const step = (kind: string) =>
          r.moves.findLast(
            (v) => v.kind === kind && v.zone === e.zone && v.marker === name,
          );
        const vt = step("vt"),
          installed = step("install"),
          assigned = step("assign");
        return {
          name,
          e,
          vt,
          installed,
          assigned,
          status: vt
            ? "VT " + vt.result
            : installed
              ? "Installé · VT à faire"
              : assigned
                ? "Sur terrain"
                : "Planifié",
        };
      }),
    );
}
function destinations(r: Row, zone: View["zone"]) {
  return [
    ...new Set(r.moves.filter((e) => e.kind === "field").map((e) => e.zone!)),
  ]
    .map((z) => zone(z) + " × " + terrain(r, z))
    .join(", ");
}
async function exportRows(title: string, data: (string | number)[][]) {
  const x = await import("xlsx"),
    book = x.utils.book_new(),
    sheet = x.utils.aoa_to_sheet(data);
  sheet["!cols"] = data[0].map((_, j) => ({
    wch: Math.min(
      65,
      Math.max(15, ...data.map((row) => String(row[j]).length + 2)),
    ),
  }));
  x.utils.book_append_sheet(book, sheet, "Registre");
  x.writeFile(book, title.replace(/[^a-zA-Z0-9-]+/g, "_") + ".xlsx");
}
export function Report({
  rows,
  zone,
  trace,
  title,
}: View & { trace: (r: Row) => void; title: string }) {
  const data = rows.map((r) => [
    r.item.code,
    r.item.name,
    code(r.dm.number),
    r.dm.requester,
    r.dm.requested,
    r.dm.origin,
    zone(r.item.zone),
    r.item.unit,
    r.item.qty,
    r.received,
    r.waiting,
    r.transit,
    ...r.stock,
    ...r.free,
    r.unassigned,
    r.surplus,
    r.field,
    destinations(r, zone),
    positions(r, zone)
      .map((p) => [p.place, p.qty, r.item.unit, p.marker, p.state].join(" "))
      .join(" / "),
    r.moves
      .filter((e) => e.kind === "receive")
      .map((e) => [e.depot, e.qty, e.person].join(" "))
      .join(", "),
    marks(r)
      .map((m) =>
        [
          m.name,
          zone(m.e.zone!),
          m.e.qr,
          m.e.reference,
          m.e.version,
          m.status,
          m.installed?.person,
          m.vt?.person,
        ].join(" "),
      )
      .join(" / "),
  ]);
  return (
    <section className="op-report">
      <div className="op-tools">
        <b>{title}</b>
        <button
          type="button"
          onClick={() =>
            void exportRows(title, [
              [
                "DTR / code",
                "Description",
                "Demande",
                "Demandeur",
                "Date",
                "Origine",
                "Destination prévue",
                "Unité",
                "Demandé",
                "Reçu",
                "Reste",
                "En transit",
                "MITA",
                "Mansouriah",
                "Libre MITA",
                "Libre Mansouriah",
                "À répartir",
                "Surplus isolé",
                "Terrain",
                "Sites réels",
                "Répartition physique par repère",
                "Réceptions",
                "Repères / QR / plan / version / installation / VT",
              ],
              ...data,
            ])
          }
        >
          Rapport Excel ↓
        </button>
      </div>
      <div className="op-scroll">
        {[...byReference(rows)].flatMap(([k, group]) =>
          byUnit(group).map((g) => {
            const sum = (fn: (r: Row) => number) => total(g, fn),
              u = g[0].item.unit;
            return (
              <div key={k + u} className="op-totals">
                <button type="button" onClick={() => trace(g[0])}>
                  {k} ↗
                </button>{" "}
                {[...new Set(g.map((r) => r.item.name))].join(" / ")}
                <div>
                  {[
                    "Demandé",
                    "Reçu",
                    "En transit",
                    "MITA",
                    "Mansouriah",
                    "À répartir",
                    "Sur site",
                    "dont installés",
                    "dont VT conformes",
                    "Surplus isolé",
                  ].map((label, i) => (
                    <span key={label}>
                      {label}{" "}
                      <b>
                        {sum(
                          (r) =>
                            [
                              r.item.qty,
                              r.received,
                              r.transit,
                              ...r.stock,
                              r.unassigned,
                              r.field,
                              marks(r).filter((m) => m.installed).length,
                              marks(r).filter(
                                (m) => m.vt?.result === "Conforme",
                              ).length,
                              r.surplus,
                            ][i],
                        )}{" "}
                        {u}
                      </b>
                    </span>
                  ))}
                </div>
                <Positions rows={g} zone={zone} trace={trace} />
              </div>
            );
          }),
        )}
      </div>
    </section>
  );
}
export function Targets({
  rows,
  zone,
  choose,
}: View & {
  choose: (r: Row, k: "field" | "receive" | "split", d: string) => void;
}) {
  const [q, Q] = useState(""),
    [mode, M] = useState("À affecter");
  const options = ["À affecter", "À recevoir", "À répartir", "Toutes"];
  const selected = rows.filter(
    (r) =>
      key([r.item.name, r.item.code, zone(r.item.zone)].join(" ")).includes(
        key(q),
      ) &&
      [r.free.some((n) => n > 0), r.waiting > 0, r.unassigned > 0, true][
        options.indexOf(mode)
      ],
  );
  return (
    <div className="op-report">
      <div className="op-tools">
        {options.map((s) => (
          <button key={s} aria-pressed={s === mode} onClick={() => M(s)}>
            {s}
          </button>
        ))}
      </div>
      <input
        value={q}
        placeholder="Chercher un article ou un site…"
        onChange={(e) => Q(e.target.value)}
      />
      <b>
        {selected.length} ligne(s) · {mode}
      </b>
      <div className="op-scroll">
        {selected.map((r) => (
          <div className="op-totals" key={r.idx}>
            L{r.idx + 1} · {r.item.code} · {r.item.name} → {zone(r.item.zone)}
            <div>
              {r.free.map(
                (n, i) =>
                  n > 0 && (
                    <button
                      key={i}
                      onClick={() => choose(r, "field", depots[i])}
                    >
                      🟢 Affecter · {depots[i]} {n} {r.item.unit}
                    </button>
                  ),
              )}
              {r.waiting > 0 && (
                <button
                  onClick={() =>
                    choose(
                      r,
                      "receive",
                      depots.includes(r.dm.depot) ? r.dm.depot : "MITA",
                    )
                  }
                >
                  🟠 Recevoir {r.waiting} {r.item.unit}
                </button>
              )}
              {r.unassigned > 0 && (
                <button onClick={() => choose(r, "split", "MITA")}>
                  Répartir {r.unassigned} {r.item.unit}
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
export function Positions({
  rows,
  zone,
  trace,
}: View & { trace?: (r: Row) => void }) {
  return (
    <section className="op-positions" aria-label="Localisation des quantités">
      {rows.flatMap((r) =>
        positions(r, zone).map((p, i) => (
          <button
            type="button"
            key={r.dm.id + ":" + r.idx + ":" + i}
            disabled={!trace}
            onClick={() => trace?.(r)}
          >
            <span>
              {code(r.dm.number)} · L{r.item.excelRow || r.idx + 1}
              <small>Prévu · {zone(r.item.zone)}</small>
            </span>
            <strong>
              {p.qty} {r.item.unit}
            </strong>
            <b>{p.place}</b>
            <span>{p.marker || "—"}</span>
            <span>{p.state}</span>
          </button>
        )),
      )}
    </section>
  );
}
function DepotFork({ r, exit = false }: { r: Row; exit?: boolean }) {
  return (
    <div aria-hidden="true" className={exit ? "op-fork op-join" : "op-fork"}>
      <svg viewBox="0 0 40 100" preserveAspectRatio="none">
        {depots.map((depot, i) => {
          const used = r.moves.some(
            (e) =>
              e.depot === depot &&
              (exit
                ? e.kind === "field"
                : e.kind === "receive" ||
                  e.kind === "split" ||
                  e.kind === "ship"),
          );
          const y = i === 0 ? 25 : 75;
          return (
            <path
              key={depot}
              className={used ? "used" : undefined}
              vectorEffect="non-scaling-stroke"
              d={
                exit
                  ? `M0 ${y} H9 Q20 ${y} 20 ${i ? 70 : 30} V${i ? 55 : 45} Q20 50 31 50 H40`
                  : `M0 50 H9 Q20 50 20 ${i ? 55 : 45} V${i ? 70 : 30} Q20 ${y} 31 ${y} H40`
              }
            />
          );
        })}
      </svg>
    </div>
  );
}
export function Route({ r, zone }: { r: Row; zone: View["zone"] }) {
  const ms = marks(r),
    installed = ms.filter((m) => m.installed).length,
    done = ms.filter((m) => m.vt?.result === "Conforme").length;
  const steps = [
    ["En demande", round(r.waiting - r.transit), "box", r.dm.origin],
    ["Expédition", r.transit, "truck", "Prévu · " + r.dm.depot],
    ["MITA", r.stock[0], "mita", r.free[0] + " libres"],
    ["Mansouriah", r.stock[1], "mansouriah", r.free[1] + " libres"],
    [
      "Installation",
      round(r.field - done),
      "site",
      round(r.field - installed) +
        " à installer · " +
        (installed - done) +
        " en attente de VT conforme · " +
        ms.filter((m) => m.vt?.result === "Réserve").length +
        " réserve(s)",
    ],
    ["VT conforme", done, "vt", "Vérification technique"],
  ] as const;
  return (
    <>
      <div className="op-route">
        {steps.map(([s, n, t, info], i) => (
          <section
            key={s}
            style={{ gridArea: t }}
            className={n > 0 ? "here" : ""}
          >
            <strong>{s}</strong>
            <div className="eq-scene">
              {t === "vt" ? (
                <ClipboardCheck
                  aria-label="VT"
                  color={done ? "#007e69" : "#81e4d6"}
                  strokeWidth={1.5}
                />
              ) : (
                <Scene type={t} />
              )}
              {i === 1 && /dachser/i.test(r.dm.origin) && <b>DACHSER</b>}
            </div>
            <em>
              {n} {r.item.unit}
            </em>
            <small>{info}</small>
          </section>
        ))}
        <DepotFork r={r} />
        <DepotFork r={r} exit />
      </div>
      <p>
        Positions actuelles · {r.item.qty} {r.item.unit} demandés · {r.received}{" "}
        reçus · {r.unassigned} à répartir · {r.surplus} en surplus hors stock
      </p>
      <Positions rows={[r]} zone={zone} />
    </>
  );
}
export function Stage({
  assigned,
  installed,
  vt,
  busy,
  available,
  name,
  site,
  save,
}: {
  assigned?: EventDM;
  installed?: EventDM;
  vt?: EventDM;
  busy: boolean;
  available: number;
  name: string;
  site: string;
  save: (e: EventDM) => Promise<void>;
}) {
  const [result, R] = useState("Conforme");
  const common = { marker: name, zone: site };
  if (!assigned)
    return available >= 1 ? (
      <button
        disabled={busy}
        onClick={() => {
          if (confirm("Affecter une unité à " + name + " ?"))
            void save({ ...common, kind: "assign" });
        }}
      >
        Affecter 1 unité
      </button>
    ) : (
      <small>Sortie terrain requise sur ce site</small>
    );
  return (
    <div>
      {installed && (
        <small>Installation · {installed.person || "Non renseigné"}</small>
      )}
      {vt && (
        <small>
          VT · {vt.person} · {vt.reason}
        </small>
      )}
      {vt?.result !== "Conforme" && (
        <form
          key={installed?.at || "install"}
          onSubmit={(e) => {
            e.preventDefault();
            const d = new FormData(e.currentTarget);
            if (
              confirm(
                (installed
                  ? "Valider la VT · " + result
                  : "Confirmer l’installation") +
                  " · " +
                  name +
                  " ?",
              )
            )
              void save({
                ...common,
                kind: installed ? "vt" : "install",
                person: String(d.get("person")).trim(),
                result: installed ? result : undefined,
                reason: String(d.get("reason") || ""),
              });
          }}
        >
          <input
            name="person"
            placeholder={installed ? "Vérifié par" : "Installé par"}
            required
          />
          {installed && (
            <>
              <select value={result} onChange={(e) => R(e.target.value)}>
                <option>Conforme</option>
                <option>Réserve</option>
              </select>
              <input
                name="reason"
                placeholder="Observation VT"
                required={result === "Réserve"}
              />
            </>
          )}
          <button disabled={busy}>
            {installed ? "Enregistrer la VT" : "Installer"}
          </button>
        </form>
      )}
    </div>
  );
}
type Entry = {
  id: string;
  prefix: string;
  serial_no: number;
  title: string;
  site: string;
  issued: string;
};
export function Codes({
  list,
  project,
  zones,
  zone,
  run,
  busy,
  onUseCode,
}: Pick<TrackingProps, "zones" | "run" | "busy"> & {
  list: DM[];
  project: string;
  zone: View["zone"];
  onUseCode: (id: string, z: string) => void;
}) {
  const [entries, set] = useState<Entry[]>([]),
    [prefix, P] = useState("DM"),
    [latest, L] = useState(""),
    [error, E] = useState("");
  useEffect(() => {
    let ok = true;
    void createClient()
      .from("opc_codes")
      .select("*")
      .eq("project_id", project)
      .order("issued", { ascending: false })
      .then(({ data, error }) => {
        if (ok) {
          if (error) E(error.message);
          else set(data || []);
        }
      });
    return () => {
      ok = false;
    };
  }, [project]);
  const format = (v: Entry) =>
    v.prefix + "-" + String(v.serial_no).padStart(4, "0");
  const all = [
    ...entries,
    ...list
      .filter((d) => d.number > 0 && !entries.some((v) => v.id === d.id))
      .map((d) => ({
        id: d.id,
        prefix: "DM",
        serial_no: d.number,
        title: d.requester,
        site: d.zone,
        issued: d.requested,
      })),
  ];
  return (
    <section className="dm-panel op-report">
      <h2>Registre de codification</h2>
      {error}
      <form
        className="op-tools"
        onSubmit={(e) => {
          e.preventDefault();
          const data = new FormData(e.currentTarget);
          void run(async () => {
            const res = await createClient()
              .from("opc_codes")
              .insert({
                project_id: project,
                prefix: key(prefix),
                site: data.get("site"),
                title: String(data.get("title")).trim(),
              })
              .select()
              .single();
            if (res.error) throw res.error;
            set((prev) => [res.data, ...prev]);
            L(format(res.data));
          });
        }}
      >
        <label>
          Type / préfixe
          <input
            value={prefix}
            list="prefixes"
            pattern="[A-Z][A-Z0-9]{0,11}"
            onChange={(e) => P(e.target.value.toUpperCase())}
            required
          />
        </label>
        <datalist id="prefixes">
          {[
            ...new Set([
              "DM",
              "PV",
              "BL",
              "PC",
              "DOC",
              ...entries.map((e) => e.prefix),
            ]),
          ].map((p) => (
            <option key={p}>{p}</option>
          ))}
        </datalist>
        <label>
          Objet
          <input required name="title" />
        </label>
        <label>
          Site
          <select name="site" required={prefix === "DM"}>
            <option value="">Projet PDD</option>
            {zones.map((z) => (
              <option key={z.id} value={z.id}>
                {z.name}
              </option>
            ))}
          </select>
        </label>
        <button disabled={busy || !!error}>
          Générer {prefix} · série indépendante
        </button>
        <b>{latest}</b>
      </form>
      <button
        onClick={() =>
          void exportRows("Codification", [
            ["Code", "Objet", "Site", "Date"],
            ...all.map((v) => [
              format(v),
              v.title,
              v.site ? zone(v.site) : "PDD",
              v.issued,
            ]),
          ])
        }
      >
        Registre Excel ↓
      </button>
      <div className="op-scroll">
        {all.map((v) => (
          <div key={v.id} className="op-totals">
            <b>{format(v)}</b> · {v.title} · {v.site ? zone(v.site) : "PDD"} ·{" "}
            {v.issued.slice(0, 10)}{" "}
            <button
              onClick={() => void navigator.clipboard.writeText(format(v))}
            >
              Copier
            </button>
            {v.prefix === "DM" && !list.some((d) => d.id === v.id) && (
              <button onClick={() => onUseCode(v.id, v.site)}>
                Créer la demande
              </button>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}
