/* Tandem TV — interactions côté client (menu, lecteur, recherche). */
(function () {
  'use strict';

  // --- Menu mobile ---------------------------------------------------------
  var burger = document.querySelector('.burger');
  var nav = document.getElementById('nav');
  if (burger && nav) {
    burger.addEventListener('click', function () {
      var open = nav.classList.toggle('open');
      burger.setAttribute('aria-expanded', String(open));
      burger.setAttribute('aria-label', open ? 'Fermer le menu' : 'Ouvrir le menu');
    });
  }

  // --- Menus déroulants (Émissions / Thèmes) -------------------------------
  var menuBtns = [].slice.call(document.querySelectorAll('.menu-btn'));
  var closeMenus = function (except) {
    menuBtns.forEach(function (b) {
      if (b === except) return;
      b.setAttribute('aria-expanded', 'false');
      var panel = document.getElementById(b.getAttribute('aria-controls'));
      if (panel) panel.hidden = true;
    });
  };
  menuBtns.forEach(function (btn) {
    var panel = document.getElementById(btn.getAttribute('aria-controls'));
    if (!panel) return;
    btn.addEventListener('click', function (e) {
      e.stopPropagation();
      var open = btn.getAttribute('aria-expanded') === 'true';
      closeMenus(btn);
      btn.setAttribute('aria-expanded', String(!open));
      panel.hidden = open;
    });
    panel.addEventListener('click', function (e) { e.stopPropagation(); });
  });
  if (menuBtns.length) {
    document.addEventListener('click', function () { closeMenus(null); });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') closeMenus(null);
    });
  }

  // --- Lecteur YouTube différé (chargé au clic, pas au chargement) ----------
  // --- Lecteur vidéo : reprise, partage à la minute, suite automatique ------
  var STORE = 'ttv-progress';
  var readStore = function () {
    try { return JSON.parse(localStorage.getItem(STORE) || '{}'); } catch (e) { return {}; }
  };
  var writeStore = function (data) {
    try { localStorage.setItem(STORE, JSON.stringify(data)); } catch (e) { /* mode privé */ }
  };
  var fmtTime = function (sec) {
    sec = Math.max(0, Math.floor(sec));
    var h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s2 = sec % 60;
    var pad = function (n) { return n < 10 ? '0' + n : String(n); };
    return h > 0 ? h + ':' + pad(m) + ':' + pad(s2) : m + ':' + pad(s2);
  };

  var player = document.querySelector('.player');
  if (player) {
    var vid = player.getAttribute('data-video');
    var vtitle = player.getAttribute('data-title') || 'Vidéo';
    var ytPlayer = null;
    var saveTimer = null;

    var urlStart = parseInt((location.search.match(/[?&]t=(\d+)/) || [])[1], 10) || 0;
    var store = readStore();
    var saved = store[vid] && store[vid].t ? Math.floor(store[vid].t) : 0;

    // Proposition de reprise (seulement si l'arrêt est significatif)
    var bar = document.getElementById('resume-bar');
    if (bar && !urlStart && saved > 30) {
      document.getElementById('resume-time').textContent = fmtTime(saved);
      bar.hidden = false;
      document.getElementById('resume-btn').addEventListener('click', function () {
        bar.hidden = true; start(saved);
      });
      document.getElementById('resume-restart').addEventListener('click', function () {
        bar.hidden = true; start(0);
      });
    }

    var remember = function (t, duration) {
      var data = readStore();
      // Vidéo terminée (ou presque) : on oublie, elle n'a plus à être reprise.
      if (duration && t > duration - 25) { delete data[vid]; }
      else { data[vid] = { t: Math.floor(t), d: Math.floor(duration || 0), u: Date.now(), n: vtitle }; }
      var keys = Object.keys(data);
      if (keys.length > 40) {
        keys.sort(function (a, b) { return (data[a].u || 0) - (data[b].u || 0); });
        keys.slice(0, keys.length - 40).forEach(function (k) { delete data[k]; });
      }
      writeStore(data);
    };

    var showNext = function () {
      var nid = player.getAttribute('data-next-id');
      if (!nid) return;
      var card = document.createElement('div');
      card.className = 'next-up';
      card.innerHTML = '<p class="next-up-label">À suivre</p>'
        + '<img alt="">'
        + '<p class="next-up-title"></p>'
        + '<p class="next-up-count">Lecture dans <span>8</span> s</p>'
        + '<a class="btn btn-primary">Regarder maintenant</a>'
        + '<button class="btn" type="button">Rester ici</button>';
      card.querySelector('img').src = player.getAttribute('data-next-thumb') || '';
      card.querySelector('.next-up-title').textContent = player.getAttribute('data-next-title') || '';
      card.querySelector('a').href = '/video/' + nid + '/';
      player.appendChild(card);
      var n = 8;
      var span = card.querySelector('.next-up-count span');
      var tick = setInterval(function () {
        n -= 1; span.textContent = n;
        if (n <= 0) { clearInterval(tick); location.href = '/video/' + nid + '/'; }
      }, 1000);
      card.querySelector('button').addEventListener('click', function () {
        clearInterval(tick); card.remove();
      });
    };

    var onReady = function () {
      var shareBtn = document.getElementById('share-at-time');
      if (shareBtn) {
        shareBtn.hidden = false;
        shareBtn.addEventListener('click', function () {
          var t = ytPlayer && ytPlayer.getCurrentTime ? Math.floor(ytPlayer.getCurrentTime()) : 0;
          var link = location.origin + location.pathname + '?t=' + t;
          var done = function () {
            var old = shareBtn.textContent;
            shareBtn.textContent = 'Lien copié (' + fmtTime(t) + ')';
            setTimeout(function () { shareBtn.textContent = old; }, 2500);
          };
          if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(link).then(done, function () { window.prompt('Copiez ce lien :', link); });
          } else { window.prompt('Copiez ce lien :', link); }
        });
      }
      saveTimer = setInterval(function () {
        if (!ytPlayer || !ytPlayer.getCurrentTime) return;
        if (ytPlayer.getPlayerState && ytPlayer.getPlayerState() !== 1) return;
        remember(ytPlayer.getCurrentTime(), ytPlayer.getDuration ? ytPlayer.getDuration() : 0);
      }, 5000);
    };

    var buildPlayer = function (from) {
      var holder = document.createElement('div');
      player.innerHTML = '';
      player.appendChild(holder);
      ytPlayer = new window.YT.Player(holder, {
        host: 'https://www.youtube-nocookie.com',
        videoId: vid,
        playerVars: { autoplay: 1, rel: 0, modestbranding: 1, hl: 'fr', start: from || 0 },
        events: {
          onReady: onReady,
          onStateChange: function (e) {
            if (e.data === 0) { // terminée
              if (saveTimer) clearInterval(saveTimer);
              remember(1e9, 1);
              showNext();
            }
          },
        },
      });
    };

    var start = function (from) {
      if (window.YT && window.YT.Player) { buildPlayer(from); return; }
      window.onYouTubeIframeAPIReady = function () { buildPlayer(from); };
      var tag = document.createElement('script');
      tag.src = 'https://www.youtube.com/iframe_api';
      document.head.appendChild(tag);
    };

    player.addEventListener('click', function (e) {
      if (e.target.closest && e.target.closest('.next-up')) return;
      if (!ytPlayer) start(urlStart);
    });
    player.addEventListener('keydown', function (e) {
      if ((e.key === 'Enter' || e.key === ' ') && !ytPlayer) { e.preventDefault(); start(urlStart); }
    });

    // Liens du sommaire : lecture sur place, au chapitre choisi.
    document.addEventListener('click', function (e) {
      var link = e.target.closest ? e.target.closest('[data-seek]') : null;
      if (!link) return;
      e.preventDefault();
      var sec = parseInt(link.getAttribute('data-seek'), 10) || 0;
      if (ytPlayer && ytPlayer.seekTo) { ytPlayer.seekTo(sec, true); ytPlayer.playVideo(); }
      else { start(sec); }
      var top = player.getBoundingClientRect().top + window.pageYOffset - 80;
      window.scrollTo({ top: top < 0 ? 0 : top, behavior: 'smooth' });
    });
  }

  // --- Transcription : déplier, et chercher dedans -------------------------
  //
  // LE BOUTON « Afficher toute la transcription » N'A JAMAIS RIEN FAIT. Le
  // style replie le corps à 352 pixels et attend la classe « ouvert » ;
  // personne ne la posait. Mesuré le 12 décembre 2026 sur une page réelle :
  // 352 pixels visibles sur 9 406, soit 96 % de la transcription hors de
  // portée, sur plus de mille émissions. La page promettait, la machine ne
  // faisait pas (R-24).
  //
  // LA RECHERCHE est l'autre moitié : une transcription de 84 paragraphes ne
  // se lit pas, elle se fouille. On filtre les paragraphes, on surligne, et
  // on compte -- et chercher déplie, sinon les résultats resteraient cachés
  // derrière le même repli.
  (function () {
    var corps = document.querySelector('.transcription-corps');
    if (!corps) return;
    var bouton = document.querySelector('[data-deplier]');
    var champ = document.querySelector('[data-chercher-transcription]');
    var compteur = document.querySelector('[data-compte-transcription]');
    var paras = [].slice.call(corps.querySelectorAll('p'));

    var ouvrir = function (oui) {
      corps.classList.toggle('ouvert', oui);
      if (!bouton) return;
      bouton.textContent = oui ? 'Replier la transcription' : 'Afficher toute la transcription';
      bouton.setAttribute('aria-expanded', oui ? 'true' : 'false');
    };

    if (bouton) {
      bouton.setAttribute('aria-expanded', 'false');
      bouton.addEventListener('click', function () {
        ouvrir(!corps.classList.contains('ouvert'));
      });
    }

    if (!champ) return;

    // Le texte du paragraphe SANS son horodatage : le lien doit survivre au
    // surlignage, sinon cliquer sur l'heure ne lance plus la vidéo.
    var texteDe = function (p) {
      if (p.dataset.texte === undefined) {
        var n = p.lastChild;
        p.dataset.texte = (n && n.nodeType === 3) ? n.nodeValue : p.textContent;
      }
      return p.dataset.texte;
    };
    var nu = function (t) {
      return String(t).normalize ? String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
        : String(t).toLowerCase();
    };
    var echapper = function (t) {
      var d = document.createElement('div');
      d.appendChild(document.createTextNode(t));
      return d.innerHTML;
    };

    var remettre = function (p) {
      var n = p.lastChild;
      if (n && n.nodeType === 1 && n.classList && n.classList.contains('tr-texte')) {
        n.textContent = texteDe(p);
      }
    };

    var chercher = function () {
      var q = nu(champ.value.trim());
      if (q.length && q.length < 3) {
        if (compteur) compteur.textContent = 'Au moins trois lettres.';
        return;
      }
      var trouves = 0;
      paras.forEach(function (p) {
        var texte = texteDe(p);
        // On range le texte dans un élément à soi, une fois pour toutes :
        // ainsi le lien d'horodatage n'est jamais touché.
        var hote = p.querySelector('.tr-texte');
        if (!hote) {
          hote = document.createElement('span');
          hote.className = 'tr-texte';
          var dernier = p.lastChild;
          if (dernier && dernier.nodeType === 3) p.removeChild(dernier);
          hote.textContent = texte;
          p.appendChild(hote);
        }
        if (!q) { hote.textContent = texte; p.hidden = false; return; }
        var ou = nu(texte).indexOf(q);
        if (ou < 0) { p.hidden = true; hote.textContent = texte; return; }
        p.hidden = false;
        trouves += 1;
        hote.innerHTML = echapper(texte.slice(0, ou)) + '<mark>'
          + echapper(texte.slice(ou, ou + q.length)) + '</mark>'
          + echapper(texte.slice(ou + q.length));
      });
      if (!q) {
        if (compteur) compteur.textContent = '';
        return;
      }
      ouvrir(true);
      if (compteur) {
        compteur.textContent = trouves
          ? trouves + (trouves > 1 ? ' passages trouvés.' : ' passage trouvé.')
          : 'Aucun passage ne contient ce mot.';
      }
    };

    champ.addEventListener('input', chercher);
    champ.addEventListener('search', chercher);
  })();

  // --- Reprendre la lecture : rappel discret sur les grilles ---------------
  (function () {
    var data = readStore();
    var ids = Object.keys(data);
    if (!ids.length) return;
    ids.forEach(function (id) {
      var entry = data[id];
      if (!entry || !entry.d || !entry.t) return;
      var pct = Math.min(100, Math.round((entry.t / entry.d) * 100));
      if (pct < 3 || pct > 95) return;
      document.querySelectorAll('[data-video-id="' + id + '"] .card-progress').forEach(function (el) {
        el.hidden = false;
        el.firstElementChild.style.width = pct + '%';
      });
    });
  })();

  // --- Alertes du navigateur ------------------------------------------------
  //
  // 10 DECEMBRE : CE BLOC NE POUVAIT EXISTER QU'UNE FOIS PAR PAGE.
  //
  // Il cherchait getElementById('push-optin'), donc un seul bouton. Le bouton
  // vivait sur /suivre/, que presque personne n'ouvre, pendant que la page du
  // Flash Info -- la plus visitee, et celle ou les notifications ramenent les
  // gens -- n'avait qu'un lien de texte vers une AUTRE page encore.
  //
  // On selectionne desormais par attribut, et on traite chaque zone
  // separement. Le libelle vient du HTML (data-libelle-on / -off) : la meme
  // mecanique peut dire « Recevoir le Flash Info » ici et « Recevoir les
  // alertes » ailleurs, sans dupliquer une ligne de logique.
  //
  // RIEN NE SE DECLENCHE TOUT SEUL. La demande d'autorisation ne part qu'au
  // clic. C'est volontaire et c'est important : un refus est DEFINITIF cote
  // navigateur -- il ne redemandera plus jamais, et la personne devrait aller
  // la reactiver a la main dans les reglages du site. Une invite qui surgit
  // avant qu'on ait lu une ligne se fait refuser, et brule l'abonne pour de bon.
  document.querySelectorAll('[data-push-zone]').forEach(function (zone) {
    var pushBtn = zone.querySelector('[data-push-optin]');
    if (!pushBtn) return;
    var pushStatus = zone.querySelector('[data-push-status]');
    var pushIos = zone.querySelector('[data-push-ios]');
    var libelleOff = pushBtn.getAttribute('data-libelle-off') || 'Recevoir les alertes';
    var libelleOn = pushBtn.getAttribute('data-libelle-on') || 'Ne plus recevoir les alertes';
    var say = function (msg) { if (pushStatus) pushStatus.textContent = msg; };

    var isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent)
      || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    var standalone = window.navigator.standalone === true
      || (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches);
    var supported = ('Notification' in window) && ('serviceWorker' in navigator) && ('PushManager' in window);

    // LA FENETRE INTERNE DES APPLICATIONS : LA OU LE BOUTON NE PEUT PAS MARCHER.
    //
    // Quand on touche un lien dans Facebook, Instagram ou WhatsApp, la page
    // s'ouvre dans une fenetre integree a l'application, pas dans le vrai
    // navigateur. Apple le dit sans detour pour WKWebView, celle d'iOS :
    // « Web Push Notifications will not work in apps with a WKWebView. »
    // (Apple Developer Forums, juillet 2024.)
    //
    // C'est exactement par la que les gens arriveront : on communique sur
    // Facebook et WhatsApp. Sans cet avertissement, ils toucheraient un
    // bouton qui echoue sans leur dire pourquoi -- et ils ne reviendraient pas.
    //
    // CE N'EST QU'UN INDICE, ET ON LE TRAITE COMME TEL. Les marqueurs
    // ci-dessous sont ceux que ces applications ajoutent a leur signature :
    // FBAN/FBAV/FB_IAB pour Facebook, Instagram pour Instagram, « ; wv » que
    // Google documente pour les fenetres integrees d'Android. WhatsApp sur
    // iPhone n'en met aucun : on ne peut donc PAS le reconnaitre a coup sur.
    // On n'empeche donc rien : on previent, on laisse le bouton essayer, et
    // si l'abonnement echoue le message le redit. Une heuristique ne doit
    // jamais fermer une porte -- seulement allumer une lampe.
    var ua = navigator.userAgent || '';
    var dansUneApp = /FBAN|FBAV|FB_IAB|Instagram|Line\/|; wv\)/.test(ua);
    var conseilApp = 'Si vous êtes arrivé ici depuis Facebook ou WhatsApp, '
      + 'ouvrez d\'abord cette page dans votre navigateur : '
      + 'touchez les trois points en haut de l\'écran, '
      + 'puis « Ouvrir dans le navigateur ». '
      + 'Les notifications ne peuvent pas s\'activer depuis la fenêtre d\'une application.';

    if (dansUneApp && supported) {
      // Les capacites sont la, mais la fenetre est celle d'une application :
      // on previent au-dessus du bouton, et on le laisse quand meme.
      say(conseilApp);
    }

    if (isIOS && !standalone) {
      // Sur iPhone hors ecran d'accueil : on explique au lieu de proposer l'impossible.
      if (pushIos) { pushIos.hidden = false; pushIos.open = true; }
      say('Les alertes ne sont pas disponibles depuis un onglet Safari.');
    } else if (!supported) {
      // « Pas de capacites » a deux causes tres differentes, et les confondre
      // envoie la personne au mauvais endroit : soit son navigateur ne sait
      // pas faire, soit elle n'est pas DANS son navigateur. => R-22.
      say(dansUneApp ? conseilApp
        : "Votre navigateur ne gère pas les alertes. Le flux RSS ou la chaîne YouTube prennent le relais.");
    } else if (typeof Notification !== 'undefined' && Notification.permission === 'denied') {
      // UN REFUS EST DEFINITIF : le navigateur ne redemandera jamais. On dit
      // donc le chemin exact pour revenir, au lieu d'un bouton qui ne ferait rien.
      say("Les notifications sont actuellement bloquées pour ce site dans votre navigateur. Pour les autoriser : cliquez sur l'icône à gauche de l'adresse, puis activez les notifications.");
    } else {
      pushBtn.hidden = false;
      if (isIOS) { if (pushIos) pushIos.hidden = false; }

      var refresh = function (OneSignal) {
        try {
          if (OneSignal.User.PushSubscription.optedIn) {
            pushBtn.textContent = libelleOn;
            pushBtn.dataset.state = 'on';
            say('Vous recevez les alertes sur cet appareil.');
          } else {
            pushBtn.textContent = libelleOff;
            pushBtn.dataset.state = 'off';
            say('');
          }
        } catch (e) { /* SDK pas encore prêt */ }
      };

      window.OneSignalDeferred = window.OneSignalDeferred || [];
      window.OneSignalDeferred.push(function (OneSignal) {
        refresh(OneSignal);
        try {
          OneSignal.User.PushSubscription.addEventListener('change', function () { refresh(OneSignal); });
        } catch (e) { /* selon version du SDK */ }
      });

      pushBtn.addEventListener('click', function () {
        pushBtn.disabled = true;
        say('Un instant…');
        window.OneSignalDeferred = window.OneSignalDeferred || [];
        window.OneSignalDeferred.push(async function (OneSignal) {
          try {
            if (pushBtn.dataset.state === 'on') {
              await OneSignal.User.PushSubscription.optOut();
              say('Vous ne recevez plus les alertes.');
            } else {
              await OneSignal.User.PushSubscription.optIn();
            }
          } catch (e) {
            // On MESURE un echec, on ne le suppose pas : c'est le moment ou
            // le conseil sur la fenetre interne vaut le plus, parce qu'il
            // vient de se verifier.
            say(dansUneApp
              ? "La demande n'a pas abouti — c'est la fenêtre de l'application qui l'empêche. " + conseilApp
              : "La demande n'a pas abouti. Vérifiez que votre navigateur n'a pas bloqué les notifications pour ce site.");
          }
          pushBtn.disabled = false;
          refresh(OneSignal);
        });
      });
    }
  });
  // --- Recherche -----------------------------------------------------------
  var results = document.getElementById('search-results');
  if (!results) return;

  var input = document.getElementById('q');
  var count = document.getElementById('search-count');
  var empty = document.getElementById('search-empty');
  var index = null;

  var normalize = function (s) {
    return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  };

  var esc = function (s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };

  var fmtDate = function (iso) {
    if (!iso) return '';
    try {
      return new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
    } catch (e) { return ''; }
  };

  var fmtDur = function (s) {
    if (!s) return '';
    var h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
    var pad = function (n) { return n < 10 ? '0' + n : '' + n; };
    return h ? h + ':' + pad(m) + ':' + pad(sec) : m + ':' + pad(sec);
  };

  var card = function (v) {
    return '<article class="card">'
      + '<a class="card-thumb" href="/video/' + v.i + '/">'
      + '<img src="' + esc(v.n || ('https://i.ytimg.com/vi/' + v.i + '/hqdefault.jpg')) + '" alt="" loading="lazy" width="480" height="270">'
      + (v.u ? '<span class="badge-duration">' + fmtDur(v.u) + '</span>' : '')
      + '<span class="card-play" aria-hidden="true"></span></a>'
      + '<div class="card-body">'
      + (v.c ? '<a class="card-cat" href="/emissions/' + v.s + '/">' + esc(v.c) + '</a>' : '')
      + '<h3 class="card-title"><a href="/video/' + v.i + '/">' + esc(v.t) + '</a></h3>'
      + '<p class="card-meta">' + fmtDate(v.p) + '</p>'
      + '</div></article>';
  };

  var run = function (query) {
    if (!index) return;
    var q = normalize(query).trim();
    if (!q) {
      results.innerHTML = '';
      if (count) count.textContent = '';
      if (empty) empty.hidden = true;
      return;
    }
    var terms = q.split(/\s+/);
    var hits = index.filter(function (v) {
      var hay = v._h || (v._h = normalize(v.t + ' ' + v.d + ' ' + v.c));
      return terms.every(function (t) { return hay.indexOf(t) !== -1; });
    });
    results.innerHTML = hits.slice(0, 60).map(card).join('');
    if (count) {
      count.textContent = hits.length
        ? hits.length + ' résultat' + (hits.length > 1 ? 's' : '') + ' pour « ' + query.trim() + ' »'
        : '';
    }
    if (empty) empty.hidden = hits.length > 0;
  };

  var debounce;
  fetch('/search.json')
    .then(function (r) { return r.json(); })
    .then(function (data) {
      index = data;
      var q = new URLSearchParams(location.search).get('q');
      if (q) { if (input) input.value = q; run(q); }
    })
    .catch(function () {
      if (count) count.textContent = "La recherche n'est pas disponible pour le moment.";
    });

  if (input) {
    input.addEventListener('input', function () {
      clearTimeout(debounce);
      debounce = setTimeout(function () { run(input.value); }, 120);
    });
  }
  var form = document.querySelector('.search-big');
  if (form) {
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      run(input.value);
      history.replaceState(null, '', '/recherche/?q=' + encodeURIComponent(input.value));
    });
  }
})();

