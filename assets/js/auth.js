/**
 * Logique d'authentification Supabase (Connexion par email/identifiant, Inscription, Consentement).
 */
(function () {
  "use strict";

  function qs(id) {
    return document.getElementById(id);
  }

  function showAlert(message, type) {
    var box = qs("auth-alert");
    if (!box) return;
    box.textContent = message;
    box.className = "rounded-xl border p-3.5 text-sm ";
    if (type === "error") {
      box.className += "bg-red-50 border-red-200 text-red-900";
    } else if (type === "success") {
      box.className += "bg-teal-50 border-teal-200 text-teal-900";
    } else {
      box.className += "bg-amber-50 border-amber-200 text-amber-900";
    }
    box.classList.remove("hidden");
  }

  function switchTab(mode) {
    var isSignup = mode === "signup";
    var tabLogin = qs("tab-login");
    var tabSignup = qs("tab-signup");
    var loginForm = qs("login-form");
    var signupForm = qs("signup-form");
    var alertBox = qs("auth-alert");

    if (alertBox) alertBox.classList.add("hidden");
    if (loginForm) loginForm.classList.toggle("hidden", isSignup);
    if (signupForm) signupForm.classList.toggle("hidden", !isSignup);

    if (tabLogin) {
      tabLogin.setAttribute("aria-selected", String(!isSignup));
      tabLogin.className = !isSignup
        ? "flex-1 py-2.5 text-sm font-semibold rounded-lg bg-white text-[#10243B] shadow-sm"
        : "flex-1 py-2.5 text-sm font-semibold rounded-lg text-[#64748B] hover:text-[#10243B]";
    }
    if (tabSignup) {
      tabSignup.setAttribute("aria-selected", String(isSignup));
      tabSignup.className = isSignup
        ? "flex-1 py-2.5 text-sm font-semibold rounded-lg bg-white text-[#10243B] shadow-sm"
        : "flex-1 py-2.5 text-sm font-semibold rounded-lg text-[#64748B] hover:text-[#10243B]";
    }
  }

  async function resolveIdentifierToEmail(sb, identifier) {
    var cleaned = String(identifier || "").trim();
    if (cleaned.indexOf("@") !== -1) return cleaned.toLowerCase();

    var res = await sb.rpc("resolve_login_email", { p_identifier: cleaned });
    if (res.error || !res.data) {
      throw new Error("Identifiant introuvable. Utilisez votre adresse email ou vérifiez l'identifiant.");
    }
    return res.data;
  }

  document.addEventListener("DOMContentLoaded", async function () {
    var params = new URLSearchParams(window.location.search);
    if (params.get("mode") === "signup") {
      switchTab("signup");
    }

    var tabLogin = qs("tab-login");
    var tabSignup = qs("tab-signup");
    if (tabLogin) tabLogin.addEventListener("click", function () { switchTab("login"); });
    if (tabSignup) tabSignup.addEventListener("click", function () { switchTab("signup"); });

    var sb = window.EnoSupabase && window.EnoSupabase.getClient();
    if (!sb) {
      showAlert("SDK Supabase indisponible. Vérifiez votre connexion Internet.", "error");
      return;
    }

    // Redirection si déjà connecté
    try {
      var ctx = await window.EnoSupabase.getSessionContext();
      if (ctx.user) {
        window.location.href = "espace.html";
        return;
      }
    } catch (e) {}

    // Connexion
    var loginForm = qs("login-form");
    if (loginForm) {
      loginForm.addEventListener("submit", async function (e) {
        e.preventDefault();
        var btn = qs("login-submit-btn");
        btn.disabled = true;
        btn.textContent = "Connexion en cours...";

        try {
          var identifier = qs("login-identifier").value.trim();
          var password = qs("login-password").value;
          var email = await resolveIdentifierToEmail(sb, identifier);

          var res = await sb.auth.signInWithPassword({ email: email, password: password });
          if (res.error) throw res.error;

          await window.EnoSupabase.logActivity("user_login", "auth", res.data.user.id, {});
          window.location.href = "espace.html";
        } catch (err) {
          showAlert((err && err.message) || "Échec de connexion. Vérifiez vos identifiants.", "error");
          btn.disabled = false;
          btn.textContent = "Se connecter à mon espace";
        }
      });
    }

    // Mot de passe oublié
    var forgotBtn = qs("forgot-password-btn");
    if (forgotBtn) {
      forgotBtn.addEventListener("click", async function () {
        var identifier = qs("login-identifier").value.trim();
        if (!identifier) {
          showAlert("Saisissez votre adresse email ci-dessus pour recevoir le lien de réinitialisation.", "warning");
          return;
        }
        try {
          var email = await resolveIdentifierToEmail(sb, identifier);
          var res = await sb.auth.resetPasswordForEmail(email, {
            redirectTo: window.location.origin + "/connexion.html"
          });
          if (res.error) throw res.error;
          showAlert("Email de réinitialisation envoyé à " + email + ".", "success");
        } catch (err) {
          showAlert((err && err.message) || "Impossible d'envoyer l'email de réinitialisation.", "error");
        }
      });
    }

    // Inscription étudiante
    var signupForm = qs("signup-form");
    if (signupForm) {
      signupForm.addEventListener("submit", async function (e) {
        e.preventDefault();
        var btn = qs("signup-submit-btn");
        btn.disabled = true;
        btn.textContent = "Création du compte...";

        try {
          var fullName = qs("signup-fullname").value.trim();
          var username = qs("signup-username").value.trim().toLowerCase();
          var email = qs("signup-email").value.trim().toLowerCase();
          var password = qs("signup-password").value;
          var filiere = qs("signup-filiere").value.trim();
          var niveau = qs("signup-niveau").value;
          var commune = qs("signup-commune").value.trim();
          var consentAccepted = qs("signup-consent").checked;

          if (!consentAccepted) {
            throw new Error("Vous devez accepter la notice de confidentialité pour créer un compte.");
          }

          var signRes = await sb.auth.signUp({
            email: email,
            password: password,
            options: {
              emailRedirectTo: window.location.origin + "/espace.html",
              data: {
                full_name: fullName,
                username: username || null,
                filiere: filiere || null,
                niveau: niveau || null,
                commune_origine: commune || null
              }
            }
          });

          if (signRes.error) throw signRes.error;

          // Si session active immédiatement (mailer_autoconfirm=true), enregistrer le consentement
          if (signRes.data && signRes.data.session && signRes.data.user) {
            await sb.from("consent_records").insert({
              user_id: signRes.data.user.id,
              consent_type: "privacy_and_support_processing",
              version: "1.0",
              accepted: true,
              user_agent: navigator.userAgent
            });
            window.location.href = "espace.html";
            return;
          }

          showAlert(
            "Compte créé avec succès ! Un lien de confirmation vient d'être envoyé à " + email + ". Vérifiez votre boîte mail avant de vous connecter.",
            "success"
          );
          signupForm.reset();
        } catch (err) {
          showAlert((err && err.message) || "Impossible de créer le compte.", "error");
        } finally {
          btn.disabled = false;
          btn.textContent = "Créer mon compte étudiant";
        }
      });
    }
  });
})();
