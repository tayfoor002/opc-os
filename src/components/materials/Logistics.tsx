"use client";
import { useState, useEffect, useMemo } from "react";
import {
  ArrowRight,
  Boxes,
  Warehouse,
  Truck,
  MapPin,
  FileSpreadsheet,
  Plus,
  Camera,
  ChevronRight,
  X,
} from "lucide-react";
import { Codes, Report, Targets } from "./Operations";
import { MaterialBalance } from "./MaterialBalance";
import { Plans } from "./Plans";
import "./operations.css";
import { createClient } from "@/lib/supabase/client";
import { FollowUp, Qualify, openIssues, Badge } from "./FollowUp";
import { readRequest } from "./readRequest";
import { ExcelInput } from "./ExcelInput";
import { payload, type Draft } from "./import";
import { links } from "./dm";
import { MaterialsWorkspace } from "./MaterialsWorkspace";
import {
  code,
  lines,
  depots,
  emptyItem,
  exportDM,
  status,
  key,
  round,
  photo,
  type DM,
  type Item,
  type EventDM,
  type Sheet,
} from "./dm";
import {
  Distribution,
  Flow,
  Zones,
  Reservations,
  DepotArt,
  Article,
  Alerts,
  Milestones,
} from "./Visuals";
import { Scene } from "./Scenes";
import { type Need, byReference, byUnit } from "./stock";
import "./logistics.css";
import "./visuals.css";

type Zone = {
  id: string;
  name: string;
  district: string;
  planning_site: string | null;
};
const hydrate = (d: DM): DM =>
  d.archive_ref ? { ...d, number: -Number(d.archive_ref) } : d;
const orderDM = (a: DM, b: DM) =>
  b.requested.localeCompare(a.requested) ||
  Math.abs(b.number) - Math.abs(a.number);