/* ---------------------------------------------------------------------------
 * Rattrapage des anciennes adresses (page 404)
 *
 * Le site a remplacé un blog Wix dont les adresses (/post/mon-titre) restent
 * dans l'index de Google, dans les partages Facebook et dans les marque-pages
 * des visiteurs. Plutôt que de leur opposer un mur, la page d'erreur lit
 * l'adresse demandée, la compare aux titres du catalogue et propose — ou
 * ouvre directement — la vidéo correspondante.
 * ------------------------------------------------------------------------- */
(function () {
  var box = document.getElementById('e404-rescue');
  if (!box) return;

  var results = document.getElementById('e404-results');
  var lede = document.getElementById('e404-lede');
  var title = document.getElementById('e404-rescue-title');

  var normalize = function (s) {
    return String(s || '')
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  };

  // Mots sans valeur discriminante : ils feraient correspondre n'importe quoi.
  var STOP = ' le la les un une des du de d l au aux et ou en dans sur pour par avec sans '
    + 'post posts blog article page video videos emission emissions fr en index html php '
    + 'a as at the of to is it ce ces cet cette qui que quoi son sa ses nos vos leur ';

  var words = function (s) {
    return normalize(s).split(' ').filter(function (w) {
      return w.length > 2 && STOP.indexOf(' ' + w + ' ') === -1;
    });
  };

  var asked = words(decodeURIComponent(location.pathname));
  if (asked.length === 0) return;

  var card = function (v) {
    var thumb = v.n || ('https://i.ytimg.com/vi/' + v.i + '/hqdefault.jpg');
    var el = document.createElement('article');
    el.className = 'card';
    el.innerHTML =
      '<a class="card-thumb" href="/video/' + v.i + '/">'
      + '<img src="' + thumb + '" alt="" loading="lazy" decoding="async" width="480" height="270">'
      + '<span class="card-play" aria-hidden="true"></span></a>'
      + '<div class="card-body">'
      + (v.c ? '<a class="card-cat" href="/emissions/' + v.s + '/">' + v.c + '</a>' : '')
      + '<h3 class="card-title"><a href="/video/' + v.i + '/"></a></h3>'
      + '</div>';
    el.querySelector('.card-title a').textContent = v.t;
    return el;
  };

  fetch('/search.json').then(function (r) { return r.json(); }).then(function (index) {
    var scored = index.map(function (v) {
      var have = words(v.t + ' ' + (v.c || ''));
      var hits = 0;
      asked.forEach(function (w) {
        for (var i = 0; i < have.length; i++) {
          // Correspondance souple : « antisemitisme » retrouve « antisemitismes ».
          // Le préfixe doit faire au moins quatre lettres, sinon « mer » (Mer
          // Morte) accrocherait « merci » et l'on proposerait n'importe quoi.
          if (have[i] === w
            || (w.length >= 4 && have[i].indexOf(w) === 0)
            || (have[i].length >= 4 && w.indexOf(have[i]) === 0)) { hits++; return; }
        }
      });
      return { v: v, score: hits / asked.length, hits: hits };
    }).filter(function (r) { return r.score > 0.34; })
      .sort(function (a, b) { return b.score - a.score; });

    if (scored.length === 0) {
      // Aucune piste : au moins emmener le visiteur vers la recherche.
      var q = asked.join(' ');
      var p = document.getElementById('e404-actions');
      if (p) {
        var a = document.createElement('a');
        a.className = 'btn';
        a.href = '/recherche/?q=' + encodeURIComponent(q);
        a.textContent = 'Chercher « ' + q + ' »';
        p.appendChild(document.createTextNode(' '));
        p.appendChild(a);
      }
      return;
    }

    // Une ancienne adresse de rubrique doit conduire à la rubrique, pas à
    // l'une de ses vidéos : on teste d'abord les noms d'émissions et de thèmes.
    var seen = {};
    var cats = [];
    index.forEach(function (v) {
      if (v.s && !seen[v.s]) { seen[v.s] = 1; cats.push({ t: v.c, s: v.s }); }
    });
    var catHit = cats.map(function (c) {
      var have = words(c.t);
      var hits = 0;
      asked.forEach(function (w) {
        for (var i = 0; i < have.length; i++) {
          if (have[i] === w
            || (w.length >= 4 && have[i].indexOf(w) === 0)
            || (have[i].length >= 4 && w.indexOf(have[i]) === 0)) { hits++; return; }
        }
      });
      return { c: c, score: hits / asked.length, hits: hits };
    }).sort(function (a, b) { return b.score - a.score; })[0];

    if (catHit && catHit.score >= 0.8 && catHit.hits >= 2) {
      location.replace('/emissions/' + catHit.c.s + '/');
      return;
    }

    var best = scored[0];
    var second = scored[1] ? scored[1].score : 0;

    // Correspondance franche et sans rivale : on y conduit directement.
    // replace() et non assign() : le bouton « retour » ne doit pas ramener
    // le visiteur sur la page d'erreur.
    if (best.score >= 0.8 && best.hits >= 3 && best.score - second >= 0.2) {
      location.replace('/video/' + best.v.i + '/');
      return;
    }

    if (lede) lede.textContent = 'Cette adresse date de l’ancien site. Voici ce qui s’en rapproche le plus.';
    if (title) title.textContent = scored.length === 1 ? 'Vous cherchiez peut-être' : 'Vous cherchiez peut-être l’une de ces vidéos';
    scored.slice(0, 4).forEach(function (r) { results.appendChild(card(r.v)); });
    box.hidden = false;
  }).catch(function () { /* silence : la page d'erreur reste utilisable */ });
})();

