/**
 * Client Supabase partagé pour ENO CONNECT.
 * Utilise exclusivement la clé publique (Publishable Key) — aucun secret côté client.
 */
(function () {
  "use strict";

  var primaryClient = null;

  function getConfig() {
    var cfg = (window.ENO_CONNECT_CONFIG && window.ENO_CONNECT_CONFIG.SUPABASE_CONFIG) || {};
    return {
      url: cfg.url || "",
      key: cfg.publishableKey || "",
      bucket: cfg.storageBucket || "private-attachments"
    };
  }

  function getSupabase() {
    if (primaryClient) return primaryClient;
    if (!window.supabase || typeof window.supabase.createClient !== "function") {
      return null;
    }
    var cfg = getConfig();
    if (!cfg.url || !cfg.key) return null;

    primaryClient = window.supabase.createClient(cfg.url, cfg.key, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true
      }
    });
    return primaryClient;
  }

  /**
   * Client secondaire sans persistance de session.
   * Permet au Super Admin de créer un compte Correspondant/Parrain via Auth signUp
   * sans jamais écraser sa propre session administrateur.
   */
  function createEphemeralAuthClient() {
    if (!window.supabase || typeof window.supabase.createClient !== "function") return null;
    var cfg = getConfig();
    return window.supabase.createClient(cfg.url, cfg.key, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
        storageKey: "eno-ephemeral-provisioning-" + Date.now()
      }
    });
  }

  async function getSessionContext() {
    var sb = getSupabase();
    if (!sb) return { client: null, session: null, user: null, profile: null, error: "Client Supabase non chargé." };

    var sessionRes = await sb.auth.getSession();
    var session = sessionRes.data ? sessionRes.data.session : null;
    if (!session || !session.user) {
      return { client: sb, session: null, user: null, profile: null, error: null };
    }

    var profRes = await sb
      .from("profiles")
      .select("*")
      .eq("id", session.user.id)
      .maybeSingle();

    return {
      client: sb,
      session: session,
      user: session.user,
      profile: profRes.data || null,
      error: profRes.error ? profRes.error.message : null
    };
  }

  async function logActivity(action, entityType, entityId, metadata) {
    try {
      var sb = getSupabase();
      if (!sb) return;
      var userRes = await sb.auth.getUser();
      var uid = userRes.data && userRes.data.user ? userRes.data.user.id : null;
      if (!uid) return;
      await sb.from("activity_logs").insert({
        actor_id: uid,
        action: action,
        entity_type: entityType || null,
        entity_id: entityId ? String(entityId) : null,
        metadata: metadata || {}
      });
    } catch (e) {
      // Journalisation non bloquante
    }
  }

  window.EnoSupabase = {
    getConfig: getConfig,
    getClient: getSupabase,
    createEphemeralAuthClient: createEphemeralAuthClient,
    getSessionContext: getSessionContext,
    logActivity: logActivity
  };
})();
