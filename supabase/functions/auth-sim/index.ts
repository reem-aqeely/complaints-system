// =====================================================================
// Edge Function: auth-sim
// Two sign-in methods that do not use a password:
//   1) Nafath (national single sign-on) — SIMULATED, as the brief allows:
//      the user enters a national ID / Iqama, the site shows a number and
//      the user picks the same number in the (simulated) Nafath app.
//   2) SMS one-time code — sent and checked by Twilio Verify when the
//      secrets TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN and
//      TWILIO_VERIFY_SERVICE_SID are set. Without them (e.g. a local copy)
//      it falls back to a simulated SMS shown on screen.
// After a successful check it issues a REAL Supabase session by generating
// a one-time magic-link token that the browser exchanges with verifyOtp().
//
// Actions (POST JSON { action, ... }):
//   nafath_init    { national_id }          -> { request_id, number, options, expires_in }
//   nafath_confirm { request_id, number }   -> { token_hash, is_new }
//   phone_init     { phone, lang }          -> { request_id, phone, expires_in, delivery: 'sms'|'simulated', simulated_code? }
//   phone_confirm  { request_id, code }     -> { token_hash, is_new }
// =====================================================================
import { admin, cors } from "../_shared/admin.ts";

const NAFATH_TTL_SECONDS = 180;
const PHONE_TTL_SECONDS = 300;
const TWILIO_TTL_SECONDS = 600; // Twilio Verify codes are valid for 10 minutes
const MAX_ATTEMPTS = 5;
const MAX_CHALLENGES_PER_10_MIN = 5;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
const fail = (code: string, status = 400) => json({ error: code }, status);

class AppError extends Error {}

async function sha256(text: string) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

function randomInt(min: number, max: number) {
  const [x] = crypto.getRandomValues(new Uint32Array(1));
  return min + (x % (max - min + 1));
}

function normalizePhone(raw: string) {
  const p = String(raw || "").replace(/[\s\-()]/g, "");
  if (/^05\d{8}$/.test(p)) return "+966" + p.slice(1);
  if (/^9665\d{8}$/.test(p)) return "+" + p;
  if (/^\+\d{8,15}$/.test(p)) return p;
  if (/^00\d{8,15}$/.test(p)) return "+" + p.slice(2);
  return null;
}

async function createChallenge(method: string, identifier: string, code: string, ttl: number) {
  const since = new Date(Date.now() - 10 * 60 * 1000).toISOString();
  const { count } = await admin.from("auth_challenges")
    .select("id", { count: "exact", head: true })
    .eq("identifier", identifier).gte("created_at", since);
  if ((count ?? 0) >= MAX_CHALLENGES_PER_10_MIN) throw new AppError("RATE_LIMITED");

  const id = crypto.randomUUID();
  const { error } = await admin.from("auth_challenges").insert({
    id, method, identifier,
    code_hash: await sha256(`${id}:${code}`),
    expires_at: new Date(Date.now() + ttl * 1000).toISOString(),
  });
  if (error) throw error;
  return id;
}

async function consumeChallenge(id: string, method: string, code: string) {
  const { data: ch } = await admin.from("auth_challenges").select("*").eq("id", id).eq("method", method).maybeSingle();
  if (!ch || ch.consumed_at || new Date(ch.expires_at) < new Date()) throw new AppError("CHALLENGE_EXPIRED");
  if (ch.attempts >= MAX_ATTEMPTS) throw new AppError("TOO_MANY_ATTEMPTS");
  if ((await sha256(`${id}:${code}`)) !== ch.code_hash) {
    await admin.from("auth_challenges").update({ attempts: ch.attempts + 1 }).eq("id", id);
    throw new AppError("WRONG_CODE");
  }
  await admin.from("auth_challenges").update({ consumed_at: new Date().toISOString() }).eq("id", id);
  return ch;
}

// Issue a one-time token that the browser exchanges for a real session
async function tokenFor(userId: string) {
  const { data: u, error: e1 } = await admin.auth.admin.getUserById(userId);
  if (e1 || !u?.user?.email) throw e1 ?? new AppError("USER_NOT_FOUND");
  const { data, error } = await admin.auth.admin.generateLink({ type: "magiclink", email: u.user.email });
  if (error) throw error;
  return data.properties.hashed_token;
}