/* ---------------------------------------------------------------------------
 * Installation sur l'écran d'accueil
 *
 * Le site est installable depuis la v13 (manifeste + agent de service), mais
 * rien ne le disait. Ici : le bouton d'installation natif quand le navigateur
 * le permet, et un bandeau proposé aux visiteurs qui reviennent — jamais à la
 * première visite, jamais deux fois s'il a été écarté.
 * ------------------------------------------------------------------------- */
(function () {
  var KEY = 'ttv-install';
  var read = function () {
    try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) { return {}; }
  };
  var write = function (d) {
    try { localStorage.setItem(KEY, JSON.stringify(d)); } catch (e) { /* navigation privée */ }
  };

  var installed = window.matchMedia('(display-mode: standalone)').matches
    || window.navigator.standalone === true;

  var state = read();
  state.visits = (state.visits || 0) + 1;
  write(state);

  var done = document.getElementById('install-done');
  if (installed) {
    if (done) done.hidden = false;
    ['how-android', 'how-ios', 'how-desktop'].forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.hidden = true;
    });
    return;
  }

  // Chrome et Edge préviennent quand l'installation est possible : on garde
  // l'événement sous le coude pour déclencher la vraie fenêtre du navigateur.
  var prompt = null;
  var cta = document.getElementById('install-cta');
  var bar = document.getElementById('install-bar');

  var offer = function () {
    if (cta) cta.hidden = false;
    // Le bandeau n'apparaît qu'à partir de la deuxième visite, et jamais s'il
    // a déjà été écarté : proposer trop tôt, c'est se faire refuser une fois
    // pour toutes.
    if (bar && !state.dismissed && (state.visits || 0) >= 2
      && location.pathname !== '/installer/') {
      bar.hidden = false;
    }
  };

  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault();
    prompt = e;
    offer();
  });

  var launch = function () {
    if (!prompt) { location.href = '/installer/'; return; }
    prompt.prompt();
    prompt.userChoice.then(function (choice) {
      if (choice && choice.outcome === 'accepted') {
        state.dismissed = true;
        write(state);
        if (bar) bar.hidden = true;
      }
      prompt = null;
    });
  };

  ['install-now', 'install-go'].forEach(function (id) {
    var btn = document.getElementById(id);
    if (btn) btn.addEventListener('click', launch);
  });

  var close = document.getElementById('install-close');
  if (close) {
    close.addEventListener('click', function () {
      state.dismissed = true;
      write(state);
      if (bar) bar.hidden = true;
    });
  }

  // iPhone et iPad n'émettent jamais « beforeinstallprompt » : Safari n'a pas
  // d'installation programmatique. On propose donc le mode d'emploi.
  var ios = /iPad|iPhone|iPod/.test(navigator.userAgent)
    || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (ios) {
    var go = document.getElementById('install-go');
    if (go) go.hidden = true;
    offer();
  }
})();


