/**
 * Page de vérification d'âge. Caméra en direct : le visage est repéré dans le navigateur, et la photo part toute seule
 * après deux secondes de bonne position. Sans caméra en direct (page non sécurisée, accès refusé, vieux navigateur) :
 * appareil photo du téléphone, puis analyse automatique si un visage est trouvé.
 */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var show = function (id, display) { $(id).style.display = display || 'none'; };
  var token = new URLSearchParams(window.location.search).get('token');
  var stream = null, busy = false, startId = 0, loop = null, tab = 'facial';
  var classify = null, memory = [], goodSince = 0, lastGood = 0, startedAt = 0, photo = null;

  var HOLD_MS = 2000;      // durée en bonne position avant la photo
  var GRACE_MS = 450;      // courte perte du visage tolérée
  var MIN_SCORE = 50;      // score cumulé sur les 5 dernières images
  var OVAL = 180;          // largeur du cadre ovale, en pixels (voir .face-overlay)

  // --- Détection du visage ---
  function loadDetector() {
    return fetch('face/facefinder.bin').then(function (res) {
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return res.arrayBuffer();
    }).then(function (buffer) { classify = pico.unpack_cascade(new Int8Array(buffer)); })
      .catch(function (error) { console.warn('Détection du visage indisponible :', error.message); });
  }

  var small = document.createElement('canvas');
  /** Visages trouvés dans une image réduite, du plus sûr au moins sûr, et luminosité moyenne. */
  function findFaces(source, sx, sy, sw, sh, width, useMemory) {
    var height = Math.max(1, Math.round(width * sh / sw));
    small.width = width; small.height = height;
    var ctx = small.getContext('2d', { willReadFrequently: true }) || small.getContext('2d');
    ctx.drawImage(source, sx, sy, sw, sh, 0, 0, width, height);
    var rgba = ctx.getImageData(0, 0, width, height).data, gray = new Uint8Array(width * height), sum = 0;
    for (var i = 0; i < gray.length; i++) {
      gray[i] = (2 * rgba[4 * i] + 7 * rgba[4 * i + 1] + rgba[4 * i + 2]) / 10;
      sum += gray[i];
    }
    var found = pico.run_cascade({ pixels: gray, nrows: height, ncols: width, ldim: width }, classify,
      { shiftfactor: 0.1, minsize: Math.round(Math.min(width, height) * 0.13), maxsize: 1000, scalefactor: 1.1 });
    if (useMemory) {
      memory.push(found);
      if (memory.length > 5) memory.shift();
      found = [].concat.apply([], memory);
    }
    var faces = pico.cluster_detections(found, 0.2).sort(function (a, b) { return b[3] - a[3]; });
    return { faces: faces, light: sum / gray.length, width: width, height: height };
  }

  /** Ce qu'il reste à corriger, ou null si le visage est bien placé. */
  function problemWith(result, scale) {
    var faces = result.faces.filter(function (f) { return f[3] > MIN_SCORE; });
    if (result.light < 40) return 'Il fait trop sombre, éclairez votre visage';
    if (!faces.length) return 'Placez votre visage dans le cadre';
    var big = faces.filter(function (f) { return f[2] > faces[0][2] * 0.6; });
    if (big.length > 1) return 'Une seule personne devant la caméra';
    var face = faces[0], oval = OVAL * scale, size = face[2] / oval;
    if (size < 0.62) return 'Approchez-vous un peu';
    if (size > 1.4) return 'Reculez un peu';
    if (Math.abs(face[1] - result.width / 2) > oval * 0.27 || Math.abs(face[0] - result.height / 2) > oval * 0.33) return 'Centrez votre visage dans le cadre';
    return null;
  }

  function hint(text, ready) {
    if ($('faceHint').textContent !== text) $('faceHint').textContent = text;
    show('faceHint', text ? 'block' : 'none');
    $('faceOverlay').classList.toggle('ready', Boolean(ready));
  }

  function watch() {
    clearTimeout(loop);
    if (!stream || busy || photo) return;
    var video = $('videoFeed'), box = $('cameraWrapper'), now = Date.now();
    if (classify && video.videoWidth && video.readyState >= 2 && box.clientWidth) {
      try {
        // Seule la partie visible à l'écran est analysée (object-fit: cover)
        var zoom = Math.max(box.clientWidth / video.videoWidth, box.clientHeight / video.videoHeight);
        var sw = box.clientWidth / zoom, sh = box.clientHeight / zoom, width = 200;
        var result = findFaces(video, (video.videoWidth - sw) / 2, (video.videoHeight - sh) / 2, sw, sh, width, true);
        var problem = problemWith(result, width / box.clientWidth);
        if (!problem) { if (!goodSince) goodSince = now; lastGood = now; }
        else if (now - lastGood > GRACE_MS) goodSince = 0;
        if (goodSince) {
          var left = HOLD_MS - (now - goodSince);
          // Jamais de photo sur une image où le visage vient d'être perdu
          if (left <= 0 && !problem) return capture();
          hint('Parfait, ne bougez plus… ' + Math.max(1, Math.ceil(left / 1000)), true);
        } else if (now - startedAt > 15000 && /^Placez/.test(problem)) hint('Visage non repéré : appuyez sur « Prendre la photo maintenant »');
        else hint(problem);
      } catch (error) {
        console.warn('Analyse vidéo impossible :', error.message);
        classify = null;
      }
    } else if (!classify && now - startedAt > 4000) hint('Placez votre visage, puis appuyez sur le bouton ci-dessous');
    loop = setTimeout(watch, 120);
  }

  // --- Caméra ---
  function openCamera() {
    var media = navigator.mediaDevices;
    return media.getUserMedia({ video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false })
      // Certains appareils refusent des réglages précis : n'importe quelle caméra convient
      .catch(function (error) {
        if (error.name === 'NotAllowedError' || error.name === 'SecurityError') throw error;
        return media.getUserMedia({ video: true, audio: false });
      });
  }

  function startCamera() {
    var id = ++startId;
    stopCamera();
    photo = null; memory = []; goodSince = 0; lastGood = 0;
    show('facialPhotoPreview');
    setButton('Prendre la photo maintenant', 'fa-camera');
    if (!window.isSecureContext || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return noLiveCamera();
    openCamera().then(function (media) {
      if (id !== startId || tab !== 'facial') return media.getTracks().forEach(function (t) { t.stop(); });
      stream = media;
      var video = $('videoFeed');
      video.muted = true; video.playsInline = true;
      video.setAttribute('playsinline', ''); video.setAttribute('muted', '');
      video.srcObject = media;
      media.getVideoTracks()[0].addEventListener('ended', function () { if (stream === media && !busy) noLiveCamera('La caméra s\'est arrêtée.'); });
      show('videoFeed', 'block'); show('scanLaser', 'block'); show('faceOverlay', 'flex');
      show('fallbackBox'); show('facialNotice');
      startedAt = Date.now();
      hint('Placez votre visage dans le cadre');
      var played = video.play();
      if (played && played.catch) played.catch(function () { hint('Appuyez sur l\'image pour démarrer la caméra'); });
      watch();
    }).catch(function (error) {
      if (id !== startId) return;
      console.warn('Caméra :', error.name, error.message);
      noLiveCamera({
        NotAllowedError: 'Accès à la caméra refusé. Autorisez-la dans votre navigateur puis rechargez la page, ou utilisez l\'appareil photo.',
        NotFoundError: 'Aucune caméra trouvée sur cet appareil.',
        NotReadableError: 'La caméra est déjà utilisée par une autre application.'
      }[error.name]);
    });
  }

  function stopCamera() {
    clearTimeout(loop);
    if (!stream) return;
    stream.getTracks().forEach(function (track) { track.stop(); });
    stream = null;
    $('videoFeed').srcObject = null;
  }

  /** Sans caméra en direct : appareil photo du téléphone ou fichier. */
  function noLiveCamera(reason) {
    stopCamera();
    hint('');
    show('videoFeed'); show('scanLaser'); show('faceOverlay');
    show('fallbackBox', 'flex');
    $('facialNotice').textContent = (reason ? reason + ' ' : '') + 'Appuyez sur le cadre pour ouvrir l\'appareil photo.';
    show('facialNotice', 'block');
  }

  function drawToJpeg(source, width, height, max, quality) {
    var ratio = Math.min(1, max / Math.max(width, height)), canvas = document.createElement('canvas');
    canvas.width = Math.round(width * ratio); canvas.height = Math.round(height * ratio);
    var ctx = canvas.getContext('2d');
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', quality);
  }

  function showPhoto() {
    $('facialPhotoPreview').src = photo;
    show('facialPhotoPreview', 'block');
    show('videoFeed'); show('scanLaser'); show('fallbackBox'); show('faceOverlay'); show('facialNotice');
    hint('');
    stopCamera();
  }

  /** Photo depuis la caméra en direct, puis analyse. */
  function capture() {
    var video = $('videoFeed');
    if (busy || !stream || !video.videoWidth) return;
    photo = drawToJpeg(video, video.videoWidth, video.videoHeight, 1000, 0.9);
    showPhoto();
    send('facial', photo);
  }

  /** Lit une photo choisie ou prise avec l'appareil du téléphone. */
  function readImage(file) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () { URL.revokeObjectURL(url); resolve(img); };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('Cette image est illisible. Essayez une photo au format JPEG ou PNG.')); };
      img.src = url;
    });
  }

  function onFacialFile(event) {
    var file = event.target.files && event.target.files[0];
    event.target.value = ''; // permet de reprendre la même photo
    if (!file || busy) return;
    message('facialMessage', '');
    startId++; // une caméra encore en cours d'ouverture ne doit pas remplacer la photo
    readImage(file).then(function (img) {
      photo = drawToJpeg(img, img.naturalWidth, img.naturalHeight, 1000, 0.9);
      showPhoto();
      setButton('Analyser cette photo', 'fa-bolt-lightning');
      var found = true;
      if (classify) {
        try { found = findFaces(img, 0, 0, img.naturalWidth, img.naturalHeight, 240, false).faces.some(function (f) { return f[3] > 8; }); }
        catch (error) { console.warn('Analyse de la photo impossible :', error.message); }
      }
      if (found) return send('facial', photo);
      message('facialMessage', 'Aucun visage repéré sur cette photo. Reprenez-la de face et bien éclairée, ou appuyez sur « Analyser cette photo ».');
    }).catch(function (error) { message('facialMessage', error.message); });
  }

  var docPhoto = null;
  function onDocFile(event) {
    var file = event.target.files && event.target.files[0];
    event.target.value = '';
    if (!file) return;
    message('docMessage', '');
    readImage(file).then(function (img) {
      docPhoto = drawToJpeg(img, img.naturalWidth, img.naturalHeight, 1400, 0.9);
      $('docPreview').src = docPhoto;
      show('docPreview', 'inline-block');
    }).catch(function (error) { message('docMessage', error.message); });
  }

  // --- Envoi ---
  function message(id, text) { $(id).textContent = text; show(id, text ? 'block' : 'none'); }
  function setButton(text, icon) {
    var i = document.createElement('i');
    i.className = 'fa-solid ' + icon;
    $('btnStartFacial').replaceChildren ? $('btnStartFacial').replaceChildren(i, ' ' + text) : ($('btnStartFacial').textContent = text);
  }

  function send(method, image) {
    if (busy) return;
    busy = true;
    var facial = method === 'facial', box = facial ? 'facialMessage' : 'docMessage';
    message(box, '');
    $('btnStartFacial').disabled = $('btnStartDoc').disabled = true;
    var pct = 0, timer = null, label = $('btnStartDoc').innerHTML;
    if (facial) {
      show('scanProgressBox', 'block');
      $('scanStatusText').textContent = 'Photo prise, analyse par l\'IA en cours…';
      timer = setInterval(function () { pct += (92 - pct) * 0.08; $('scanProgressFill').style.width = pct + '%'; }, 150);
    } else $('btnStartDoc').textContent = 'Analyse du document en cours…';

    var abort = window.AbortController ? new AbortController() : null;
    var limit = setTimeout(function () { if (abort) abort.abort(); }, 45000);
    fetch('/api/verify-age/process', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: abort ? abort.signal : undefined,
      body: JSON.stringify({ token: token, method: method, image: image, birthDate: facial ? null : $('birthDateInput').value })
    }).then(function (res) {
      return res.json().catch(function () { throw new Error('Le serveur n\'a pas répondu correctement. Réessayez dans un instant.'); });
    }).then(function (data) {
      if (!data.success) throw new Error(data.error || 'La vérification n\'a pas abouti.');
      stopCamera();
      show('mainFormView'); show('resultScreen', 'block');
      $('resDesc').textContent = 'Votre majorité a été validée avec succès ! Vous pouvez à présent fermer cette page et retourner sur Discord.';
    }).catch(function (error) {
      message(box, error.name === 'AbortError' ? 'L\'analyse a pris trop de temps. Réessayez.' : error instanceof TypeError ? 'Connexion au serveur impossible. Vérifiez votre réseau, puis réessayez.' : error.message);
      // Pas de nouvel essai automatique : la personne relance quand elle est prête
      if (facial) { photo = null; setButton('Recommencer', 'fa-rotate-right'); }
    }).then(function () {
      clearInterval(timer); clearTimeout(limit);
      busy = false;
      show('scanProgressBox');
      $('scanProgressFill').style.width = '0%';
      $('btnStartFacial').disabled = $('btnStartDoc').disabled = false;
      if (!facial) $('btnStartDoc').innerHTML = label;
    });
  }

  function fail(text) {
    stopCamera();
    show('mainFormView'); show('resultScreen', 'block');
    $('resIcon').innerHTML = '<i class="fa-solid fa-circle-xmark" style="color: var(--error-red);"></i>';
    $('resTitle').textContent = 'Erreur de vérification';
    $('resTitle').style.color = 'var(--error-red)';
    $('resDesc').textContent = text;
  }

  // --- Boutons de la page ---
  window.triggerFacialCamera = function () { if (!busy) $('facialCameraInput').click(); };
  window.onFrameClick = function () {
    if (busy) return;
    var video = $('videoFeed');
    if (stream && video.paused) { video.play().catch(function () {}); return; } // iPhone en économie d'énergie
    if (!stream && !photo) window.triggerFacialCamera();
  };
  window.processFacialScan = function () {
    if (busy) return;
    if (stream) return $('videoFeed').videoWidth ? capture() : undefined;
    if (photo) return send('facial', photo);
    if ($('facialMessage').style.display === 'block' && window.isSecureContext) { message('facialMessage', ''); return startCamera(); }
    window.triggerFacialCamera();
  };
  window.previewFacialPhoto = onFacialFile;
  window.previewDoc = onDocFile;
  window.processDocScan = function () {
    if (!docPhoto) return message('docMessage', 'Prenez ou choisissez d\'abord une photo de votre pièce d\'identité.');
    send('document', docPhoto);
  };
  window.switchTab = function (name) {
    if (busy || name === tab) return;
    tab = name;
    [].forEach.call(document.querySelectorAll('.tab-btn'), function (button, i) { button.classList.toggle('active', (i === 0) === (name === 'facial')); });
    $('tab-facial').classList.toggle('active', name === 'facial');
    $('tab-document').classList.toggle('active', name === 'document');
    if (name === 'facial') startCamera(); else { startId++; stopCamera(); }
  };

  // Le téléphone coupe la caméra quand on change d'application : on la relance au retour
  document.addEventListener('visibilitychange', function () {
    if (document.hidden || busy || photo || tab !== 'facial' || !stream) return;
    var track = stream.getVideoTracks()[0];
    if (!track || track.readyState === 'ended') startCamera();
    else { $('videoFeed').play().catch(function () {}); watch(); }
  });
  window.addEventListener('pagehide', stopCamera);

  if (!token) return fail('Le lien est incomplet. Redemandez-en un dans votre ticket.');
  fetch('/api/verify-age/session?token=' + encodeURIComponent(token)).then(function (res) {
    return res.json().then(function (data) { if (!res.ok || data.error) throw new Error(data.error || 'Lien invalide ou expiré.'); return data; });
  }).then(function (data) {
    if (data.status === 'verified') return fail('Votre âge est déjà vérifié : ce lien ne sert plus. Vous pouvez retourner sur Discord.');
    $('minAgeBadge').textContent = 'Âge minimum requis : ' + data.min_age + ' ans et +';
    loadDetector();
    startCamera();
  }).catch(function (error) { fail(error instanceof TypeError ? 'Connexion au serveur impossible.' : error.message); });
})();
