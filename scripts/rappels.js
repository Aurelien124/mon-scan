// Rappels de produits (RappelConso, données ouvertes de l'État, Licence Ouverte 2.0).
// Lancé chaque jour par .github/workflows/rappels.yml : écrit rappels/00.json … rappels/99.json (selon les deux
// derniers chiffres du code-barres, pour que l'appli ne télécharge qu'un petit fichier) et rappels/info.json.
// Format d'un fichier : {gtin:[[titre, marque, motif, risques, conduite, date, lien, lots], …]}
// lots : [[gtin, lot, type de date, date], …] tirés de « identification_produits » (« gtin$lot$type$date$ »).
const fs = require("fs"), path = require("path");
const BASE = "https://data.economie.gouv.fr/api/explore/v2.1/catalog/datasets/";
const IDS = ["rappelconso-v2-gtin-espaces", "rappelconso-v2-gtin-trie", "rappelconso0"];
// Le code-barres (GTIN) figure dans le champ « identification_produits », avec les lots et dates.
const CODE_KEYS = /gtin|code.?barre|identification_produits/i;
const MOIS = 36;   // rappels publiés depuis 3 ans (un produit peut rester longtemps au placard)

const pick = (rec, res) => { for(const re of res){ const k = Object.keys(rec).find(k => re.test(k)); if(k && rec[k] != null && rec[k] !== "") return rec[k]; } return ""; };
const txt = (v, n) => { const s = (Array.isArray(v) ? v.join(" ") : String(v || "")).replace(/\s+/g, " ").trim(); return n && s.length > n ? s.slice(0, n - 1) + "…" : s; };

(async () => {
  let data = null, src = "";
  for(const id of IDS){
    try{
      const r = await fetch(BASE + id + "/exports/json");
      if(!r.ok){ console.log(id, "HTTP", r.status); continue; }
      data = await r.json(); src = id; break;
    }catch(e){ console.log(id, e.message); }
  }
  if(!Array.isArray(data) || !data.length) throw new Error("aucune donnée RappelConso");
  console.log("Jeu de données :", src, "·", data.length, "enregistrements");
  console.log("Champs :", Object.keys(data[0]).join(", "));
  const gk = Object.keys(data[0]).filter(k => CODE_KEYS.test(k));
  console.log("Champs code-barres :", gk.join(", "));
  for(const x of data.slice(0, 3)) console.log("Exemple identification :", JSON.stringify(gk.map(k => x[k])).slice(0, 400));

  const lim = new Date(); lim.setMonth(lim.getMonth() - MOIS);
  const l = [], g = {};
  // Une fiche de rappel peut avoir plusieurs versions : on garde la plus récente.
  const last = new Map();
  for(const rec of data){ const k = rec.numero_fiche || rec.rappel_guid || rec.id; const old = last.get(k);
    if(!old || (+rec.numero_version || 0) > (+old.numero_version || 0) || ((+rec.numero_version || 0) === (+old.numero_version || 0) && String(rec.date_publication) > String(old.date_publication))) last.set(k, rec); }
  console.log("Fiches distinctes :", last.size);
  for(const rec of last.values()){
    const codes = new Set();
    for(const k of Object.keys(rec)) if(CODE_KEYS.test(k)) for(const m of txt(rec[k]).matchAll(/\d{8,14}/g)) codes.add(m[0].replace(/^0+(?=\d{8,13}$)/, ""));
    if(!codes.size) continue;
    const d = txt(pick(rec, [/date.?(de.?)?publication/i, /^date/i])).slice(0, 10);
    if(d && new Date(d) < lim) continue;
    const i = l.push([
      txt(pick(rec, [/libelle/i, /nom.*produit/i, /modeles_ou_references/i]), 160),
      txt(pick(rec, [/marque/i]), 80),
      txt(pick(rec, [/motif/i]), 300),
      txt(pick(rec, [/risques?_encourus|risque/i]), 200),
      txt(pick(rec, [/conduites?_a_tenir/i, /conduite/i]), 300),
      d,
      txt(pick(rec, [/lien_vers_la_fiche_rappel/i, /fiche_rappel/i])).split(/\s+/).find(u => /^https:\/\//.test(u)) || "",
      [].concat(rec.identification_produits || []).map(e => String(e).split("$").slice(0, 4).map(x => x.trim())).filter(e => /^\d{8,14}$/.test(e[0])).slice(0, 30)
    ]) - 1;
    for(const c of codes) (g[c] = g[c] || []).push(i);
  }
  const dir = path.join(__dirname, "..", "rappels");
  fs.rmSync(dir, {recursive: true, force: true}); fs.mkdirSync(dir);
  const shards = {};
  for(let k = 0; k < 100; k++) shards[String(k).padStart(2, "0")] = {};
  for(const [c, ix] of Object.entries(g)) shards[c.slice(-2)][c] = ix.map(i => { const r = l[i].slice(); r[7] = r[7].filter(e => e[0].replace(/^0+/, "") === c.replace(/^0+/, "")).map(e => e.slice(1)); return r; });
  for(const [k, v] of Object.entries(shards)) fs.writeFileSync(path.join(dir, k + ".json"), JSON.stringify(v));
  fs.writeFileSync(path.join(dir, "info.json"), JSON.stringify({date: new Date().toISOString().slice(0, 10), src, rappels: l.length, codes: Object.keys(g).length}));
  console.log("Rappels gardés :", l.length, "· codes-barres :", Object.keys(g).length);
  if(l.length) console.log("Exemple :", JSON.stringify(l[l.length - 1]).slice(0, 700));
})().catch(e => { console.error(e); process.exit(1); });