const tabs = [
  "Demandes",
  "Catalogue",
  "Dépôts",
  "Terrain",
  "Zones",
  "Synthèse",
  "Inventaire existant",
];
import { Reels } from "./ReelPark";
import { cableFamily } from "./reels";
const labels = {
  reel_test: "Contrôle touret",
  ship: "Expédition",
  surplus: "Surplus isolé",
  vt: "Vérification technique",
  plan: "Plan PDF",
  pin: "Position sur plan",
  reserve: "Réservation",
  need: "Besoin",
  identify: "Repères du plan",
  assign: "Repère affecté",
  install: "Pose confirmée",
  attachment: "Pièce jointe",
  issue: "Problème signalé",
  resolved: "Problème résolu",
  qualify: "Ligne confirmée",
  split: "Répartition",
  link: "Liaison DACHSER",
  receive: "Réception",
  field: "Sortie terrain",
  sent: "Transmise à Aziz",
  photo: "Photo ajoutée",
};
const blank = () => ({
  requester: "",
  requested: new Date().toLocaleDateString("sv-SE"),
  zone: "",
  depot: depots[0],
  origin: "DACHSER Mohammedia",
});
export function Logistics() {
  const db = useMemo(() => createClient(), []);
  const [project, setProject] = useState("");
  const [family, setFamily] = useState("");
  const familyOf = (d: DM) => d.items[0].source?.family || "Équipements";
  const [zones, setZones] = useState<Zone[]>([]);
  const [list, setList] = useState<DM[]>([]);
  const [needs, setNeeds] = useState<Need[]>([]);
  const [failed, setFailed] = useState(false);
  const [panel, panelSet] = useState(""),
    [reservation, reserveCode] = useState("");
  const [article, setArticle] = useState("");
  const [focus, setFocus] = useState("");
  function trace(r: (typeof rows)[number]) {
    setFocus(r.dm.id + ":" + r.idx);
    setArticle(key(r.item.code));
  }
  const [table, setTable] = useState(false);
  const [pending, setPending] = useState(false);
  const [tab, T] = useState(5),
    [query, Q] = useState(""),
    [filter, F] = useState("");
  const [active, A] = useState(""),
    [busy, B] = useState(false),
    [error, E] = useState(""),
    [loading, L] = useState(true);
  const [form, S] = useState(blank),
    [history, H] = useState(""),
    [items, I] = useState([emptyItem()]);
  const [sheets, W] = useState<Sheet[]>([]),
    [sheet, P] = useState(""),
    [ref, R] = useState(""),
    [verified, V] = useState(false);
  const [move, M] = useState({
    idx: 0,
    kind: "receive" as "receive" | "field" | "split" | "ship" | "surplus",
    depot: depots[0],
    zone: "",
    qty: "",
    reason: "",
  });
  const zone = (id: string) =>
    zones.find((z) => z.id === id)?.name || "Zone inconnue";
  const grouped = (all: boolean) =>
    [...new Set(zones.map((z) => z.district))]
      .filter((g) => all || g !== "À préciser")
      .map((g) => (
        <optgroup label={g === "À préciser" ? g : "Zone " + g} key={g}>
          {zones
            .filter((z) => z.district === g)
            .map((z) => (
              <option key={z.id} value={z.id}>
                {z.name}
              </option>
            ))}
        </optgroup>
      ));
  const options = grouped(false);
  async function load() {
    const p = await db.from("projects").select("id").eq("code", "PDD").single();
    if (p.error) throw p.error;
    const [z, d, n] = await Promise.all([
      db
        .from("material_locations")
        .select("id,name,district,planning_site")
        .eq("project_id", p.data.id)
        .order("position"),
      db
        .from("material_requests")
        .select("*")
        .eq("project_id", p.data.id)
        .order("number", { ascending: false }),
      db
        .from("task_equipment")
        .select(
          "quantity,tasks!inner(title,start_date,zone_id,zone_element_id),project_equipment!inner(code,unit,name)",
        )
        .eq("tasks.project_id", p.data.id)
        .eq("project_equipment.project_id", p.data.id)
        .neq("tasks.status", "done")
        .eq("usage_status", "planned")
        .limit(1000),
    ]);
    setFailed(!!n.error || n.data?.length === 1000);

    if (z.error || d.error) throw z.error || d.error;
    setProject(p.data.id);
    setZones(z.data);
    setNeeds(
      (
        (n.data || []) as unknown as (Need & {
          tasks: { zone_element_id: string | null };
        })[]
      ).map((v) => ({
        ...v,
        tasks: {
          ...v.tasks,
          zone_id:
            z.data.find(
              (site) =>
                site.planning_site &&
                site.planning_site === v.tasks.zone_element_id,
            )?.id || null,
        },
      })),
    );
    setList((d.data as DM[]).map(hydrate).sort(orderDM));
  }
  async function run(fn: () => Promise<void>) {
    if (busy) return;
    B(true);
    E("");
    try {
      await fn();
    } catch (e) {
      E((e as Error).message || "Opération impossible");
    } finally {
      B(false);
      L(false);
    }
  }
  // Load PDD once on mount. User actions explicitly refresh stale records.
  useEffect(() => {
    const timer = window.setTimeout(() => void run(load), 0);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const dm = list.find((d) => d.id === active);
  function open(id: string, idx = 0) {
    reserveCode("");
    setArticle("");
    A(id);
    E("");
    P("");
    R("");
    V(false);
    W([]);
    const d = list.find((v) => v.id === id);
    M({
      idx,
      kind: d && lines(d)[idx].unassigned > 0 ? "split" : "receive",
      depot: d && depots.includes(d.depot) ? d.depot : depots[0],
      zone: "",
      qty: "",
      reason: "",
    });
    if (id === "new") {
      S(blank());
      H("");
      I([emptyItem()]);
    }
  }
  function change(idx: number, patch: Partial<Item>) {
    I(items.map((v, i) => (idx === i ? { ...v, ...patch } : v)));
  }
  async function integrate(chosen: Draft[]) {
    await run(async () => {
      const batch = await Promise.all(chosen.map((d) => payload(d, project)));
      const res = await db.from("material_requests").insert(batch).select();
      if (res.error)
        throw Error(
          res.error.code === "23505"
            ? "Une référence ou un numéro existe déjà. Actualisez le registre."
            : res.error.message,
        );
      setList((prev) => [...res.data, ...prev].sort(orderDM));
      Q("");
      F("");
      go(0);
      open("");
    });
  }
  async function save() {
    const data = {
      ...form,
      id: reservation || crypto.randomUUID(),
      project_id: project,
      number: history ? Number(history) : null,
      items: items.map((i) => ({
        ...i,
        code: key(i.code),
        name: i.name.trim(),
        unit: i.unit.trim(),
        zone: i.zone || form.zone,
      })),
    };
    const res = await db
      .from("material_requests")
      .insert(data)
      .select()
      .single();
    if (res.error) throw res.error;
    setList((prev) => [res.data, ...prev].sort(orderDM));
    reserveCode("");
    A(data.id);
    M({ ...move, depot: data.depot });
  }
  async function append(d: DM, event: EventDM) {
    const res = await db
      .from("material_requests")
      .update({ events: [...d.events, event] })
      .eq("id", d.id)
      .eq("revision", d.revision)
      .select()
      .maybeSingle();
    if (res.error) throw res.error;
    if (!res.data) {
      await load();
      throw Error(
        "Cette demande a changé. Vérifiez les données avant de recommencer.",
      );
    }
    setList((prev) => prev.map((v) => (v.id === d.id ? hydrate(res.data) : v)));
    P("");
    R("");
    V(false);
    M({
      ...move,
      kind:
        move.kind === "split" && !lines(res.data)[move.idx]?.unassigned
          ? "field"
          : move.kind,
      qty: "",
      reason: "",
    });
  }
  const allRows = list.flatMap(lines);
  const rows = allRows.filter((r) => !family || familyOf(r.dm) === family);
  const images = new Map<string, string>();
  for (const d of [...list].reverse())
    for (const e of d.events)
      if (e.url && e.idx !== undefined)
        images.set(key(d.items[e.idx].code), e.url);
  const searched = rows.filter((r) =>
    key(
      [
        code(r.dm.number),
        zone(r.item.zone),
        r.item.name,
        r.item.code,
        r.dm.origin,
        r.dm.requester,
        ...r.moves
          .filter((e) => e.kind === "identify")
          .flatMap((e) => [
            e.qr,
            e.plan,
            e.reference,
            e.version,
            zone(e.zone!),
            ...e.names!,
          ]),
        r.item.originalCode,
        r.item.palette,
        r.dm.items[0].source?.recipient,
        ...links(r.dm).map((e) => e.ref),
      ].join(" "),
    ).includes(key(query)),
  );
  const shown = searched.filter(
    (r) =>
      (!filter || r.item.zone === filter) &&
      (!(tab === 1 && pending) || r.waiting > 0),
  );
  const requests = [...new Set(shown.map((r) => r.dm))];
  const groups = byReference(shown);
  const tracked = article ? byReference(rows).get(article) : undefined;
  const metrics = [
    { name: "Demandes", n: requests.length, icon: FileSpreadsheet, t: 0 },
    {
      name: "Lignes à recevoir",
      n: shown.filter((r) => r.waiting > 0).length,
      icon: Truck,
      t: 1,
    },
    {
      name: "Lignes en dépôt",
      n: shown.filter((r) => r.stock.some(Boolean) || r.unassigned > 0).length,
      icon: Warehouse,
      t: 2,
    },
    {
      name: "Lignes sur terrain",
      n: shown.filter((r) => r.field > 0).length,
      icon: MapPin,
      t: 3,
    },
  ];
  function go(i: number) {
    T(i);
    setPending(false);
  }
  const view = { rows: shown, zone, open };
  const selected = sheets.find((s) => s.sheet === sheet);
  const dmRows = dm ? lines(dm) : [];
  const cur = dmRows[move.idx];
  const max = cur
    ? move.kind === "receive"
      ? cur.waiting
      : move.kind === "ship"
        ? round(cur.waiting - cur.transit)
        : move.kind === "surplus"
          ? Number.MAX_SAFE_INTEGER
          : move.kind === "split"
            ? cur.unassigned
            : cur.free[depots.indexOf(move.depot)]
    : 0;
  const actual =
    move.zone ||
    (zones.find((z) => z.id === cur?.item.zone)?.district === "À préciser"
      ? ""
      : cur?.item.zone);
  const mismatch =
    selected && dm
      ? [
          ...new Set([
            ...selected.items.map((i) => key(i.code)),
            ...dm.items.map((i) => key(i.code)),
          ]),
        ].flatMap((k) => {
          const total = (a: { code: string; qty: number }[]) =>
            round(
              a.filter((i) => key(i.code) === k).reduce((s, i) => s + i.qty, 0),
            );
          const a = total(dm.items),
            b = total(selected.items);
          return !k || a !== b || !Number.isFinite(b)
            ? [
                (k || "Sans code") +
                  " · OPC " +
                  a +
                  " / Excel " +
                  (Number.isFinite(b) ? b : "?"),
              ]
            : [];
        })
      : [];
  const duplicate = list.filter((d) =>
    links(d).some((e) => key(e.ref || "") === key(ref)),
  );
  const alert = error && (
    <p role="alert" className="dm-warning">
      {error}{" "}
      <button onClick={() => run(load)} type="button">
        Actualiser
      </button>
    </p>
  );
  const empty = <p className="dm-empty">Aucune ligne pour cette sélection.</p>;
  function rowButton(r: (typeof rows)[number], detail: string) {
    return (
      <button
        className="dm-row"
        key={r.dm.id + r.idx + detail}
        onClick={() => trace(r)}
      >
        <span>
          <b>{r.item.code}</b> · {r.item.name}
          <small>
            {code(r.dm.number)} · Prévu pour {zone(r.item.zone)}
          </small>
        </span>
        <strong>{detail}</strong>
        <ChevronRight size={16} />
      </button>
    );
  }
  return (
    <div className="dm-wrap">
      <div className="op-tools" aria-label="Familles de matériel">
        {["", "Équipements", "Câbles et parois / PEHD", "Échantillons"].map(
          (f) => (
            <button
              key={f}
              aria-pressed={family === f}
              onClick={() => {
                setFamily(f);
                Q("");
                F("");
                go(0);
                panelSet("");
              }}
            >
              {f === cableFamily
                ? "Câbles, double parois et PEHD"
                : f || "Tout le matériel"}{" "}
              · {list.filter((d) => !f || familyOf(d) === f).length}
            </button>
          ),
        )}
      </div>
      <div className="op-tools">
        <button
          disabled={!project}
          onClick={() => panelSet(panel === "codes" ? "" : "codes")}
        >
          № Générateur de codes · DM / PV / Documents
        </button>
        <button disabled={!project} onClick={() => panelSet("plans")}>
          ⌖ Plans interactifs · PDF
        </button>
        <button
          disabled={!rows.length}
          onClick={() => panelSet(panel === "report" ? "" : "report")}
        >
          Rapport matériel
        </button>
        <button
          disabled={!project}
          aria-expanded={panel === "balance"}
          aria-pressed={panel === "balance"}
          onClick={() => panelSet(panel === "balance" ? "" : "balance")}
        >
          Σ Bilan global du matériel
        </button>
      </div>
      {panel === "balance" && (
        <MaterialBalance {...{ rows: allRows, zone, trace, open, run, busy }} />
      )}
      {family === cableFamily && !panel && (
        <Reels {...{ rows, zones, busy, run, append }} />
      )}
      {panel === "codes" && (
        <Codes
          {...{ list, project, zones, zone, busy, run }}
          onUseCode={(id, z) => {
            open("new");
            reserveCode(id);
            S({ ...blank(), zone: z });
            panelSet("");
          }}
        />
      )}
      {panel === "report" && (
        <div className="dm-panel">
          <Report
            rows={shown}
            zone={zone}
            trace={trace}
            title="Rapport de la sélection"
          />
        </div>
      )}
      {panel === "plans" && (
        <Plans
          {...{
            list,
            rows: allRows.filter((r) => familyOf(r.dm) !== cableFamily),
            project,
            zones,
            zone,
            append,
            run,
            busy,
            trace,
            alert,
          }}
          close={() => panelSet("")}
        />
      )}

      <header className="dm-hero">
        <div>
          <small>PDD　 /　 LOGISTIQUE CHANTIER</small>
          <h1>Matériel</h1>
          <div className="dm-flow">
            <Truck /> Enlèvement <ArrowRight />
            <Warehouse /> Stockage <ArrowRight />
            <MapPin /> Terrain
          </div>
        </div>
        <div className="dm-entry">
          <button disabled={!project || busy} onClick={() => open("excel")}>
            <FileSpreadsheet />
            Importer Excel / PDF
          </button>
          <button
            className="dm-primary"
            disabled={!project || busy}
            onClick={() => open("new")}
          >
            <Plus /> Saisie manuelle
          </button>
        </div>
      </header>
      <nav>
        {[5, 0, 1, 2, 3, 4, 6].map((i) => (
          <button key={tabs[i]} aria-pressed={tab === i} onClick={() => go(i)}>
            {tabs[i]}
          </button>
        ))}
      </nav>
      {tab === 6 ? (
        <MaterialsWorkspace />
      ) : (
        <>
          {!active && alert}
          <div className="dm-filters">
            <input
              placeholder="DM, DTR, QR, repère, plan…"
              aria-label="Recherche"
              value={query}
              onChange={(e) => Q(e.target.value)}
            />
            <select
              aria-label="Zone prévue"
              value={filter}
              onChange={(e) => F(e.target.value)}
            >
              <option value="">Toutes les zones prévues</option>
              {grouped(true)}
            </select>
            <button disabled={busy} onClick={() => run(load)}>
              Actualiser
            </button>
          </div>
          {query.trim() && searched.length > 0 && (
            <div className="dm-panel">
              <Report
                rows={searched}
                zone={zone}
                trace={trace}
                title="Résultats · tous les sites"
              />
            </div>
          )}
          <div className="dm-metrics">
            {metrics.map(({ name, n, icon: Icon, t }) => (
              <button
                key={name}
                onClick={() => {
                  go(t);
                  setPending(t === 1);
                }}
              >
                <Icon />
                <strong key={n}>{loading ? "…" : n}</strong>
                {name}
              </button>
            ))}
          </div>
          {!loading && !error && tab === 5 && (
            <>
              <Flow rows={shown} go={go} />
              <div className="dm-grid">
                <section className="dm-panel">
                  <Distribution {...view} />
                  <Reservations {...view} />
                </section>
                <Alerts
                  rows={allRows}
                  needs={needs}
                  failed={failed}
                  filter={filter}
                  zone={zone}
                />
              </div>
            </>
          )}
          {!loading && tab === 4 && (
            <Zones
              {...view}
              rows={searched}
              zones={zones}
              selected={filter}
              choose={F}
            />
          )}
          {tab === 1 && (
            <div className="lg-head">
              <b>
                {groups.size} références · {shown.length} lignes ·{" "}
                {requests.length} demandes
              </b>
              <div>
                <button
                  className="dm-tag"
                  aria-pressed={pending}
                  onClick={() => setPending(!pending)}
                >
                  {pending ? "À recevoir ×" : "À recevoir"}
                </button>
              </div>
              <button onClick={() => setTable(!table)}>
                {table ? "Vue cartes" : "Vue tableau"}
              </button>
            </div>
          )}
          {tab === 1 && table && (
            <section className="dm-panel dm-table">
              <table>
                <thead>
                  <tr>
                    {[
                      "Référence",
                      "Désignation",
                      "Unité",
                      "Demandé",
                      "À recevoir",
                      "Reçu à répartir",
                      "MITA",
                      "Mansouriah",
                      "Terrain",
                    ].map((h) => (
                      <th key={h}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {[...groups].flatMap(([k, group]) =>
                    byUnit(group).map((g) => (
                      <tr key={JSON.stringify([k, g[0].item.unit])}>
                        <td>
                          <button
                            className="dm-tag"
                            onClick={() => trace(g[0])}
                          >
                            {g[0].item.code} ↗
                          </button>
                        </td>
                        <td>
                          {[...new Set(g.map((v) => v.item.name))].join(" · ")}
                        </td>
                        <td>{g[0].item.unit}</td>
                        {[
                          g.map((r) => r.item.qty),
                          g.map((r) => r.waiting),
                          g.map((r) => r.unassigned),
                          g.map((r) => r.stock[0]),
                          g.map((r) => r.stock[1]),
                          g.map((r) => r.field),
                        ].map((ns, i) => (
                          <td key={i}>
                            {round(ns.reduce((s, n) => s + n, 0))}
                          </td>
                        ))}
                      </tr>
                    )),
                  )}
                </tbody>
              </table>
              {!groups.size && empty}
            </section>
          )}
          {!loading && tab === 0 && (
            <section className="dm-panel">
              <h2>
                Registre OPC <small>Dernières demandes en premier</small>
              </h2>
              {!requests.length && !error && (
                <div className="dm-empty">
                  <Boxes size={42} />
                  <b>
                    {list.length
                      ? "Aucune demande trouvée"
                      : "Votre registre est prêt"}
                  </b>
                  {!list.length && (
                    <p>
                      La première nouvelle demande sera DM-0009. Les huit
                      numéros antérieurs restent réservés.
                    </p>
                  )}
                </div>
              )}
              {requests.map((d) => (
                <button
                  className="dm-row"
                  key={d.id}
                  onClick={() =>
                    query.trim() &&
                    searched.some(
                      (r) =>
                        r.dm === d && key(r.item.code).includes(key(query)),
                    )
                      ? trace(
                          searched.find(
                            (r) =>
                              r.dm === d &&
                              key(r.item.code).includes(key(query)),
                          )!,
                        )
                      : open(d.id)
                  }
                >
                  <span>
                    <b>{code(d.number)}</b> · {familyOf(d)}
                    {openIssues(d).length > 0 && (
                      <span className="mat-issue">
                        {openIssues(d).length} problème(s) ouvert(s)
                      </span>
                    )}
                    <small>
                      {d.requested} · {d.requester}
                    </small>
                  </span>
                  <span>
                    {zone(d.zone)}
                    <small>
                      {d.origin} → {d.depot}
                    </small>
                  </span>
                  <span>
                    {d.items.length} ligne(s)
                    <small>
                      {d.archive_ref
                        ? d.items[0]?.source?.recipient
                        : links(d)
                            .map((e) => "DACHSER " + e.ref)
                            .join(", ") || "Sans référence DACHSER"}
                    </small>
                  </span>
                  <em>{status(d)}</em>
                  <ChevronRight />
                </button>
              ))}
            </section>
          )}
          {tab === 1 && !table && (
            <div className="dm-grid">
              {!groups.size && empty}
              {[...groups].map(([k, g]) => {
                const r = g[0],
                  img = images.get(k);
                return (
                  <section className="dm-panel" key={k}>
                    <div className="dm-photo">
                      {img ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={img} alt={r.item.name} />
                      ) : (
                        <Scene type="box" />
                      )}
                      <label>
                        <Camera size={17} /> Photo
                        <input
                          type="file"
                          accept="image/*"
                          hidden
                          disabled={busy}
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f)
                              void run(async () =>
                                append(r.dm, {
                                  kind: "photo",
                                  idx: r.idx,
                                  url: await photo(f),
                                }),
                              );
                          }}
                        />
                      </label>
                    </div>
                    <div className="lg-head">
                      <small>{r.item.code}</small>
                      <button onClick={() => trace(g[0])}>Flux & pose ↗</button>
                    </div>
                    <h2>
                      {[...new Set(g.map((v) => v.item.name))].join(" · ")}
                    </h2>
                    <small>
                      {new Set(g.map((v) => v.dm.id)).size} demande(s) ·{" "}
                      {g.length} ligne(s) ·{" "}
                      {new Set(g.map((v) => v.item.zone)).size} destination(s)
                    </small>
                    {byUnit(g).map((part) => {
                      const sum = (fn: (v: typeof r) => number) =>
                        round(part.reduce((s, v) => s + fn(v), 0));
                      const unit = part[0].item.unit;
                      return (
                        <div key={unit}>
                          <p>
                            {sum((v) => v.item.qty)} {unit} demandés ·{" "}
                            {sum((v) => v.waiting)} à recevoir
                          </p>
                          <progress
                            value={sum((v) => v.received)}
                            max={sum((v) => v.item.qty)}
                          />
                          <p>
                            MITA <b>{sum((v) => v.stock[0])}</b> · Mansouriah{" "}
                            <b>{sum((v) => v.stock[1])}</b> · Terrain{" "}
                            <b>{sum((v) => v.field)}</b>
                          </p>
                          {part.some((v) => v.unassigned > 0) && (
                            <p className="mat-issue">
                              {sum((v) => v.unassigned)} {unit} reçus ·
                              répartition à préciser
                            </p>
                          )}
                        </div>
                      );
                    })}
                    {[...new Set(g.map((v) => v.dm))].map((d) => (
                      <button
                        key={d.id}
                        className="dm-tag"
                        onClick={() => trace(g.find((v) => v.dm.id === d.id)!)}
                      >
                        {code(d.number)} ·{" "}
                        {byUnit(g.filter((v) => v.dm === d))
                          .map(
                            (part) =>
                              round(part.reduce((s, v) => s + v.item.qty, 0)) +
                              " " +
                              part[0].item.unit,
                          )
                          .join(" / ")}
                      </button>
                    ))}
                  </section>
                );
              })}
            </div>
          )}
          {tab === 2 && (
            <div className="dm-grid">
              {shown.some((r) => r.unassigned > 0) && (
                <section className="dm-panel">
                  <h2>Reçu · MITA et Mansouriah</h2>
                  <p>Répartition à confirmer avant sortie terrain.</p>
                  <div className="lg-scroll">
                    {shown
                      .filter((r) => r.unassigned > 0)
                      .map((r) =>
                        rowButton(r, r.unassigned + " " + r.item.unit),
                      )}
                  </div>
                </section>
              )}
              {depots.map((d, i) => (
                <section key={d} className="dm-panel">
                  <DepotArt i={i} rows={shown} />
                  <Reservations {...view} depot={i} />
                  <h3>Articles disponibles</h3>
                  {shown.some((r) => r.stock[i])
                    ? shown
                        .filter((r) => r.stock[i])
                        .map((r) =>
                          rowButton(r, r.stock[i] + " " + r.item.unit),
                        )
                    : empty}
                </section>
              ))}
            </div>
          )}
          {tab === 3 && (
            <section className="dm-panel">
              <h2>Affectations réelles par zone</h2>
              {!shown.some((r) => r.field) && empty}
              {zones.map((z) => {
                const out = shown.flatMap((r) => {
                  const n = round(
                    r.moves.reduce(
                      (s, e) =>
                        s +
                        (e.kind === "field" && e.zone === z.id
                          ? Number(e.qty)
                          : 0),
                      0,
                    ),
                  );
                  return n ? [rowButton(r, n + " " + r.item.unit)] : [];
                });
                return out.length ? (
                  <div key={z.id}>
                    <h3>{z.name}</h3>
                    {out}
                  </div>
                ) : null;
              })}
            </section>
          )}
        </>
      )}
      {tracked && (
        <Article
          {...view}
          rows={tracked}
          {...{ focus, append, busy, run, zones, alert, query }}
          image={images.get(article)}
          close={() => setArticle("")}
        />
      )}
      {active && !tracked && (
        <div className="dm-overlay">
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Demande matériel"
            className="dm-dialog"
          >
            <header>
              <h2>
                {dm
                  ? code(dm.number)
                  : active === "excel"
                    ? "Importer les demandes Excel / PDF"
                    : "Nouvelle demande OPC"}
              </h2>
              <button
                aria-label="Fermer"
                disabled={busy}
                onClick={() => open("")}
              >
                <X />
              </button>
            </header>
            {alert}
            {active === "excel" && (
              <ExcelInput
                zones={zones}
                list={list}
                busy={busy}
                save={integrate}
              />
            )}
            {active === "new" && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void run(save);
                }}
              >
                <div className="dm-fields">
                  <label>
                    Numérotation
                    <select
                      disabled={!!reservation}
                      value={history}
                      onChange={(e) => H(e.target.value)}
                    >
                      <option value="">
                        {reservation
                          ? "Code DM réservé"
                          : "Automatique à la création"}
                      </option>
                      {Array.from({ length: 8 }, (_, i) => i + 1)
                        .filter((n) => !list.some((d) => d.number === n))
                        .map((n) => (
                          <option value={n} key={n}>
                            Historique · {code(n)}
                          </option>
                        ))}
                    </select>
                  </label>
                  <label>
                    Demandeur
                    <input
                      required
                      value={form.requester}
                      onChange={(e) =>
                        S({ ...form, requester: e.target.value })
                      }
                    />
                  </label>
                  <label>
                    Date
                    <input
                      type="date"
                      required
                      value={form.requested}
                      onChange={(e) =>
                        S({ ...form, requested: e.target.value })
                      }
                    />
                  </label>
                  <label>
                    Zone principale
                    <select
                      required
                      value={form.zone}
                      onChange={(e) => S({ ...form, zone: e.target.value })}
                    >
                      <option value="">Choisir la zone</option>
                      {options}
                    </select>
                  </label>
                  <label>
                    Provenance · saisie libre
                    <input
                      list="dm-origins"
                      required
                      value={form.origin}
                      onChange={(e) => S({ ...form, origin: e.target.value })}
                    />
                    <datalist id="dm-origins">
                      {[
                        "DACHSER Mohammedia",
                        "DACHSER Mansouriah",
                        "DACHSER Sidi Hajjaj",
                        "Equans FR",
                      ].map((v) => (
                        <option key={v}>{v}</option>
                      ))}
                    </datalist>
                  </label>
                  <label>
                    Dépôt prévu
                    <select
                      value={form.depot}
                      onChange={(e) => S({ ...form, depot: e.target.value })}
                    >
                      {depots.map((v) => (
                        <option key={v}>{v}</option>
                      ))}
                    </select>
                  </label>
                </div>
                <h3>Articles · {items.length}</h3>
                <p>
                  Pour répartir une quantité entre deux zones, créez deux lignes
                  du même article.
                </p>
                {items.map((v, i) => (
                  <div className="dm-item" key={i}>
                    <label>
                      Code DTR ou référence
                      <Badge
                        value={v.code}
                        list={list}
                        repeat={items
                          .slice(0, i)
                          .some((a) => key(a.code) === key(v.code))}
                      />
                      <input
                        required
                        list="dm-codes"
                        value={v.code}
                        onChange={(e) => {
                          const c = e.target.value;
                          const known = allRows.find(
                            (r) => key(r.item.code) === key(c),
                          )?.item;
                          change(
                            i,
                            known ? { code: c, unit: known.unit } : { code: c },
                          );
                        }}
                      />
                    </label>
                    <label>
                      Désignation
                      <input
                        required
                        value={v.name}
                        onChange={(e) => change(i, { name: e.target.value })}
                      />
                    </label>
                    <label>
                      Qté
                      <input
                        required
                        type="number"
                        min="0.000001"
                        step="0.000001"
                        value={v.qty || ""}
                        onChange={(e) => change(i, { qty: +e.target.value })}
                      />
                    </label>
                    <label>
                      Unité
                      <input
                        required
                        value={v.unit}
                        onChange={(e) => change(i, { unit: e.target.value })}
                      />
                    </label>
                    <label>
                      Palette
                      <input
                        value={v.palette}
                        onChange={(e) => change(i, { palette: e.target.value })}
                      />
                    </label>
                    <label>
                      Zone prévue
                      <select
                        value={v.zone}
                        onChange={(e) => change(i, { zone: e.target.value })}
                      >
                        <option value="">Zone principale</option>
                        {options}
                      </select>
                    </label>
                    <button
                      type="button"
                      aria-label="Retirer"
                      disabled={items.length === 1}
                      onClick={() => I(items.filter((_, j) => i !== j))}
                    >
                      <X size={16} />
                    </button>
                  </div>
                ))}
                <datalist id="dm-codes">
                  {[...groups].map(([k, g]) => (
                    <option key={k} value={g[0].item.code}>
                      {g[0].item.name}
                    </option>
                  ))}
                </datalist>
                <div className="dm-actions">
                  <button
                    type="button"
                    onClick={() => I([...items, emptyItem()])}
                  >
                    ＋ Ajouter une ligne
                  </button>
                  <button className="dm-primary" disabled={busy}>
                    {history
                      ? "Enregistrer " + code(+history)
                      : "Générer le code et enregistrer"}
                  </button>
                </div>
              </form>
            )}

            {dm && cur && (
              <>
                <div className="dm-actions">
                  <em>{status(dm)}</em>
                  <button
                    disabled={busy}
                    onClick={() => run(() => exportDM(dm, zone))}
                  >
                    <FileSpreadsheet size={17} /> Export Excel
                  </button>
                  {!dm.events.some((e) => e.kind === "sent") && (
                    <button
                      disabled={busy}
                      onClick={() => run(() => append(dm, { kind: "sent" }))}
                    >
                      Marquer transmise à Aziz
                    </button>
                  )}
                </div>
                <h3>
                  {zone(dm.zone)} · {dm.requested} · {dm.requester}
                </h3>
                <p>
                  {dm.origin} → Base prévue · {dm.depot}
                </p>
                {dm.items[0]?.source && (
                  <div className="xl-source">
                    <FileSpreadsheet />
                    <div>
                      <b>
                        DACHSER {dm.items[0].source.ref} ·{" "}
                        {dm.items[0].source.recipient}
                      </b>
                      <small>
                        {dm.items[0].source.file} · Feuille{" "}
                        {dm.items[0].source.sheet} · N° source{" "}
                        {dm.items[0].source.originalRef} · Gare{" "}
                        {dm.items[0].source.station || "—"} · Camion{" "}
                        {dm.items[0].source.truck || "—"}
                      </small>
                    </div>
                  </div>
                )}
                {dm.archive_ref && (
                  <p className="dm-warning">
                    Reprise DACHSER · unités déduites du libellé (m pour les
                    tourets et le cuivre, u pour les équipements). Vérifiez
                    avant sortie. Les dates de reprise ne sont pas les dates de
                    livraison.
                  </p>
                )}
                <Milestones dm={dm} />
                <details>
                  <summary>Rapport de la demande</summary>
                  <Report
                    rows={lines(dm)}
                    zone={zone}
                    trace={trace}
                    title={code(dm.number)}
                  />
                </details>
                <FollowUp key={dm.id} {...{ dm, project, busy, append, run }} />
                <div className="dm-table">
                  <table>
                    <thead>
                      <tr>
                        {[
                          "Article",
                          "Zone prévue",
                          "Demandé",
                          "À recevoir",
                          "Reçu à répartir",
                          "MITA",
                          "Mansouriah",
                          "Terrain",
                        ].map((t) => (
                          <th key={t}>{t}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {lines(dm).map((r) => (
                        <tr key={r.idx}>
                          <td>
                            <b>{r.item.code}</b>{" "}
                            <button type="button" onClick={() => trace(r)}>
                              Voir le flux ↗
                            </button>
                            <small>
                              {r.item.name} {r.item.palette}
                              {r.item.excelRow && (
                                <small>
                                  {r.item.page && "Page " + r.item.page + " · "}
                                  Ligne {r.item.excelRow} ·{" "}
                                  {r.item.originalCode} {r.item.hint}{" "}
                                  {r.item.stockExcel &&
                                    "· Stock Excel " + r.item.stockExcel}
                                </small>
                              )}
                            </small>
                          </td>
                          <td>{zone(r.item.zone)}</td>
                          <td>
                            {r.item.qty} {r.item.unit}
                          </td>
                          <td>{r.waiting}</td>
                          <td>{r.unassigned}</td>
                          <td>{r.stock[0]}</td>
                          <td>{r.stock[1]}</td>
                          <td>{r.field}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <details open={!links(dm).length}>
                  <summary>Référence DACHSER · Aziz</summary>
                  <p>
                    Liez le numéro confirmé par Aziz ou vérifiez une feuille
                    Excel. Aucun mouvement de stock ne sera créé.
                  </p>
                  <input
                    type="file"
                    aria-label="Classeur DACHSER"
                    accept=".xlsx,.pdf"
                    disabled={busy}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f)
                        void run(async () => {
                          P("");
                          R("");
                          W([]);
                          V(false);
                          W(await readRequest(f));
                        });
                    }}
                  />
                  {!!sheets.length && (
                    <select
                      aria-label="Feuille DACHSER"
                      value={sheet}
                      onChange={(e) => {
                        const s = sheets.find(
                          (a) => a.sheet === e.target.value,
                        );
                        P(e.target.value);
                        R(s?.sheet === s?.ref ? s?.ref || "" : "");
                        V(false);
                      }}
                    >
                      <option value="">Choisir une feuille PDD</option>
                      {sheets.map((s) => (
                        <option key={s.sheet} value={s.sheet}>
                          {s.sheet} · N° {s.ref} · {s.recipient} ·{" "}
                          {s.items.length} lignes
                        </option>
                      ))}
                    </select>
                  )}
                  {selected && (
                    <>
                      <p>
                        {selected.date} · {selected.recipient} · {selected.zone}
                      </p>
                      {selected.sheet !== selected.ref && (
                        <p className="dm-warning">
                          Feuille {sheet} ≠ demande {selected.ref}. Confirmez le
                          bon numéro avec Aziz.
                        </p>
                      )}
                      <div className="dm-table">
                        <table>
                          <tbody>
                            {selected.items.map((i, j) => (
                              <tr key={j}>
                                <td>{i.palette}</td>
                                <td>{i.code}</td>
                                <td>{i.name}</td>
                                <td>{i.qty || "?"}</td>
                                <td>{i.hint}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                      {mismatch.length ? (
                        <p className="dm-warning">
                          Écarts par code · {mismatch.join(" ; ")}
                        </p>
                      ) : (
                        <p>
                          {selected.items.length
                            ? "Quantités concordantes par code. Vérifiez les unités."
                            : "Format non reconnu"}
                        </p>
                      )}
                    </>
                  )}
                  <label>
                    N° demande DACHSER
                    <input
                      value={ref}
                      onChange={(e) => {
                        R(e.target.value);
                        V(false);
                      }}
                    />
                  </label>
                  {!!duplicate.length && (
                    <p className="dm-warning">
                      Déjà liée à{" "}
                      {duplicate.map((d) => code(d.number)).join(", ")}
                    </p>
                  )}
                  <label className="dm-check">
                    <input
                      type="checkbox"
                      checked={verified}
                      onChange={(e) => V(e.target.checked)}
                    />{" "}
                    Je confirme la référence, les éventuels écarts et son
                    rattachement à PDD.
                  </label>
                  <button
                    disabled={
                      busy ||
                      !verified ||
                      !ref.trim() ||
                      !!duplicate.length ||
                      (!!sheets.length && !selected?.items.length)
                    }
                    onClick={() =>
                      run(() =>
                        append(dm, { kind: "link", ref: key(ref), sheet }),
                      )
                    }
                  >
                    Lier à {code(dm.number)}
                  </button>
                </details>
                {familyOf(dm) === cableFamily ? (
                  <button
                    onClick={() => {
                      open("");
                      setFamily(cableFamily);
                      panelSet("");
                      go(0);
                      window.scrollTo(0, 0);
                    }}
                  >
                    Gérer les tourets et les tests
                  </button>
                ) : (
                  <details>
                    <summary>Réception et affectation terrain</summary>
                    <Targets
                      rows={lines(dm)}
                      zone={zone}
                      choose={(r, kind, depot) =>
                        M({
                          ...move,
                          idx: r.idx,
                          kind,
                          depot,
                          zone: "",
                          qty: "",
                          reason: "",
                        })
                      }
                    />
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        const fields = new FormData(e.currentTarget);
                        void run(() =>
                          append(dm, {
                            person: String(fields.get("person") || "").trim(),
                            reason: String(fields.get("comment") || "").trim(),
                            kind: move.kind,
                            idx: move.idx,
                            depot: move.depot,
                            qty: +move.qty,
                            ...(move.kind === "field"
                              ? { zone: actual, reason: move.reason }
                              : {}),
                          }),
                        );
                      }}
                    >
                      <label>
                        Article
                        <select
                          value={move.idx}
                          onChange={(e) =>
                            M({
                              ...move,
                              idx: +e.target.value,
                              kind:
                                lines(dm)[+e.target.value].unassigned > 0
                                  ? "split"
                                  : "receive",
                              qty: "",
                              zone: "",
                              reason: "",
                            })
                          }
                        >
                          {dm.items.map((i, j) => (
                            <option key={j} value={j}>
                              {j + 1} · {i.code} · {dmRows[j].item.name} ·{" "}
                              {zone(i.zone)}
                            </option>
                          ))}
                        </select>
                      </label>
                      {!cur.field && (
                        <Qualify
                          key={dm.id + move.idx + dm.revision}
                          {...{ dm, project, busy, append, run, zones }}
                          idx={move.idx}
                        />
                      )}
                      <div className="dm-fields">
                        <label>
                          Mouvement
                          <select
                            value={move.kind}
                            onChange={(e) =>
                              M({
                                ...move,
                                kind: e.target.value as
                                  | "receive"
                                  | "field"
                                  | "split"
                                  | "ship"
                                  | "surplus",
                                qty: "",
                              })
                            }
                          >
                            {cur.unassigned > 0 && (
                              <option value="split">
                                Répartir le stock déjà reçu
                              </option>
                            )}
                            <option value="ship">Expédition confirmée</option>
                            <option value="receive">Réception au dépôt</option>
                            {cur.waiting === 0 && (
                              <option value="surplus">
                                Surplus · hors stock
                              </option>
                            )}
                            <option value="field">
                              Sortie vers le terrain
                            </option>
                          </select>
                        </label>
                        <label>
                          Dépôt réel
                          <select
                            value={move.depot}
                            onChange={(e) =>
                              M({ ...move, depot: e.target.value, qty: "" })
                            }
                          >
                            {depots.map((v) => (
                              <option key={v}>{v}</option>
                            ))}
                          </select>
                        </label>
                        <label>
                          Demandé {cur.item.qty} {cur.item.unit} · Reçu{" "}
                          {cur.received} {cur.item.unit} · Reste {cur.waiting}{" "}
                          {cur.item.unit}
                          <strong
                            style={{ display: "block", color: "#085985" }}
                          >
                            {move.kind === "surplus"
                              ? "Excédent hors stock"
                              : "Quantité · max " + max + " " + cur.item.unit}
                          </strong>
                          <input
                            type="number"
                            required
                            min="0.000001"
                            step="0.000001"
                            max={max}
                            value={move.qty}
                            onChange={(e) =>
                              M({ ...move, qty: e.target.value })
                            }
                          />
                        </label>
                        {["receive", "ship", "surplus"].includes(move.kind) && (
                          <div key={move.idx + move.kind + dm.revision}>
                            <label>
                              {move.kind === "ship"
                                ? "Expédié par"
                                : "Réceptionné par"}
                              <input required name="person" />
                            </label>
                            <label>
                              Commentaire{" "}
                              {move.kind === "surplus" ? "obligatoire" : ""}
                              <input
                                name="comment"
                                required={move.kind === "surplus"}
                              />
                            </label>
                            {move.kind === "receive" && (
                              <p>
                                Réception partielle possible. Pour un surplus,
                                réceptionnez d’abord le solde puis déclarez
                                l’excédent hors stock.
                              </p>
                            )}
                          </div>
                        )}
                        {move.kind === "field" && (
                          <>
                            <label>
                              Zone réelle
                              <select
                                required
                                value={actual}
                                onChange={(e) =>
                                  M({ ...move, zone: e.target.value })
                                }
                              >
                                <option value="">Choisir le site réel</option>
                                {options}
                              </select>
                            </label>
                            {actual !== cur.item.zone && (
                              <label>
                                Motif de réaffectation
                                <input
                                  required
                                  value={move.reason}
                                  onChange={(e) =>
                                    M({ ...move, reason: e.target.value })
                                  }
                                />
                              </label>
                            )}
                          </>
                        )}
                      </div>
                      <button
                        disabled={
                          busy ||
                          !max ||
                          max <= 0 ||
                          cur.item.unit === "?" ||
                          (move.kind === "field" && !actual)
                        }
                        className="dm-primary"
                      >
                        Enregistrer le mouvement
                      </button>
                    </form>
                  </details>
                )}
                <h3>Historique</h3>
                <div className="lg-timeline">
                  {[...dm.events].reverse().map((e, i) => (
                    <p className="dm-event" data-kind={e.kind} key={i}>
                      <b>
                        {e.removed
                          ? "Point retiré du plan"
                          : e.paletteAction
                            ? "Couleur du code"
                            : labels[e.kind]}
                      </b>{" "}
                      {e.names?.join(", ")} {e.marker} {e.person} {e.result}{" "}
                      {e.reel} {e.part} {e.category} {e.unit} {e.ref}{" "}
                      {e.sheet && "· feuille " + e.sheet}{" "}
                      {e.idx !== undefined && dm.items[e.idx].code} {e.qty}{" "}
                      {e.depot} {e.zone && " → " + zone(e.zone)} {e.reason}
                      <small>{new Date(e.at!).toLocaleString("fr-FR")}</small>
                    </p>
                  ))}
                  <p className="dm-event">
                    <b>Création · {code(dm.number)}</b>
                    <small>
                      {dm.requested} · {dm.requester}
                    </small>
                  </p>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
