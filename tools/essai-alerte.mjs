// Essai des alertes « Me prévenir » (26/12) : envoie UNE alerte, pour une
// vidéo déjà en ligne, aux SEULS testeurs de site.config.json
// push.alertesTesteurs qui suivent un de ses sujets. Jamais personne d'autre,
// quel que soit push.alertes. Lancé par .github/workflows/essai-alerte.yml.
//   VIDEO=<id YouTube> (défaut : la plus récente du site)
import fs from 'node:fs';
import * as alertes from '../src/alertes.mjs';
import * as push from '../src/push.mjs';

const config = JSON.parse(fs.readFileSync(new URL('../site.config.json', import.meta.url)));
const site = config.siteUrl;
const testeurs = new Set(config.push?.alertesTesteurs || []);
const cleOS = process.env.ONESIGNAL_API_KEY;
const cle = (process.env.ALERTES_CLE || "").trim();
if (!cleOS || !cle) { console.log('::error::secret ONESIGNAL_API_KEY ou ALERTES_CLE absent'); process.exit(1); }
if (testeurs.size === 0) { console.log('Aucun testeur : rien à faire.'); process.exit(0); }

const lire = async (u, o) => { const r = await fetch(u, o); if (!r.ok) throw new Error(`${u} : HTTP ${r.status} ${(await r.text()).slice(0, 200)}`); return r.json(); };
console.log(`Clé GitHub : ${cle.length} caractères${cle !== cle.trim() ? ', avec des espaces ou un retour à la ligne au bout' : ''}.`);
const catalogue = await lire(`${site}/search.json`);
const v = process.env.VIDEO ? catalogue.find((x) => x.i === process.env.VIDEO)
  : [...catalogue].sort((a, b) => String(b.p).localeCompare(String(a.p)))[0];
if (!v) throw new Error('vidéo introuvable');
const video = { id: v.i, title: v.t, description: v.d, playlists: [{ slug: v.s, title: v.c }] };
const inv = await lire(`${site}/invites.json`);
const invites = (inv.personnes || inv).filter((p) => (p.videos || []).some((x) => x.id === v.i));
const cats = (await lire(`${site}/app/categories.json`)).videos?.[v.i] || [];
const suivis = alertes.suivisDeVideo(video, { invites, categories: cats });
console.log(`Vidéo : ${v.t}\nSuivis possibles : ${suivis.join(', ')}`);

const carte = (await lire(config.push?.alertesAdresse || 'https://tandem-sondage.mikeloup1976.workers.dev/alertes',
  { headers: { 'x-cle': cle } })).abonnes || {};
console.log(`Le serveur connaît ${Object.keys(carte).length} iPhone(s) avec des alertes.`);
for (const t of testeurs) console.log(`Testeur ${t.slice(0, 8)}… : ${carte[t] ? carte[t].join(', ') : 'aucune alerte enregistrée'}`);
const liste = alertes.aPrevenir(suivis, carte).filter((x) => testeurs.has(x.abonne));
if (liste.length === 0) { console.log('::warning::Aucun testeur ne suit un sujet de cette vidéo : rien envoyé.'); process.exit(0); }

for (const x of liste) {
  const quoi = alertes.libelle(x.raison, { invites, video });
  const r = await fetch('https://api.onesignal.com/notifications', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Key ${cleOS}` },
    body: JSON.stringify({
      app_id: config.push.oneSignalAppId, name: alertes.NOM_ALERTE, target_channel: 'push',
      include_subscription_ids: [x.abonne],
      headings: { en: `Alerte · ${quoi}` }, contents: { en: v.t },
      web_url: `${site}/video/${v.i}/`, app_url: `tandemtv://video/${v.i}`,
    }),
  });
  console.log(push.quoiDire(push.juger({ http: r.status, corps: await r.text() }), `alerte ${quoi}`).phrase);
}
