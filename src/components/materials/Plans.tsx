import { useEffect, useRef, useState } from "react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { createClient } from "@/lib/supabase/client";
import { code, key, round, depots, type DM, type EventDM } from "./dm";
import { assignable, type Row } from "./stock";
import type { TrackingProps } from "./EquipmentFlow";
import { marks, Stage } from "./Operations";
type Props = Omit<TrackingProps, "focus" | "query"> & {
  project: string;
  list: DM[];
  rows: Row[];
  zone: (id: string) => string;
  close: () => void;
  trace: (r: Row) => void;
};
type Box = { x: number; y: number; w: number; h: number };
const uid = (r: Row) => r.dm.id + ":" + r.idx;
const store = () => createClient().storage.from("material-proofs");
function Sheet({
  path,
  page,
  onPages,
}: {
  path: string;
  page: number;
  onPages: (n: number) => void;
}) {
  const [doc, D] = useState<PDFDocumentProxy>(),
    [error, E] = useState("");
  const surface = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let stopped = false,
      dispose: (() => void) | undefined;
    void (async () => {
      const blob = await store().download(path);
      if (blob.error) throw blob.error;
      const pdf = await import("pdfjs-dist/legacy/build/pdf.mjs");
      pdf.GlobalWorkerOptions.workerSrc = new URL(
        "pdfjs-dist/legacy/build/pdf.worker.min.mjs",
        import.meta.url,
      ).toString();
      const data = await blob.data.arrayBuffer();
      if (stopped) return;
      const task = pdf.getDocument({ data, isEvalSupported: false });
      dispose = () => void task.destroy();
      const file = await task.promise;
      if (!stopped) {
        D(file as unknown as PDFDocumentProxy);
        onPages(file.numPages);
      }
    })().catch((e) => {
      if (!stopped) E(e.message);
    });
    return () => {
      stopped = true;
      dispose?.();
    };
  }, [path, onPages]);
  useEffect(() => {
    const node = surface.current;
    if (!doc || !node || page > doc.numPages) return;
    let stopped = false,
      dispose: (() => void) | undefined;
    node.replaceChildren();
    void (async () => {
      const p = await doc.getPage(page);
      if (stopped) return;
      const view = p.getViewport({ scale: 1 }),
        viewport = p.getViewport({
          scale: Math.min(
            4600 / Math.max(view.width, view.height),
            Math.sqrt(11000000 / (view.width * view.height)),
          ),
        });
      const canvas = document.createElement("canvas");
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      const job = p.render({ canvas, viewport });
      dispose = () => job.cancel();
      await job.promise;
      if (!stopped) {
        node.replaceChildren(canvas);
        p.cleanup();
      }
    })().catch((e) => {
      if (!stopped) E(e.message);
    });
    return () => {
      stopped = true;
      dispose?.();
    };
  }, [doc, page]);
  return (
    <>
      {error && <p>{error}</p>}
      <div className="pdf-sheet" ref={surface} />
    </>
  );
}
export function Plans({
  list,
  rows,
  zone,
  zones,
  project,
  close,
  trace,
  append,
  run,
  busy,
  alert,
}: Props) {
  const plans = list.flatMap((d) => d.events.filter((e) => e.kind === "plan"));
  const [site, Z] = useState(
      plans[0]?.zone ||
        zones.find((z) => z.district !== "À préciser")?.id ||
        "",
    ),
    [file, F] = useState(""),
    [page, P] = useState(1),
    [pages, N] = useState(1),
    [zoom, U] = useState(100),
    [mode, M] = useState("Déplacer"),
    [color, C] = useState("#00aaa2"),
    [box, B] = useState<Box>(),
    [selected, S] = useState(""),
    [article, A] = useState(""),
    [query, Q] = useState("");
  const drag = useRef<{
    x: number;
    y: number;
    left: number;
    top: number;
  } | null>(null);
  const available = plans.filter((p) => p.zone === site),
    plan = available.find((p) => p.path === file) || available[0];
  const reset = () => {
    B(undefined);
    S("");
    A("");
    Q("");
  };
  const all = rows.flatMap((r) =>
    marks(r)
      .filter((m) => m.e.zone === site)
      .map((m) => ({
        r,
        m,
        id: JSON.stringify([uid(r), m.name]),
        pin: r.moves.findLast(
          (e) =>
            e.path === plan?.path &&
            e.zone === site &&
            e.marker === m.name &&
            ["pin", "identify"].includes(e.kind),
        ),
      })),
  );
  const target = all.find((v) => v.id === selected);
  const matches = rows
    .filter((r) =>
      key(
        [r.item.code, r.item.name, code(r.dm.number), zone(r.item.zone)].join(
          " ",
        ),
      ).includes(key(query)),
    )
    .sort(
      (a, b) => Number(b.item.zone === site) - Number(a.item.zone === site),
    );
  const row = matches.find((r) => uid(r) === article) || matches[0];
  const view = useRef<HTMLDivElement>(null);
  const save = (d: DM, e: EventDM) => run(() => append(d, e));
  return (
    <section className="op-plans" role="dialog" aria-label="Plans techniques">
      <header className="op-tools">
        <b>Plans PDD</b>
        <select
          aria-label="Zone du plan"
          value={site}
          onChange={(e) => {
            Z(e.target.value);
            F("");
            P(1);
            reset();
          }}
        >
          {zones
            .filter((z) => z.district !== "À préciser")
            .map((z) => (
              <option key={z.id} value={z.id}>
                {z.name}
              </option>
            ))}
        </select>
        <select
          aria-label="Plan"
          value={plan?.path || ""}
          onChange={(e) => {
            F(e.target.value);
            P(1);
            reset();
          }}
        >
          <option value="" disabled>
            Sélection du plan
          </option>
          {available.map((p) => (
            <option key={p.path} value={p.path}>
              {p.category} · {p.plan} · {p.reference} · V{p.version}
            </option>
          ))}
        </select>
        <button onClick={close}>Fermer ✕</button>
      </header>
      <div className="op-body">
        <aside>
          {alert}
          <details open={!plan}>
            <summary>＋ Intégrer un PDF · 20 Mo max.</summary>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const form = e.currentTarget,
                  d = new FormData(form),
                  pdf = d.get("pdf") as File;
                void run(async () => {
                  if (!list[0]) throw Error("Créez d’abord une demande");
                  if (
                    !pdf.size ||
                    pdf.size > 20971520 ||
                    pdf.type !== "application/pdf"
                  )
                    throw Error("PDF de 20 Mo maximum requis");
                  const path = [
                    project,
                    list[0].id,
                    crypto.randomUUID() + ".pdf",
                  ].join("/");
                  const up = await store().upload(path, pdf);
                  if (up.error) throw up.error;
                  await append(list[0], {
                    kind: "plan",
                    path,
                    zone: site,
                    plan: String(d.get("plan")),
                    category: String(d.get("type")),
                    reference: String(d.get("ref")),
                    version: String(d.get("version")),
                  });
                  form.reset();
                  F(path);
                  P(1);
                  reset();
                  form.closest("details")?.removeAttribute("open");
                });
              }}
            >
              <select name="type">
                <option>Plan technique</option>
                <option>Plan de pose</option>
              </select>
              <input name="plan" required placeholder="Nom du plan" />
              <input name="ref" required placeholder="Référence" />
              <input name="version" required placeholder="Version" />
              <input name="pdf" required type="file" accept="application/pdf" />
              <button disabled={busy}>Intégrer le plan</button>
            </form>
          </details>
          {plan && (
            <>
              <h3>{plan.plan}</h3>
              <p>
                {plan.reference} · V{plan.version} · {zone(site)}
              </p>
              <p>
                Choisissez « Point » puis cliquez sur le plan, ou tracez une «
                Surface ». Cliquez sur un repère pour le consulter.
              </p>
              <label>
                Couleur{" "}
                <input
                  type="color"
                  value={color}
                  onChange={(e) => C(e.target.value)}
                />
              </label>
              {box && (
                <>
                  <h3>Équipement à positionner</h3>
                  <select
                    value=""
                    onChange={(e) => {
                      const v = all.find((a) => a.id === e.target.value);
                      if (v)
                        void run(async () => {
                          await append(v.r.dm, {
                            kind: "pin",
                            ...box,
                            path: plan.path,
                            page,
                            color,
                            zone: site,
                            idx: v.r.idx,
                            marker: v.m.name,
                          });
                          B(undefined);
                          S(v.id);
                        });
                    }}
                  >
                    <option value="">Relier un repère existant…</option>
                    {all.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.m.name} · {v.r.item.code} {v.pin ? "· déplacer" : ""}
                      </option>
                    ))}
                  </select>
                  <h4>Ou créer un repère</h4>
                  <input
                    placeholder="DTR, demande, article…"
                    value={query}
                    onChange={(e) => Q(e.target.value)}
                  />
                  <select
                    value={row ? uid(row) : ""}
                    onChange={(e) => A(e.target.value)}
                  >
                    {matches.map((r) => (
                      <option key={uid(r)} value={uid(r)}>
                        {r.item.code} · {r.item.name} · {code(r.dm.number)} L
                        {r.idx + 1} · {zone(r.item.zone)}
                      </option>
                    ))}
                  </select>
                  {row && (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        const d = new FormData(e.currentTarget),
                          name = String(d.get("name")).trim();
                        void run(async () => {
                          await append(row.dm, {
                            kind: "identify",
                            idx: row.idx,
                            names: [name],
                            marker: name,
                            zone: site,
                            plan: plan.plan,
                            reference: plan.reference,
                            version: plan.version,
                            qr: String(d.get("qr")).trim(),
                            path: plan.path,
                            page,
                            color,
                            ...box,
                          });
                          B(undefined);
                          S(JSON.stringify([uid(row), name]));
                          M("Déplacer");
                        });
                      }}
                    >
                      <p>
                        {row.item.name} · {row.item.qty - marks(row).length}{" "}
                        {row.item.unit} sans repère · libres MITA {row.free[0]}{" "}
                        / Mansouriah {row.free[1]}
                      </p>
                      <input
                        name="name"
                        placeholder="Désignation terrain"
                        required
                      />
                      <input name="qr" placeholder="QR code" required />
                      <button
                        disabled={
                          busy ||
                          row.item.qty - marks(row).length < 1 ||
                          /^(m|ml|kg|m²|m³|l|\?)$/i.test(row.item.unit)
                        }
                      >
                        Placer une pièce
                      </button>
                    </form>
                  )}
                </>
              )}
              {target && (
                <Point
                  key={target.id}
                  {...{ target, rows, save, busy, trace, zone }}
                />
              )}
              {!target &&
                !box &&
                all
                  .filter((v) => v.pin)
                  .map((v) => (
                    <button
                      key={v.id}
                      onClick={() => {
                        S(v.id);
                        P(v.pin!.page!);
                      }}
                    >
                      {v.m.name} · {v.m.status} · p. {v.pin?.page}
                    </button>
                  ))}
            </>
          )}
        </aside>
        <main>
          <div className="op-tools">
            {["Déplacer", "Point", "Surface"].map((m) => (
              <button key={m} aria-pressed={mode === m} onClick={() => M(m)}>
                {m}
              </button>
            ))}
            <button
              disabled={page <= 1}
              onClick={() => {
                P(page - 1);
                reset();
              }}
            >
              ‹
            </button>
            {page} / {pages}
            <button
              disabled={page >= pages}
              onClick={() => {
                P(page + 1);
                reset();
              }}
            >
              ›
            </button>
            <button onClick={() => U(Math.max(50, zoom - 25))}>−</button>
            <button onClick={() => U(100)}>{zoom}%</button>
            <button onClick={() => U(Math.min(500, zoom + 25))}>＋</button>
          </div>
          <div className="op-viewport" ref={view}>
            {!plan ? (
              <h2>Intégrez un plan PDF pour {zone(site)}</h2>
            ) : (
              <div
                key={plan.path}
                className="op-paper"
                style={{
                  width: zoom + "%",
                  cursor: mode === "Déplacer" ? "grab" : "crosshair",
                }}
                onPointerDown={(e) => {
                  if (
                    !e.currentTarget.querySelector("canvas") ||
                    e.button !== 0
                  )
                    return;
                  const v = view.current!;
                  drag.current = {
                    x: e.clientX,
                    y: e.clientY,
                    left: v.scrollLeft,
                    top: v.scrollTop,
                  };
                  e.currentTarget.setPointerCapture(e.pointerId);
                }}
                onPointerMove={(e) => {
                  const d = drag.current;
                  if (!d || mode !== "Déplacer") return;
                  view.current!.scrollTo(
                    d.left + d.x - e.clientX,
                    d.top + d.y - e.clientY,
                  );
                }}
                onPointerCancel={() => (drag.current = null)}
                onPointerUp={(e) => {
                  const d = drag.current;
                  drag.current = null;
                  if (!d || mode === "Déplacer") return;
                  const rect = e.currentTarget.getBoundingClientRect(),
                    norm = (n: number) => Math.min(100, Math.max(0, n * 100)),
                    x = norm((d.x - rect.left) / rect.width),
                    y = norm((d.y - rect.top) / rect.height),
                    a =
                      mode === "Point"
                        ? x
                        : norm((e.clientX - rect.left) / rect.width),
                    b =
                      mode === "Point"
                        ? y
                        : norm((e.clientY - rect.top) / rect.height);
                  S("");
                  B({
                    x: Math.min(x, a),
                    y: Math.min(y, b),
                    w: Math.abs(x - a),
                    h: Math.abs(y - b),
                  });
                }}
              >
                <Sheet path={plan.path!} page={page} onPages={N} />
                {[
                  ...all
                    .filter((v) => v.pin?.page === page)
                    .map((v) => ({ id: v.id, name: v.m.name, p: v.pin! })),
                  ...(box ? [{ id: "", name: "+", p: { ...box, color } }] : []),
                ].map(({ id, name, p }) => (
                  <button
                    key={id}
                    className={"op-pin " + (id === selected ? "picked" : "")}
                    title={name}
                    style={{
                      left: p.x + "%",
                      top: p.y + "%",
                      borderColor: p.color,
                      background: p.color + "44",
                      ...(p.w && p.h
                        ? { width: p.w + "%", height: p.h + "%" }
                        : {
                            borderRadius: "50%",
                            transform: "translate(-50%,-50%)",
                          }),
                    }}
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={() => {
                      if (id) {
                        S(id);
                        B(undefined);
                      }
                    }}
                  >
                    <span>{name}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </main>
      </div>
    </section>
  );
}

function Point({
  target,
  rows,
  save,
  busy,
  trace,
  zone,
}: {
  target: { r: Row; m: ReturnType<typeof marks>[number] };
  rows: Row[];
  busy: boolean;
  save: (d: DM, e: EventDM) => Promise<void>;
  trace: Props["trace"];
  zone: Props["zone"];
}) {
  const { r, m } = target,
    site = m.e.zone!,
    base = { zone: site, marker: m.name };
  const needs = [
    { part: r.item.code, qty: 1, ticket: "primary", unit: r.item.unit },
    ...r.moves.filter(
      (e) => e.kind === "need" && e.marker === m.name && e.zone === site,
    ),
  ];
  return (
    <>
      <h3>
        {m.name} · {m.status}
      </h3>
      <p>
        {r.item.name} · {r.item.code} · QR {m.e.qr}
      </p>
      <p>
        {code(r.dm.number)} · {r.dm.requester} · {zone(site)} ·{" "}
        {m.installed?.person} {m.vt?.person} {m.vt?.reason}
      </p>
      <button onClick={() => trace(r)}>Flux · installation et VT ↗</button>
      <Stage
        {...m}
        busy={busy}
        available={assignable(r, site, m.name)}
        site={site}
        save={(e) => save(r.dm, { ...e, idx: r.idx })}
      />
      <h3>Besoin et retrait</h3>
      {needs.map((n) => {
        const primary = n.ticket === "primary",
          options = primary
            ? [r]
            : rows.filter(
                (v) =>
                  key(v.item.code) === key(n.part!) &&
                  key(v.item.unit) === key(n.unit!),
              );
        const reservations = options.flatMap((v) =>
          v.moves
            .filter(
              (e) =>
                e.kind === "reserve" &&
                e.zone === site &&
                e.marker === m.name &&
                e.needId === n.ticket,
            )
            .map((e) => ({
              v,
              e,
              picked: v.moves.some(
                (f) => f.kind === "field" && f.ticket === e.ticket,
              ),
            })),
        );
        const left = round(
          n.qty! - reservations.reduce((s, a) => s + a.e.qty!, 0),
        );
        return (
          <div className="op-need" key={n.ticket}>
            <b>
              {n.part} × {n.qty} {n.unit}
            </b>
            {reservations.map(({ v, e, picked }) => (
              <div key={e.ticket}>
                {e.depot} · {e.qty} · {picked ? "Retiré" : "Réservé"}{" "}
                {!picked && (
                  <button
                    disabled={busy}
                    onClick={() => {
                      if (
                        confirm(
                          "Confirmer le retrait physique de " +
                            e.qty +
                            " depuis " +
                            e.depot +
                            " ?",
                        )
                      )
                        void save(v.dm, {
                          ...base,
                          kind: "field",
                          ticket: e.ticket,
                          idx: v.idx,
                          depot: e.depot,
                          qty: e.qty,
                          reason: "Retrait sur plan · " + m.name,
                        });
                    }}
                  >
                    Confirmer le retrait
                  </button>
                )}
              </div>
            ))}
            {primary && m.assigned ? (
              <p>Affecté sur site</p>
            ) : (
              left > 0 && (
                <>
                  <p>
                    Reste à couvrir · {left} {n.unit}
                  </p>
                  {options.flatMap((v) =>
                    v.free.map(
                      (free, i) =>
                        free > 0 && (
                          <button
                            key={uid(v) + i}
                            disabled={busy}
                            onClick={() => {
                              const qty = Number(
                                prompt(
                                  "Quantité à réserver",
                                  String(Math.min(left, free)),
                                ),
                              );
                              if (
                                qty > 0 &&
                                qty <= left &&
                                qty <= free &&
                                (!primary || qty === 1)
                              )
                                void save(v.dm, {
                                  ...base,
                                  kind: "reserve",
                                  idx: v.idx,
                                  ticket: crypto.randomUUID(),
                                  needId: n.ticket,
                                  qty,
                                  depot: depots[i],
                                });
                            }}
                          >
                            {depots[i]} · {free} libres · {code(v.dm.number)} ·
                            Réserver
                          </button>
                        ),
                    ),
                  )}
                  {!options.some((v) => v.free.some(Boolean)) && (
                    <p>
                      Indisponible ·{" "}
                      {options.reduce((s, v) => s + v.waiting, 0)} en attente
                    </p>
                  )}
                </>
              )
            )}
          </div>
        );
      })}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const d = new FormData(e.currentTarget);
          void save(r.dm, {
            kind: "need",
            ...base,
            idx: r.idx,
            ticket: crypto.randomUUID(),
            part: key(String(d.get("part"))),
            unit: String(d.get("unit")),
            qty: Number(d.get("qty")),
          });
        }}
      >
        <input
          name="part"
          placeholder="DTR / code complémentaire"
          required
          list="plan-refs"
        />
        <datalist id="plan-refs">
          {[...new Set(rows.map((v) => v.item.code))].map((v) => (
            <option key={v}>{v}</option>
          ))}
        </datalist>
        <input
          name="qty"
          type="number"
          min="0.000001"
          step="0.000001"
          required
          placeholder="Quantité"
        />
        <input name="unit" required placeholder="Unité" defaultValue="u" />
        <button disabled={busy}>＋ Ajouter au besoin</button>
      </form>
    </>
  );
}
