/**
 * Configuration centrale de la rubrique « Découvrir l'ENO » (ENO CONNECT).
 * Aucun secret ni clé privée ne doit être placé ici.
 *
 * IMPORTANT : Tant que les coordonnées GPS exactes de l'entrée principale
 * de l'ENO de Keur Massar n'ont pas été relevées sur place, conserver
 * `isConfirmed: false` et ne pas publier de point GPS inventé.
 */
window.ENO_CONNECT_CONFIG = {
  establishmentName: "ENO de Keur Massar",
  platformName: "ENO CONNECT",
  disclaimer:
    "Initiative étudiante indépendante — ENO CONNECT n'est pas un service officiel de l'UN-CHK.",
  dataSourceUrl: "data/eno-keur-massar.json",
  lastVerifiedDate: "2026-12-17",
  lastVerifiedLabel: "17 décembre 2026",

  /**
   * Constante PLACEHOLDER pour les coordonnées GPS de l'entrée principale.
   * Renseigner `lat` et `lng` exacts après relevé terrain puis passer `isConfirmed` à `true`.
   */
  GPS_CONFIG_PLACEHOLDER: {
    isConfirmed: false,
    lat: null,
    lng: null,
    // Centre indicatif large de la commune de Keur Massar uniquement pour cadrer la carte de zone.
    areaCenterLat: 14.7825,
    areaCenterLng: -17.3135,
    areaZoom: 13,
    confirmedZoom: 17,
    statusLabel: "Position GPS exacte à confirmer sur place",
    externalSearchQuery: "ENO Keur Massar, Sénégal"
  },

  /**
   * Repères extérieurs (arrêts de transport, axes principaux).
   * Laisser vide tant que les repères n'ont pas été vérifiés sur place.
   */
  EXTERIOR_LANDMARKS_PLACEHOLDER: {
    isConfirmed: false,
    items: []
  },

  /**
   * Adresse ou canal facultatif de remontée des signalements (sans exposer de secret).
   * Les signalements sont enregistrés localement dans le navigateur et exportables.
   */
  reportingEmail: ""
};