/* ---------------------------------------------------------------------------
 * Confort sur téléphone : recherche repliée et partage natif
 * ------------------------------------------------------------------------- */
(function () {
  // La loupe déplie le champ de recherche au lieu de lui laisser une ligne
  // entière sous l'en-tête, sur un écran déjà court.
  var toggle = document.querySelector('.search-toggle');
  var form = document.getElementById('site-search');
  if (toggle && form) {
    toggle.addEventListener('click', function () {
      var open = form.classList.toggle('open');
      toggle.setAttribute('aria-expanded', String(open));
      if (open) {
        var input = form.querySelector('input');
        if (input) input.focus();
      }
    });
  }

  // Partage : là où le système en propose un (tous les téléphones récents),
  // un seul bouton ouvre WhatsApp, Messages, AirDrop… C'est ce que les gens
  // utilisent réellement. La liste de réseaux reste sur ordinateur.
  var btn = document.getElementById('share-native');
  if (btn && navigator.share) {
    document.body.classList.add('share-natif');
    btn.hidden = false;
    btn.addEventListener('click', function () {
      navigator.share({
        title: btn.getAttribute('data-title') || document.title,
        url: btn.getAttribute('data-url') || location.href,
      }).catch(function () { /* partage annulé */ });
    });
  }
})();

