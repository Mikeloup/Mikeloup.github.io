// -----------------------------------------------------------------------------
// Que peut faire le jeton de la Page Facebook ? LECTURE SEULE.
//
// Aucune requête ici ne publie, ne modifie ni ne supprime quoi que ce soit, et
// le jeton n'est jamais affiché. On veut savoir, AVANT d'en dépendre, si le
// premier commentaire (pages_manage_engagement) et les vues par vidéo
// (read_insights) sont accessibles.
// -----------------------------------------------------------------------------

const API = 'https://graph.facebook.com/v21.0';
const token = process.env.FACEBOOK_PAGE_TOKEN;
const pageId = process.env.FACEBOOK_PAGE_ID;
if (!token || !pageId) { console.error('ECHEC : jeton ou identifiant de Page absent.'); process.exit(1); }

async function lire(chemin, params = {}) {
  const u = new URL(`${API}/${chemin}`);
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  u.searchParams.set('access_token', token);
  try {
    const d = await (await fetch(u)).json();
    return d.error ? { ok: false, erreur: `${d.error.code} ${d.error.message}` } : { ok: true, d };
  } catch (e) {
    return { ok: false, erreur: e.message };
  }
}

const droits = await lire('debug_token', { input_token: token });
if (droits.ok) {
  const { scopes = [], type, expires_at: fin } = droits.d.data || {};
  console.log(`Jeton     : ${type}, expiration ${fin === 0 ? 'aucune' : fin}`);
  console.log(`Droits    : ${scopes.join(', ') || '(aucun rendu)'}`);
} else {
  console.log(`Droits    : non lisibles (${droits.erreur})`);
}

const videos = await lire(`${pageId}/videos`, { fields: 'id,title,created_time,views', limit: '5' });
if (!videos.ok) {
  console.log(`Vidéos    : non lisibles (${videos.erreur})`);
} else {
  for (const v of videos.d.data) console.log(`Vidéo     : ${v.id} ${v.created_time} vues=${v.views ?? '?'} ${v.title || ''}`);
  const une = videos.d.data[0];
  if (une) {
    const i = await lire(`${une.id}/video_insights`);
    console.log(`Vues détaillées : ${i.ok ? i.d.data.map((m) => m.name).join(', ') || '(liste vide)' : `refusé (${i.erreur})`}`);
    const c = await lire(`${une.id}/comments`, { limit: '1' });
    console.log(`Commentaires, lecture : ${c.ok ? 'oui' : `refusé (${c.erreur})`}`);
  }
}
