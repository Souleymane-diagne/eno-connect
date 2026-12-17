/**
 * Configuration centrale de la plateforme ENO CONNECT.
 * IMPORTANT : Aucune clé secrète (service_role, api_secret) ne doit jamais être placée ici.
 */
window.ENO_CONNECT_CONFIG = {
  establishmentName: "ENO de Keur Massar",
  platformName: "ENO CONNECT",
  slogan: "Un étudiant accompagné, une communauté renforcée.",
  disclaimer:
    "Initiative étudiante indépendante — ENO CONNECT n'est pas un service officiel de l'UN-CHK.",
  dataSourceUrl: "data/eno-keur-massar.json",
  lastVerifiedDate: "2026-12-17",
  lastVerifiedLabel: "17 décembre 2026",

  /**
   * Configuration Supabase publique (Publishable Key uniquement).
   */
  SUPABASE_CONFIG: {
    url: "https://cisuhiwcggvlqafkmdkh.supabase.co",
    publishableKey: "sb_publishable_T80-2ggXgCHJsjN3Erm1ng_9ZD9Yfbb",
    restUrl: "https://cisuhiwcggvlqafkmdkh.supabase.co/rest/v1/",
    storageBucket: "private-attachments"
  },

  /**
   * Configuration Cloudinary publique (upload preset unsigned uniquement).
   */
  CLOUDINARY_CONFIG: {
    cloudName: "mzttmvbt",
    uploadPreset: "ENO-connect",
    endpoint: "https://api.cloudinary.com/v1_1/mzttmvbt/image/upload",
    maxInitialBytes: 15 * 1024 * 1024, // 15 Mo max avant compression client
    autoCompressThresholdBytes: 500 * 1024 // > 500 Ko => compression automatique
  },

  /**
   * Constante PLACEHOLDER pour les coordonnées GPS de l'entrée principale.
   * Renseigner `lat` et `lng` exacts après relevé terrain puis passer `isConfirmed` à `true`.
   */
  GPS_CONFIG_PLACEHOLDER: {
    isConfirmed: false,
    lat: null,
    lng: null,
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

  reportingEmail: ""
};
