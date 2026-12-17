/**
 * Module de compression automatique d'images (Canvas + WebP) et d'upload Cloudinary.
 * - Vérifie les magic bytes (type MIME réel).
 * - Refuse PDF, vidéos et formats non-images pour la compression/Cloudinary public.
 * - Compresse automatiquement côté client avant upload (> 500 Ko ou dimensions dépassées).
 * - Affiche aperçu original vs compressé, tailles et % d'économie.
 */
(function () {
  "use strict";

  var PRESETS = {
    profile: { maxWidth: 800, maxHeight: 800, targetMinKb: 100, targetMaxKb: 200, initialQuality: 0.86, minQuality: 0.56 },
    content: { maxWidth: 1600, maxHeight: 1600, targetMinKb: 200, targetMaxKb: 400, initialQuality: 0.86, minQuality: 0.55 },
    tour:    { maxWidth: 1920, maxHeight: 1920, targetMinKb: 300, targetMaxKb: 600, initialQuality: 0.88, minQuality: 0.60 }
  };

  var ALLOWED_IMAGE_MIMES = ["image/jpeg", "image/png", "image/webp", "image/gif"];

  function formatBytes(bytes) {
    if (bytes < 1024) return bytes + " o";
    var kb = bytes / 1024;
    if (kb < 1024) return Math.round(kb) + " Ko";
    return (kb / 1024).toFixed(2).replace(".", ",") + " Mo";
  }

  /**
   * Détection du type MIME réel via magic bytes.
   */
  async function detectRealMime(file) {
    var slice = file.slice(0, 12);
    var buf = await slice.arrayBuffer();
    var bytes = new Uint8Array(buf);
    if (bytes.length < 4) return "unknown";

    // PDF: %PDF
    if (bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46) {
      return "application/pdf";
    }
    // JPEG: FF D8 FF
    if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
      return "image/jpeg";
    }
    // PNG: 89 50 4E 47
    if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
      return "image/png";
    }
    // GIF: GIF8
    if (bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x38) {
      return "image/gif";
    }
    // WebP: RIFF....WEBP
    if (
      bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
      bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50
    ) {
      return "image/webp";
    }
    // MP4 / ISO BMFF (ftyp)
    if (bytes[4] === 0x66 && bytes[5] === 0x74 && bytes[6] === 0x79 && bytes[7] === 0x70) {
      return "video/mp4";
    }

    return file.type || "unknown";
  }

  function supportsWebPEncode() {
    try {
      var c = document.createElement("canvas");
      c.width = 2;
      c.height = 2;
      return c.toDataURL("image/webp").indexOf("data:image/webp") === 0;
    } catch (e) {
      return false;
    }
  }

  async function decodeWithOrientation(file) {
    if (typeof window.createImageBitmap === "function") {
      try {
        var bitmap = await window.createImageBitmap(file, { imageOrientation: "from-image" });
        return {
          width: bitmap.width,
          height: bitmap.height,
          draw: function (ctx, w, h) { ctx.drawImage(bitmap, 0, 0, w, h); },
          cleanup: function () { if (bitmap.close) bitmap.close(); }
        };
      } catch (e) {
        // Fallback ci-dessous
      }
    }

    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () {
        resolve({
          width: img.naturalWidth,
          height: img.naturalHeight,
          draw: function (ctx, w, h) { ctx.drawImage(img, 0, 0, w, h); },
          cleanup: function () { URL.revokeObjectURL(url); }
        });
      };
      img.onerror = function () {
        URL.revokeObjectURL(url);
        reject(new Error("Impossible de décoder l'image."));
      };
      img.src = url;
    });
  }

  function canvasToBlob(canvas, mime, quality) {
    return new Promise(function (resolve) {
      canvas.toBlob(function (blob) {
        resolve(blob);
      }, mime, quality);
    });
  }

  /**
   * Compresse une image selon le preset ('profile' | 'content' | 'tour').
   */
  async function compressImage(file, presetName) {
    var cfg = (window.ENO_CONNECT_CONFIG && window.ENO_CONNECT_CONFIG.CLOUDINARY_CONFIG) || {};
    var maxInitial = cfg.maxInitialBytes || 15 * 1024 * 1024;
    var threshold = cfg.autoCompressThresholdBytes || 500 * 1024;
    var preset = PRESETS[presetName] || PRESETS.profile;

    if (!file) throw new Error("Aucun fichier sélectionné.");
    if (file.size > maxInitial) {
      throw new Error("Fichier trop volumineux (max " + formatBytes(maxInitial) + ").");
    }

    var realMime = await detectRealMime(file);
    if (realMime === "application/pdf") {
      throw new Error("Les fichiers PDF ne peuvent pas être compressés comme des images. Utilisez les pièces jointes privées.");
    }
    if (realMime.indexOf("video/") === 0) {
      throw new Error("Les vidéos ne sont pas acceptées ici.");
    }
    if (ALLOWED_IMAGE_MIMES.indexOf(realMime) === -1) {
      throw new Error("Format d'image non pris en charge (" + realMime + "). Formats acceptés : JPEG, PNG, WebP.");
    }

    var decoded = await decodeWithOrientation(file);
    var ratio = Math.min(1, preset.maxWidth / decoded.width, preset.maxHeight / decoded.height);
    var targetW = Math.max(1, Math.round(decoded.width * ratio));
    var targetH = Math.max(1, Math.round(decoded.height * ratio));
    var needsResize = ratio < 1;
    var needsCompress = file.size > threshold || needsResize || realMime === "image/png";

    if (!needsCompress) {
      decoded.cleanup();
      return {
        file: file,
        originalFile: file,
        originalSize: file.size,
        compressedSize: file.size,
        savedPercent: 0,
        width: decoded.width,
        height: decoded.height,
        mime: realMime,
        wasCompressed: false
      };
    }

    var canvas = document.createElement("canvas");
    canvas.width = targetW;
    canvas.height = targetH;
    var ctx = canvas.getContext("2d");
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    decoded.draw(ctx, targetW, targetH);
    decoded.cleanup();

    var outMime = supportsWebPEncode() ? "image/webp" : "image/jpeg";
    var ext = outMime === "image/webp" ? ".webp" : ".jpg";
    var targetMaxBytes = preset.targetMaxKb * 1024;

    var q = preset.initialQuality;
    var bestBlob = await canvasToBlob(canvas, outMime, q);

    while (bestBlob && bestBlob.size > targetMaxBytes && q > preset.minQuality) {
      q = Math.max(preset.minQuality, q - 0.08);
      var candidate = await canvasToBlob(canvas, outMime, q);
      if (candidate) bestBlob = candidate;
    }

    if (!bestBlob) {
      throw new Error("Échec de la compression navigateur.");
    }

    // Ne pas augmenter le poids inutilement si l'image originale était déjà très légère et aux bonnes dimensions
    if (!needsResize && bestBlob.size >= file.size) {
      return {
        file: file,
        originalFile: file,
        originalSize: file.size,
        compressedSize: file.size,
        savedPercent: 0,
        width: targetW,
        height: targetH,
        mime: realMime,
        wasCompressed: false
      };
    }

    var baseName = (file.name || "image").replace(/\.[^.]+$/, "");
    var compressedFile = new File([bestBlob], baseName + ext, { type: outMime });
    var saved = file.size > 0 ? Math.max(0, Math.round(((file.size - compressedFile.size) / file.size) * 100)) : 0;

    return {
      file: compressedFile,
      originalFile: file,
      originalSize: file.size,
      compressedSize: compressedFile.size,
      savedPercent: saved,
      width: targetW,
      height: targetH,
      mime: outMime,
      wasCompressed: true
    };
  }

  /**
   * Upload vers Cloudinary (unsigned preset ENO-connect) avec progression réelle.
   */
  function uploadToCloudinary(file, options) {
    var opts = options || {};
    var cfg = (window.ENO_CONNECT_CONFIG && window.ENO_CONNECT_CONFIG.CLOUDINARY_CONFIG) || {};
    var endpoint = cfg.endpoint || "https://api.cloudinary.com/v1_1/mzttmvbt/image/upload";
    var preset = cfg.uploadPreset || "ENO-connect";

    return new Promise(function (resolve, reject) {
      var formData = new FormData();
      formData.append("file", file);
      formData.append("upload_preset", preset);
      if (opts.folder) {
        formData.append("folder", opts.folder);
      }

      var xhr = new XMLHttpRequest();
      xhr.open("POST", endpoint, true);

      xhr.upload.onprogress = function (evt) {
        if (evt.lengthComputable && typeof opts.onProgress === "function") {
          var pct = Math.min(100, Math.round((evt.loaded / evt.total) * 100));
          opts.onProgress(pct);
        }
      };

      xhr.onload = function () {
        try {
          var data = JSON.parse(xhr.responseText || "{}");
          if (xhr.status >= 200 && xhr.status < 300 && data.secure_url) {
            resolve(data);
          } else {
            var msg = (data.error && data.error.message) || ("Erreur Cloudinary (" + xhr.status + ")");
            reject(new Error(msg));
          }
        } catch (err) {
          reject(new Error("Réponse Cloudinary invalide."));
        }
      };

      xhr.onerror = function () {
        reject(new Error("Erreur réseau lors de l'envoi vers Cloudinary."));
      };

      xhr.send(formData);
    });
  }

  /**
   * Transforme une URL Cloudinary pour servir format auto, qualité auto et largeur optimisée.
   */
  function optimizeCloudinaryUrl(url, width) {
    if (!url || typeof url !== "string") return url;
    if (url.indexOf("res.cloudinary.com/") === -1 || url.indexOf("/upload/") === -1) return url;
    var w = width ? ",w_" + width + ",c_limit" : "";
    return url.replace("/upload/", "/upload/f_auto,q_auto" + w + "/");
  }

  window.EnoMedia = {
    formatBytes: formatBytes,
    detectRealMime: detectRealMime,
    compressImage: compressImage,
    uploadToCloudinary: uploadToCloudinary,
    optimizeCloudinaryUrl: optimizeCloudinaryUrl
  };
})();
