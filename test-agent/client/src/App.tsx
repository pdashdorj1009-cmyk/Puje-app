import { useMemo, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { SafeAreaTopScrim } from "@hatch/space-sdk/client";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import {
Bar,
BarChart,
CartesianGrid,
ResponsiveContainer,
Tooltip,
XAxis,
YAxis,
} from "recharts";
import type { Actions } from "../../server/src/actions";
import { api, type ApiResponse } from "./api";

const FIELDS = actionFields<typeof Actions>();

type State = ApiResponse<typeof api, "getState">;
type CodeEntry = State["codes"][number];
type Severity = CodeEntry["severity"];

const SEVERITY_LABEL: Record<Severity, string> = {
  info: "Мэдээлэл",
  warning: "Анхааруулга",
  critical: "Ноцтой",
};

function severityClass(s: Severity): string {
  if (s === "critical") return "bg-[var(--fail)] text-white";
  if (s === "warning") return "bg-[var(--accent)] text-[var(--on-accent)]";
  return "bg-[var(--surface-alt)] text-[var(--text)]";
}

function fmtDate(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleString("mn-MN", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function App() {
  const queryClient = useQueryClient();
  const state = useQuery({ queryKey: ["state"], queryFn: () => api.getState({}) });
  const [tab, setTab] = useState<"lookup" | "catalog" | "analysis">("lookup");
  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["state"] });

  const data = state.data;

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
      <SafeAreaTopScrim backgroundColor="var(--bg)" />
      <main className="mx-auto w-full max-w-3xl px-4 pb-28">
        <p className="pt-5 font-mono text-xs tracking-widest text-[var(--dim)] uppercase">
          HPE Foxconn · Test station
        </p>

        {state.isPending && <p className="py-10 text-[var(--dim)]">Ачаалж байна…</p>}
        {state.error && (
          <p className="py-10 text-[var(--fail)]">Мэдээлэл ачаалж чадсангүй. Дахин оролдоно уу.</p>
        )}

        {data && tab === "lookup" && (
          <LookupTab codes={data.codes} onChanged={invalidate} goCatalog={() => setTab("catalog")} />
        )}
        {data && tab === "catalog" && <CatalogTab codes={data.codes} onChanged={invalidate} />}
        {data && tab === "analysis" && (
          <AnalysisTab data={data} onChanged={invalidate} />
        )}
      </main>

      <nav
        aria-label="Үндсэн хэсэг"
        className="fixed inset-x-0 bottom-0 border-t border-[var(--border)] bg-[var(--surface)] pb-safe"
      >
        <div className="mx-auto grid max-w-3xl grid-cols-3">
          <TabButton active={tab === "lookup"} onClick={() => setTab("lookup")} label="Код хайх" />
          <TabButton
            active={tab === "catalog"}
            onClick={() => setTab("catalog")}
            label={`Каталог${data ? ` (${data.codes.length})` : ""}`}
          />
          <TabButton active={tab === "analysis"} onClick={() => setTab("analysis")} label="Шинжилгээ" />
        </div>
      </nav>
    </div>
  );
}

function TabButton({
  active,
  onClick,
  label,
}: {
  active: boolean;
  onClick: () => void;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`py-3 text-sm font-medium ${
        active ? "text-[var(--accent)]" : "text-[var(--dim)]"
      }`}
    >
      {label}
    </button>
  );
}

/* ---------------------------------- Lookup --------------------------------- */

