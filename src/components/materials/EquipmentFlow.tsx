import { useState, type ReactNode } from "react";
import { code, key, round, type DM, type EventDM } from "./dm";
import { type Row, terrain } from "./stock";
import { Scene } from "./Scenes";
import "./equipment-flow.css";

export type TrackingProps = {
  focus: string;
  query: string;
  busy: boolean;
  alert: ReactNode;
  zones: { id: string; district: string; name: string }[];
  append: (d: DM, e: EventDM) => Promise<void>;
  run: (fn: () => Promise<void>) => Promise<void>;
};
const id = (r: Row) => r.dm.id + ":" + r.idx;
export function EquipmentFlow({
  rows,
  zone,
  open,
  focus,
  query,
  zones,
  append,
  run,
  busy,
  alert,
}: TrackingProps & {
  rows: Row[];
  zone: (id: string) => string;
  open: (id: string, idx?: number) => void;
}) {
  const [selected, select] = useState(focus);
  const [search, filter] = useState("");
  const r = rows.find((v) => id(v) === selected) || rows[0];
  const { dm, item, idx, moves } = r;
  const records = moves
    .filter((e) => e.kind === "identify")
    .flatMap((e) =>
      e.names!.map((name) => {
        const step = (kind: string) =>
          moves.find(
            (v) => v.kind === kind && v.zone === e.zone && v.marker === name,
          );
        const assigned = step("assign"),
          installed = step("install");
        const available = round(
          terrain(r, e.zone!) -
            moves.filter((v) => v.kind === "assign" && v.zone === e.zone)
              .length,
        );
        return {
          e,
          name,
          assigned,
          installed,
          available,
          text: key(
            [
              name,
              e.qr,
              e.plan,
              e.reference,
              e.version,
              zone(e.zone!),
              installed ? "Posé" : assigned ? "À poser" : "Planifié",
            ].join(" "),
          ),
        };
      }),
    );
  const posed = records.filter((v) => v.installed).length;
  const remaining = Math.floor(item.qty) - records.length;
  const save = (e: EventDM) => run(() => append(dm, { ...e, idx }));
  const quantity = (n: number) =>
    n.toLocaleString("fr-FR", { maximumFractionDigits: 6 }) + " " + item.unit;
  const steps = [
    ["Demandé", item.qty, "truck", dm.origin],
    [
      "En dépôt",
      round(r.stock[0] + r.stock[1] + r.unassigned),
      "mita",
      "MITA " + r.stock[0] + " · Mansouriah " + r.stock[1],
    ],
    [
      "Sur terrain",
      r.field,
      "site",
      [...new Set(moves.filter((v) => v.kind === "field").map((v) => v.zone!))]
        .map((z) => zone(z) + " · " + quantity(terrain(r, z)))
        .join(" / ") || "Prévu · " + zone(item.zone),
    ],
    ["Posé", posed, "box", records.length + " repère(s) identifiés"],
  ] as const;
  return (
    <div className="eq">
      <label>
        Demande · ligne · article · destination
        <select
          value={id(r)}
          onChange={(e) => {
            select(e.target.value);
            filter("");
          }}
        >
          {rows.map((v) => (
            <option key={id(v)} value={id(v)}>
              {code(v.dm.number)} · L{v.item.excelRow || v.idx + 1} ·{" "}
              {v.item.name} · {zone(v.item.zone)} · {v.item.qty} {v.item.unit}{" "}
              {v.item.palette}
            </option>
          ))}
        </select>
      </label>
      <div className="eq-title">
        <div>
          <h2>{item.name}</h2>
          {dm.requester} · {dm.requested} · {zone(item.zone)}
        </div>
        <button onClick={() => open(dm.id, idx)}>Ouvrir la demande ↗</button>
      </div>
      <div className="eq-route">
        {steps.map(([title, n, type, description], i) => (
          <section
            key={title}
            className={[1, r.received, r.field, posed][i] > 0 ? "live" : ""}
          >
            <strong>{title}</strong>
            <div className="eq-scene">
              <Scene type={type} />
              {!i && /dachser/i.test(dm.origin) && <b>DACHSER</b>}
            </div>
            <em>{quantity(n)}</em>
            <div>{description}</div>
            {i === 0 && <strong>{quantity(r.waiting)} à recevoir</strong>}
            {i === 1 && r.unassigned > 0 && (
              <strong>{quantity(r.unassigned)} à répartir</strong>
            )}
            {i === 2 && (
              <strong>
                {quantity(round(r.field - posed))} sans pose confirmée
              </strong>
            )}
          </section>
        ))}
      </div>
      <div className="eq-bar">
        {[
          r.waiting,
          r.stock[0],
          r.stock[1],
          r.unassigned,
          round(r.field - posed),
          posed,
        ].map((n, i) => (
          <span
            key={i}
            style={{
              width: (n / item.qty) * 100 + "%",
              background: [
                "#edac25",
                "#208ae8",
                "#7557ca",
                "#ea7455",
                "#00b8b5",
                "#078454",
              ][i],
            }}
            title={
              [
                "En attente",
                "MITA",
                "Mansouriah",
                "À répartir",
                "Terrain sans pose",
                "Posé",
              ][i] +
              " · " +
              quantity(n)
            }
          />
        ))}
      </div>
      <h3>
        Repères terrain · {posed} posé(s) sur {records.length} identifié(s)
      </h3>
      {alert}
      {remaining > 0 && !/^(m|ml|kg|m²|m³|l|\?)$/i.test(item.unit) && (
        <details key={id(r) + ":" + records.length}>
          <summary>
            ＋ Identifier des pièces sur plan · {remaining} disponible(s)
          </summary>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              const data = new FormData(event.currentTarget);
              const get = (k: string) => String(data.get(k) || "").trim();
              const names = get("names")
                .split(/\r?\n/)
                .map((n) => n.trim())
                .filter(Boolean);
              void save({
                kind: "identify",
                names,
                zone: get("zone"),
                qr: get("qr"),
                plan: get("plan"),
                reference: get("reference"),
                version: get("version"),
              });
            }}
          >
            <div className="eq-inputs">
              <label>
                Site du plan
                <select required name="zone" defaultValue={item.zone}>
                  <option value="">Choisir</option>
                  {zones
                    .filter((z) => z.district !== "À préciser")
                    .map((z) => (
                      <option key={z.id} value={z.id}>
                        {z.name}
                      </option>
                    ))}
                </select>
              </label>
              {Object.entries({
                qr: "QR code commun",
                plan: "Nom du plan",
                reference: "Référence du plan",
                version: "Version",
              }).map(([name, label]) => (
                <label key={name}>
                  {label}
                  <input name={name} required pattern=".*\\S.*" />
                </label>
              ))}
            </div>
            <label>
              Désignations terrain · une pièce par ligne
              <textarea
                name="names"
                rows={4}
                placeholder={"S-01\nS-02"}
                required
              />
            </label>
            <button disabled={busy}>Enregistrer les repères</button>
          </form>
        </details>
      )}
      {records.length > 0 && (
        <>
          <input
            aria-label="Filtrer les repères"
            placeholder="QR, désignation, site, plan ou statut…"
            value={search}
            onChange={(e) => filter(e.target.value)}
          />
          <div className="eq-list">
            {records
              .filter((v) => v.text.includes(key(search)))
              .sort(
                (a, b) =>
                  Number(b.text.includes(key(query))) -
                  Number(a.text.includes(key(query))),
              )
              .map(({ e, name, assigned, installed, available }) => (
                <div key={JSON.stringify([e.zone, name])}>
                  <div>
                    <b>{name}</b> · {zone(e.zone!)}
                    <small>QR · {e.qr}</small>
                  </div>
                  <div>
                    {e.plan}
                    <small>
                      {e.reference} · Version {e.version}
                    </small>
                  </div>
                  <div>
                    <strong>
                      {installed
                        ? "✓ Posé"
                        : assigned
                          ? "Sur terrain · à poser"
                          : "Planifié"}
                    </strong>
                    <small>
                      {new Date(
                        (installed || assigned || e).at!,
                      ).toLocaleDateString("fr-FR")}
                    </small>
                  </div>
                  {!installed &&
                    (assigned || available >= 1 ? (
                      <button
                        disabled={busy}
                        onClick={() => {
                          if (
                            window.confirm(
                              (assigned
                                ? "Confirmer la pose de "
                                : "Affecter une unité sortie à ") +
                                name +
                                " · " +
                                zone(e.zone!) +
                                " ?",
                            )
                          )
                            void save({
                              kind: assigned ? "install" : "assign",
                              marker: name,
                              zone: e.zone,
                            });
                        }}
                      >
                        {assigned ? "Confirmer la pose" : "Affecter 1 unité"}
                      </button>
                    ) : (
                      <small>Sortie terrain requise sur ce site</small>
                    ))}
                </div>
              ))}
          </div>
        </>
      )}
      <details>
        <summary>Journal de la ligne · {code(dm.number)}</summary>
        {[...moves].reverse().map((e, i) => (
          <p key={i}>
            {new Date(e.at!).toLocaleString("fr-FR")} ·{" "}
            {
              (
                {
                  receive: "Réception",
                  field: "Sortie",
                  split: "Répartition",
                  identify: "Identification",
                  assign: "Affectation",
                  install: "Pose",
                  photo: "Photo",
                  qualify: "Qualification",
                } as Record<string, string>
              )[e.kind]
            }{" "}
            {e.depot} {e.zone && zone(e.zone)} {e.qty && quantity(e.qty)}{" "}
            {e.marker} {e.names?.join(", ")} {e.reason}
          </p>
        ))}
      </details>
    </div>
  );
}
