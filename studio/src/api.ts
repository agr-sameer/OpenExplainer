export type Step = { kind: string; title: string; status: string; seconds: number; detail: string; live: string; at?: number };
export type Job = {
  id: string; kind: string; project?: string | null; status: string; message: string; progress: number; result: any;
  created?: number; elapsed?: number; steps?: Step[]; log?: { t: number; level: string; text: string }[];
  totals?: { label: string; seconds: number }[]; warnings?: string[]; error?: { message: string; hint: string; detail: string } | null;
};

/** An error in words for people: what happened, what to do, and the technical details if wanted. */
export class AppError extends Error {
  constructor(message: string, public hint = "", public detail = "") { super(message); }
}

export async function api<T = any>(path: string, body?: unknown, method?: string): Promise<T> {
  const form = body instanceof FormData;
  let r: Response;
  try {
    r = await fetch("/api" + path, {
      method: method ?? (body === undefined ? "GET" : "POST"),
      headers: { "X-OpenExplainer": "1", ...(body === undefined || form ? {} : { "Content-Type": "application/json" }) },
      body: body === undefined ? undefined : form ? (body as FormData) : JSON.stringify(body),
    });
  } catch (e) {
    throw new AppError("The app's server is not answering.", "Check that the black window running OpenExplainer is still open.", String(e));
  }
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new AppError(typeof data.detail === "string" ? data.detail : r.statusText, data.hint ?? "", data.more ?? "");
  return data as T;
}

export async function follow(job: Job, onUpdate: (j: Job) => void): Promise<any> {
  let lost = 0;
  for (;;) {
    onUpdate(job);
    if (job.status === "done") return job.result;
    if (job.status === "stopped") return null;
    if (job.status === "error") throw new AppError(job.error?.message ?? job.message, job.error?.hint ?? "", job.error?.detail ?? "");
    await new Promise((r) => setTimeout(r, 1000));
    try {
      job = await api<Job>("/jobs/" + job.id);
      lost = 0;
    } catch (e) {
      if (++lost > 5) throw e; // one missed poll is not a failed job
    }
  }
}

export const seconds = (s = 0) => (s < 60 ? `${s < 10 ? s.toFixed(1) : Math.round(s)}s` : `${Math.floor(s / 60)}m ${Math.round(s % 60)}s`);
