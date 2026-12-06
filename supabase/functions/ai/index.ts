// Hybrid Athlete · AI proxy (Supabase Edge Function, Deno)
//
// The app sends one request (a task + the context it needs); this function:
//   1. checks the caller is signed in (their own Supabase session)
//   2. takes one request from their quota (15/hour, 40/day — see the ai_quota migration)
//   3. asks Claude for a structured answer (JSON schema per task) and checks its shape
//   4. returns it. The app validates it again against your program and shows every change as a
//      proposal you accept or reject — nothing is ever changed automatically.
// The Anthropic key lives only in Supabase secrets (ANTHROPIC_API_KEY). Request content is never logged.
import Anthropic from "npm:@anthropic-ai/sdk@1.12.0";
import { createClient } from "npm:@supabase/supabase-js@2.119.2";

const MODEL = Deno.env.get("AI_MODEL") ?? "claude-opus-5-5";
const MAX_TOKENS = 16000; // hard cap per request
const MAX_BODY = 300_000; // bytes
const ORIGINS = (Deno.env.get("AI_ALLOWED_ORIGINS") ?? "https://ljcuneo.github.io").split(",").map((s) => s.trim()).filter(Boolean);
// Anthropic's server-side fallback re-runs a request the model declines on another model. Set AI_FALLBACKS=off to disable.
const FALLBACKS = (Deno.env.get("AI_FALLBACKS") ?? "default") !== "off";

const anthropic = new Anthropic({
  apiKey: Deno.env.get("ANTHROPIC_API_KEY") ?? "",
  baseURL: Deno.env.get("ANTHROPIC_BASE_URL") || undefined, // local tests only (mock server)
  timeout: 140_000,
  maxRetries: 1,
});

/* ---------- vocabulary (mirrors js/library.js) ---------- */
const MUSCLES = ["chest", "lats", "upperback", "traps", "reardelts", "frontdelts", "sidedelts", "rotatorcuff", "triceps", "biceps", "forearms", "abs", "obliques", "lowerback", "glutes", "quads", "hamstrings", "adductors", "abductors", "calves", "hipflexors"];
const PATTERNS = ["hpush", "vpush", "dip", "hpull", "vpull", "hinge", "squat", "lunge", "bridge", "kneeflex", "kneeext", "calf", "abduct", "adduct", "carry", "grip", "antiext", "antirot", "antilat", "rotation", "flexion", "shoulder", "arms", "power", "cardio"];
const EQUIP = ["barbell", "dumbbell", "kettlebell", "cable", "machine", "bench", "pullupbar", "dipbar", "rings", "band", "bodyweight", "landmine", "trapbar", "abwheel", "box", "ghd", "medball", "plate", "towel", "erg"];
const SPORTS = ["surf", "soccer", "climb", "grip", "run"];
const TAGS = ["seated", "standing", "bentover", "chestsupported", "supported", "unilateral", "halfkneeling", "technical", "jumping", "deepknee", "spinal", "overhead", "backbuilder", "explosive", "machine", "gymfriendly"];

/* ---------- JSON schemas (structured outputs: every object closed, optional = nullable) ---------- */
const S = { type: "string" }, I = { type: "integer" }, B = { type: "boolean" };
const N = (t: unknown) => ({ anyOf: [t, { type: "null" }] });
const arr = (items: unknown) => ({ type: "array", items });
const obj = (props: Record<string, unknown>) => ({ type: "object", additionalProperties: false, required: Object.keys(props), properties: props });
const en = (values: (string | number)[]) => ({ enum: values });
const NEW_EX = obj({
  name: S, primary_muscles: arr(en(MUSCLES)), secondary_muscles: arr(en(MUSCLES)), patterns: arr(en(PATTERNS)),
  equipment_any_of: arr(en(EQUIP)), also_needs: arr(en(EQUIP)), kind: en(["load", "bw", "carry", "hold"]), role: en(["main", "acc"]),
  fatigue: en(["low", "med", "high"]), lower_back: en([0, 1, 2]), sports: arr(en(SPORTS)), tags: arr(en(TAGS)), cue: S,
});
const CHANGE = obj({
  type: en(["add", "remove", "swap", "edit", "edit_day"]),
  day: S, // day id
  target: N(S), // existing exercise id (remove / swap / edit)
  exercise: N(S), // library id to add or swap in
  new_exercise: N(NEW_EX), // only when nothing in the library fits
  sets: N(I), reps: N(S), rest: N(I),
  day_name: N(S), day_focus: N(S),
  rationale: S, tradeoff: S,
});
const SCHEMAS: Record<string, unknown> = {
  ask: obj({ summary: S, changes: arr(CHANGE) }),
  review: obj({ summary: S, findings: arr(obj({ area: en(["balance", "volume", "lower_back", "recovery", "constraints", "other"]), severity: en(["info", "warn", "issue"]), text: S, fixes: arr(CHANGE) })) }),
  swap: obj({ ranking: arr(obj({ exercise: S, why: S, tradeoff: S })), suggestion: N(obj({ new_exercise: NEW_EX, why: S, tradeoff: S })) }),
  build: obj({ summary: S, days: arr(obj({ name: S, focus: S, duration: S, weekdays: arr(I), exercises: arr(obj({ exercise: N(S), new_exercise: N(NEW_EX), sets: I, reps: S, rest: N(I), rationale: S })) })), notes: S }),
  import: obj({
    days: arr(obj({ name: S, focus: N(S), exercises: arr(obj({ source: S, exercise: N(S), new_exercise: N(NEW_EX), sets: N(I), reps: N(S), rest: N(I), unsure: B, note: N(S) })) })),
    emoms: arr(obj({ name: S, rounds: I, stations: arr(obj({ name: S, target: S, exercise: N(S) })) })),
    warnings: arr(S),
  }),
};
const EFFORT: Record<string, string> = { ask: "medium", review: "medium", swap: "low", build: "medium", import: "low" };