/* --- Grille des programmes ------------------------------------------------
   Onglets des journées et encart « en ce moment à l'antenne ».
   L'antenne vit à l'heure d'Israël : tout se calcule sur ce fuseau, quel que
   soit celui du visiteur — sans quoi un spectateur en France verrait
   l'émission d'il y a une heure.                                            */
(function () {
  var jours = document.querySelectorAll('.g-jour');
  var choisirJour = function (b) {
      Array.prototype.forEach.call(document.querySelectorAll('.g-jour'), function (x) {
        x.classList.remove('actif'); x.setAttribute('aria-selected', 'false');
      });
      Array.prototype.forEach.call(document.querySelectorAll('.g-panneau'), function (x) {
        x.classList.remove('actif');
      });
      b.classList.add('actif'); b.setAttribute('aria-selected', 'true');
      var p = document.getElementById('jour-' + b.getAttribute('data-jour'));
      if (p) p.classList.add('actif');
  };
  Array.prototype.forEach.call(jours, function (b) {
    b.addEventListener('click', function () { choisirJour(b); });
  });

  // Les memes donnees servent deux affichages : le grand encart de la page
  // grille, et la ligne vivante du bandeau de la page d'accueil. L'un ou
  // l'autre peut etre absent — on ne s'arrete que si les deux le sont.
  var src = document.getElementById('g-donnees');
  var encart = document.getElementById('g-direct');
  var bandeau = document.getElementById('tv-direct');
  if (!src || (!encart && !bandeau)) return;

  var lignes = [];
  try { lignes = JSON.parse(src.textContent) || []; } catch (e) { return; }
  if (!lignes.length) return;

  var esc = function (x) {
    return String(x == null ? '' : x)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  };

  // Les formats localisés varient (« 08:32 » ici, « 08 h 32 » là) : on lit les
  // morceaux plutôt que de découper une chaîne dont on ne maîtrise pas la forme.
  var maintenantIsrael = function () {
    try {
      var parts = new Intl.DateTimeFormat('fr-FR', {
        timeZone: 'Asia/Jerusalem', year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', hour12: false,
      }).formatToParts(new Date());
      var v = {};
      for (var i = 0; i < parts.length; i++) v[parts[i].type] = parts[i].value;
      if (!v.year || !v.hour) return null;
      return {
        jour: v.year + '-' + v.month + '-' + v.day,
        minutes: parseInt(v.hour, 10) * 60 + parseInt(v.minute, 10),
      };
    } catch (e) { return null; }
  };

  var majDirect = function () {
    var now = maintenantIsrael();
    if (!now) return;

    var duJour = [];
    for (var i = 0; i < lignes.length; i++) {
      var l = lignes[i];
      if (l[0] !== now.jour) continue;
      var hm = String(l[1]).split(':');
      duJour.push({
        h: l[1], nom: l[2], titre: l[3], id: l[4],
        m: parseInt(hm[0], 10) * 60 + parseInt(hm[1], 10),
      });
    }
    if (!duJour.length) {
      if (encart) encart.hidden = true;
      if (bandeau) bandeau.hidden = true;
      return;
    }
    duJour.sort(function (a, b) { return a.m - b.m; });

    var courant = null, suivant = null;
    for (var j = 0; j < duJour.length; j++) {
      if (duJour[j].m <= now.minutes) { courant = duJour[j]; suivant = duJour[j + 1] || null; }
    }
    if (!courant) suivant = duJour[0];

    majBandeau(courant, suivant);

    if (!encart) { marquerEnCours(now.jour, courant); return; }

    var t = document.getElementById('g-direct-titre');
    var sT = document.getElementById('g-direct-sous');
    var sU = document.getElementById('g-direct-suite');
    if (courant) {
      t.textContent = courant.nom;
      sT.innerHTML = (courant.id
        ? '<a href="/video/' + esc(courant.id) + '/">' + esc(courant.titre) + '</a>'
        : esc(courant.titre)) + ' <span class="muted">· depuis ' + esc(courant.h) + '</span>';
    } else {
      t.textContent = 'Programmes du jour à venir';
      sT.textContent = 'Clips et bandes-annonces en attendant le premier rendez-vous.';
    }
    sU.innerHTML = suivant
      ? 'À suivre <b>' + esc(suivant.h) + ' — ' + esc(suivant.nom) + '</b>'
      : 'Fin des programmes annoncés pour aujourd’hui.';
    encart.hidden = false;

    marquerEnCours(now.jour, courant);
  };

  /* Ligne vivante du bandeau, sur la page d'accueil.
     Format volontairement court : le bandeau tient sur une ligne, y compris sur
     un telephone. Le titre de l'episode y est superflu — c'est le rendez-vous
     qui donne envie d'allumer, pas le sujet du jour. */
  var majBandeau = function (courant, suivant) {
    if (!bandeau) return;
    var corps = document.getElementById('tv-direct-corps');
    var suite = document.getElementById('tv-direct-suite');
    if (!courant && !suivant) { bandeau.hidden = true; return; }
    if (courant) {
      corps.innerHTML = '<b>' + esc(courant.nom) + '</b>'
        + (courant.id ? ' <a href="/video/' + esc(courant.id) + '/">revoir</a>' : '');
    } else {
      corps.innerHTML = '<b>Clips et bandes-annonces</b>';
    }
    suite.textContent = suivant
      ? '· à suivre ' + suivant.h + ' — ' + suivant.nom
      : '· fin des programmes annoncés pour aujourd’hui';
    bandeau.hidden = false;
  };

  /* L'encart en haut de page dit ce qui passe ; la liste, elle, ne le disait pas.
     Un visiteur qui a fait défiler la grille devait remonter pour se repérer.
     On marque donc la ligne elle-même — une seule, celle du jour en cours. */
  var marquerEnCours = function (jour, courant) {
    Array.prototype.forEach.call(document.querySelectorAll('.g-prog.g-encours'), function (li) {
      li.classList.remove('g-encours');
      var b = li.querySelector('.g-badge');
      if (b) b.hidden = true;
    });
    if (!courant) return;
    var panneau = document.getElementById('jour-' + jour);
    if (!panneau) return;
    var lignes = panneau.querySelectorAll('.g-prog[data-heure="' + courant.h + '"]');
    // En cas d'égalité d'horaire après arrondi, la dernière est celle qui passe.
    var li = lignes[lignes.length - 1];
    if (!li) return;
    li.classList.add('g-encours');
    var badge = li.querySelector('.g-badge');
    if (badge) badge.hidden = false;
  };

  // Ouvrir sur la journée d'aujourd'hui, et non sur la première de la liste.
  var now0 = maintenantIsrael();
  if (now0) {
    var onglet = document.querySelector('.g-jour[data-jour="' + now0.jour + '"]');
    if (onglet && !onglet.classList.contains('actif')) choisirJour(onglet);
  }

  majDirect();
  setInterval(majDirect, 60000);
})();

