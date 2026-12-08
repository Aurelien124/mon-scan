// Rappels de produits (RappelConso, données ouvertes de l'État, Licence Ouverte 2.0).
// Lancé chaque jour par .github/workflows/rappels.yml : écrit rappels.json, lu par l'appli à chaque fiche.
// Format : {date, src, l:[[titre, marque, motif, risques, conduite, date, lien, lots]], g:{gtin:[index dans l]}}
const fs = require("fs"), path = require("path");
const BASE = "https://data.economie.gouv.fr/api/explore/v2.1/catalog/datasets/";
const IDS = ["rappelconso-v2-gtin-espaces", "rappelconso-v2-gtin-trie", "rappelconso0"];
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
  const gk = Object.keys(data[0]).filter(k => /gtin|code.?barre/i.test(k));
  console.log("Champs code-barres :", gk.join(", "), "· exemple :", JSON.stringify(gk.map(k => data.find(x => x[k])?.[k])).slice(0, 300));

  const lim = new Date(); lim.setMonth(lim.getMonth() - MOIS);
  const l = [], g = {};
  for(const rec of data){
    const codes = new Set();
    for(const k of Object.keys(rec)) if(/gtin|code.?barre/i.test(k)) for(const m of txt(rec[k]).matchAll(/\d{8,14}/g)) codes.add(m[0].replace(/^0+(?=\d{8,13}$)/, ""));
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
      txt(pick(rec, [/lien.*fiche|fiche.*rappel/i, /^lien/i])).split(/\s+/).find(u => /^https:\/\//.test(u)) || "",
      txt(pick(rec, [/identification.*produit/i, /lots?\b/i]), 200)
    ]) - 1;
    for(const c of codes) (g[c] = g[c] || []).push(i);
  }
  fs.writeFileSync(path.join(__dirname, "..", "rappels.json"), JSON.stringify({date: new Date().toISOString().slice(0, 10), src, l, g}));
  console.log("Rappels gardés :", l.length, "· codes-barres :", Object.keys(g).length);
  console.log("Exemple :", JSON.stringify(l[0]).slice(0, 700));
})().catch(e => { console.error(e); process.exit(1); });
