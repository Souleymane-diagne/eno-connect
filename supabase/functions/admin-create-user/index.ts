// ============================================================================
// ENO CONNECT — Edge Function optionnelle : admin-create-user
// Permet au Super Admin de créer un compte Correspondant / Parrain avec
// confirmation immédiate de l'email côté serveur (via SUPABASE_SERVICE_ROLE_KEY).
// Aucune clé secrète n'est jamais exposée côté navigateur.
// ============================================================================
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type"
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

    const authHeader = req.headers.get("Authorization") || "";
    const callerClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } }
    });

    const { data: callerData, error: callerErr } = await callerClient.auth.getUser();
    if (callerErr || !callerData.user) {
      return new Response(JSON.stringify({ error: "Non authentifié." }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" }
      });
    }

    const adminClient = createClient(supabaseUrl, serviceKey);
    const { data: callerProfile } = await adminClient
      .from("profiles")
      .select("is_super_admin")
      .eq("id", callerData.user.id)
      .single();

    if (!callerProfile?.is_super_admin) {
      return new Response(JSON.stringify({ error: "Accès refusé : Super Administrateur requis." }), {
        status: 403,
        headers: { ...corsHeaders, "Content-Type": "application/json" }
      });
    }

    const body = await req.json();
    const { email, password, full_name, username, role, bio, specialties, phone } = body;

    if (!email || !password || !full_name || !["correspondent", "mentor", "admin"].includes(role)) {
      return new Response(JSON.stringify({ error: "Champs requis invalides." }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" }
      });
    }

    const { data: created, error: createErr } = await adminClient.auth.admin.createUser({
      email: String(email).trim().toLowerCase(),
      password: String(password),
      email_confirm: true,
      user_metadata: { full_name: String(full_name).trim(), username: username || null, phone: phone || null }
    });

    if (createErr || !created.user) {
      return new Response(JSON.stringify({ error: createErr?.message || "Erreur de création Auth." }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" }
      });
    }

    const { data: profile, error: profErr } = await adminClient
      .from("profiles")
      .upsert({
        id: created.user.id,
        email: String(email).trim().toLowerCase(),
        username: username ? String(username).trim().toLowerCase() : null,
        full_name: String(full_name).trim(),
        phone: phone ? String(phone).trim() : null,
        role,
        bio: bio || null,
        is_active: true
      })
      .select()
      .single();

    if (profErr) {
      return new Response(JSON.stringify({ error: profErr.message }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" }
      });
    }

    if (role === "mentor") {
      await adminClient.from("mentors").upsert({
        user_id: created.user.id,
        specialties: Array.isArray(specialties) ? specialties : [],
        bio: bio || null,
        is_verified: true
      });
    }

    await adminClient.from("activity_logs").insert({
      actor_id: callerData.user.id,
      action: "edge_admin_create_staff",
      entity_type: "profiles",
      entity_id: created.user.id,
      metadata: { role, email, username }
    });

    return new Response(JSON.stringify({ user: created.user, profile }), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" }
    });
  } catch (e) {
    return new Response(JSON.stringify({ error: String(e) }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" }
    });
  }
});