/* --- Prochaine diffusion des programmes exterieurs ------------------------
   Chaque fiche porte la liste de ses passages a venir, telle que la grille les
   connait. Le navigateur choisit le premier encore devant nous, a l'heure
   d'Israel — une page statique reconstruite douze fois par jour ne peut pas
   s'en charger sans risquer d'annoncer un horaire deja passe.               */
(function () {
  var cartes = document.querySelectorAll('.pa-carte[data-prochains]');
  if (!cartes.length) return;

  var maintenant = function () {
    try {
      var parts = new Intl.DateTimeFormat('fr-FR', {
        timeZone: 'Asia/Jerusalem', year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', hour12: false,
      }).formatToParts(new Date());
      var v = {};
      for (var i = 0; i < parts.length; i++) v[parts[i].type] = parts[i].value;
      if (!v.year || !v.hour) return null;
      return { jour: v.year + '-' + v.month + '-' + v.day, hm: v.hour + ':' + v.minute };
    } catch (e) { return null; }
  };

  var JOURS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
  var libelleJour = function (date, aujourdhui) {
    if (date === aujourdhui) return "aujourd'hui";
    var d = new Date(date + 'T12:00:00Z');
    var veille = new Date(aujourdhui + 'T12:00:00Z');
    if ((d - veille) / 86400000 === 1) return 'demain';
    return JOURS[d.getUTCDay()];
  };

  var maj = function () {
    var now = maintenant();
    if (!now) return;
    Array.prototype.forEach.call(cartes, function (carte) {
      var liste;
      try { liste = JSON.parse(carte.getAttribute('data-prochains')) || []; } catch (e) { return; }
      var cible = null;
      for (var i = 0; i < liste.length; i++) {
        var d = liste[i][0], h = liste[i][1];
        if (d > now.jour || (d === now.jour && h > now.hm)) { cible = liste[i]; break; }
      }
      var ligne = carte.querySelector('.pa-prochain');
      if (!ligne) return;
      if (!cible) { ligne.hidden = true; return; }
      ligne.textContent = 'Prochaine diffusion ' + libelleJour(cible[0], now.jour) + ' vers ' + cible[1];
      ligne.hidden = false;
    });
  };

  maj();
  setInterval(maj, 60000);
})();