function LookupTab({
  codes,
  onChanged,
  goCatalog,
}: {
  codes: CodeEntry[];
  onChanged: () => void;
  goCatalog: () => void;
}) {
  const [mode, setMode] = useState<"code" | "log">("code");
  const [input, setInput] = useState("");
  const [logText, setLogText] = useState("");
  const [searched, setSearched] = useState<string | null>(null);
  const [logResult, setLogResult] = useState<ApiResponse<typeof api, "analyzeLog"> | null>(null);
  const [error, setError] = useState("");

  const lookup = useMutation({
    mutationFn: (code: string) => api.lookupCode({ code }),
    onError: () => setError("Хайлт амжилтгүй боллоо. Дахин оролдоно уу."),
  });
  const analyze = useMutation({
    mutationFn: (text: string) => api.analyzeLog({ text }),
    onSuccess: (res) => setLogResult(res),
    onError: () => setError("Log шинжилж чадсангүй. Дахин оролдоно уу."),
  });

  const result = lookup.data;
  const foundEntry = result?.found ? result.entry : null;

  const submitCode = (e: FormEvent) => {
    e.preventDefault();
    setError("");
    if (!input.trim()) {
      setError("Код оруулна уу.");
      return;
    }
    setSearched(input.trim());
    lookup.mutate(input.trim());
  };

  const submitLog = (e: FormEvent) => {
    e.preventDefault();
    setError("");
    if (!logText.trim()) {
      setError("Log текст оруулна уу.");
      return;
    }
    setLogResult(null);
    analyze.mutate(logText.trim());
  };

  return (
    <section>
      <h1 className="pt-2 text-2xl font-semibold">Алдааны код хайх</h1>
      <p className="pt-1 text-sm text-[var(--dim)]">
        Station дээр гарсан кодыг бичих эсвэл бүтэн log-ийг буулгавал утга болон засах алхмыг
        каталогаас олж өгнө.
      </p>

      {codes.length === 0 && (
        <div className="mt-4 rounded-[var(--radius)] border border-[var(--accent)] bg-[var(--surface)] p-4">
          <p className="font-medium">Каталог одоогоор хоосон байна.</p>
          <p className="mt-1 text-sm text-[var(--dim)]">
            Хайлт ажиллахын тулд эхлээд station-ийхаа кодуудыг утга, засах алхамтай нь каталогт
            оруулах хэрэгтэй. Код нэмэх бүрд хайлт болон log шинжилгээ тэр кодыг шууд таньдаг
            болно.
          </p>
          <button
            type="button"
            onClick={goCatalog}
            className="mt-3 rounded-[var(--radius)] bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-[var(--on-accent)]"
          >
            Каталог руу очиж код нэмэх
          </button>
        </div>
      )}

      <div className="mt-4 grid grid-cols-2 gap-2" role="group" aria-label="Хайлтын горим">
        <button
          type="button"
          aria-pressed={mode === "code"}
          onClick={() => setMode("code")}
          className={`rounded-[var(--radius)] border px-3 py-2 text-sm font-medium ${
            mode === "code"
              ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--on-accent)]"
              : "border-[var(--border)] bg-[var(--surface)]"
          }`}
        >
          Код оруулах
        </button>
        <button
          type="button"
          aria-pressed={mode === "log"}
          onClick={() => setMode("log")}
          className={`rounded-[var(--radius)] border px-3 py-2 text-sm font-medium ${
            mode === "log"
              ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--on-accent)]"
              : "border-[var(--border)] bg-[var(--surface)]"
          }`}
        >
          Log буулгах
        </button>
      </div>

      {mode === "code" ? (
        <form onSubmit={submitCode} className="mt-3">
          <label htmlFor="code-input" className="sr-only">
            Алдааны код
          </label>
          <input
            id="code-input"
            {...FIELDS.lookupCode.code}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="жнь: E0-A1F"
            autoCapitalize="characters"
            autoCorrect="off"
            className="w-full rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-4 py-3 font-mono text-xl tracking-wider uppercase placeholder:normal-case placeholder:tracking-normal"
          />
          <button
            type="submit"
            disabled={lookup.isPending}
            className="mt-3 w-full rounded-[var(--radius)] bg-[var(--accent)] px-4 py-3 font-semibold text-[var(--on-accent)] disabled:opacity-50"
          >
            {lookup.isPending ? "Хайж байна…" : "Хайх"}
          </button>
        </form>
      ) : (
        <form onSubmit={submitLog} className="mt-3">
          <label htmlFor="log-input" className="sr-only">
            Test station log
          </label>
          <textarea
            id="log-input"
            {...FIELDS.analyzeLog.text}
            value={logText}
            onChange={(e) => setLogText(e.target.value)}
            placeholder="Station-ий log текстийг энд буулгана уу…"
            rows={7}
            className="w-full rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-3 py-2 font-mono text-sm"
          />
          <button
            type="submit"
            disabled={analyze.isPending}
            className="mt-3 w-full rounded-[var(--radius)] bg-[var(--accent)] px-4 py-3 font-semibold text-[var(--on-accent)] disabled:opacity-50"
          >
            {analyze.isPending ? "Шинжилж байна…" : "Log шинжлэх"}
          </button>
        </form>
      )}

      {error && (
        <p role="alert" className="mt-3 text-sm text-[var(--fail)]">
          {error}
        </p>
      )}

      {mode === "code" && searched && result && (
        <div className="mt-5">
          {foundEntry ? (
            <CodeDetail entry={foundEntry} onChanged={onChanged} />
          ) : (
            <div className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-4">
              <p className="font-mono text-lg font-bold">{searched.toUpperCase()}</p>
              <p className="mt-1 text-sm text-[var(--dim)]">
                Энэ код каталогт бүртгэгдээгүй байна. Утга болон засах алхмыг нь мэддэг бол
                каталогт нэмбэл дараагийн удаа шууд олдоно.
              </p>
              <button
                type="button"
                onClick={goCatalog}
                className="mt-3 rounded-[var(--radius)] border border-[var(--accent)] px-4 py-2 text-sm font-medium text-[var(--accent)]"
              >
                Каталогт нэмэх
              </button>
            </div>
          )}
        </div>
      )}

      {mode === "log" && logResult && (
        <div className="mt-5 space-y-4">
          {logResult.found.length === 0 && logResult.unknown.length === 0 && (
            <p className="text-sm text-[var(--dim)]">
              Энэ log-оос алдааны код шиг зүйл олдсонгүй.
            </p>
          )}
          {logResult.found.map(({ raw, entry }) => (
            <div key={entry.id}>
              <p className="mb-1 font-mono text-xs text-[var(--dim)]">Log-оос олдсон: {raw}</p>
              <CodeDetail entry={entry} onChanged={onChanged} />
            </div>
          ))}
          {logResult.unknown.length > 0 && (
            <div className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-4">
              <p className="text-sm font-medium">Каталогт байхгүй кодууд</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {logResult.unknown.map((u) => (
                  <span
                    key={u}
                    className="rounded-full border border-[var(--border)] bg-[var(--surface-alt)] px-3 py-1 font-mono text-sm"
                  >
                    {u}
                  </span>
                ))}
              </div>
              <p className="mt-2 text-sm text-[var(--dim)]">
                Эдгээрийг «Каталог» хэсэгт утга, засах алхамтай нь нэмбэл дараагийн log-оос шууд
                танигдана.
              </p>
            </div>
          )}
        </div>
      )}

      {codes.length > 0 && mode === "code" && !searched && (
        <div className="mt-6">
          <h2 className="text-sm font-medium text-[var(--dim)]">Сүүлд нэмэгдсэн кодууд</h2>
          <div className="mt-2 flex flex-wrap gap-2">
            {codes.slice(0, 10).map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => {
                  setInput(c.code);
                  setSearched(c.code);
                  lookup.mutate(c.code);
                }}
                className="rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 py-1 font-mono text-sm"
              >
                {c.code}
              </button>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

/* -------------------------------- Code detail ------------------------------- */

function CodeDetail({ entry, onChanged }: { entry: CodeEntry; onChanged: () => void }) {
  const [logging, setLogging] = useState(false);
  return (
    <article className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-4">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="font-mono text-2xl font-bold tracking-wide">{entry.code}</h3>
        <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${severityClass(entry.severity)}`}>
          {SEVERITY_LABEL[entry.severity]}
        </span>
        <span className="ml-auto font-mono text-xs text-[var(--dim)]">
          {entry.occurrences} удаа бүртгэгдсэн
          {entry.lastSeen ? ` · сүүлд ${fmtDate(entry.lastSeen)}` : ""}
        </span>
      </div>

      <h4 className="mt-4 text-xs font-semibold tracking-wider text-[var(--dim)] uppercase">
        Алдааны утга
      </h4>
      <p className="mt-1 whitespace-pre-wrap">{entry.meaning || "—"}</p>

      {entry.cause && (
        <>
          <h4 className="mt-4 text-xs font-semibold tracking-wider text-[var(--dim)] uppercase">
            Болзошгүй шалтгаан
          </h4>
          <p className="mt-1 whitespace-pre-wrap">{entry.cause}</p>
        </>
      )}

      <h4 className="mt-4 text-xs font-semibold tracking-wider text-[var(--dim)] uppercase">
        Засах алхам
      </h4>
      {entry.fixSteps.length > 0 ? (
        <ol className="mt-2 space-y-2">
          {entry.fixSteps.map((step, i) => (
            <li key={i} className="flex gap-3">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--accent)] font-mono text-xs font-bold text-[var(--on-accent)]">
                {i + 1}
              </span>
              <span className="pt-0.5">{step}</span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="mt-1 text-[var(--dim)]">Засах алхам бүртгэгдээгүй байна.</p>
      )}

      {logging ? (
        <OccurrenceForm
          initialCode={entry.code}
          onDone={() => {
            setLogging(false);
            onChanged();
          }}
          onCancel={() => setLogging(false)}
        />
      ) : (
        <button
          type="button"
          onClick={() => setLogging(true)}
          className="mt-5 w-full rounded-[var(--radius)] border border-[var(--accent)] px-4 py-2 font-medium text-[var(--accent)]"
        >
          Энэ гэмтэл гарсныг бүртгэх
        </button>
      )}
    </article>
  );
}

/* ----------------------------- Occurrence form ------------------------------ */

function OccurrenceForm({
  initialCode,
  onDone,
  onCancel,
}: {
  initialCode: string;
  onDone: () => void;
  onCancel: () => void;
}) {
  const [code, setCode] = useState(initialCode);
  const [station, setStation] = useState("");
  const [unitSn, setUnitSn] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");

  const log = useMutation({
    mutationFn: () =>
      api.logOccurrence({ code: code.trim(), station: station.trim(), unitSn: unitSn.trim(), note: note.trim() }),
    onSuccess: onDone,
    onError: () => setError("Бүртгэж чадсангүй. Дахин оролдоно уу."),
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setError("");
    if (!code.trim()) {
      setError("Код оруулна уу.");
      return;
    }
    log.mutate();
  };

  return (
    <form onSubmit={submit} className="mt-4 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-alt)] p-3">
      <p className="text-sm font-semibold">Гэмтэл бүртгэх</p>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <div>
          <label htmlFor="occ-code" className="text-xs text-[var(--dim)]">Код</label>
          <input
            id="occ-code"
            {...FIELDS.logOccurrence.code}
            value={code}
            onChange={(e) => setCode(e.target.value)}
            className="w-full rounded border border-[var(--border)] bg-[var(--surface)] px-2 py-1.5 font-mono uppercase"
          />
        </div>
        <div>
          <label htmlFor="occ-station" className="text-xs text-[var(--dim)]">Station</label>
          <input
            id="occ-station"
            {...FIELDS.logOccurrence.station}
            value={station}
            onChange={(e) => setStation(e.target.value)}
            placeholder="жнь: FCT-03"
            className="w-full rounded border border-[var(--border)] bg-[var(--surface)] px-2 py-1.5 font-mono"
          />
        </div>
        <div>
          <label htmlFor="occ-sn" className="text-xs text-[var(--dim)]">Unit S/N</label>
          <input
            id="occ-sn"
            {...FIELDS.logOccurrence.unitSn}
            value={unitSn}
            onChange={(e) => setUnitSn(e.target.value)}
            className="w-full rounded border border-[var(--border)] bg-[var(--surface)] px-2 py-1.5 font-mono"
          />
        </div>
        <div>
          <label htmlFor="occ-note" className="text-xs text-[var(--dim)]">Тэмдэглэл</label>
          <input
            id="occ-note"
            {...FIELDS.logOccurrence.note}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            className="w-full rounded border border-[var(--border)] bg-[var(--surface)] px-2 py-1.5"
          />
        </div>
      </div>
      {error && (
        <p role="alert" className="mt-2 text-sm text-[var(--fail)]">{error}</p>
      )}
      <div className="mt-3 flex gap-2">
        <button
          type="submit"
          disabled={log.isPending}
          className="flex-1 rounded-[var(--radius)] bg-[var(--accent)] px-3 py-2 font-semibold text-[var(--on-accent)] disabled:opacity-50"
        >
          {log.isPending ? "Хадгалж байна…" : "Бүртгэх"}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="rounded-[var(--radius)] border border-[var(--border)] px-3 py-2"
        >
          Болих
        </button>
      </div>
    </form>
  );
}

/* --------------------------------- Catalog ---------------------------------- */

function CatalogTab({ codes, onChanged }: { codes: CodeEntry[]; onChanged: () => void }) {
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<CodeEntry | "new" | null>(null);
  const [selected, setSelected] = useState<CodeEntry | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return codes;
    return codes.filter(
      (c) =>
        c.code.toLowerCase().includes(q) ||
        c.meaning.toLowerCase().includes(q) ||
        c.cause.toLowerCase().includes(q),
    );
  }, [codes, query]);

  const del = useMutation({
    mutationFn: (id: number) => api.deleteCode({ id }),
    onSuccess: () => {
      setSelected(null);
      onChanged();
    },
    onError: () => {},
  });

  if (editing) {
    return (
      <CodeForm
        entry={editing === "new" ? null : editing}
        onDone={() => {
          setEditing(null);
          setSelected(null);
          onChanged();
        }}
        onCancel={() => setEditing(null)}
      />
    );
  }

  if (selected) {
    const fresh = codes.find((c) => c.id === selected.id) ?? selected;
    return (
      <section>
        <button type="button" onClick={() => setSelected(null)} className="py-3 text-sm text-[var(--accent)]">
          ← Каталог руу буцах
        </button>
        <CodeDetail entry={fresh} onChanged={onChanged} />
        <div className="mt-3 flex gap-2">
          <button
            type="button"
            onClick={() => setEditing(fresh)}
            className="flex-1 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-3 py-2 font-medium"
          >
            Засах
          </button>
          <button
            type="button"
            onClick={() => del.mutate(fresh.id)}
            disabled={del.isPending}
            className="flex-1 rounded-[var(--radius)] border border-[var(--fail)] px-3 py-2 font-medium text-[var(--fail)] disabled:opacity-50"
          >
            Устгах
          </button>
        </div>
      </section>
    );
  }

  return (
    <section>
      <div className="flex items-center justify-between gap-3 pt-2">
        <h1 className="text-2xl font-semibold">Кодын каталог</h1>
        <button
          type="button"
          onClick={() => setEditing("new")}
          className="rounded-[var(--radius)] bg-[var(--accent)] px-4 py-2 font-semibold text-[var(--on-accent)]"
        >
          + Шинэ код
        </button>
      </div>

      <label htmlFor="catalog-search" className="sr-only">Каталогоос хайх</label>
      <input
        id="catalog-search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Код эсвэл түлхүүр үгээр хайх…"
        className="mt-3 w-full rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-3 py-2"
      />

      {codes.length === 0 ? (
        <div className="mt-6 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-4">
          <p className="font-medium">Каталог хоосон байна.</p>
          <p className="mt-1 text-sm text-[var(--dim)]">
            Station дээр тааралддаг кодуудаа утга, шалтгаан, засах алхамтай нь энд нэмбэл хайлт
            болон log шинжилгээ тэр даруй ашиглана. «+ Шинэ код» товчоор эхлээрэй.
          </p>
        </div>
      ) : filtered.length === 0 ? (
        <p className="mt-6 text-sm text-[var(--dim)]">«{query}»-д тохирох код олдсонгүй.</p>
      ) : (
        <ul className="mt-4 space-y-2">
          {filtered.map((c) => (
            <li key={c.id}>
              <button
                type="button"
                onClick={() => setSelected(c)}
                className="flex w-full items-center gap-3 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-3 py-3 text-left"
              >
                <span className="font-mono text-lg font-bold">{c.code}</span>
                <span className="min-w-0 flex-1 truncate text-sm text-[var(--dim)]">
                  {c.meaning || "Утга оруулаагүй"}
                </span>
                <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${severityClass(c.severity)}`}>
                  {SEVERITY_LABEL[c.severity]}
                </span>
                <span className="font-mono text-xs text-[var(--dim)]">×{c.occurrences}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function CodeForm({
  entry,
  onDone,
  onCancel,
}: {
  entry: CodeEntry | null;
  onDone: () => void;
  onCancel: () => void;
}) {
  const [code, setCode] = useState(entry?.code ?? "");
  const [meaning, setMeaning] = useState(entry?.meaning ?? "");
  const [cause, setCause] = useState(entry?.cause ?? "");
  const [steps, setSteps] = useState(entry ? entry.fixSteps.join("\n") : "");
  const [severity, setSeverity] = useState<Severity>(entry?.severity ?? "warning");
  const [error, setError] = useState("");

  const save = useMutation({
    mutationFn: () =>
      api.saveCode({
        code: code.trim(),
        meaning: meaning.trim(),
        cause: cause.trim(),
        fixSteps: steps,
        severity,
      }),
    onSuccess: onDone,
    onError: () => setError("Хадгалж чадсангүй. Дахин оролдоно уу."),
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setError("");
    if (!code.trim()) {
      setError("Код оруулна уу.");
      return;
    }
    if (!meaning.trim()) {
      setError("Алдааны утгыг оруулна уу.");
      return;
    }
    save.mutate();
  };

  const inputCls =
    "w-full rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-3 py-2";

  return (
    <form onSubmit={submit}>
      <h1 className="pt-2 text-2xl font-semibold">{entry ? "Код засах" : "Шинэ код нэмэх"}</h1>
      <div className="mt-4 space-y-4">
        <div>
          <label htmlFor="cf-code" className="text-sm font-medium">Алдааны код *</label>
          <input
            id="cf-code"
            {...FIELDS.saveCode.code}
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder="жнь: E0-A1F"
            autoCapitalize="characters"
            autoCorrect="off"
            className={`${inputCls} font-mono text-lg uppercase`}
          />
        </div>
        <div>
          <label htmlFor="cf-meaning" className="text-sm font-medium">Алдааны утга *</label>
          <textarea
            id="cf-meaning"
            {...FIELDS.saveCode.meaning}
            value={meaning}
            onChange={(e) => setMeaning(e.target.value)}
            rows={2}
            placeholder="Энэ код юу гэсэн үг вэ?"
            className={inputCls}
          />
        </div>
        <div>
          <label htmlFor="cf-cause" className="text-sm font-medium">Болзошгүй шалтгаан</label>
          <textarea
            id="cf-cause"
            {...FIELDS.saveCode.cause}
            value={cause}
            onChange={(e) => setCause(e.target.value)}
            rows={2}
            placeholder="Ихэвчлэн юунаас болдог вэ?"
            className={inputCls}
          />
        </div>
        <div>
          <label htmlFor="cf-steps" className="text-sm font-medium">Засах алхам</label>
          <textarea
            id="cf-steps"
            {...FIELDS.saveCode.fixSteps}
            value={steps}
            onChange={(e) => setSteps(e.target.value)}
            rows={5}
            placeholder={"Алхам бүрийг шинэ мөрөнд бичнэ үү:\nКабель шалгах\nСамбарыг дахин суулгах\nTest дахин ажиллуулах"}
            className={inputCls}
          />
        </div>
        <div>
          <label htmlFor="cf-severity" className="text-sm font-medium">Хүндрэлийн зэрэг</label>
          <select
            id="cf-severity"
            value={severity}
            onChange={(e) => setSeverity(e.target.value as Severity)}
            className={inputCls}
          >
            <option value="info">Мэдээлэл</option>
            <option value="warning">Анхааруулга</option>
            <option value="critical">Ноцтой</option>
          </select>
        </div>
      </div>
      {error && (
        <p role="alert" className="mt-3 text-sm text-[var(--fail)]">{error}</p>
      )}
      <div className="mt-5 flex gap-2">
        <button
          type="submit"
          disabled={save.isPending}
          className="flex-1 rounded-[var(--radius)] bg-[var(--accent)] px-4 py-3 font-semibold text-[var(--on-accent)] disabled:opacity-50"
        >
          {save.isPending ? "Хадгалж байна…" : "Хадгалах"}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-4 py-3"
        >
          Болих
        </button>
      </div>
    </form>
  );
}

/* --------------------------------- Analysis --------------------------------- */

function AnalysisTab({ data, onChanged }: { data: State; onChanged: () => void }) {
  const [showLogForm, setShowLogForm] = useState(false);
  const del = useMutation({
    mutationFn: (id: number) => api.deleteOccurrence({ id }),
    onSuccess: onChanged,
    onError: () => {},
  });
  const { stats } = data;

  return (
    <section>
      <h1 className="pt-2 text-2xl font-semibold">Дүн шинжилгээ</h1>

      <div className="mt-4 grid grid-cols-3 gap-2">
        <StatTile label="Каталогт код" value={stats.totalCodes} />
        <StatTile label="Нийт гэмтэл" value={stats.totalFailures} />
        <StatTile label="Өнөөдрийн" value={stats.todayFailures} />
      </div>

      <button
        type="button"
        onClick={() => setShowLogForm((v) => !v)}
        aria-expanded={showLogForm}
        className="mt-4 w-full rounded-[var(--radius)] bg-[var(--accent)] px-4 py-3 font-semibold text-[var(--on-accent)]"
      >
        + Гэмтэл бүртгэх
      </button>
      {showLogForm && (
        <OccurrenceForm
          initialCode=""
          onDone={() => {
            setShowLogForm(false);
            onChanged();
          }}
          onCancel={() => setShowLogForm(false)}
        />
      )}

      {stats.topCodes.length > 0 ? (
        <>
          <h2 className="mt-6 text-sm font-semibold tracking-wider text-[var(--dim)] uppercase">
            Хамгийн их гардаг кодууд
          </h2>
          <div className="mt-2 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-2">
            <ResponsiveContainer width="100%" height={Math.max(120, stats.topCodes.length * 44)}>
              <BarChart data={stats.topCodes} layout="vertical" margin={{ left: 8, right: 16 }}>
                <CartesianGrid horizontal={false} stroke="var(--border)" />
                <XAxis type="number" allowDecimals={false} tick={{ fill: "var(--dim)", fontSize: 12 }} />
                <YAxis
                  type="category"
                  dataKey="code"
                  width={86}
                  tick={{ fill: "var(--text)", fontSize: 12, fontFamily: "var(--font-mono)" }}
                />
                <Tooltip
                  formatter={(value) => [`${value ?? 0} удаа`, "Гэмтэл"]}
                  contentStyle={{
                    background: "var(--surface)",
                    border: "1px solid var(--border)",
                    color: "var(--text)",
                  }}
                />
                <Bar dataKey="count" fill="var(--accent)" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </>
      ) : (
        <p className="mt-6 text-sm text-[var(--dim)]">
          Гэмтэл бүртгэгдээгүй байгаа тул шинжилгээ хоосон байна. Гэмтэл гарах бүрд бүртгэвэл
          хамгийн их давтагддаг кодууд энд харагдана.
        </p>
      )}

      {stats.stations.length > 0 && (
        <>
          <h2 className="mt-6 text-sm font-semibold tracking-wider text-[var(--dim)] uppercase">
            Station-аар
          </h2>
          <ul className="mt-2 divide-y divide-[var(--border)] rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)]">
            {stats.stations.map((s) => (
              <li key={s.station} className="flex items-center justify-between px-3 py-2">
                <span className="font-mono">{s.station}</span>
                <span className="font-mono text-sm text-[var(--dim)]">{s.count} гэмтэл</span>
              </li>
            ))}
          </ul>
        </>
      )}

      {data.recent.length > 0 && (
        <>
          <h2 className="mt-6 text-sm font-semibold tracking-wider text-[var(--dim)] uppercase">
            Сүүлийн гэмтлүүд
          </h2>
          <ul className="mt-2 space-y-2">
            {data.recent.map((o) => (
              <li
                key={o.id}
                className="flex items-start gap-3 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-3 py-2"
              >
                <div className="min-w-0 flex-1">
                  <p className="font-mono font-bold">
                    {o.rawCode}
                    {o.codeId === null && (
                      <span className="ml-2 text-xs font-normal text-[var(--fail)]">каталогт байхгүй</span>
                    )}
                  </p>
                  <p className="truncate text-sm text-[var(--dim)]">
                    {[o.station, o.unitSn, o.note].filter(Boolean).join(" · ") || "—"}
                  </p>
                  <p className="font-mono text-xs text-[var(--dim)]">{fmtDate(o.occurredAt)}</p>
                </div>
                <button
                  type="button"
                  aria-label={`${o.rawCode} бүртгэлийг устгах`}
                  onClick={() => del.mutate(o.id)}
                  disabled={del.isPending}
                  className="px-2 text-[var(--dim)] disabled:opacity-50"
                >
                  ✕
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

function StatTile({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-3 py-3 text-center">
      <p className="font-mono text-2xl font-bold">{value}</p>
      <p className="mt-0.5 text-xs text-[var(--dim)]">{label}</p>
    </div>
  );
}
