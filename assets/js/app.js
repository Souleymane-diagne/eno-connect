(function () {
  "use strict";

  var CONFIG = window.ENO_CONNECT_CONFIG || {};
  var state = {
    data: null,
    placesById: {},
    currentTourIndex: 0,
    searchQuery: "",
    includeUnconfirmed: false,
    highlightedPlaceId: null,
    lastSavedReportText: ""
  };

  /* -------------------- Utilitaires DOM -------------------- */
  function qs(id) {
    return document.getElementById(id);
  }

  function createEl(tag, className, text) {
    var el = document.createElement(tag);
    if (className) el.className = className;
    if (typeof text === "string") el.textContent = text;
    return el;
  }

  function normalizeText(str) {
    return String(str || "")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "");
  }

  function getStatusMeta(status) {
    if (status === "confirmed") {
      return {
        label: "Confirmé visuellement",
        badgeClass: "bg-teal-100 text-teal-900",
        pillClass: "bg-teal-600/95 text-white"
      };
    }
    return {
      label: "À confirmer",
      badgeClass: "bg-amber-100 text-amber-900",
      pillClass: "bg-amber-500/95 text-slate-950"
    };
  }

  /* -------------------- Navigation mobile -------------------- */
  function initMobileNav() {
    var btn = qs("mobile-menu-btn");
    var nav = qs("mobile-nav");
    if (!btn || !nav) return;

    btn.addEventListener("click", function () {
      var isHidden = nav.classList.toggle("hidden");
      btn.setAttribute("aria-expanded", String(!isHidden));
    });

    nav.querySelectorAll("a").forEach(function (link) {
      link.addEventListener("click", function () {
        nav.classList.add("hidden");
        btn.setAttribute("aria-expanded", "false");
      });
    });
  }

  /* -------------------- Localisation & Carte -------------------- */
  function getDestinationTarget() {
    var gps = CONFIG.GPS_CONFIG_PLACEHOLDER || {};
    if (gps.isConfirmed && typeof gps.lat === "number" && typeof gps.lng === "number") {
      return gps.lat + "," + gps.lng;
    }
    return gps.externalSearchQuery || "ENO Keur Massar, Sénégal";
  }

  function buildGoogleMapsDirectionsUrl(origin) {
    var dest = encodeURIComponent(getDestinationTarget());
    if (origin) {
      return "https://www.google.com/maps/dir/?api=1&origin=" + encodeURIComponent(origin) + "&destination=" + dest;
    }
    return "https://www.google.com/maps/search/?api=1&query=" + dest;
  }

  function initMapAndLocation() {
    var gps = CONFIG.GPS_CONFIG_PLACEHOLDER || {};
    var statusPill = qs("gps-status-pill");
    var alertBox = qs("gps-placeholder-alert");
    var directLink = qs("gmaps-direct-link");

    if (directLink) {
      directLink.href = buildGoogleMapsDirectionsUrl(null);
    }

    if (gps.isConfirmed && typeof gps.lat === "number" && typeof gps.lng === "number") {
      if (statusPill) {
        statusPill.textContent = "Coordonnées GPS confirmées";
        statusPill.className = "inline-flex items-center gap-2 text-xs font-semibold px-3 py-1.5 rounded-full bg-teal-100 text-teal-900";
      }
      if (alertBox) alertBox.classList.add("hidden");
    }

    var mapEl = qs("eno-map");
    var fallbackEl = qs("map-fallback");

    if (mapEl) {
      if (typeof window.L === "undefined") {
        mapEl.classList.add("hidden");
        if (fallbackEl) fallbackEl.classList.remove("hidden");
      } else {
        try {
          var lat = gps.isConfirmed ? gps.lat : (gps.areaCenterLat || 14.7825);
          var lng = gps.isConfirmed ? gps.lng : (gps.areaCenterLng || -17.3135);
          var zoom = gps.isConfirmed ? (gps.confirmedZoom || 17) : (gps.areaZoom || 13);

          var map = window.L.map(mapEl, { scrollWheelZoom: false }).setView([lat, lng], zoom);
          var tileLayer = window.L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
            maxZoom: 19,
            attribution: "&copy; OpenStreetMap"
          });

          tileLayer.on("tileerror", function () {
            // Si les tuiles sont bloquées hors ligne, afficher une info discrète sans casser la page
            if (fallbackEl) fallbackEl.classList.remove("hidden");
          });
          tileLayer.addTo(map);

          if (gps.isConfirmed) {
            window.L.marker([lat, lng])
              .addTo(map)
              .bindPopup("<strong>ENO de Keur Massar</strong><br>Entrée principale confirmée")
              .openPopup();
          } else {
            window.L.circle([lat, lng], {
              color: "#0D9488",
              fillColor: "#0D9488",
              fillOpacity: 0.12,
              dashArray: "6, 6",
              radius: 1400
            })
              .addTo(map)
              .bindPopup("<strong>Zone de Keur Massar</strong><br>Position GPS exacte de l'ENO à confirmer sur place.")
              .openPopup();
          }
        } catch (err) {
          mapEl.classList.add("hidden");
          if (fallbackEl) fallbackEl.classList.remove("hidden");
        }
      }
    }

    // Géolocalisation uniquement au clic explicite
    var geoBtn = qs("geo-route-btn");
    var geoFeedback = qs("geo-feedback");
    if (geoBtn) {
      geoBtn.addEventListener("click", function () {
        if (!navigator.geolocation) {
          if (geoFeedback) {
            geoFeedback.textContent = "La géolocalisation n'est pas prise en charge par ce navigateur. Saisissez votre point de départ manuellement.";
          }
          return;
        }
        geoBtn.disabled = true;
        if (geoFeedback) geoFeedback.textContent = "Demande de position en cours (aucune donnée enregistrée)...";

        navigator.geolocation.getCurrentPosition(
          function (pos) {
            geoBtn.disabled = false;
            var origin = pos.coords.latitude.toFixed(6) + "," + pos.coords.longitude.toFixed(6);
            var url = buildGoogleMapsDirectionsUrl(origin);
            if (geoFeedback) {
              geoFeedback.textContent = "Position obtenue uniquement pour cet itinéraire. Ouverture de Google Maps...";
            }
            window.open(url, "_blank", "noopener,noreferrer");
          },
          function (err) {
            geoBtn.disabled = false;
            var msg = "Impossible d'obtenir votre position.";
            if (err && err.code === 1) {
              msg = "Autorisation de géolocalisation refusée. Saisissez votre commune ou quartier ci-dessous.";
            } else if (err && err.code === 3) {
              msg = "Délai dépassé pour la localisation. Réessayez ou utilisez le départ manuel.";
            }
            if (geoFeedback) geoFeedback.textContent = msg;
          },
          { enableHighAccuracy: false, timeout: 10000, maximumAge: 0 }
        );
      });
    }

    // Départ manuel
    var manualForm = qs("manual-route-form");
    var manualInput = qs("manual-origin-input");
    if (manualForm && manualInput) {
      manualForm.addEventListener("submit", function (e) {
        e.preventDefault();
        var origin = manualInput.value.trim();
        var url = buildGoogleMapsDirectionsUrl(origin || null);
        window.open(url, "_blank", "noopener,noreferrer");
      });
    }

    document.querySelectorAll(".origin-chip").forEach(function (chip) {
      chip.addEventListener("click", function () {
        if (manualInput) {
          manualInput.value = chip.getAttribute("data-origin") || "";
          manualInput.focus();
        }
      });
    });
  }

  /* -------------------- Visite photographique immersive guidée -------------------- */
  var TOUR_HOTSPOTS = {
    "step-01": [
      { x: 42, y: 38, label: "Façade & verrière centrale", detail: "Bâtiment blanc à plusieurs niveaux identifiable par sa grande verrière vitrée." },
      { x: 76, y: 66, label: "Clôture & poste d'accès", detail: "Entrée extérieure clôturée donnant accès à la cour de l'ENO." }
    ],
    "step-02": [
      { x: 44, y: 42, label: "Panneau « Entrée »", detail: "Doubles portes vitrées marquées « Entrée » avec rampes latérales." }
    ],
    "step-03": [
      { x: 44, y: 40, label: "BIENVENUE – Information & Orientation", detail: "Comptoir principal pour accueillir et orienter les nouveaux étudiants." },
      { x: 18, y: 74, label: "Bancs d'attente", detail: "Assises en bois disponibles dans le hall d'accueil." }
    ],
    "step-04": [
      { x: 45, y: 76, label: "Sièges d'attente", detail: "Banquettes métalliques alignées le long du mur." }
    ],
    "step-05": [
      { x: 52, y: 24, label: "Panneau Assistante Administrative", detail: "Signalétique officielle au-dessus de la porte (plaque nominative masquée)." }
    ],
    "step-06": [
      { x: 30, y: 22, label: "Panneau Bureau Administrateur", detail: "Signalétique « BUREAU ADMINISTRATEUR » au-dessus de la porte." }
    ],
    "step-07": [
      { x: 46, y: 34, label: "Responsable Pédagogique", detail: "Bureau dédié au suivi pédagogique (plaque nominative floutée)." }
    ],
    "step-09": [
      { x: 50, y: 58, label: "Escalier entre niveaux", detail: "Escalier intérieur carrelé avec rampe ; nombre exact d'étages à confirmer." }
    ],
    "step-10": [
      { x: 36, y: 36, label: "Panneau Amphithéâtre", detail: "Entrée de l'Amphithéâtre reconnaissable à la guirlande « Bienvenue » et son estrade." }
    ],
    "step-11": [
      { x: 52, y: 60, label: "Tables & équipement de projection", detail: "Grande salle de cours équipée pour les séances en présentiel." }
    ],
    "step-12": [
      { x: 42, y: 24, label: "Panneau OPEN SPEACE B", detail: "Accès vitré vers des postes informatiques (conditions d'accès à confirmer)." }
    ],
    "step-13": [
      { x: 46, y: 12, label: "Salle de Vidéo Conférence", detail: "Double porte vitrée donnant sur une grande table de réunion en U." }
    ],
    "step-14": [
      { x: 52, y: 68, label: "Espace Cafétéria", detail: "Tables rondes et chaises blanches dans une pièce vitrée très lumineuse." }
    ],
    "step-15": [
      { x: 40, y: 34, label: "Panneau TOILETTES", detail: "Sanitaires identifiés au-dessus de la porte." }
    ]
  };

  var immersionState = {
    enabled: true,
    autoplayTimer: null,
    autoplayElapsed: 0
  };

  function closeHotspotPopover() {
    var pop = qs("hotspot-popover");
    if (pop) pop.classList.add("hidden");
  }

  function renderTourHotspots(stepId) {
    var layer = qs("tour-hotspots-layer");
    closeHotspotPopover();
    if (!layer) return;
    layer.innerHTML = "";

    var spots = TOUR_HOTSPOTS[stepId] || [];
    spots.forEach(function (spot) {
      var btn = createEl(
        "button",
        "eno-hotspot pointer-events-auto absolute -translate-x-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-[#0D9488]/90 hover:bg-[#0D9488] border-2 border-white text-white text-xs font-extrabold flex items-center justify-center shadow-lg"
      );
      btn.type = "button";
      btn.style.left = spot.x + "%";
      btn.style.top = spot.y + "%";
      btn.textContent = "+";
      btn.setAttribute("aria-label", spot.label);
      btn.title = spot.label;

      btn.addEventListener("click", function (e) {
        e.stopPropagation();
        var pop = qs("hotspot-popover");
        if (!pop) return;
        qs("hotspot-popover-title").textContent = spot.label;
        qs("hotspot-popover-desc").textContent = spot.detail;
        pop.classList.remove("hidden");
      });

      layer.appendChild(btn);
    });
  }

  function renderTourStep(index) {
    var steps = (state.data && state.data.tourSteps) || [];
    if (!steps.length) return;

    var bounded = ((index % steps.length) + steps.length) % steps.length;
    state.currentTourIndex = bounded;
    var step = steps[bounded];
    var statusMeta = getStatusMeta(step.status);

    var mainImg = qs("tour-main-img");
    var stepBadge = qs("tour-step-badge");
    var statusBadge = qs("tour-status-badge");
    var subtitleEl = qs("tour-step-subtitle");
    var titleEl = qs("tour-step-title");
    var captionEl = qs("tour-step-caption");

    if (mainImg) {
      mainImg.style.opacity = "0.25";
      mainImg.onload = function () {
        mainImg.style.opacity = "1";
      };
      mainImg.src = step.photo;
      mainImg.alt = step.alt || step.title;
      if (mainImg.complete) mainImg.style.opacity = "1";
    }
    if (stepBadge) stepBadge.textContent = "Étape " + step.stepNumber + " / " + steps.length;
    if (statusBadge) {
      statusBadge.textContent = statusMeta.label;
      statusBadge.className = "text-xs font-semibold px-3 py-1.5 rounded-full " + statusMeta.pillClass;
    }
    if (subtitleEl) subtitleEl.textContent = step.subtitle || "";
    if (titleEl) titleEl.textContent = step.title || "";
    if (captionEl) captionEl.textContent = step.caption || "";

    renderTourHotspots(step.id);

    var thumbButtons = document.querySelectorAll(".tour-thumb-btn");
    thumbButtons.forEach(function (btn, idx) {
      var active = idx === bounded;
      btn.setAttribute("aria-current", active ? "true" : "false");
      btn.classList.toggle("ring-2", active);
      btn.classList.toggle("ring-[#0D9488]", active);
      btn.classList.toggle("border-[#0D9488]", active);
      btn.classList.toggle("opacity-75", !active);
    });
  }

  function buildTourThumbs() {
    var container = qs("tour-thumbs");
    var steps = (state.data && state.data.tourSteps) || [];
    if (!container) return;
    container.innerHTML = "";

    steps.forEach(function (step, idx) {
      var btn = createEl(
        "button",
        "tour-thumb-btn shrink-0 w-36 text-left rounded-xl border border-slate-200 bg-white overflow-hidden transition-all focus:outline-none"
      );
      btn.type = "button";
      btn.setAttribute("role", "listitem");
      btn.setAttribute("aria-label", "Étape " + step.stepNumber + " : " + step.title);

      var img = createEl("img", "w-full h-20 object-cover");
      img.src = step.thumb;
      img.alt = step.alt || step.title;
      img.loading = "lazy";
      img.decoding = "async";

      var body = createEl("div", "p-2");
      var num = createEl("p", "text-[11px] font-bold text-[#0D9488]", "Étape " + step.stepNumber);
      var ttl = createEl("p", "text-xs font-semibold text-[#10243B] truncate", step.title);
      body.appendChild(num);
      body.appendChild(ttl);

      btn.appendChild(img);
      btn.appendChild(body);
      btn.addEventListener("click", function () {
        renderTourStep(idx);
      });
      container.appendChild(btn);
    });
  }

  function buildAllPhotosGallery() {
    var grid = qs("all-photos-grid");
    var toggleBtn = qs("toggle-all-photos-btn");
    var drawer = qs("all-photos-drawer");
    var icon = qs("toggle-all-photos-icon");
    var photos = (state.data && state.data.allPhotos) || [];

    if (grid) {
      grid.innerHTML = "";
      photos.forEach(function (item) {
        var card = createEl(
          "button",
          "text-left rounded-xl border border-slate-200 bg-slate-50 hover:border-[#0D9488] overflow-hidden transition-colors"
        );
        card.type = "button";
        card.setAttribute("aria-label", "Photo " + item.number + " : " + item.label);

        var img = createEl("img", "w-full h-24 object-cover");
        img.src = item.thumb;
        img.alt = item.label;
        img.loading = "lazy";
        img.decoding = "async";

        var meta = createEl("div", "p-2");
        var top = createEl("div", "flex items-center justify-between gap-1");
        top.appendChild(createEl("span", "text-[11px] font-bold text-[#0D9488]", "#" + String(item.number).padStart(2, "0")));
        if (item.status !== "confirmed") {
          top.appendChild(createEl("span", "text-[10px] font-semibold bg-amber-100 text-amber-900 px-1.5 py-0.5 rounded", "À conf."));
        }
        meta.appendChild(top);
        meta.appendChild(createEl("p", "text-[11px] font-medium text-[#10243B] line-clamp-2 mt-0.5", item.label));

        card.appendChild(img);
        card.appendChild(meta);
        card.addEventListener("click", function () {
          if (item.placeId && state.placesById[item.placeId]) {
            openPlaceModal(item.placeId, item.web);
          }
        });
        grid.appendChild(card);
      });
    }

    if (toggleBtn && drawer) {
      toggleBtn.addEventListener("click", function () {
        var isHidden = drawer.classList.toggle("hidden");
        toggleBtn.setAttribute("aria-expanded", String(!isHidden));
        if (icon) icon.textContent = isHidden ? "▼" : "▲";
      });
    }
  }

  function initTourControls() {
    var prevBtn = qs("tour-prev-btn");
    var nextBtn = qs("tour-next-btn");
    var openCardBtn = qs("tour-open-card-btn");
    var showPlanBtn = qs("tour-show-plan-btn");

    if (prevBtn) {
      prevBtn.addEventListener("click", function () {
        renderTourStep(state.currentTourIndex - 1);
      });
    }
    if (nextBtn) {
      nextBtn.addEventListener("click", function () {
        renderTourStep(state.currentTourIndex + 1);
      });
    }
    if (openCardBtn) {
      openCardBtn.addEventListener("click", function () {
        var steps = (state.data && state.data.tourSteps) || [];
        var step = steps[state.currentTourIndex];
        if (step && step.placeId) openPlaceModal(step.placeId, step.photo);
      });
    }
    if (showPlanBtn) {
      showPlanBtn.addEventListener("click", function () {
        var steps = (state.data && state.data.tourSteps) || [];
        var step = steps[state.currentTourIndex];
        if (step && step.placeId) focusPlaceOnPlan(step.placeId);
      });
    }

    // Contrôles d'immersion (parallaxe perspective 3D douce + Ken Burns + lecture guidée + plein écran)
    var viewport = qs("immersion-viewport");
    var immersionBtn = qs("toggle-immersion-btn");
    var autoplayBtn = qs("toggle-autoplay-btn");
    var autoplayWrap = qs("tour-autoplay-progress-wrap");
    var autoplayBar = qs("tour-autoplay-progress");
    var fullscreenBtn = qs("toggle-fullscreen-btn");
    var popCloseBtn = qs("hotspot-popover-close");

    if (popCloseBtn) {
      popCloseBtn.addEventListener("click", closeHotspotPopover);
    }

    var prefersReduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (prefersReduced && viewport) {
      immersionState.enabled = false;
      viewport.classList.remove("immersion-active");
    }

    if (viewport) {
      viewport.addEventListener("mousemove", function (e) {
        if (!immersionState.enabled) return;
        var rect = viewport.getBoundingClientRect();
        var nx = (e.clientX - rect.left) / rect.width - 0.5;
        var ny = (e.clientY - rect.top) / rect.height - 0.5;
        var rx = (-ny * 4.5).toFixed(2);
        var ry = (nx * 5.5).toFixed(2);
        viewport.style.transform = "rotateX(" + rx + "deg) rotateY(" + ry + "deg)";
      });
      viewport.addEventListener("mouseleave", function () {
        viewport.style.transform = "rotateX(0deg) rotateY(0deg)";
      });
    }

    if (immersionBtn && viewport) {
      immersionBtn.addEventListener("click", function () {
        immersionState.enabled = !immersionState.enabled;
        viewport.classList.toggle("immersion-active", immersionState.enabled);
        if (!immersionState.enabled) {
          viewport.style.transform = "rotateX(0deg) rotateY(0deg)";
        }
        immersionBtn.setAttribute("aria-pressed", String(immersionState.enabled));
        immersionBtn.querySelector("span:last-child").textContent = immersionState.enabled ? "Effet immersion : ON" : "Effet immersion : OFF";
      });
    }

    function stopAutoplay() {
      if (immersionState.autoplayTimer) {
        clearInterval(immersionState.autoplayTimer);
        immersionState.autoplayTimer = null;
      }
      immersionState.autoplayElapsed = 0;
      if (autoplayWrap) autoplayWrap.classList.add("hidden");
      if (autoplayBar) autoplayBar.style.width = "0%";
      if (autoplayBtn) {
        autoplayBtn.setAttribute("aria-pressed", "false");
        autoplayBtn.textContent = "▶ Lecture guidée";
      }
    }

    if (autoplayBtn) {
      autoplayBtn.addEventListener("click", function () {
        if (immersionState.autoplayTimer) {
          stopAutoplay();
          return;
        }
        autoplayBtn.setAttribute("aria-pressed", "true");
        autoplayBtn.textContent = "⏸ Pause visite";
        if (autoplayWrap) autoplayWrap.classList.remove("hidden");
        var duration = 5000;
        var tick = 100;
        immersionState.autoplayElapsed = 0;
        immersionState.autoplayTimer = setInterval(function () {
          immersionState.autoplayElapsed += tick;
          var pct = Math.min(100, Math.round((immersionState.autoplayElapsed / duration) * 100));
          if (autoplayBar) autoplayBar.style.width = pct + "%";
          if (immersionState.autoplayElapsed >= duration) {
            immersionState.autoplayElapsed = 0;
            renderTourStep(state.currentTourIndex + 1);
          }
        }, tick);
      });
    }

    if (fullscreenBtn && viewport) {
      fullscreenBtn.addEventListener("click", function () {
        if (document.fullscreenElement) {
          document.exitFullscreen().catch(function () {});
        } else if (viewport.requestFullscreen) {
          viewport.requestFullscreen().catch(function () {});
        }
      });
    }

    document.addEventListener("keydown", function (e) {
      var placeModalOpen = qs("place-modal") && !qs("place-modal").hidden;
      var reportModalOpen = qs("report-modal") && !qs("report-modal").hidden;
      if (e.key === "Escape") {
        if (placeModalOpen) closePlaceModal();
        if (reportModalOpen) closeReportModal();
        return;
      }
      if (placeModalOpen || reportModalOpen) return;
      var activeTag = document.activeElement && document.activeElement.tagName;
      if (activeTag === "INPUT" || activeTag === "TEXTAREA" || activeTag === "SELECT") return;

      if (e.key === "ArrowLeft") {
        renderTourStep(state.currentTourIndex - 1);
      } else if (e.key === "ArrowRight") {
        renderTourStep(state.currentTourIndex + 1);
      }
    });
  }

  /* -------------------- Plan provisoire schématique -------------------- */
  var ZONE_DEFINITIONS = [
    { key: "exterior", title: "Approche & Entrée extérieure", desc: "Abords et porte principale" },
    { key: "accueil", title: "Accueil, Orientation & Attente", desc: "Repères dès l'entrée dans le bâtiment" },
    { key: "administration", title: "Bureaux Administratifs", desc: "Services administratifs et pédagogiques" },
    { key: "pedagogie", title: "Pédagogie & Salles", desc: "Cours, amphithéâtre, visioconférence, open spaces" },
    { key: "services", title: "Vie étudiante & Sanitaires", desc: "Cafétéria et toilettes publiques/visiteurs" },
    { key: "circulation", title: "Circulations", desc: "Couloirs et escalier intérieur (étages à confirmer)" },
    { key: "technique", title: "Locaux techniques / À confirmer", desc: "Accès restreints ou fonctions à valider" }
  ];

  function renderPlanZones() {
    var grid = qs("plan-zones-grid");
    if (!grid || !state.data) return;
    grid.innerHTML = "";

    ZONE_DEFINITIONS.forEach(function (zoneDef) {
      var zonePlaces = state.data.places.filter(function (p) {
        return p.zone === zoneDef.key;
      });
      if (!zonePlaces.length) return;

      var card = createEl("div", "rounded-2xl border border-slate-200 bg-slate-50 p-4 space-y-3");
      var head = createEl("div", "");
      head.appendChild(createEl("h3", "font-bold text-sm text-[#10243B]", zoneDef.title));
      head.appendChild(createEl("p", "text-xs text-slate-500 mt-0.5", zoneDef.desc));
      card.appendChild(head);

      var list = createEl("div", "space-y-2");
      zonePlaces.forEach(function (place) {
        var isHighlighted = state.highlightedPlaceId === place.id;
        var itemBtn = createEl(
          "button",
          "w-full text-left px-3 py-2 rounded-xl border text-xs transition-all flex items-center justify-between gap-2 " +
            (isHighlighted
              ? "bg-[#0D9488] text-white border-[#0D9488] font-bold shadow-sm"
              : "bg-white hover:border-[#0D9488] text-[#10243B] border-slate-200 font-medium")
        );
        itemBtn.type = "button";
        itemBtn.setAttribute("data-plan-place-id", place.id);

        itemBtn.appendChild(createEl("span", "truncate", place.name));
        var tag = createEl(
          "span",
          "shrink-0 text-[10px] px-2 py-0.5 rounded-full " +
            (isHighlighted
              ? "bg-white/20 text-white"
              : place.status === "confirmed"
              ? "bg-teal-50 text-teal-800"
              : "bg-amber-100 text-amber-900"),
          place.status === "confirmed" ? "Confirmé" : "À conf."
        );
        itemBtn.appendChild(tag);
        itemBtn.addEventListener("click", function () {
          state.highlightedPlaceId = place.id;
          renderPlanZones();
          openPlaceModal(place.id);
        });
        list.appendChild(itemBtn);
      });

      card.appendChild(list);
      grid.appendChild(card);
    });
  }

  function focusPlaceOnPlan(placeId) {
    state.highlightedPlaceId = placeId;
    renderPlanZones();
    closePlaceModal();
    var planSec = qs("plan");
    if (planSec) {
      planSec.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  /* -------------------- Recherche & Fiches de lieux -------------------- */
  function matchesSearch(place, normalizedQuery) {
    if (!normalizedQuery) return true;
    var haystack = normalizeText(
      [
        place.name,
        place.category,
        place.shortDescription,
        place.description,
        (place.keywords || []).join(" ")
      ].join(" ")
    );
    return haystack.indexOf(normalizedQuery) !== -1;
  }

  function renderPlacesGrid() {
    var grid = qs("places-grid");
    var countEl = qs("search-results-count");
    var hintEl = qs("hidden-unconfirmed-hint");
    if (!grid || !state.data) return;

    var q = normalizeText(state.searchQuery.trim());
    var allMatching = state.data.places.filter(function (p) {
      return matchesSearch(p, q);
    });

    var visible = allMatching.filter(function (p) {
      return state.includeUnconfirmed || p.status === "confirmed";
    });
    var hiddenCount = allMatching.length - visible.length;

    if (countEl) {
      countEl.textContent = visible.length + " lieu(x) affiché(s)" + (q ? " pour « " + state.searchQuery.trim() + " »" : "");
    }
    if (hintEl) {
      if (hiddenCount > 0) {
        hintEl.textContent = hiddenCount + " espace(s) « à confirmer » masqué(s) — cochez l'option ci-dessus pour les afficher.";
        hintEl.classList.remove("hidden");
      } else {
        hintEl.classList.add("hidden");
      }
    }

    grid.innerHTML = "";

    if (!visible.length) {
      var empty = createEl("div", "sm:col-span-2 lg:col-span-3 rounded-2xl border border-slate-200 bg-slate-50 p-6 text-center space-y-2");
      empty.appendChild(createEl("p", "font-bold text-[#10243B]", "Aucun lieu confirmé ne correspond à cette recherche."));
      empty.appendChild(createEl("p", "text-xs text-slate-600", "Essayez un autre mot-clé (ex. orientation, toilettes, salle, bureau, escalier) ou activez les espaces « à confirmer »."));
      grid.appendChild(empty);
      return;
    }

    visible.forEach(function (place) {
      var statusMeta = getStatusMeta(place.status);
      var primaryPhoto = (place.photos && place.photos[0]) || {};

      var card = createEl("article", "eno-card rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-sm flex flex-col justify-between");
      var topWrap = createEl("div", "");

      var imgWrap = createEl("div", "relative h-44 bg-slate-100 overflow-hidden");
      var img = createEl("img", "w-full h-full object-cover");
      img.src = primaryPhoto.thumb || primaryPhoto.web || "assets/media/thumbs/eno-01.jpg";
      img.alt = primaryPhoto.alt || place.name;
      img.loading = "lazy";
      img.decoding = "async";
      imgWrap.appendChild(img);

      var badge = createEl("span", "absolute top-2.5 left-2.5 text-[11px] font-bold px-2.5 py-1 rounded-full " + statusMeta.badgeClass, statusMeta.label);
      imgWrap.appendChild(badge);
      topWrap.appendChild(imgWrap);

      var body = createEl("div", "p-4 space-y-2");
      body.appendChild(createEl("p", "text-[11px] font-bold uppercase tracking-wider text-[#0D9488]", place.category));
      body.appendChild(createEl("h3", "font-bold text-base text-[#10243B] leading-snug", place.name));
      body.appendChild(createEl("p", "text-xs text-slate-600 leading-relaxed", place.shortDescription));
      body.appendChild(createEl("p", "text-[11px] text-slate-500 pt-1", "Étage : " + place.floorLabel));
      topWrap.appendChild(body);

      var actions = createEl("div", "px-4 pb-4 pt-2 flex gap-2 border-t border-slate-100");
      var detailsBtn = createEl("button", "flex-1 bg-[#10243B] hover:bg-slate-800 text-white text-xs font-semibold py-2.5 px-3 rounded-xl transition-colors", "Fiche détaillée");
      detailsBtn.type = "button";
      detailsBtn.addEventListener("click", function () {
        openPlaceModal(place.id);
      });

      var planBtn = createEl("button", "bg-slate-100 hover:bg-slate-200 text-[#10243B] text-xs font-semibold py-2.5 px-3 rounded-xl transition-colors", "Plan");
      planBtn.type = "button";
      planBtn.setAttribute("aria-label", "Voir " + place.name + " sur le plan provisoire");
      planBtn.addEventListener("click", function () {
        focusPlaceOnPlan(place.id);
      });

      actions.appendChild(detailsBtn);
      actions.appendChild(planBtn);
      card.appendChild(topWrap);
      card.appendChild(actions);
      grid.appendChild(card);
    });
  }

  function initSearchControls() {
    var input = qs("place-search-input");
    var toggle = qs("include-unconfirmed-toggle");
    var chips = document.querySelectorAll(".filter-chip");

    if (input) {
      input.addEventListener("input", function () {
        state.searchQuery = input.value;
        renderPlacesGrid();
      });
    }

    if (toggle) {
      toggle.addEventListener("change", function () {
        state.includeUnconfirmed = toggle.checked;
        renderPlacesGrid();
      });
    }

    chips.forEach(function (chip) {
      chip.addEventListener("click", function () {
        var q = chip.getAttribute("data-query") || "";
        state.searchQuery = q;
        if (input) input.value = q;

        chips.forEach(function (c) {
          var isSelected = c === chip;
          c.classList.toggle("bg-[#10243B]", isSelected);
          c.classList.toggle("text-white", isSelected);
          c.classList.toggle("bg-slate-100", !isSelected);
          c.classList.toggle("text-slate-800", !isSelected);
        });
        renderPlacesGrid();
      });
    });
  }

  /* -------------------- Modale Fiche de Lieu -------------------- */
  function openPlaceModal(placeId, preferredPhotoWeb) {
    var place = state.placesById[placeId];
    var modal = qs("place-modal");
    if (!place || !modal) return;

    var statusMeta = getStatusMeta(place.status);
    var firstPhoto = (place.photos && place.photos[0]) || {};

    qs("modal-place-category").textContent = place.category;
    qs("modal-place-title").textContent = place.name;

    var mainImg = qs("modal-place-img");
    mainImg.src = preferredPhotoWeb || firstPhoto.web || "";
    mainImg.alt = firstPhoto.alt || place.name;

    var gallery = qs("modal-place-gallery");
    gallery.innerHTML = "";
    if (place.photos && place.photos.length > 1) {
      place.photos.forEach(function (ph) {
        var thumbBtn = createEl("button", "rounded-lg overflow-hidden border border-slate-300 hover:border-[#0D9488] focus:outline-none");
        thumbBtn.type = "button";
        thumbBtn.setAttribute("aria-label", "Voir photo #" + ph.number);
        var tImg = createEl("img", "w-16 h-12 object-cover");
        tImg.src = ph.thumb;
        tImg.alt = ph.alt;
        thumbBtn.appendChild(tImg);
        thumbBtn.addEventListener("click", function () {
          mainImg.src = ph.web;
          mainImg.alt = ph.alt;
        });
        gallery.appendChild(thumbBtn);
      });
    }

    var statusBadge = qs("modal-place-status");
    statusBadge.textContent = statusMeta.label;
    statusBadge.className = "text-xs font-bold px-3 py-1 rounded-full " + statusMeta.badgeClass;

    qs("modal-place-verified").textContent = CONFIG.lastVerifiedLabel || "17 décembre 2026";
    qs("modal-place-desc").textContent = place.description;
    qs("modal-place-floor").textContent = place.floorLabel || "À confirmer sur place";
    qs("modal-place-landmark").textContent = place.landmark || "À confirmer sur place";
    qs("modal-place-hours").textContent = place.hoursLabel || "Non fournis officiellement";
    qs("modal-place-access").textContent = place.accessNote || "Aucune précision supplémentaire";

    var privacyEl = qs("modal-place-privacy");
    if (place.privacyNote) {
      privacyEl.textContent = "Confidentialité : " + place.privacyNote;
      privacyEl.classList.remove("hidden");
    } else {
      privacyEl.classList.add("hidden");
    }

    qs("modal-view-plan-btn").onclick = function () {
      focusPlaceOnPlan(place.id);
    };
    qs("modal-report-place-btn").onclick = function () {
      closePlaceModal();
      openReportModal(place.name);
    };

    modal.hidden = false;
    document.body.classList.add("overflow-hidden");
    qs("close-place-modal-btn").focus();
  }

  function closePlaceModal() {
    var modal = qs("place-modal");
    if (!modal || modal.hidden) return;
    modal.hidden = true;
    document.body.classList.remove("overflow-hidden");
  }

  /* -------------------- Modale Signalement -------------------- */
  function openReportModal(prefillPlaceName) {
    var modal = qs("report-modal");
    if (!modal) return;
    var placeInput = qs("report-place-input");
    var successBox = qs("report-success-box");
    if (placeInput && prefillPlaceName) placeInput.value = prefillPlaceName;
    if (successBox) successBox.classList.add("hidden");

    modal.hidden = false;
    document.body.classList.add("overflow-hidden");
    if (placeInput) placeInput.focus();
  }

  function closeReportModal() {
    var modal = qs("report-modal");
    if (!modal || modal.hidden) return;
    modal.hidden = true;
    document.body.classList.remove("overflow-hidden");
  }

  function initModalsAndReporting() {
    var closePlaceBtn = qs("close-place-modal-btn");
    var placeModal = qs("place-modal");
    if (closePlaceBtn) closePlaceBtn.addEventListener("click", closePlaceModal);
    if (placeModal) {
      placeModal.addEventListener("click", function (e) {
        if (e.target === placeModal) closePlaceModal();
      });
    }

    var reportHeaderBtn = qs("open-report-header-btn");
    var reportSectionBtn = qs("open-report-section-btn");
    var closeReportBtn = qs("close-report-modal-btn");
    var cancelReportBtn = qs("cancel-report-btn");
    var reportModal = qs("report-modal");
    var reportForm = qs("report-form");
    var copyBtn = qs("copy-report-btn");

    if (reportHeaderBtn) reportHeaderBtn.addEventListener("click", function () { openReportModal(""); });
    if (reportSectionBtn) reportSectionBtn.addEventListener("click", function () { openReportModal(""); });
    if (closeReportBtn) closeReportBtn.addEventListener("click", closeReportModal);
    if (cancelReportBtn) cancelReportBtn.addEventListener("click", closeReportModal);
    if (reportModal) {
      reportModal.addEventListener("click", function (e) {
        if (e.target === reportModal) closeReportModal();
      });
    }

    if (reportForm) {
      reportForm.addEventListener("submit", function (e) {
        e.preventDefault();
        var placeName = qs("report-place-input").value.trim();
        var issueType = qs("report-type-select").value;
        var details = qs("report-details-input").value.trim();

        var entry = {
          place: placeName,
          type: issueType,
          details: details,
          createdAt: new Date().toISOString()
        };

        try {
          var existing = JSON.parse(localStorage.getItem("eno_connect_reports") || "[]");
          existing.push(entry);
          localStorage.setItem("eno_connect_reports", JSON.stringify(existing));
        } catch (storageErr) {
          // Stockage local indisponible, continuer simplement avec la copie texte
        }

        state.lastSavedReportText =
          "[ENO CONNECT — Signalement]\nLieu : " + placeName + "\nType : " + issueType + "\nDétails : " + details;

        qs("report-success-box").classList.remove("hidden");
        qs("report-details-input").value = "";
      });
    }

    if (copyBtn) {
      copyBtn.addEventListener("click", function () {
        if (!state.lastSavedReportText || !navigator.clipboard) return;
        navigator.clipboard.writeText(state.lastSavedReportText).then(function () {
          copyBtn.textContent = "Résumé copié dans le presse-papiers !";
        });
      });
    }
  }

  /* -------------------- Checklist terrain -------------------- */
  function renderVerificationChecklist() {
    var grid = qs("checklist-grid");
    var items = (state.data && state.data.fieldVerificationChecklist) || [];
    if (!grid) return;
    grid.innerHTML = "";

    items.forEach(function (item) {
      var card = createEl("div", "rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-1.5");
      var top = createEl("div", "flex items-center justify-between gap-2");
      top.appendChild(createEl("h3", "font-bold text-sm text-[#10243B]", item.title));
      var badgeColor =
        item.priority === "Critique"
          ? "bg-red-100 text-red-900"
          : item.priority === "Haute"
          ? "bg-amber-100 text-amber-900"
          : "bg-slate-200 text-slate-800";
      top.appendChild(createEl("span", "shrink-0 text-[10px] font-bold px-2 py-0.5 rounded-full " + badgeColor, item.priority));
      card.appendChild(top);
      card.appendChild(createEl("p", "text-xs text-slate-600 leading-relaxed", item.detail));
      grid.appendChild(card);
    });
  }

  /* -------------------- Chargement des données -------------------- */
  function loadInventory() {
    var errorBanner = qs("data-error-banner");
    var url = CONFIG.dataSourceUrl || "data/eno-keur-massar.json";

    fetch(url)
      .then(function (res) {
        if (!res.ok) throw new Error("HTTP " + res.status);
        return res.json();
      })
      .then(function (json) {
        if (errorBanner) errorBanner.classList.add("hidden");
        state.data = json;
        state.placesById = {};
        (json.places || []).forEach(function (p) {
          state.placesById[p.id] = p;
        });

        buildTourThumbs();
        renderTourStep(0);
        buildAllPhotosGallery();
        renderPlanZones();
        renderPlacesGrid();
        renderVerificationChecklist();
      })
      .catch(function () {
        if (errorBanner) errorBanner.classList.remove("hidden");
      });
  }

  /* -------------------- Initialisation -------------------- */
  document.addEventListener("DOMContentLoaded", function () {
    initMapAndLocation();
    initTourControls();
    initSearchControls();
    initModalsAndReporting();

    var retryBtn = qs("retry-load-btn");
    if (retryBtn) retryBtn.addEventListener("click", loadInventory);

    loadInventory();
  });
})();