/* --- Prochain passage a l'antenne, et rappel dans l'agenda -----------------
   Pose sur les pages video et les pages d'emission. Le serveur ne donne que
   les creneaux connus de la grille ; c'est le navigateur qui choisit le
   premier encore a venir, a l'heure de Jerusalem — une page statique ne peut
   pas s'en charger sans risquer d'annoncer une diffusion deja passee.        */
(function () {
  var blocs = document.querySelectorAll('.tv-diff[data-diff]');
  if (!blocs.length) return;

  var JOURS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];

  var maintenantIsrael = function () {
    try {
      var p = new Intl.DateTimeFormat('fr-FR', {
        timeZone: 'Asia/Jerusalem', year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', hour12: false,
      }).formatToParts(new Date());
      var v = {};
      for (var i = 0; i < p.length; i++) v[p[i].type] = p[i].value;
      if (!v.year || !v.hour) return null;
      return { jour: v.year + '-' + v.month + '-' + v.day, hm: v.hour + ':' + v.minute };
    } catch (e) { return null; }
  };

  /* Instant UTC correspondant a une heure de pendule israelienne.
     Israel passe de UTC+2 a UTC+3 selon la saison : on ne peut pas coder le
     decalage en dur. On part d'une hypothese, on regarde ce qu'elle donne une
     fois relue en heure d'Israel, et on corrige de l'ecart constate.         */
  var versUTC = function (date, heure) {
    var a = date.split('-'), b = heure.split(':');
    var vise = Date.UTC(+a[0], +a[1] - 1, +a[2], +b[0], +b[1]);
    var t = vise;
    for (var k = 0; k < 3; k++) {
      var p = new Intl.DateTimeFormat('fr-FR', {
        timeZone: 'Asia/Jerusalem', year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', hour12: false,
      }).formatToParts(new Date(t));
      var v = {};
      for (var i = 0; i < p.length; i++) v[p[i].type] = p[i].value;
      // Ce que donne l'instant t une fois relu a l'heure d'Israel.
      var vu = Date.UTC(+v.year, +v.month - 1, +v.day, +v.hour, +v.minute);
      if (vu === vise) break;          // la pendule affiche bien l'heure voulue
      t += vise - vu;
    }
    return new Date(t);
  };

  var deuxChiffres = function (n) { return (n < 10 ? '0' : '') + n; };
  var horodatage = function (d) {
    return d.getUTCFullYear() + deuxChiffres(d.getUTCMonth() + 1) + deuxChiffres(d.getUTCDate())
      + 'T' + deuxChiffres(d.getUTCHours()) + deuxChiffres(d.getUTCMinutes()) + '00Z';
  };
  var echapper = function (t) {
    return String(t).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
  };

  var libelleJour = function (date, aujourdhui) {
    if (date === aujourdhui) return "aujourd'hui";
    var d = new Date(date + 'T12:00:00Z');
    if ((d - new Date(aujourdhui + 'T12:00:00Z')) / 86400000 === 1) return 'demain';
    return JOURS[d.getUTCDay()] + ' ' + d.getUTCDate();
  };

  var maj = function () {
    var now = maintenantIsrael();
    if (!now) return;
    Array.prototype.forEach.call(blocs, function (bloc) {
      var liste;
      try { liste = JSON.parse(bloc.getAttribute('data-diff')) || []; } catch (e) { return; }
      var cible = null;
      for (var i = 0; i < liste.length; i++) {
        var d = liste[i][0], h = liste[i][1];
        if (d > now.jour || (d === now.jour && h > now.hm)) { cible = liste[i]; break; }
      }
      if (!cible) { bloc.hidden = true; return; }

      var fixe = cible[2] === 1;
      var canal = bloc.getAttribute('data-canal');
      var texte = bloc.querySelector('.tv-diff-texte');
      texte.textContent = 'Diffusion ' + libelleJour(cible[0], now.jour)
        + (fixe ? ' à ' : ' vers ') + cible[1] + ' sur le canal ' + canal
        + ' (heure d’Israël)';

      // L'agenda n'est propose que sur un rendez-vous a heure fixe : caler un
      // rappel sur un horaire approximatif ferait manquer l'ouverture.
      var bouton = bloc.querySelector('.tv-diff-agenda');
      if (bouton) {
        bouton.hidden = !fixe;
        if (fixe && !bouton.dataset.pret) {
          bouton.dataset.pret = '1';
          bouton.addEventListener('click', function () {
            var debut = versUTC(cible[0], cible[1]);
            var fin = new Date(debut.getTime() + 3600000);
            var titre = bloc.getAttribute('data-titre') || 'Tandem TV';
            var op = bloc.getAttribute('data-operateur');
            var ics = [
              'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Tandem TV//FR',
              'BEGIN:VEVENT',
              'UID:' + horodatage(debut) + '-tandemtv@' + location.hostname,
              'DTSTAMP:' + horodatage(new Date()),
              'DTSTART:' + horodatage(debut),
              'DTEND:' + horodatage(fin),
              'SUMMARY:' + echapper(titre),
              'LOCATION:' + echapper('Tandem TV — canal ' + canal + (op ? ' du bouquet ' + op : '')),
              'DESCRIPTION:' + echapper('Diffusion sur Tandem TV, canal ' + canal + '.\n' + location.href),
              'URL:' + location.href,
              'BEGIN:VALARM', 'TRIGGER:-PT10M', 'ACTION:DISPLAY',
              'DESCRIPTION:' + echapper(titre), 'END:VALARM',
              'END:VEVENT', 'END:VCALENDAR',
            ].join('\r\n');
            var url = URL.createObjectURL(new Blob([ics], { type: 'text/calendar;charset=utf-8' }));
            var a = document.createElement('a');
            a.href = url; a.download = 'tandem-tv.ics';
            document.body.appendChild(a); a.click(); a.remove();
            setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
          });
        }
      }
      bloc.hidden = false;
    });
  };

  maj();
  setInterval(maj, 60000);
})();

/* --- Flash Info : envoyer la VIDEO sur WhatsApp (24/12/2026) ----------------
   Michael : la video verticale plutot qu'un lien avec toujours la meme
   vignette. Une page web ne peut joindre un fichier qu'en passant par le menu
   de partage du telephone. Sur ordinateur, le bouton telecharge la video, a
   glisser dans WhatsApp. Si la video manque, il envoie le lien d'avant.     */
