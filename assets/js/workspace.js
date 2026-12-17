/**
 * Logique complète de l'Espace Personnel ENO CONNECT (espace.html)
 * Rôles : student, mentor, correspondent, admin (et is_super_admin).
 */
(function () {
  "use strict";

  var state = {
    sb: null,
    user: null,
    profile: null,
    categories: [],
    requests: [],
    mentors: [],
    mentorships: [],
    conversations: [],
    activeConversationId: null,
    notifications: [],
    pendingCompressed: null,
    realtimeChannel: null
  };

  function qs(id) {
    return document.getElementById(id);
  }

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (typeof text === "string") node.textContent = text;
    return node;
  }

  function toast(msg, variant) {
    if (window.EnoUI && window.EnoUI.showToast) {
      window.EnoUI.showToast(msg, variant);
    }
  }

  function roleLabel(profile) {
    if (!profile) return "Étudiant";
    if (profile.is_super_admin) return "Super Administrateur";
    if (profile.role === "admin") return "Administrateur";
    if (profile.role === "correspondent") return "Correspondant";
    if (profile.role === "mentor") return "Parrain";
    return "Étudiant";
  }

  function statusBadgeInfo(status) {
    var map = {
      open: { label: "Ouverte", cls: "bg-amber-100 text-amber-900" },
      assigned: { label: "Assignée", cls: "bg-blue-100 text-blue-900" },
      in_progress: { label: "En cours", cls: "bg-teal-100 text-teal-900" },
      resolved: { label: "Résolue", cls: "bg-emerald-100 text-emerald-900" },
      closed: { label: "Clôturée", cls: "bg-slate-200 text-slate-700" },
      pending: { label: "En attente", cls: "bg-amber-100 text-amber-900" },
      active: { label: "Actif", cls: "bg-teal-100 text-teal-900" },
      completed: { label: "Terminé", cls: "bg-emerald-100 text-emerald-900" },
      cancelled: { label: "Annulé", cls: "bg-slate-200 text-slate-700" }
    };
    return map[status] || { label: status || "—", cls: "bg-slate-100 text-slate-700" };
  }

  function switchWorkspaceTab(tabName) {
    document.querySelectorAll(".ws-tab").forEach(function (btn) {
      var active = btn.getAttribute("data-tab") === tabName;
      btn.className = active
        ? "ws-tab px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold bg-[#10243B] text-white"
        : "ws-tab px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold text-[#64748B] hover:bg-slate-100";
    });

    ["overview", "requests", "parrainage", "messages", "profile", "admin"].forEach(function (name) {
      var panel = qs("panel-" + name);
      if (panel) panel.classList.toggle("hidden", name !== tabName);
    });
  }

  function checkMissingTableError(error) {
    if (!error) return false;
    var msg = String(error.message || "");
    if (error.code === "42P01" || error.code === "PGRST205" || msg.indexOf("404") !== -1 || msg.indexOf("Could not find the table") !== -1) {
      var banner = qs("sql-warning-banner");
      if (banner) banner.classList.remove("hidden");
      return true;
    }
    return false;
  }

  /* -------------------- Initialisation & Profil -------------------- */
  async function loadProfileAndDetails() {
    var sb = state.sb;
    var ctx = await window.EnoSupabase.getSessionContext();
    state.user = ctx.user;
    state.profile = ctx.profile;

    if (!state.profile && state.user) {
      // Profil de secours si le trigger SQL n'avait pas encore tourné
      state.profile = {
        id: state.user.id,
        email: state.user.email,
        full_name: (state.user.user_metadata && state.user.user_metadata.full_name) || state.user.email,
        role: (state.user.email || "").toLowerCase() === "souleymanediagne740@gmail.com" ? "admin" : "student",
        is_super_admin: (state.user.email || "").toLowerCase() === "souleymanediagne740@gmail.com"
      };
    }

    var roleBadge = qs("workspace-role-badge");
    if (roleBadge) {
      roleBadge.textContent = roleLabel(state.profile);
      roleBadge.classList.remove("hidden");
    }

    qs("overview-fullname").textContent = state.profile.full_name || state.user.email;
    qs("overview-subtitle").textContent = state.user.email + (state.profile.username ? " • @" + state.profile.username : "");

    var avatarEl = qs("overview-avatar");
    if (avatarEl && state.profile.avatar_url) {
      avatarEl.src = window.EnoMedia ? window.EnoMedia.optimizeCloudinaryUrl(state.profile.avatar_url, 200) : state.profile.avatar_url;
    }

    // Préremplir onglet Profil
    qs("prof-fullname").value = state.profile.full_name || "";
    qs("prof-phone").value = state.profile.phone || "";
    qs("prof-bio").value = state.profile.bio || "";

    var detRes = await sb.from("student_details").select("*").eq("user_id", state.user.id).maybeSingle();
    if (detRes.error) checkMissingTableError(detRes.error);
    if (detRes.data) {
      qs("prof-filiere").value = detRes.data.filiere || "";
      qs("prof-niveau").value = detRes.data.niveau || "";
      qs("prof-commune").value = detRes.data.commune_origine || "";
    }

    // Consentements
    var consRes = await sb.from("consent_records").select("*").eq("user_id", state.user.id).order("accepted_at", { ascending: false });
    var consList = qs("consent-records-list");
    if (consList) {
      consList.innerHTML = "";
      var records = (consRes.data || []);
      if (!records.length) {
        consList.appendChild(el("p", "", "Consentement enregistré lors de l'inscription ou à valider."));
      } else {
        records.forEach(function (r) {
          consList.appendChild(el("p", "", "• " + r.consent_type + " (v" + r.version + ") — " + new Date(r.accepted_at).toLocaleDateString("fr-FR")));
        });
      }
    }

    // Montrer onglet Admin si admin / super_admin
    var isAdmin = state.profile.role === "admin" || state.profile.is_super_admin;
    var adminTabBtn = qs("admin-tab-btn");
    if (adminTabBtn) adminTabBtn.classList.toggle("hidden", !isAdmin);

    // Montrer fiche parrain si mentor ou admin
    var mentorForm = qs("mentor-profile-form");
    if (mentorForm && (state.profile.role === "mentor" || isAdmin)) {
      mentorForm.classList.remove("hidden");
    }
  }

  /* -------------------- Demandes d'aide + Attachments privés -------------------- */
  async function loadCategoriesAndRequests() {
    var sb = state.sb;
    var catRes = await sb.from("request_categories").select("*").eq("is_active", true).order("sort_order");
    if (catRes.error) {
      checkMissingTableError(catRes.error);
      return;
    }
    state.categories = catRes.data || [];
    var catSelect = qs("req-category");
    if (catSelect) {
      catSelect.innerHTML = "";
      state.categories.forEach(function (c) {
        var opt = document.createElement("option");
        opt.value = c.id;
        opt.textContent = c.name;
        catSelect.appendChild(opt);
      });
    }

    var reqRes = await sb
      .from("support_requests")
      .select("*, request_categories(name), attachments(id, file_name, storage_path, mime_type), requester:profiles!support_requests_requester_id_fkey(full_name, email)")
      .order("created_at", { ascending: false });

    if (reqRes.error) {
      checkMissingTableError(reqRes.error);
      return;
    }

    state.requests = reqRes.data || [];
    qs("kpi-requests").textContent = String(state.requests.length);
    renderRequestsList();
  }

  function renderRequestsList() {
    var list = qs("requests-list");
    if (!list) return;
    list.innerHTML = "";

    if (!state.requests.length) {
      list.appendChild(el("p", "text-xs text-[#64748B]", "Aucune demande enregistrée pour le moment."));
      return;
    }

    var isStaff = state.profile.role === "correspondent" || state.profile.role === "admin" || state.profile.is_super_admin;

    state.requests.forEach(function (req) {
      var card = el("div", "rounded-xl border border-slate-200 bg-[#F1F5F9]/60 p-4 space-y-2");
      var top = el("div", "flex flex-wrap items-center justify-between gap-2");
      top.appendChild(el("h3", "font-bold text-[#10243B]", req.title));
      var st = statusBadgeInfo(req.status);
      top.appendChild(el("span", "text-[11px] font-bold px-2.5 py-0.5 rounded-full " + st.cls, st.label));
      card.appendChild(top);

      var catName = (req.request_categories && req.request_categories.name) || "Demande";
      var metaText = catName + " • Priorité : " + req.priority + (req.location_ref ? " • Lieu : " + req.location_ref : "");
      if (isStaff && req.requester) {
        metaText += " • Par : " + (req.requester.full_name || req.requester.email);
      }
      card.appendChild(el("p", "text-[11px] font-medium text-[#0D9488]", metaText));
      card.appendChild(el("p", "text-xs text-[#172033] leading-relaxed", req.description));

      // Pièces jointes privées (Signed URL)
      if (req.attachments && req.attachments.length) {
        var attWrap = el("div", "flex flex-wrap gap-2 pt-1");
        req.attachments.forEach(function (att) {
          var btn = el("button", "text-[11px] font-semibold bg-white border border-slate-300 hover:border-[#0D9488] px-2.5 py-1 rounded-lg text-[#10243B]", "📎 " + att.file_name);
          btn.type = "button";
          btn.onclick = async function () {
            var signed = await state.sb.storage.from("private-attachments").createSignedUrl(att.storage_path, 120);
            if (signed.error || !signed.data) {
              toast("Impossible d'ouvrir la pièce jointe privée.", "error");
              return;
            }
            window.open(signed.data.signedUrl, "_blank", "noopener,noreferrer");
          };
          attWrap.appendChild(btn);
        });
        card.appendChild(attWrap);
      }

      // Actions staff (Correspondant / Admin)
      if (isStaff) {
        var actions = el("div", "flex flex-wrap items-center gap-2 pt-2 border-t border-slate-200");
        var sel = document.createElement("select");
        sel.className = "rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs";
        [["open", "Ouverte"], ["assigned", "Assignée"], ["in_progress", "En cours"], ["resolved", "Résolue"], ["closed", "Clôturée"]].forEach(function (pair) {
          var o = document.createElement("option");
          o.value = pair[0];
          o.textContent = pair[1];
          if (req.status === pair[0]) o.selected = true;
          sel.appendChild(o);
        });
        var saveBtn = el("button", "px-3 py-1 rounded-lg bg-[#10243B] text-white text-xs font-semibold", "Mettre à jour");
        saveBtn.type = "button";
        saveBtn.onclick = async function () {
          var newStatus = sel.value;
          var up = await state.sb.from("support_requests").update({ status: newStatus }).eq("id", req.id);
          if (up.error) {
            toast(up.error.message, "error");
            return;
          }
          if (newStatus === "assigned") {
            await state.sb.from("request_assignments").upsert({
              request_id: req.id,
              correspondent_id: state.user.id,
              assigned_by: state.user.id
            }, { onConflict: "request_id,correspondent_id" });
          }
          await state.sb.from("notifications").insert({
            user_id: req.requester_id,
            title: "Mise à jour de votre demande",
            body: "« " + req.title + " » est désormais : " + statusBadgeInfo(newStatus).label,
            type: "support"
          });
          await window.EnoSupabase.logActivity("update_request_status", "support_requests", req.id, { status: newStatus });
          toast("Statut mis à jour !");
          loadCategoriesAndRequests();
        };
        actions.appendChild(sel);
        actions.appendChild(saveBtn);
        card.appendChild(actions);
      } else if (req.status === "resolved") {
        // Évaluation étudiant sur demande résolue
        var evalBtn = el("button", "text-xs font-semibold text-[#0D9488] hover:underline pt-1", "★ Évaluer la prise en charge");
        evalBtn.type = "button";
        evalBtn.onclick = async function () {
          var ratingStr = window.prompt("Note de satisfaction (1 à 5) :", "5");
          if (!ratingStr) return;
          var rating = Math.min(5, Math.max(1, parseInt(ratingStr, 10) || 5));
          var comment = window.prompt("Commentaire facultatif :", "") || "";
          var ins = await state.sb.from("evaluations").insert({
            evaluator_id: state.user.id,
            request_id: req.id,
            rating: rating,
            comment: comment
          });
          if (ins.error) toast(ins.error.message, "error");
          else toast("Merci pour votre évaluation !");
        };
        card.appendChild(evalBtn);
      }

      list.appendChild(card);
    });
  }

  function initRequestForm() {
    var form = qs("new-request-form");
    if (!form) return;

    form.addEventListener("submit", async function (e) {
      e.preventDefault();
      var btn = qs("req-submit-btn");
      btn.disabled = true;
      btn.textContent = "Envoi en cours...";

      try {
        var fileInput = qs("req-attachment");
        var file = fileInput && fileInput.files && fileInput.files[0];
        if (file && file.size > 10 * 1024 * 1024) {
          throw new Error("Pièce jointe trop lourde (max 10 Mo).");
        }

        var ins = await state.sb
          .from("support_requests")
          .insert({
            requester_id: state.user.id,
            category_id: qs("req-category").value || null,
            title: qs("req-title").value.trim(),
            description: qs("req-description").value.trim(),
            priority: qs("req-priority").value,
            location_ref: qs("req-location").value.trim() || null
          })
          .select()
          .single();

        if (ins.error) throw ins.error;

        if (file) {
          var cleanName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
          var storagePath = state.user.id + "/" + ins.data.id + "-" + Date.now() + "-" + cleanName;
          var upRes = await state.sb.storage.from("private-attachments").upload(storagePath, file, { upsert: false });
          if (upRes.error) throw upRes.error;

          await state.sb.from("attachments").insert({
            owner_id: state.user.id,
            request_id: ins.data.id,
            storage_bucket: "private-attachments",
            storage_path: storagePath,
            file_name: file.name,
            mime_type: file.type || "application/octet-stream",
            file_size: file.size,
            is_private: true
          });
        }

        await window.EnoSupabase.logActivity("create_support_request", "support_requests", ins.data.id, {});
        form.reset();
        toast("Votre demande a été enregistrée !");
        await loadCategoriesAndRequests();
      } catch (err) {
        toast((err && err.message) || "Impossible d'envoyer la demande.", "error");
      } finally {
        btn.disabled = false;
        btn.textContent = "Envoyer la demande";
      }
    });

    var refBtn = qs("refresh-requests-btn");
    if (refBtn) refBtn.addEventListener("click", loadCategoriesAndRequests);
  }

  /* -------------------- Parrainage -------------------- */
  async function loadParrainage() {
    var sb = state.sb;
    var mRes = await sb.from("mentors").select("*, profile:profiles(id, full_name, avatar_url, bio)").eq("is_verified", true);
    if (mRes.error) {
      checkMissingTableError(mRes.error);
      return;
    }
    state.mentors = mRes.data || [];

    var msRes = await sb
      .from("mentorships")
      .select("*, student:profiles!mentorships_student_id_fkey(full_name), mentor:profiles!mentorships_mentor_id_fkey(full_name)")
      .order("created_at", { ascending: false });

    state.mentorships = msRes.data || [];
    qs("kpi-mentorships").textContent = String(state.mentorships.length);

    renderMentors();
    renderMentorships();
  }

  function renderMentors() {
    var list = qs("mentors-list");
    if (!list) return;
    list.innerHTML = "";

    if (!state.mentors.length) {
      list.appendChild(el("p", "text-xs text-[#64748B] sm:col-span-2", "Aucun parrain vérifié n'est encore inscrit. Le Super Admin peut promouvoir ou créer des parrains."));
      return;
    }

    state.mentors.forEach(function (m) {
      var prof = m.profile || {};
      var card = el("div", "rounded-xl border border-slate-200 bg-[#F1F5F9]/60 p-4 space-y-3 flex flex-col justify-between");
      var top = el("div", "flex items-center gap-3");
      var img = el("img", "w-11 h-11 rounded-full object-cover bg-slate-200");
      img.src = prof.avatar_url
        ? (window.EnoMedia ? window.EnoMedia.optimizeCloudinaryUrl(prof.avatar_url, 120) : prof.avatar_url)
        : "assets/media/thumbs/eno-04.jpg";
      img.alt = prof.full_name || "Parrain";
      top.appendChild(img);

      var info = el("div", "");
      info.appendChild(el("p", "font-bold text-sm text-[#10243B]", prof.full_name || "Parrain ENO"));
      info.appendChild(el("p", "text-[11px] text-[#0D9488] font-semibold", m.filiere || "Toutes filières"));
      top.appendChild(info);
      card.appendChild(top);

      card.appendChild(el("p", "text-xs text-[#64748B]", (m.specialties || []).join(", ") || m.bio || "Accompagnement méthodologique"));

      if (m.user_id !== state.user.id) {
        var reqBtn = el("button", "w-full py-2 rounded-xl bg-[#0D9488] hover:bg-[#0F766E] text-white text-xs font-semibold", "Demander ce parrain");
        reqBtn.type = "button";
        reqBtn.onclick = async function () {
          var subject = window.prompt("Matière ou besoin d'accompagnement :", (m.specialties && m.specialties[0]) || "Méthodologie & cours");
          if (!subject) return;
          var ins = await state.sb.from("mentorships").insert({
            student_id: state.user.id,
            mentor_id: m.user_id,
            subject: subject.trim(),
            status: "pending"
          });
          if (ins.error) {
            toast(ins.error.message, "error");
            return;
          }
          await state.sb.from("notifications").insert({
            user_id: m.user_id,
            title: "Nouvelle demande de parrainage",
            body: (state.profile.full_name || "Un étudiant") + " souhaite être accompagné sur : " + subject.trim(),
            type: "mentorship"
          });
          toast("Demande de parrainage envoyée !");
          loadParrainage();
        };
        card.appendChild(reqBtn);
      }

      list.appendChild(card);
    });
  }

  function renderMentorships() {
    var list = qs("mentorships-list");
    if (!list) return;
    list.innerHTML = "";

    if (!state.mentorships.length) {
      list.appendChild(el("p", "text-xs text-[#64748B]", "Aucun parrainage en cours."));
      return;
    }

    state.mentorships.forEach(function (ms) {
      var card = el("div", "rounded-xl border border-slate-200 p-3 space-y-1.5");
      var top = el("div", "flex items-center justify-between gap-2");
      top.appendChild(el("p", "font-bold text-xs text-[#10243B]", ms.subject));
      var st = statusBadgeInfo(ms.status);
      top.appendChild(el("span", "text-[10px] font-bold px-2 py-0.5 rounded-full " + st.cls, st.label));
      card.appendChild(top);

      var parties = "Étudiant : " + ((ms.student && ms.student.full_name) || "—") + " • Parrain : " + ((ms.mentor && ms.mentor.full_name) || "—");
      card.appendChild(el("p", "text-[11px] text-[#64748B]", parties));

      if (ms.mentor_id === state.user.id && ms.status === "pending") {
        var acceptBtn = el("button", "mt-1 px-3 py-1 rounded-lg bg-[#0D9488] text-white text-xs font-semibold", "Accepter le parrainage");
        acceptBtn.type = "button";
        acceptBtn.onclick = async function () {
          await state.sb.from("mentorships").update({ status: "active" }).eq("id", ms.id);
          await state.sb.from("notifications").insert({
            user_id: ms.student_id,
            title: "Parrainage accepté",
            body: "Votre demande sur « " + ms.subject + " » a été acceptée.",
            type: "mentorship"
          });
          toast("Parrainage activé !");
          loadParrainage();
        };
        card.appendChild(acceptBtn);
      }

      list.appendChild(card);
    });
  }

  function initMentorForm() {
    var form = qs("mentor-profile-form");
    if (!form) return;
    form.addEventListener("submit", async function (e) {
      e.preventDefault();
      var specs = qs("mentor-specialties").value
        .split(",")
        .map(function (s) { return s.trim(); })
        .filter(Boolean);

      var res = await state.sb.from("mentors").upsert({
        user_id: state.user.id,
        specialties: specs,
        filiere: qs("mentor-filiere").value.trim() || null,
        bio: qs("mentor-bio").value.trim() || null,
        is_verified: true
      });
      if (res.error) toast(res.error.message, "error");
      else {
        toast("Fiche parrain enregistrée !");
        loadParrainage();
      }
    });
  }

  /* -------------------- Messagerie & Notifications Realtime -------------------- */
  async function loadConversationsAndContacts() {
    var sb = state.sb;
    var contactsRes = await sb
      .from("profiles")
      .select("id, full_name, role")
      .in("role", ["correspondent", "mentor", "admin"])
      .neq("id", state.user.id);

    var targetSel = qs("conv-target-user");
    if (targetSel && contactsRes.data) {
      targetSel.innerHTML = "";
      contactsRes.data.forEach(function (u) {
        var opt = document.createElement("option");
        opt.value = u.id;
        opt.textContent = (u.full_name || "Contact") + " (" + u.role + ")";
        targetSel.appendChild(opt);
      });
    }

    var convRes = await sb.from("conversations").select("*").order("last_message_at", { ascending: false });
    if (convRes.error) {
      checkMissingTableError(convRes.error);
      return;
    }
    state.conversations = convRes.data || [];
    qs("kpi-conversations").textContent = String(state.conversations.length);
    renderConversationsList();
  }

  function renderConversationsList() {
    var list = qs("conversations-list");
    if (!list) return;
    list.innerHTML = "";

    if (!state.conversations.length) {
      list.appendChild(el("p", "text-xs text-[#64748B]", "Aucune conversation. Choisissez un correspondant ci-dessus pour démarrer."));
      return;
    }

    state.conversations.forEach(function (c) {
      var active = c.id === state.activeConversationId;
      var btn = el(
        "button",
        "w-full text-left px-3 py-2.5 rounded-xl border text-xs transition-colors " +
          (active ? "bg-[#10243B] text-white border-[#10243B] font-semibold" : "bg-slate-50 hover:border-[#0D9488] text-[#172033] border-slate-200"),
        c.title
      );
      btn.type = "button";
      btn.onclick = function () { openConversation(c); };
      list.appendChild(btn);
    });
  }

  async function openConversation(conv) {
    state.activeConversationId = conv.id;
    qs("active-conv-title").textContent = conv.title;
    qs("chat-message-input").disabled = false;
    qs("chat-send-btn").disabled = false;
    renderConversationsList();

    var res = await state.sb
      .from("messages")
      .select("*, sender:profiles(full_name)")
      .eq("conversation_id", conv.id)
      .order("created_at", { ascending: true });

    var thread = qs("messages-thread");
    thread.innerHTML = "";
    (res.data || []).forEach(function (m) { appendMessageBubble(m); });
    thread.scrollTop = thread.scrollHeight;
  }

  function appendMessageBubble(m) {
    var thread = qs("messages-thread");
    if (!thread) return;
    var mine = m.sender_id === state.user.id;
    var wrap = el("div", "flex flex-col " + (mine ? "items-end" : "items-start"));
    var senderName = mine ? "Moi" : ((m.sender && m.sender.full_name) || "Interlocuteur");
    wrap.appendChild(el("span", "text-[10px] text-[#64748B] mb-0.5 px-1", senderName));
    var bubble = el(
      "div",
      "max-w-[80%] rounded-2xl px-3.5 py-2 text-xs sm:text-sm " +
        (mine ? "bg-[#0D9488] text-white" : "bg-[#F1F5F9] text-[#172033]"),
      m.content
    );
    wrap.appendChild(bubble);
    thread.appendChild(wrap);
    thread.scrollTop = thread.scrollHeight;
  }

  function initMessagingForms() {
    var newConvForm = qs("new-conversation-form");
    if (newConvForm) {
      newConvForm.addEventListener("submit", async function (e) {
        e.preventDefault();
        var targetId = qs("conv-target-user").value;
        if (!targetId) return;
        var targetName = qs("conv-target-user").selectedOptions[0].textContent;
        var ins = await state.sb
          .from("conversations")
          .insert({
            title: "Échange avec " + targetName,
            type: "direct",
            participant_ids: [state.user.id, targetId],
            created_by: state.user.id
          })
          .select()
          .single();

        if (ins.error) {
          toast(ins.error.message, "error");
          return;
        }
        await loadConversationsAndContacts();
        openConversation(ins.data);
      });
    }

    var sendForm = qs("send-message-form");
    if (sendForm) {
      sendForm.addEventListener("submit", async function (e) {
        e.preventDefault();
        if (!state.activeConversationId) return;
        var input = qs("chat-message-input");
        var content = input.value.trim();
        if (!content) return;
        input.value = "";

        var ins = await state.sb.from("messages").insert({
          conversation_id: state.activeConversationId,
          sender_id: state.user.id,
          content: content
        });
        if (ins.error) toast(ins.error.message, "error");
      });
    }
  }

  async function loadNotifications() {
    var res = await state.sb
      .from("notifications")
      .select("*")
      .eq("user_id", state.user.id)
      .order("created_at", { ascending: false })
      .limit(20);

    if (res.error) return;
    state.notifications = res.data || [];
    renderNotifications();
  }

  function renderNotifications() {
    var unread = state.notifications.filter(function (n) { return !n.is_read; }).length;
    var badge = qs("notif-unread-count");
    if (badge) {
      badge.textContent = String(unread);
      badge.classList.toggle("hidden", unread === 0);
      if (unread > 0) badge.classList.add("badge-pop");
    }

    var list = qs("notif-list");
    if (!list) return;
    list.innerHTML = "";
    if (!state.notifications.length) {
      list.appendChild(el("p", "", "Aucune notification pour le moment."));
      return;
    }

    state.notifications.forEach(function (n) {
      var item = el("div", "rounded-xl border p-2.5 " + (n.is_read ? "bg-slate-50 border-slate-200" : "bg-teal-50/70 border-teal-200"));
      item.appendChild(el("p", "font-bold text-[#10243B]", n.title));
      item.appendChild(el("p", "text-[11px] text-[#64748B] mt-0.5", n.body));
      list.appendChild(item);
    });
  }

  function setupRealtimeSubscriptions() {
    if (!state.sb || !state.user) return;
    state.realtimeChannel = state.sb
      .channel("eno-connect-realtime-" + state.user.id)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "messages" },
        function (payload) {
          var m = payload.new;
          if (m && m.conversation_id === state.activeConversationId) {
            appendMessageBubble(m);
          }
        }
      )
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "notifications", filter: "user_id=eq." + state.user.id },
        function (payload) {
          if (payload.new) {
            state.notifications.unshift(payload.new);
            renderNotifications();
            toast(payload.new.title);
          }
        }
      )
      .subscribe();
  }

  /* -------------------- Compression WebP & Upload Cloudinary -------------------- */
  function initProfileAndCloudinary() {
    var fileInput = qs("cloudinary-file-input");
    var presetSel = qs("upload-preset-mode");
    var previewBox = qs("compression-preview-box");
    var statusMsg = qs("cloudinary-status-msg");
    var uploadBtn = qs("cloudinary-upload-btn");

    async function handleFileSelection() {
      var file = fileInput && fileInput.files && fileInput.files[0];
      if (!file || !window.EnoMedia) return;

      statusMsg.textContent = "Analyse et compression intelligente en cours...";
      previewBox.classList.add("hidden");

      try {
        var result = await window.EnoMedia.compressImage(file, presetSel.value);
        state.pendingCompressed = result;

        var origUrl = URL.createObjectURL(result.originalFile);
        var compUrl = URL.createObjectURL(result.file);

        qs("preview-orig-img").src = origUrl;
        qs("preview-comp-img").src = compUrl;
        qs("preview-orig-size").textContent = "Originale : " + window.EnoMedia.formatBytes(result.originalSize);
        qs("preview-comp-size").textContent = "Compressée : " + window.EnoMedia.formatBytes(result.compressedSize) + " (" + result.mime.replace("image/", "").toUpperCase() + ")";
        qs("compression-savings-text").textContent = result.wasCompressed
          ? "Espace économisé : environ " + result.savedPercent + " % (" + result.width + "×" + result.height + " px)"
          : "Image déjà optimale (" + result.width + "×" + result.height + " px)";

        previewBox.classList.remove("hidden");
        statusMsg.textContent = "";
      } catch (err) {
        state.pendingCompressed = null;
        statusMsg.textContent = (err && err.message) || "Erreur lors du traitement de l'image.";
      }
    }

    if (fileInput) fileInput.addEventListener("change", handleFileSelection);
    if (presetSel) presetSel.addEventListener("change", handleFileSelection);

    if (uploadBtn) {
      uploadBtn.addEventListener("click", async function () {
        if (!state.pendingCompressed || !window.EnoMedia) return;
        uploadBtn.disabled = true;
        var progWrap = qs("upload-progress-wrap");
        var progBar = qs("upload-progress-bar");
        var progLabel = qs("upload-progress-label");
        progWrap.classList.remove("hidden");

        try {
          var res = await window.EnoMedia.uploadToCloudinary(state.pendingCompressed.file, {
            folder: "eno-connect/avatars",
            onProgress: function (pct) {
              progBar.style.width = pct + "%";
              progLabel.textContent = "Envoi vers Cloudinary : " + pct + " %";
            }
          });

          var secureUrl = res.secure_url;
          var up = await state.sb.from("profiles").update({ avatar_url: secureUrl }).eq("id", state.user.id);
          if (up.error) throw up.error;

          qs("overview-avatar").src = window.EnoMedia.optimizeCloudinaryUrl(secureUrl, 200);
          await window.EnoSupabase.logActivity("update_avatar_cloudinary", "profiles", state.user.id, { bytes: res.bytes });
          toast("Photo de profil compressée et enregistrée !");
          statusMsg.textContent = "URL sécurisée enregistrée dans Supabase.";
        } catch (err) {
          toast((err && err.message) || "Échec de l'envoi Cloudinary.", "error");
        } finally {
          uploadBtn.disabled = false;
        }
      });
    }

    var profForm = qs("profile-details-form");
    if (profForm) {
      profForm.addEventListener("submit", async function (e) {
        e.preventDefault();
        var pRes = await state.sb
          .from("profiles")
          .update({
            full_name: qs("prof-fullname").value.trim(),
            phone: qs("prof-phone").value.trim() || null,
            bio: qs("prof-bio").value.trim() || null
          })
          .eq("id", state.user.id);

        var dRes = await state.sb.from("student_details").upsert({
          user_id: state.user.id,
          filiere: qs("prof-filiere").value.trim() || null,
          niveau: qs("prof-niveau").value.trim() || null,
          commune_origine: qs("prof-commune").value.trim() || null
        });

        if (pRes.error || dRes.error) {
          toast((pRes.error || dRes.error).message, "error");
        } else {
          toast("Profil mis à jour !");
          loadProfileAndDetails();
        }
      });
    }
  }

  /* -------------------- Super Admin : Création Correspondants / Parrains -------------------- */
  function generateStrongPassword() {
    var chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$";
    var arr = new Uint32Array(12);
    window.crypto.getRandomValues(arr);
    var out = "";
    for (var i = 0; i < arr.length; i++) {
      out += chars[arr[i] % chars.length];
    }
    return out;
  }

  async function loadAdminDirectory() {
    if (!state.profile || (state.profile.role !== "admin" && !state.profile.is_super_admin)) return;

    var usersRes = await state.sb.from("profiles").select("*").order("created_at", { ascending: false }).limit(50);
    var list = qs("admin-users-list");
    if (list && usersRes.data) {
      list.innerHTML = "";
      usersRes.data.forEach(function (u) {
        var row = el("div", "rounded-xl border border-slate-200 p-3 flex flex-wrap items-center justify-between gap-2");
        var left = el("div", "");
        left.appendChild(el("p", "font-bold text-[#10243B]", (u.full_name || "Sans nom") + (u.is_super_admin ? " ★" : "")));
        left.appendChild(el("p", "text-[11px] text-[#64748B]", (u.email || "") + (u.username ? " • @" + u.username : "")));
        row.appendChild(left);

        var right = el("div", "flex items-center gap-2");
        right.appendChild(el("span", "px-2 py-0.5 rounded-full bg-slate-100 font-semibold text-[#10243B]", u.role));
        if (state.profile.is_super_admin && !u.is_super_admin) {
          var toggleBtn = el("button", "px-2.5 py-1 rounded-lg border border-slate-300 hover:border-[#0D9488] font-semibold", u.is_active ? "Désactiver" : "Activer");
          toggleBtn.type = "button";
          toggleBtn.onclick = async function () {
            await state.sb.from("profiles").update({ is_active: !u.is_active }).eq("id", u.id);
            loadAdminDirectory();
          };
          right.appendChild(toggleBtn);
        }
        row.appendChild(right);
        list.appendChild(row);
      });
    }

    var logsRes = await state.sb.from("activity_logs").select("*").order("created_at", { ascending: false }).limit(25);
    var logsEl = qs("admin-activity-logs");
    if (logsEl && logsRes.data) {
      logsEl.innerHTML = "";
      logsRes.data.forEach(function (l) {
        logsEl.appendChild(el("p", "", "• [" + new Date(l.created_at).toLocaleString("fr-FR") + "] " + l.action + (l.entity_type ? " (" + l.entity_type + ")" : "")));
      });
    }
  }

  function initAdminPanel() {
    var genBtn = qs("generate-password-btn");
    if (genBtn) {
      genBtn.addEventListener("click", function () {
        qs("staff-password").value = generateStrongPassword();
      });
    }

    var refBtn = qs("refresh-admin-users-btn");
    if (refBtn) refBtn.addEventListener("click", loadAdminDirectory);

    var copyBtn = qs("copy-credentials-btn");
    if (copyBtn) {
      copyBtn.addEventListener("click", function () {
        var txt = qs("created-credentials-text").textContent;
        if (navigator.clipboard && txt) {
          navigator.clipboard.writeText(txt).then(function () {
            copyBtn.textContent = "Identifiants copiés !";
          });
        }
      });
    }

    var form = qs("admin-create-staff-form");
    if (!form) return;

    form.addEventListener("submit", async function (e) {
      e.preventDefault();
      var btn = qs("admin-create-staff-btn");
      btn.disabled = true;
      btn.textContent = "Création en cours...";

      try {
        var fullName = qs("staff-fullname").value.trim();
        var username = qs("staff-username").value.trim().toLowerCase().replace(/\s+/g, ".");
        var role = qs("staff-role").value;
        var email = qs("staff-email").value.trim().toLowerCase();
        var password = qs("staff-password").value;
        var bio = qs("staff-bio").value.trim();

        // Vérifier directement dans profiles si l'identifiant est déjà utilisé par un autre email
        if (username) {
          var existingProf = await state.sb
            .from("profiles")
            .select("id, email, full_name, username")
            .ilike("username", username)
            .maybeSingle();
          if (existingProf.data && String(existingProf.data.email || "").toLowerCase() !== email) {
            throw new Error("L'identifiant @" + username + " est déjà utilisé par " + (existingProf.data.full_name || existingProf.data.email || "un autre compte") + ". Choisissez un autre identifiant.");
          }
        }

        var createdViaEdge = false;
        var promotedExisting = false;
        var finalUsername = username;

        // 1. Tenter l'Edge Function si déployée (confirme l'email immédiatement côté serveur)
        try {
          var edgeRes = await state.sb.functions.invoke("admin-create-user", {
            body: { email: email, password: password, full_name: fullName, username: username, role: role, bio: bio }
          });
          if (!edgeRes.error && edgeRes.data && edgeRes.data.profile) {
            createdViaEdge = true;
            finalUsername = edgeRes.data.profile.username || username;
          }
        } catch (edgeErr) {
          // Fallback ci-dessous si Edge Function non déployée
        }

        // 2. Fallback sûr côté client : signUp via client secondaire sans session + RPC Super Admin
        if (!createdViaEdge) {
          var tempClient = window.EnoSupabase.createEphemeralAuthClient();
          var signRes = await tempClient.auth.signUp({
            email: email,
            password: password,
            options: { data: { full_name: fullName, username: username } }
          });

          if (signRes.error) {
            var errMsg = String(signRes.error.message || "");
            if (errMsg.toLowerCase().indexOf("already registered") !== -1) {
              // Le compte existe déjà dans auth.users : lui attribuer directement le rôle demandé
              var promRes = await state.sb.rpc("admin_promote_by_email", {
                p_email: email,
                p_full_name: fullName,
                p_username: username,
                p_role: role,
                p_bio: bio || null
              });
              if (promRes.error) throw promRes.error;
              promotedExisting = true;
              if (promRes.data && promRes.data.username) finalUsername = promRes.data.username;
            } else if (errMsg.toLowerCase().indexOf("database error saving new user") !== -1) {
              throw new Error("Erreur trigger SQL Supabase (Database error saving new user). Exécutez le script supabase/03_fix_new_user_trigger.sql dans votre SQL Editor Supabase puis réessayez.");
            } else {
              throw signRes.error;
            }
          } else {
            if (!signRes.data || !signRes.data.user) {
              throw new Error("Impossible de créer l'utilisateur Auth.");
            }
            var rpcRes = await state.sb.rpc("admin_provision_staff_profile", {
              p_user_id: signRes.data.user.id,
              p_email: email,
              p_full_name: fullName,
              p_username: username,
              p_role: role,
              p_bio: bio || null,
              p_specialties: bio ? [bio] : []
            });
            if (rpcRes.error) throw rpcRes.error;
            if (rpcRes.data && rpcRes.data.username) finalUsername = rpcRes.data.username;
          }
        }

        var credSummary =
          "Plateforme : " + window.location.origin + "/connexion.html\n" +
          "Nom : " + fullName + "\n" +
          "Rôle : " + role + "\n" +
          "Identifiant : " + finalUsername + "\n" +
          "Email : " + email + "\n" +
          (promotedExisting ? "(Compte existant promu — le mot de passe précédent est conservé.)" : "Mot de passe : " + password);

        qs("created-credentials-text").textContent = credSummary;
        qs("created-credentials-card").classList.remove("hidden");
        form.reset();
        toast("Compte " + role + " créé avec succès !");
        loadAdminDirectory();
        loadConversationsAndContacts();
      } catch (err) {
        toast((err && err.message) || "Échec de création du compte.", "error");
      } finally {
        btn.disabled = false;
        btn.textContent = "Créer le compte et attribuer l'accès";
      }
    });
  }

  /* -------------------- Démarrage -------------------- */
  document.addEventListener("DOMContentLoaded", async function () {
    document.querySelectorAll(".ws-tab").forEach(function (btn) {
      btn.addEventListener("click", function () {
        switchWorkspaceTab(btn.getAttribute("data-tab"));
      });
    });
    document.querySelectorAll("[data-goto-tab]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        switchWorkspaceTab(btn.getAttribute("data-goto-tab"));
      });
    });

    var bellBtn = qs("notif-bell-btn");
    var dropdown = qs("notif-dropdown");
    if (bellBtn && dropdown) {
      bellBtn.addEventListener("click", function () {
        var hidden = dropdown.classList.toggle("hidden");
        bellBtn.setAttribute("aria-expanded", String(!hidden));
      });
    }

    var markAllBtn = qs("mark-all-notifs-btn");
    if (markAllBtn) {
      markAllBtn.addEventListener("click", async function () {
        if (!state.sb || !state.user) return;
        await state.sb.from("notifications").update({ is_read: true }).eq("user_id", state.user.id).eq("is_read", false);
        state.notifications.forEach(function (n) { n.is_read = true; });
        renderNotifications();
      });
    }

    var logoutBtn = qs("logout-btn");
    if (logoutBtn) {
      logoutBtn.addEventListener("click", async function () {
        if (state.sb) await state.sb.auth.signOut();
        window.location.href = "index.html";
      });
    }

    state.sb = window.EnoSupabase && window.EnoSupabase.getClient();
    if (!state.sb) {
      qs("workspace-skeleton").classList.add("hidden");
      qs("workspace-guest").classList.remove("hidden");
      return;
    }

    var ctx = await window.EnoSupabase.getSessionContext();
    qs("workspace-skeleton").classList.add("hidden");

    if (!ctx.user) {
      qs("workspace-guest").classList.remove("hidden");
      return;
    }

    qs("workspace-app").classList.remove("hidden");
    if (logoutBtn) logoutBtn.classList.remove("hidden");

    await loadProfileAndDetails();
    initRequestForm();
    initMentorForm();
    initMessagingForms();
    initProfileAndCloudinary();
    initAdminPanel();

    await Promise.all([
      loadCategoriesAndRequests(),
      loadParrainage(),
      loadConversationsAndContacts(),
      loadNotifications()
    ]);

    setupRealtimeSubscriptions();

    if (window.location.hash === "#parrainage") {
      switchWorkspaceTab("parrainage");
    }
  });
})();