async function assertActive(profileId: string) {
  const { data } = await admin.from("profiles").select("is_active").eq("id", profileId).single();
  if (!data?.is_active) throw new AppError("ACCOUNT_DISABLED");
}

// ---------------------------------------------------------------- Nafath
async function nafathInit(body: Record<string, string>) {
  const nid = String(body.national_id || "").trim();
  if (!/^[12]\d{9}$/.test(nid)) throw new AppError("INVALID_NATIONAL_ID");
  const { data: person } = await admin.from("sim_nafath_registry").select("national_id").eq("national_id", nid).maybeSingle();
  if (!person) throw new AppError("NAFATH_NOT_FOUND");

  const number = randomInt(10, 99);
  const options = new Set([number]);
  while (options.size < 3) options.add(randomInt(10, 99));
  const request_id = await createChallenge("nafath", nid, String(number), NAFATH_TTL_SECONDS);
  return {
    request_id,
    number,
    options: [...options].sort(() => Math.random() - 0.5),
    expires_in: NAFATH_TTL_SECONDS,
  };
}

async function nafathConfirm(body: Record<string, string>) {
  const ch = await consumeChallenge(String(body.request_id), "nafath", String(body.number));
  const nid = ch.identifier;
  const { data: person } = await admin.from("sim_nafath_registry").select("*").eq("national_id", nid).single();

  const { data: existing } = await admin.from("profiles").select("id, identity_verified")
    .eq("id_number", nid).in("id_type", ["national_id", "iqama"]).maybeSingle();

  if (existing) {
    await assertActive(existing.id);
    if (!existing.identity_verified) {
      // Nafath verification upgrades an account that was created with email/phone
      await admin.from("profiles").update({
        identity_verified: true, full_name: person.full_name_ar, id_type: person.id_type,
      }).eq("id", existing.id);
    }
    return { token_hash: await tokenFor(existing.id), is_new: false };
  }

  const { data: created, error } = await admin.auth.admin.createUser({
    email: `nafath-${nid}@nafath.sim.local`,
    email_confirm: true,
    app_metadata: { auth_method: "nafath", identity_verified: true },
    user_metadata: {
      full_name: person.full_name_ar,
      id_type: person.id_type,
      id_number: nid,
      beneficiary_type: person.id_type === "iqama" ? "resident" : "citizen",
      nationality: person.nationality,
    },
  });
  if (error) throw error;
  // Auth writes app_metadata after the insert trigger has run, so stamp the profile here
  await stampProfile(created.user.id, { auth_method: "nafath", identity_verified: true });
  return { token_hash: await tokenFor(created.user.id), is_new: true };
}

async function stampProfile(id: string, patch: Record<string, unknown>) {
  const { error } = await admin.from("profiles").update(patch).eq("id", id);
  if (error) throw error;
}

// ---------------------------------------------------------- Twilio Verify
const twilio = {
  sid: Deno.env.get("TWILIO_ACCOUNT_SID"),
  token: Deno.env.get("TWILIO_AUTH_TOKEN"),
  service: Deno.env.get("TWILIO_VERIFY_SERVICE_SID"),
};
const twilioEnabled = Boolean(twilio.sid && twilio.token && twilio.service);