(function () {
  var boutons = document.querySelectorAll('.flash-wa[data-video]');
  if (!boutons.length) return;
  var tactile = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
  if (!tactile) {
    Array.prototype.forEach.call(boutons, function (b) {
      var chemin = b.getAttribute('data-video');
      b.textContent = 'Télécharger la vidéo pour WhatsApp';
      b.title = 'Enregistre la vidéo verticale ; glissez-la ensuite dans WhatsApp';
      b.href = chemin;
      b.setAttribute('download', chemin.split('/').pop().split('?')[0]);
      b.removeAttribute('target');
      var aide = document.createElement('span');
      aide.className = 'flash-wa-note';
      aide.setAttribute('role', 'status');
      b.parentNode.appendChild(aide);
      b.addEventListener('click', function () {
        var fin = 'glissez la vidéo depuis vos téléchargements dans la conversation WhatsApp';
        aide.textContent = 'Ensuite, ' + fin + '.';
        if (!navigator.clipboard) return;
        navigator.clipboard.writeText(b.getAttribute('data-texte')).then(function () {
          aide.textContent = 'Ensuite, ' + fin + ', puis collez le texte : il est déjà copié.';
        }, function () { /* le texte est un plus, pas une condition */ });
      });
    });
    return;
  }
  if (!navigator.share || !navigator.canShare || !window.File) return;
  try {
    if (!navigator.canShare({ files: [new File(['x'], 'flash.mp4', { type: 'video/mp4' })] })) return;
  } catch (e) { return; }

  // WhatsApp sur iPhone laisse tomber la video quand un texte l'accompagne :
  // on n'y envoie que la video, et le texte attend dans le presse-papiers.
  var iphone = /iPhone|iPad|iPod/.test(navigator.userAgent)
    || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

  Array.prototype.forEach.call(boutons, function (b) {
    var fichier = null;
    var occupe = false;
    var dire = function (t) { b.textContent = t; };
    var PRET = 'Vidéo prête : touchez pour envoyer';
    dire('Envoyer la vidéo sur WhatsApp');
    b.title = 'Ouvre le menu de partage avec la vidéo ; vous choisissez WhatsApp, puis le groupe';

    var note = document.createElement('span');
    note.className = 'flash-wa-note';
    note.setAttribute('role', 'status');
    b.parentNode.appendChild(note);

    var copier = function () {
      if (!iphone || !navigator.clipboard) return;
      navigator.clipboard.writeText(b.getAttribute('data-texte')).then(function () {
        note.textContent = 'Le texte du Flash est copié : collez-le comme légende si vous voulez.';
      }, function () { /* le texte est un plus, pas une condition */ });
    };

    var partager = function () {
      var envoi = { files: [fichier] };
      if (!iphone) envoi.text = b.getAttribute('data-texte');
      occupe = true;
      return navigator.share(envoi).then(function () {
        dire('Envoyer la vidéo sur WhatsApp');
      }, function () {
        // Menu referme, ou telechargement trop long : le telephone exige alors
        // un nouveau toucher. La video est la, il suffit d'un appui.
        dire(PRET);
      }).then(function () { occupe = false; });
    };

    var telecharger = function () {
      return fetch(b.getAttribute('data-video')).then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        var total = Number(r.headers.get('content-length')) || 0;
        if (!total || !r.body || !r.body.getReader) return r.blob();
        var lecteur = r.body.getReader();
        var morceaux = [];
        var recu = 0;
        var suite = function () {
          return lecteur.read().then(function (m) {
            if (m.done) return new Blob(morceaux, { type: 'video/mp4' });
            morceaux.push(m.value);
            recu += m.value.length;
            dire('Préparation de la vidéo… ' + Math.min(99, Math.round(100 * recu / total)) + ' %');
            return suite();
          });
        };
        return suite();
      }).then(function (blob) {
        var nom = b.getAttribute('data-video').split('/').pop().split('?')[0];
        fichier = new File([blob], nom, { type: 'video/mp4' });
      });
    };

    b.addEventListener('click', function (ev) {
      if (b.getAttribute('data-repli')) return;
      ev.preventDefault();
      if (occupe) return;
      copier();
      if (fichier) { partager(); return; }
      occupe = true;
      dire('Préparation de la vidéo…');
      telecharger().then(partager, function () {
        occupe = false;
        b.setAttribute('data-repli', '1');
        dire('Envoyer le lien sur WhatsApp');
        note.textContent = 'La vidéo n’a pas pu être chargée. Le bouton envoie le lien à la place.';
      });
    });
  });
})();

/* Encadré « lettre » : bloc à part, car le bloc principal peut s'arrêter plus tôt (return). */
(function () {
  'use strict';
  // --- Encadré « lettre » (plan de communication, 28/12/2026) ---------------
  // Une seule apparition, après 30 s ou aux deux tiers de la page. Fermé :
  // plus rien pendant 30 jours. Inscrit : plus jamais. Jamais par-dessus le
  // formulaire de la page quand celui-ci est à l'écran.
    var box = document.getElementById('encadre-lettre');
    if (!box) return;
    var CLE = 'tandem-encadre-lettre';
    var etat = null;
    try { etat = JSON.parse(localStorage.getItem(CLE) || 'null'); } catch (e) { etat = null; }
    if (etat && (etat.inscrit || (Date.now() - etat.ferme) < 30 * 864e5)) return;
    var memoriser = function (v) { try { localStorage.setItem(CLE, JSON.stringify(v)); } catch (e) {} };
    var montre = false;
    var formPage = document.getElementById('lettre');
    var formVisible = function () {
      if (!formPage) return false;
      var r = formPage.getBoundingClientRect();
      return r.top < window.innerHeight && r.bottom > 0;
    };
    var montrer = function () {
      if (montre || formVisible()) return;
      montre = true;
      window.removeEventListener('scroll', auDefilement);
      box.hidden = false;
      requestAnimationFrame(function () { requestAnimationFrame(function () { box.classList.add('visible'); }); });
    };
    var cacher = function () {
      box.classList.remove('visible');
      setTimeout(function () { box.hidden = true; }, 400);
    };
    var auDefilement = function () {
      var h = document.documentElement.scrollHeight - window.innerHeight;
      if (h > 0 && window.scrollY / h > 0.66) montrer();
    };
    window.addEventListener('scroll', auDefilement, { passive: true });
    setTimeout(montrer, 30000);
    box.querySelector('.encadre-lettre-fermer').addEventListener('click', function () {
      memoriser({ ferme: Date.now() });
      cacher();
    });
    box.querySelector('form').addEventListener('submit', function () {
      memoriser({ inscrit: true });
      setTimeout(cacher, 300);
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && montre && !box.hidden) { memoriser({ ferme: Date.now() }); cacher(); }
    });
})();
