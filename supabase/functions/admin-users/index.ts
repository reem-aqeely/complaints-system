// =====================================================================
// Edge Function: admin-users
// Lets a system administrator create staff accounts (supervisor,
// researcher, committee, department, provider, admin). Creating auth
// users needs the service-role key, which must never reach the browser.
//
// POST { email, password, full_name, role, team_id?, department_id?, provider_id? }
// Header: Authorization: Bearer <access token of an admin user>
// =====================================================================
import { admin, cors } from "../_shared/admin.ts";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

const STAFF_ROLES = ["supervisor", "researcher", "department", "provider", "committee", "admin"];

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "METHOD_NOT_ALLOWED" }, 405);

  // 1) Authenticate the caller and make sure they are an active admin
  const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  const { data: caller } = await admin.auth.getUser(token);
  if (!caller?.user) return json({ error: "UNAUTHORIZED" }, 401);
  const { data: me } = await admin.from("profiles").select("role, is_active").eq("id", caller.user.id).single();
  if (me?.role !== "admin" || !me.is_active) return json({ error: "FORBIDDEN" }, 403);

  // 2) Validate input
  const b = await req.json().catch(() => ({}));
  const email = String(b.email || "").trim().toLowerCase();
  const password = String(b.password || "");
  const fullName = String(b.full_name || "").trim();
  const role = String(b.role || "");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ error: "INVALID_EMAIL" }, 400);
  if (password.length < 8) return json({ error: "WEAK_PASSWORD" }, 400);
  if (fullName.length < 3) return json({ error: "NAME_REQUIRED" }, 400);
  if (!STAFF_ROLES.includes(role)) return json({ error: "INVALID_ROLE" }, 400);
  if (role === "researcher" && !b.team_id) return json({ error: "TEAM_REQUIRED" }, 400);
  if (role === "provider" && !b.provider_id) return json({ error: "PROVIDER_REQUIRED" }, 400);
  if (role === "department" && !b.department_id) return json({ error: "DEPARTMENT_REQUIRED" }, 400);

  // 3) Create the auth user (the DB trigger creates the profile) and set the role
  const { data: created, error } = await admin.auth.admin.createUser({
    email, password, email_confirm: true, user_metadata: { full_name: fullName },
  });
  if (error) {
    const exists = /already|registered|exists/i.test(error.message);
    return json({ error: exists ? "EMAIL_EXISTS" : "SERVER_ERROR" }, exists ? 409 : 500);
  }

  const { error: e2 } = await admin.from("profiles").update({
    role,
    full_name: fullName,
    team_id: role === "researcher" ? b.team_id : null,
    provider_id: role === "provider" ? b.provider_id : null,
    department_id: role === "department" ? b.department_id : null,
  }).eq("id", created.user.id);
  if (e2) {
    console.error(e2);
    return json({ error: "SERVER_ERROR" }, 500);
  }
  return json({ id: created.user.id });
});
