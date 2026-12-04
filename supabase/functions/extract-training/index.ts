// extract-training: reads numbers from training screenshots (Apple Fitness first) with Claude vision.
// Input:  { images: [{ media_type: "image/jpeg", data: <base64> }], today: "YYYY-MM-DD" }
// Output: { images: ImageExtraction[] }  (same order as input; shape in src/domain/training/extraction.ts)
// Images are already re-encoded in the browser (no EXIF). Nothing is stored here.
import Anthropic from "npm:@anthropic-ai/sdk";
import { createClient } from "npm:@supabase/supabase-js@2";

const MODEL = "claude-opus-5-5";
const MAX_IMAGES = 6;
const MAX_B64 = 4_000_000; // ~3 MB per image after browser compression

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const num = { type: ["number", "null"] };
const int = { type: ["integer", "null"] };
const str = { type: ["string", "null"] };

const SESSION_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["date", "start_time", "activity", "distance_km", "distance_unit", "duration_seconds", "avg_pace_seconds", "avg_hr", "cadence", "elevation_m", "kcal", "splits"],
  properties: {
    date: { ...str, description: "Workout date as YYYY-MM-DD" },
    start_time: { ...str, description: "Start time HH:MM (24h) if visible" },
    activity: { type: ["string", "null"], enum: ["easy", "long", "tempo", "intervals", "walk", "other", null], description: "walk for any walking workout; easy for a plain run unless clearly long/tempo/intervals" },
    distance_km: { ...num, description: "Distance as shown, as a number (in the unit given by distance_unit)" },
    distance_unit: { type: ["string", "null"], enum: ["km", "mi", null] },
    duration_seconds: { ...int, description: "Workout/moving time in seconds (1:23:45 -> 5025)" },
    avg_pace_seconds: { ...int, description: "Average pace in seconds per distance_unit (9'15\" -> 555)" },
    avg_hr: int,
    cadence: int,
    elevation_m: { ...int, description: "Elevation gain in metres (convert ft x 0.3048)" },
    kcal: { ...int, description: "Active kilocalories if shown, else total" },
    splits: {
      type: ["array", "null"],
      items: {
        type: "object",
        additionalProperties: false,
        required: ["km", "time_seconds", "pace_seconds", "hr"],
        properties: { km: num, time_seconds: int, pace_seconds: int, hr: int },
      },
    },
  },
};

const OUTPUT_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["is_map", "sessions"],
  properties: {
    is_map: { type: "boolean", description: "True if the image is mainly a route map" },
    sessions: { type: "array", items: SESSION_SCHEMA },
  },
};

const SYSTEM = `You read numbers from screenshots of running/walking workouts so a runner can log training.
Most screenshots come from the iPhone Fitness app (Apple Watch workouts):
- Summary screen: workout type (Outdoor Walk / Outdoor Run), date and time range, Workout Time, Distance, Active/Total Kilocalories, Avg. Pace, Avg. Heart Rate, Elevation Gain, Avg. Cadence.
- Splits screen: per-km (or per-mile) time, pace and heart rate.
- Map screen: the route. Set is_map=true; still return any numbers printed on it.
Formats: pace like 9'15"/km, time like 1:23:45, distance like 8.42KM. Strava, Nike Run Club, Garmin and other apps also appear.
Rules:
- Return exactly what is visible. Use null for anything you cannot see; never guess or compute values that are not shown.
- One workout per image normally gives one session. A list of several workouts (e.g. a weekly history) gives one session per row.
- An image with no workout data gives sessions: [].
- Dates: resolve relative labels ("Today", "Yesterday", weekday names) against the provided today's date; assume the most recent past date.
- Report distance in the unit shown and set distance_unit; pace is per that unit.`;

const MI = 1.609344;

type Session = Record<string, unknown> & { distance_unit?: string | null; distance_km?: number | null; avg_pace_seconds?: number | null; splits?: { km: number | null; pace_seconds: number | null }[] | null };

function normalise(s: Session) {
  const miles = s.distance_unit === "mi";
  const out: Record<string, unknown> = { ...s };
  delete out.distance_unit;
  if (miles) {
    if (typeof s.distance_km === "number") out.distance_km = Math.round(s.distance_km * MI * 100) / 100;
    if (typeof s.avg_pace_seconds === "number") out.avg_pace_seconds = Math.round(s.avg_pace_seconds / MI);
    if (Array.isArray(s.splits)) out.splits = s.splits.map((x) => ({ ...x, km: x.km == null ? null : Math.round(x.km * MI * 100) / 100, pace_seconds: x.pace_seconds == null ? null : Math.round(x.pace_seconds / MI) }));
  }
  if (typeof out.distance_km === "number" && (out.distance_km as number) <= 0) out.distance_km = null;
  return out;
}

const anthropic = new Anthropic(); // reads ANTHROPIC_API_KEY (Supabase secret)

async function extractOne(img: { media_type: string; data: string }, today: string) {
  const response = await anthropic.beta.messages.create({
    model: MODEL,
    max_tokens: 8000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: "low", format: { type: "json_schema", schema: OUTPUT_SCHEMA } },
    system: SYSTEM,
    messages: [{
      role: "user",
      content: [
        { type: "image", source: { type: "base64", media_type: "image/jpeg", data: img.data } },
        { type: "text", text: `Today's date is ${today}. Extract the workout data from this screenshot.` },
      ],
    }],
  } as never) as unknown as { stop_reason: string; content: { type: string; text?: string }[] };

  if (response.stop_reason === "refusal") return { is_map: false, sessions: [] };
  const text = response.content.find((b) => b.type === "text")?.text;
  if (!text) return { is_map: false, sessions: [] };
  const parsed = JSON.parse(text) as { is_map: boolean; sessions: Session[] };
  return { is_map: !!parsed.is_map, sessions: (parsed.sessions ?? []).map(normalise) };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
  try {
    // Only runners (linked participants) and admins may use the extractor.
    const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } },
    });
    const { data: userData } = await supabase.auth.getUser();
    const uid = userData.user?.id;
    if (!uid) return json({ error: "Not signed in" }, 401);
    const { data: me } = await supabase.from("participants").select("id").eq("auth_user_id", uid).or("runner_id.not.is.null,is_admin.eq.true").limit(1);
    if (!me?.length) return json({ error: "Only runners and admins can log training" }, 403);

    const body = await req.json() as { images?: { media_type: string; data: string }[]; today?: string };
    const images = body.images ?? [];
    if (!images.length || images.length > MAX_IMAGES) return json({ error: `Send 1–${MAX_IMAGES} images` }, 400);
    if (images.some((i) => typeof i.data !== "string" || i.data.length > MAX_B64)) return json({ error: "Image too large" }, 400);
    const today = /^\d{4}-\d{2}-\d{2}$/.test(body.today ?? "") ? body.today! : new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);

    const results = await Promise.all(images.map((img) => extractOne(img, today).catch((e) => {
      console.error("extract failed", e instanceof Anthropic.APIError ? `${e.status} ${e.message}` : e);
      return { is_map: false, sessions: [], error: true };
    })));
    return json({ images: results });
  } catch (e) {
    console.error(e);
    return json({ error: "Extraction failed" }, 500);
  }
});
