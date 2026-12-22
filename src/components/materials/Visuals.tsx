import { useState } from "react";
import {
  ArrowUpRight,
  CalendarDays,
  Check,
  ClipboardList,
  MapPin,
  Warehouse,
  Truck,
  X,
  TriangleAlert,
  PackageCheck,
} from "lucide-react";
import { Scene } from "./Scenes";
import {
  type Row,
  type Need,
  breakdown,
  planning,
  total,
  units,
  terrain,
} from "./stock";
import { type DM, lines, code, depots, round } from "./dm";
type View = {
  rows: Row[];
  zone: (id: string) => string;
  open: (id: string) => void;
};
const stages = [
  "À recevoir",
  "MITA",
  "Mansouriah",
  "Terrain",
  "Reçu à répartir",
];
const colors = ["#ef971e", "#236de0", "#0cafa0", "#8254cc", "#bd4667"];
const qty = (n: number) =>
  n.toLocaleString("fr-FR", { maximumFractionDigits: 6 });
function Stack({ values }: { values: number[] }) {
  const sum = values.reduce((a, b) => a + b, 0);
  return (
    <div className="lg-stack">
      {values.map((v, i) =>
        v > 0 ? (
          <span
            key={i}
            style={{ width: (v / sum) * 100 + "%", background: colors[i] }}
            title={stages[i] + " · " + qty(v)}
          />
        ) : null,
      )}
    </div>
  );
}
export function Distribution({ rows, zone, open }: View) {
  const [choice, set] = useState(-1),
    [unit, U] = useState("");
  const options = units(rows),
    u = options.includes(unit) ? unit : options[0];
  const filtered = rows.filter((r) => r.item.unit === u),
    values = breakdown(filtered),
    sum = total(filtered, (r) => r.item.qty);
  const percent = sum
    ? Math.round((total(filtered, (r) => r.received) / sum) * 100)
    : 0;
  const details = filtered.filter((r) => breakdown([r])[choice] > 0);
  return (
    <div className="lg-chart">
      <div className="lg-head">
        <b>Répartition par unité</b>
        {options.length > 0 && (
          <select
            aria-label="Unité du graphique"
            value={u}
            onChange={(e) => U(e.target.value)}
          >
            {options.map((o) => (
              <option key={o}>{o}</option>
            ))}
          </select>
        )}
      </div>
      <div className="lg-chartbody">
        <div
          className="lg-ring"
          style={{
            background: `conic-gradient(#089a89 ${percent}%,#e6edf6 0)`,
          }}
        >
          <div>
            <strong>{sum ? percent + "%" : "—"}</strong>reçu
          </div>
        </div>
        <div className="lg-wide">
          <b>
            {qty(sum)} {u} demandés
          </b>
          <Stack values={values} />
          <div className="lg-keys">
            {values.map((v, i) => (
              <button
                key={i}
                aria-pressed={choice === i}
                onClick={() => set(choice === i ? -1 : i)}
              >
                <i style={{ background: colors[i] }} />
                {stages[i]} <b>{qty(v)}</b>
              </button>
            ))}
          </div>
        </div>
      </div>
      {choice >= 0 && (
        <div className="lg-scroll">
          {!details.length && <p>Aucune quantité à cette étape.</p>}
          {details.map((r) => (
            <button
              key={r.idx + r.dm.id}
              className="dm-row"
              onClick={() => open(r.dm.id)}
            >
              <span>
                {code(r.dm.number)} · {r.item.code}
                <small>
                  {r.item.name} · Prévu pour {zone(r.item.zone)}
                </small>
              </span>
              <b>
                {qty(breakdown([r])[choice])} {u}
              </b>
              <ArrowUpRight size={16} />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
export function Flow({ rows, go }: { rows: Row[]; go: (i: number) => void }) {
  const sources = [...new Set(rows.map((r) => r.dm.origin))];
  const destinations = new Set(
    rows.flatMap((r) =>
      r.moves.filter((m) => m.kind === "field").map((m) => m.zone),
    ),
  );
  return (
    <section className="lg-flow">
      <button onClick={() => go(0)}>
        <Scene type="truck" />
        <strong>Enlèvement</strong>
        <small>
          {sources.length ? sources.join(" · ") : "DACHSER et autres sources"}
        </small>
      </button>
      <div className="lg-track" />
      <button onClick={() => go(2)}>
        <div className="lg-duo">
          <Scene type="mita" />
          <Scene type="mansouriah" />
        </div>
        <strong>Bases de stockage</strong>
        <small>MITA · Mansouriah</small>
      </button>
      <div className="lg-track" />
      <button onClick={() => go(3)}>
        <Scene type="site" />
        <strong>Terrain</strong>
        <small>
          {destinations.size
            ? destinations.size + " zone(s) livrée(s)"
            : "Aucune sortie enregistrée"}
        </small>
      </button>
    </section>
  );
}
export function Reservations({
  rows,
  zone,
  open,
  depot,
}: View & { depot?: number }) {
  const [pick, set] = useState("");
  const ids = Array.from(new Set(rows.map((r) => r.item.zone)));
  const active = ids.includes(pick) ? pick : "";
  const stock = (r: Row) =>
    depot === undefined ? round(r.stock[0] + r.stock[1]) : r.stock[depot];
  const reserved = rows.filter((r) => stock(r) > 0);
  return (
    <div className="lg-reserve">
      <h3>Stock réservé par zone</h3>
      {!reserved.length && <small>Aucune quantité en dépôt.</small>}
      {ids.map((id) => {
        const g = reserved.filter((r) => r.item.zone === id);
        return g.length ? (
          <button
            className="lg-res"
            key={id}
            aria-pressed={active === id}
            onClick={() => set(active === id ? "" : id)}
          >
            <MapPin size={16} />
            <b>{zone(id)}</b>
            <span>
              {units(g)
                .map(
                  (u) =>
                    qty(
                      total(
                        g.filter((r) => r.item.unit === u),
                        stock,
                      ),
                    ) +
                    " " +
                    u,
                )
                .join(" · ")}
            </span>
          </button>
        ) : null;
      })}
      {active &&
        reserved
          .filter((r) => r.item.zone === active)
          .map((r) => (
            <button
              key={r.idx + r.dm.id}
              className="dm-row"
              onClick={() => open(r.dm.id)}
            >
              <span>
                {code(r.dm.number)} · {r.item.code}
                <small>{r.item.name}</small>
              </span>
              {qty(stock(r))} {r.item.unit}
            </button>
          ))}
    </div>
  );
}
export function Zones({
  rows,
  zone,
  open,
  zones,
  choose,
  selected,
}: View & {
  zones: { id: string; name: string; district: string }[];
  choose: (id: string) => void;
  selected: string;
}) {
  return (
    <div className="dm-grid">
      {zones
        .filter((z) => !selected || z.id === selected)
        .map((z) => {
          const g = rows.filter((r) => r.item.zone === z.id);
          const field = rows.filter((r) => terrain(r, z.id) > 0);
          const sent = g.filter((r) => r.field > terrain(r, z.id));
          return (
            <section key={z.id} className="dm-panel">
              <div className="lg-head">
                <h2>
                  <MapPin size={20} />
                  {z.district} · {z.name}
                </h2>
                <button onClick={() => choose(selected ? "" : z.id)}>
                  {selected ? "Toutes les zones" : "Isoler"}
                </button>
              </div>
              <small>
                {new Set(g.map((r) => r.dm.id)).size} demande(s) · {g.length}{" "}
                ligne(s) prévues
              </small>
              <Distribution rows={g} zone={zone} open={open} />
              <Reservations rows={g} zone={zone} open={open} />
              <h3>Livré sur cette zone</h3>
              {!field.length && <small>Aucune sortie vers cette zone.</small>}
              {field.map((r) => (
                <button
                  className="dm-row"
                  key={r.idx + r.dm.id}
                  onClick={() => open(r.dm.id)}
                >
                  <span>
                    {r.item.code} · {r.item.name}
                    <small>
                      {code(r.dm.number)}
                      {r.item.zone !== z.id
                        ? " · Réaffecté depuis " + zone(r.item.zone)
                        : ""}
                    </small>
                  </span>
                  <b>
                    {qty(terrain(r, z.id))} {r.item.unit}
                  </b>
                </button>
              ))}
              {!!sent.length && (
                <details>
                  <summary>Sorties vers d’autres zones ({sent.length})</summary>
                  {sent.map((r) => (
                    <button
                      className="dm-row"
                      key={r.idx + r.dm.id}
                      onClick={() => open(r.dm.id)}
                    >
                      {code(r.dm.number)} · {r.item.code} ·{" "}
                      {qty(round(r.field - terrain(r, z.id)))} {r.item.unit}
                    </button>
                  ))}
                </details>
              )}
            </section>
          );
        })}
    </div>
  );
}
export function Alerts({
  rows,
  needs,
  zone,
  filter,
  failed,
}: {
  rows: Row[];
  needs: Need[];
  zone: View["zone"];
  filter: string;
  failed: boolean;
}) {
  const [show, set] = useState(false);
  const all = planning(rows, needs).filter(
    (n) => !filter || n.tasks.zone_id === filter,
  );
  const missing = all.filter((n) => n.missing !== null && n.missing > 0),
    unknown = all.filter((n) => n.missing === null);
  return (
    <section className="dm-panel lg-alert">
      <div className="lg-head">
        <h2>
          <CalendarDays size={20} />
          Besoins du planning
        </h2>
        <a href="/tasks">Voir les tâches ↗</a>
      </div>
      {failed ? (
        <p role="alert">Besoins indisponibles. Actualisez la page.</p>
      ) : !all.length ? (
        <p>
          Aucun besoin planifié pour cette sélection. Associez un équipement à
          une tâche dans ses prérequis.
        </p>
      ) : (
        <>
          <p>
            {missing.length} manque(s) · {unknown.length} à vérifier ·{" "}
            {all.length - missing.length - unknown.length} couvert(s)
          </p>
          <small>
            Estimation par date de début, hors recherche texte. Réserves de la
            zone et sorties réelles, sans déduction des consommations non
            saisies.
          </small>
          <button className="dm-tag" onClick={() => set(!show)}>
            {show ? "Voir uniquement les écarts" : "Tous les besoins"}
          </button>
          <div className="lg-scroll">
            {all
              .filter((n) => show || n.missing !== 0)
              .map((n, i) => (
                <div className="lg-need" key={i}>
                  {n.missing === 0 ? (
                    <Check color="#00836a" />
                  ) : (
                    <TriangleAlert color={n.missing ? "#d95030" : "#bb7500"} />
                  )}
                  <div>
                    <b>{n.tasks.title}</b>
                    <small>
                      {n.tasks.start_date || "Sans date"} ·{" "}
                      {n.tasks.zone_id ? zone(n.tasks.zone_id) : "Sans zone"} ·{" "}
                      {n.project_equipment.code} · {n.project_equipment.name}
                    </small>
                    <span>
                      {n.quantity} {n.project_equipment.unit} requis ·{" "}
                      {n.missing === null
                        ? "À vérifier (zone, code ou unité sans correspondance)"
                        : qty(n.available!) +
                          " disponibles · " +
                          qty(n.missing) +
                          " manquants"}
                    </span>
                  </div>
                </div>
              ))}
          </div>
        </>
      )}
    </section>
  );
}
export function Article({
  rows,
  zone,
  open,
  close,
  image,
}: View & { close: () => void; image?: string }) {
  const [r] = rows;
  const events = rows
    .flatMap((v) =>
      v.moves
        .filter((e) => e.kind === "receive" || e.kind === "field")
        .map((e) => ({ e, v })),
    )
    .sort((a, b) => String(b.e.at).localeCompare(String(a.e.at)));
  return (
    <div className="dm-overlay">
      <section
        className="dm-dialog"
        role="dialog"
        aria-label="Fiche matériel"
        aria-modal="true"
      >
        <header>
          <h2>
            {r.item.code} · {r.item.name}
          </h2>
          <button aria-label="Fermer la fiche" onClick={close}>
            <X />
          </button>
        </header>
        <div className="lg-feature">
          <div className="dm-photo">
            {image ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={image} alt={r.item.name} />
            ) : (
              <Scene type="box" />
            )}
          </div>
          <Distribution rows={rows} zone={zone} open={open} />
        </div>
        <Reservations rows={rows} zone={zone} open={open} />
        <h3>Demandes associées</h3>
        {rows.map((v) => (
          <button
            className="dm-tag"
            key={v.dm.id + v.idx}
            onClick={() => open(v.dm.id)}
          >
            {code(v.dm.number)} · {zone(v.item.zone)} · {v.item.qty}{" "}
            {v.item.unit}
            {v.item.palette ? " · " + v.item.palette : ""}
          </button>
        ))}
        <h3>Mouvements</h3>
        {!events.length && <p>Aucun mouvement enregistré.</p>}
        {events.map(({ e, v }, i) => (
          <button key={i} className="dm-row" onClick={() => open(v.dm.id)}>
            <span>
              {code(v.dm.number)} · {e.depot}
              {e.zone ? " → " + zone(e.zone) : " · Réception"}
              <small>
                {new Date(e.at!).toLocaleString("fr-FR")} {e.reason}
              </small>
            </span>
            <b>
              {e.qty} {v.item.unit}
            </b>
          </button>
        ))}
      </section>
    </div>
  );
}
export function Milestones({ dm }: { dm: DM }) {
  const g = lines(dm);
  return (
    <div className="lg-steps">
      {[ClipboardList, Truck, PackageCheck, Warehouse, MapPin].map(
        (Icon, i) => {
          const reached = [
            true,
            dm.events.some((e) => e.kind === "sent"),
            !!dm.items[0]?.source || dm.events.some((e) => e.kind === "link"),
            g.some((r) => r.received),
            g.some((r) => r.field),
          ][i];
          const partial =
            i === 3
              ? g.some((r) => r.waiting)
              : i === 4 && g.some((r) => r.field < r.item.qty);
          return (
            <div
              key={i}
              data-state={reached ? (partial ? "partial" : "done") : "pending"}
            >
              <Icon size={18} />
              {["Créée", "Aziz", "DACHSER", "Réception", "Terrain"][i]}
              <small>
                {reached ? (partial ? "Partiel" : "Confirmé") : "Non saisi"}
              </small>
            </div>
          );
        },
      )}
    </div>
  );
}
export function DepotArt({ i, rows }: { i: number; rows: Row[] }) {
  return (
    <div className="lg-depot">
      <Scene type={i ? "mansouriah" : "mita"} />
      <div>
        <small>BASE DE STOCKAGE</small>
        <h2>{depots[i]}</h2>
        <b>{rows.filter((r) => r.stock[i] > 0).length} ligne(s) en stock</b>
      </div>
    </div>
  );
}
