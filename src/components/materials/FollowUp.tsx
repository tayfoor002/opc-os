import { useState } from "react";
import { Paperclip, TriangleAlert, CheckCircle2, Download } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { type DM, type EventDM, key } from "./dm";
import "./followup.css";

export function openIssues(d: DM) {
  return d.events.filter(
    (e) =>
      e.kind === "issue" &&
      !d.events.some((x) => x.kind === "resolved" && x.ticket === e.ticket),
  );
}
export function Badge({
  value,
  list,
  repeat = false,
}: {
  value: string;
  list: DM[];
  repeat?: boolean;
}) {
  const k = key(value);
  if (!k) return null;
  const count = list.filter((d) =>
    d.items.some((i) => key(i.code) === k || key(i.originalCode || "") === k),
  ).length;
  return (
    <small className={count || repeat ? "mat-existing" : "mat-new"}>
      {count
        ? "Déjà connu · " + count + " demande(s)"
        : repeat
          ? "Répété dans la sélection"
          : "Nouveau"}
    </small>
  );
}
type Props = {
  dm: DM;
  project: string;
  busy: boolean;
  append: (d: DM, e: EventDM) => Promise<void>;
  run: (fn: () => Promise<void>) => Promise<void>;
};
export function FollowUp({ dm, project, busy, append, run }: Props) {
  const [category, setCategory] = useState("PC scanné"),
    [issue, setIssue] = useState(""),
    [severity, level] = useState("Normal");
  const files = dm.events.filter((e) => e.kind === "attachment"),
    issues = dm.events.filter((e) => e.kind === "issue");
  const store = createClient().storage.from("material-proofs");
  async function upload(file: File) {
    const ext = new Map([
      ["application/pdf", "pdf"],
      ["image/jpeg", "jpg"],
      ["image/png", "png"],
      ["image/webp", "webp"],
    ]).get(file.type);
    if (!ext || file.size > 20 * 1024 * 1024 || file.size === 0)
      throw Error("PDF, JPEG, PNG ou WebP requis · 20 Mo maximum.");
    const path = [project, dm.id, crypto.randomUUID() + "." + ext].join("/");
    const result = await store.upload(path, file, {
      contentType: file.type,
      upsert: false,
    });
    if (result.error) throw result.error;
    await append(dm, { kind: "attachment", category, path, ref: file.name });
  }
  async function download(e: EventDM) {
    const r = await store.download(e.path!);
    if (r.error) throw r.error;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(r.data);
    a.download = e.ref || "document";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  }
  return (
    <div className="mat-follow">
      <details>
        <summary>
          <Paperclip size={16} />
          Pièces jointes · {files.length}
        </summary>
        <label>
          Type de pièce
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
          >
            {["PC scanné", "BL signé", "Photo réception", "Autre"].map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
        </label>
        <label>
          Ajouter un PDF ou une image · 20 Mo maximum
          <input
            type="file"
            accept="application/pdf,image/png,image/jpeg,image/webp"
            disabled={busy}
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) void run(() => upload(f));
            }}
          />
        </label>
        {files.map((e) => (
          <button
            type="button"
            key={e.path}
            disabled={busy}
            onClick={() => run(() => download(e))}
          >
            <Download size={16} />
            {e.category} · {e.ref}
          </button>
        ))}
      </details>
      <details>
        <summary>
          <TriangleAlert size={16} />
          Signaler un problème · {openIssues(dm).length} ouvert(s)
        </summary>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void run(async () => {
              await append(dm, {
                kind: "issue",
                ticket: crypto.randomUUID(),
                reason: issue.trim(),
                category: severity,
              });
              setIssue("");
            });
          }}
        >
          <label>
            Priorité
            <select value={severity} onChange={(e) => level(e.target.value)}>
              <option>Normal</option>
              <option>Urgent</option>
              <option>Bloquant</option>
            </select>
          </label>
          <label>
            Description
            <textarea
              maxLength={3000}
              required
              value={issue}
              placeholder="Article, quantité, référence BL et problème constaté…"
              onChange={(e) => setIssue(e.target.value)}
            />
          </label>
          <button disabled={busy || !issue.trim()}>
            Enregistrer le signalement
          </button>
        </form>
        {issues.map((e) => {
          const resolved = dm.events.some(
            (x) => x.kind === "resolved" && x.ticket === e.ticket,
          );
          return (
            <div key={e.ticket} className="mat-report">
              <b>
                {e.category} · {new Date(e.at!).toLocaleDateString("fr-FR")}
              </b>
              <p>{e.reason}</p>
              {resolved ? (
                <small>Résolu</small>
              ) : (
                <button
                  disabled={busy}
                  onClick={() =>
                    run(() =>
                      append(dm, { kind: "resolved", ticket: e.ticket }),
                    )
                  }
                >
                  <CheckCircle2 size={14} />
                  Marquer résolu
                </button>
              )}
            </div>
          );
        })}
      </details>
    </div>
  );
}
export function Qualify({
  dm,
  busy,
  append,
  run,
  idx,
  zones,
}: Props & {
  idx: number;
  zones: { id: string; name: string; district: string }[];
}) {
  const item = dm.items[idx];
  const sites = zones.filter((z) => z.district !== "À préciser");
  const [site, choose] = useState(
      sites.some((s) => s.id === item.zone) ? item.zone : "",
    ),
    [unit, setUnit] = useState(item.unit === "?" ? "" : item.unit);
  return (
    <div className="dm-fields">
      <label>
        Site prévu à confirmer
        <select value={site} onChange={(e) => choose(e.target.value)}>
          <option value="">Choisir</option>
          {sites.map((s) => (
            <option key={s.id} value={s.id}>
              {s.district} · {s.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        Unité réelle
        <input
          value={unit}
          placeholder="u, m, kg…"
          onChange={(e) => setUnit(e.target.value)}
        />
      </label>
      <button
        type="button"
        disabled={busy || !site || !unit.trim() || unit.trim() === "?"}
        onClick={() =>
          run(() =>
            append(dm, { kind: "qualify", idx, zone: site, unit: unit.trim() }),
          )
        }
      >
        Confirmer cette ligne
      </button>
    </div>
  );
}