// POST form data to the Verify API; returns the JSON body or throws an AppError
async function twilioPost(path: "Verifications" | "VerificationCheck", params: Record<string, string>) {
  let res: Response;
  try {
    res = await fetch(`https://verify.twilio.com/v2/Services/${twilio.service}/${path}`, {
      method: "POST",
      headers: {
        Authorization: "Basic " + btoa(`${twilio.sid}:${twilio.token}`),
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams(params),
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw new AppError("SMS_UNAVAILABLE");
  }
  const data = await res.json().catch(() => ({}));
  if (res.ok) return data;
  // https://www.twilio.com/docs/api/errors
  console.error("Twilio", path, res.status, data?.code, data?.message);
  switch (data?.code) {
    case 60200: case 21211: case 21614: throw new AppError("INVALID_PHONE");
    case 60203: case 20429: throw new AppError("RATE_LIMITED");
    case 60202: throw new AppError("TOO_MANY_ATTEMPTS");
    case 20404: throw new AppError("CHALLENGE_EXPIRED");
    case 21608: throw new AppError("SMS_TRIAL_UNVERIFIED");
    case 60410: case 60605: case 21408: throw new AppError("SMS_COUNTRY_BLOCKED");
    default: throw new AppError("SMS_UNAVAILABLE");
  }
}

// ----------------------------------------------------------------- Phone
async function phoneInit(body: Record<string, string>) {
  const phone = normalizePhone(body.phone);
  if (!phone) throw new AppError("INVALID_PHONE");

  if (twilioEnabled) {
    // Our own record keeps the rate limit, attempts and expiry; Twilio owns the code
    const unguessable = crypto.randomUUID();
    const request_id = await createChallenge("phone", phone, unguessable, TWILIO_TTL_SECONDS);
    await twilioPost("Verifications", { To: phone, Channel: "sms", Locale: body.lang === "en" ? "en" : "ar" });
    return { request_id, phone, expires_in: TWILIO_TTL_SECONDS, delivery: "sms" };
  }

  const code = String(randomInt(0, 999999)).padStart(6, "0");
  const request_id = await createChallenge("phone", phone, code, PHONE_TTL_SECONDS);
  return { request_id, phone, simulated_code: code, expires_in: PHONE_TTL_SECONDS, delivery: "simulated" };
}

// Check the code with Twilio, using our record for expiry and attempt limits
async function consumeTwilioChallenge(id: string, code: string) {
  const { data: ch } = await admin.from("auth_challenges").select("*").eq("id", id).eq("method", "phone").maybeSingle();
  if (!ch || ch.consumed_at || new Date(ch.expires_at) < new Date()) throw new AppError("CHALLENGE_EXPIRED");
  if (ch.attempts >= MAX_ATTEMPTS) throw new AppError("TOO_MANY_ATTEMPTS");
  const check = await twilioPost("VerificationCheck", { To: ch.identifier, Code: code });
  if (check.status !== "approved") {
    await admin.from("auth_challenges").update({ attempts: ch.attempts + 1 }).eq("id", id);
    throw new AppError("WRONG_CODE");
  }
  await admin.from("auth_challenges").update({ consumed_at: new Date().toISOString() }).eq("id", id);
  return ch;
}

async function phoneConfirm(body: Record<string, string>) {
  const code = String(body.code || "").trim();
  if (!/^\d{4,10}$/.test(code)) throw new AppError("WRONG_CODE");
  const ch = twilioEnabled
    ? await consumeTwilioChallenge(String(body.request_id), code)
    : await consumeChallenge(String(body.request_id), "phone", code);
  const phone = ch.identifier;

  const { data: existing } = await admin.from("profiles").select("id").eq("phone", phone).maybeSingle();
  if (existing) {
    await assertActive(existing.id);
    return { token_hash: await tokenFor(existing.id), is_new: false };
  }

  const { data: created, error } = await admin.auth.admin.createUser({
    email: `phone-${phone.replace(/\D/g, "")}@phone.sim.local`,
    email_confirm: true,
    app_metadata: { auth_method: "phone" },
    user_metadata: { phone },
  });
  if (error) throw error;
  await stampProfile(created.user.id, { auth_method: "phone" });
  return { token_hash: await tokenFor(created.user.id), is_new: true };
}

// ---------------------------------------------------------------- Router
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return fail("METHOD_NOT_ALLOWED", 405);
  try {
    const body = await req.json();
    switch (body.action) {
      case "nafath_init":    return json(await nafathInit(body));
      case "nafath_confirm": return json(await nafathConfirm(body));
      case "phone_init":     return json(await phoneInit(body));
      case "phone_confirm":  return json(await phoneConfirm(body));
      default:               return fail("UNKNOWN_ACTION");
    }
  } catch (e) {
    if (e instanceof AppError) return fail(e.message);
    console.error(e);
    return fail("SERVER_ERROR", 500);
  }
});
