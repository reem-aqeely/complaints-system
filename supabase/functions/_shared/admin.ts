// Shared service-role client for Edge Functions.
// Hosted projects provide SUPABASE_SERVICE_ROLE_KEY (legacy) and/or
// SUPABASE_SECRET_KEYS (new API keys, a JSON map such as {"default":"sb_secret_..."}).
import { createClient } from "npm:@supabase/supabase-js@2";

function serviceKey(): string {
  const legacy = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (legacy) return legacy;
  try {
    const keys = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}");
    const key = keys.default ?? Object.values(keys)[0];
    if (key) return String(key);
  } catch {
    /* fall through */
  }
  throw new Error("No service key available to the Edge Function");
}

export const admin = createClient(Deno.env.get("SUPABASE_URL")!, serviceKey(), {
  auth: { persistSession: false, autoRefreshToken: false },
});

export const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