/* ---------- prompts ---------- */
const SYSTEM = `You are the coaching assistant inside Hybrid Athlete, a strength and conditioning log used on a phone.
You never change anything yourself: everything you return is shown to the person as proposals they accept or reject one by one.

Rules:
- The Training Profile in the context belongs to the person you are helping. Respect their goals, sports, equipment and every rule. A rule marked hard (or worded "never", "no", "must", "only") is absolute: never propose something that breaks it. If a request conflicts with a rule, don't do it and say why in the summary.
- Use exercises from the provided library by their exact id. Only use new_exercise when nothing in the library fits, and fill every field of it honestly.
- Use day ids and exercise ids exactly as they appear in the context.
- Every change needs a short, concrete rationale (1–2 plain sentences): the muscles and movement pattern it covers, the equipment, its fatigue cost (especially lower-back load), how it fits their sports and week (for example the day before a game), and how it respects their rules. Then a trade-off: what they give up.
- No studies, citations, statistics or invented facts. If you rely on a training principle, state it plainly (e.g. "a chest-supported row removes lower-back fatigue, so the lats can be pushed harder").
- Keep it minimal and practical: only the changes the request needs, simple setups that work in a busy gym, sets 1–10, reps as short text like "8–10" or "30 sec".`;
const TASK: Record<string, string> = {
  ask: `TASK: ask. The person's request is in "request". "scope" says whether it is about one day ("day") or the whole program ("program"). Propose the smallest set of changes that does what they asked. Use type "edit" with sets/reps/rest for load changes (e.g. a lighter week), "swap" to replace an exercise (target = current id, exercise = new id), "add"/"remove" for exercises, "edit_day" for a day's name or focus. Put a one-paragraph plain summary in "summary".`,
  review: `TASK: review. Critique the whole program for this person: balance by muscle group and movement pattern, weekly hard sets per muscle (count them from the program), lower-back load across the week, recovery before their sports days, and any rule violations. Return 3–8 findings ordered by importance, each with severity and, where useful, concrete fixes (changes). Be honest: if something is good, say so in an "info" finding.`,
  swap: `TASK: swap. "original" is the exercise being replaced in day "day"; "candidates" are alternatives ranked by the app's rule engine (with its reasons). Re-rank the best 3–5 candidates for this person and explain each in "why" and "tradeoff" (use candidate ids). If — and only if — a clearly better option is missing from the candidates and library, describe it in "suggestion" as a new_exercise; otherwise suggestion is null.`,
  build: `TASK: build. Write a starter program from "answers" (the person's onboarding answers) and their Training Profile. Use their days per week and session length. Each day: a clear name, focus, duration, the weekdays it fits on (0 = Monday … 6 = Sunday), and 4–7 exercises with sets, reps, rest (seconds or null for default) and a one-sentence rationale each. Respect equipment and every rule. Summarise the plan and how to progress in "summary" and "notes".`,
  import: `TASK: import. "source_text" is a workout plan the person pasted or uploaded (any format: notes, CSV, a coach's PDF text). Turn it into days and EMOMs. Map every exercise to a library id when you're confident; if it's ambiguous set unsure = true and explain in note; if nothing in the library matches, give exercise = null and a new_exercise. Keep "source" as the original text for each exercise. Put anything you couldn't use in "warnings". Don't invent exercises that aren't in the source.`,
};

