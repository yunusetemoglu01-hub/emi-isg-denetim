import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders } from "../_shared/cors.ts";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Yalnızca POST desteklenir." }, 405);
  const url = Deno.env.get("SUPABASE_URL")!;
  const anon = Deno.env.get("SUPABASE_ANON_KEY")!;
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const authHeader = req.headers.get("Authorization") || "";
  const token = authHeader.replace(/^Bearer\s+/i, "");
  if (!token) return json({ error: "Oturum doğrulanamadı." }, 401);
  const userClient = createClient(url, anon, { global: { headers: { Authorization: `Bearer ${token}` } } });
  const { data: { user }, error: authError } = await userClient.auth.getUser(token);
  if (authError || !user) return json({ error: "Geçersiz oturum." }, 401);
  const admin = createClient(url, service);
  const { data: actor, error: actorError } = await admin.from("profiles").select("role,active").eq("id", user.id).maybeSingle();
  if (actorError || actor?.role !== "admin" || actor?.active !== true) return json({ error: "Bu işlem yalnızca aktif Admin tarafından yapılabilir." }, 403);
  const body = await req.json().catch(() => ({}));
  if (body.action === "list") {
    const { data: profiles, error } = await admin.from("profiles").select("id,full_name,role,active,created_at").order("created_at", { ascending: false });
    if (error) return json({ error: error.message }, 400);
    const { data: authData, error: usersError } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
    if (usersError) return json({ error: usersError.message }, 400);
    const emailById = new Map(authData.users.map((u) => [u.id, u.email || ""]));
    return json({ users: (profiles || []).map((p) => ({ ...p, email: emailById.get(p.id) || "" })) });
  }
  if (body.action === "invite") {
    const full_name = String(body.full_name || "").trim();
    const email = String(body.email || "").trim().toLowerCase();
    const role = String(body.role || "inspector");
    if (!full_name || !email || !/^\S+@\S+\.\S+$/.test(email)) return json({ error: "Geçerli ad soyad ve e-posta girin." }, 400);
    if (!["admin", "inspector", "site_chief", "viewer"].includes(role)) return json({ error: "Geçersiz rol." }, 400);
    const { data: invited, error: inviteError } = await admin.auth.admin.inviteUserByEmail(email, { redirectTo: String(body.redirect_to || ""), data: { full_name } });
    if (inviteError || !invited.user) return json({ error: inviteError?.message || "Davet oluşturulamadı." }, 400);
    const { error: profileError } = await admin.from("profiles").upsert({ id: invited.user.id, full_name, role, active: true }, { onConflict: "id" });
    if (profileError) { await admin.auth.admin.deleteUser(invited.user.id); return json({ error: "Profil kaydedilemedi: " + profileError.message }, 400); }
    await admin.from("audit_logs").insert({ actor_id: user.id, entity_type: "user", entity_id: invited.user.id, action: "invite", details: { email, role } });
    return json({ success: true, user_id: invited.user.id });
  }
  if (body.action === "update") {
    const user_id = String(body.user_id || "");
    if (!user_id || user_id === user.id) return json({ error: "Kendi Admin hesabınızın rolünü veya durumunu buradan değiştiremezsiniz." }, 400);
    const patch: Record<string, unknown> = {};
    if (body.role !== undefined) {
      if (!["admin", "inspector", "site_chief", "viewer"].includes(String(body.role))) return json({ error: "Geçersiz rol." }, 400);
      patch.role = String(body.role);
    }
    if (body.active !== undefined) patch.active = Boolean(body.active);
    if (!Object.keys(patch).length) return json({ error: "Güncellenecek alan bulunamadı." }, 400);
    const { error } = await admin.from("profiles").update(patch).eq("id", user_id);
    if (error) return json({ error: error.message }, 400);
    await admin.from("audit_logs").insert({ actor_id: user.id, entity_type: "user", entity_id: user_id, action: "update", details: patch });
    return json({ success: true });
  }
  return json({ error: "Geçersiz işlem." }, 400);
});