/* ---------- helpers ---------- */
function cors(origin: string | null) {
  const ok = origin && ORIGINS.includes(origin);
  return { "Access-Control-Allow-Origin": ok ? origin! : ORIGINS[0], "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info", "Access-Control-Allow-Methods": "POST, OPTIONS", "Vary": "Origin" };
}
function reply(status: number, body: unknown, origin: string | null) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors(origin), "Content-Type": "application/json" } });
}
// light structural check of Claude's answer (the app does the full validation against the program)
function shapeOk(task: string, r: any): boolean {
  if (!r || typeof r !== "object") return false;
  switch (task) {
    case "ask": return typeof r.summary === "string" && Array.isArray(r.changes);
    case "review": return typeof r.summary === "string" && Array.isArray(r.findings);
    case "swap": return Array.isArray(r.ranking);
    case "build": return typeof r.summary === "string" && Array.isArray(r.days);
    case "import": return Array.isArray(r.days) && Array.isArray(r.emoms) && Array.isArray(r.warnings);
  }
  return false;
}

Deno.serve(async (req) => {
  const origin = req.headers.get("Origin");
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors(origin) });
  if (req.method !== "POST") return reply(405, { error: "method" }, origin);
  if (origin && !ORIGINS.includes(origin)) return reply(403, { error: "origin" }, origin);
  if (!Deno.env.get("ANTHROPIC_API_KEY")) return reply(503, { error: "not_configured" }, origin);

  const raw = await req.text();
  if (raw.length > MAX_BODY) return reply(413, { error: "too_large" }, origin);
  let body: any;
  try { body = JSON.parse(raw) } catch { return reply(400, { error: "bad_request" }, origin) }
  const task = String(body?.task ?? "");
  if (!SCHEMAS[task]) return reply(400, { error: "bad_task" }, origin);

  // 1. who is calling (their own session token)
  const auth = req.headers.get("Authorization") ?? "";
  const apikey = req.headers.get("apikey") ?? Deno.env.get("SUPABASE_ANON_KEY") ?? "";
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, apikey, { global: { headers: { Authorization: auth } }, auth: { persistSession: false, autoRefreshToken: false } });
  const { data: u } = await sb.auth.getUser();
  if (!u?.user) return reply(401, { error: "signed_out" }, origin);

  // 2. quota
  const { data: reqId, error: qErr } = await sb.rpc("ai_take_quota", { p_task: task });
  if (qErr) return qErr.message?.includes("rate_limited") ? reply(429, { error: "rate_limited", detail: qErr.details ?? "" }, origin) : reply(500, { error: "quota" }, origin);
  const finish = (status: string, inTok = 0, outTok = 0, model = MODEL) => sb.rpc("ai_finish", { p_id: reqId, p_status: status, p_input_tokens: inTok, p_output_tokens: outTok, p_model: model });

  // 3. ask Claude
  const ctx = { ...body.context, task: undefined };
  const userText = `${TASK[task]}\n\nContext (JSON):\n${JSON.stringify(ctx)}`;
  try {
    const msg: any = await anthropic.beta.messages.create({
      model: MODEL,
      max_tokens: MAX_TOKENS,
      system: SYSTEM,
      messages: [{ role: "user", content: userText }],
      output_config: { effort: EFFORT[task], format: { type: "json_schema", schema: SCHEMAS[task] } },
      ...(FALLBACKS ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" } : {}),
    } as any);
    const usage = { input: msg.usage?.input_tokens ?? 0, output: msg.usage?.output_tokens ?? 0 };
    if (msg.stop_reason === "refusal") { await finish("refused", usage.input, usage.output, msg.model); return reply(422, { error: "refused" }, origin) }
    if (msg.stop_reason === "max_tokens") { await finish("too_long", usage.input, usage.output, msg.model); return reply(502, { error: "too_long" }, origin) }
    const text = [...(msg.content ?? [])].reverse().find((b: any) => b.type === "text")?.text ?? "";
    let result: unknown;
    try { result = JSON.parse(text) } catch { await finish("bad_json", usage.input, usage.output, msg.model); return reply(502, { error: "bad_output" }, origin) }
    if (!shapeOk(task, result)) { await finish("bad_shape", usage.input, usage.output, msg.model); return reply(502, { error: "bad_output" }, origin) }
    await finish("ok", usage.input, usage.output, msg.model);
    return reply(200, { ok: true, task, model: msg.model, result, usage }, origin);
  } catch (e) {
    const status = e instanceof Anthropic.RateLimitError ? "busy" : e instanceof Anthropic.APIConnectionError ? "unreachable" : e instanceof Anthropic.APIError ? `api_${e.status}` : "error";
    console.error("ai", task, status, e instanceof Anthropic.APIError ? e.type : String(e).slice(0, 120));
    await finish(status);
    return reply(status === "busy" ? 503 : 502, { error: status === "busy" ? "busy" : "upstream" }, origin);
  }
});
