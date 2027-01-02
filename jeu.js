/* Blind Test — prototype pour valider le concept sur iPad.
   4 buzzers aux coins. On écoute un extrait Apple de 30 s ; chacun peut buzzer (ou pas).
   « Voir la réponse » au centre ; chaque joueur qui a buzzé dit s'il avait bon (✓ / ✗) ;
   le premier dans l'ordre des buzz qui avait bon gagne le point.
   Au démarrage on choisit un thème (pistes/themes.js) ; ses titres sont chargés à ce moment-là
   (pistes/<thème>.js). Chaque partie tire au hasard des titres pas encore joués sur cet iPad. */
(() => {
"use strict";

const THEMES = window.THEMES || [];
let PISTES = [];
const COULEURS = ["var(--j0)", "var(--j1)", "var(--j2)", "var(--j3)"];
const CLE_NOMS = "blindtest.noms";
const CLE_REGLAGES = "blindtest.reglages";
const CLE_JOUES = id => "blindtest.joues." + id;
const NB_TITRES = [10, 20, 30, 50];
// libellé affiché sur les boutons de thème : [gros, petit]
const LIBELLES = {
  fr60: ["Années 60", "chanson française"], fr70: ["Années 70", "chanson française"],
  fr80: ["Années 80", "chanson française"], fr90: ["Années 90", "chanson française"],
  fr2000: ["Années 2000", "chanson française"], international: ["International", "pop, rock, soul…"],
  classique: ["Classique", "de Bach à Glass"], jazz: ["Jazz", "swing, bebop, voix…"],
  bof: ["Musiques de films", "BOF"],
};
const audio = document.getElementById("audio");
const ecran = document.getElementById("ecran");
const buzzers = [...document.querySelectorAll(".buzzer")].sort((a, b) => a.dataset.j - b.dataset.j);

let reglages = { theme: null, nb: 20 };
try { Object.assign(reglages, JSON.parse(localStorage.getItem(CLE_REGLAGES)) || {}); } catch (e) {}
const sauveReglages = () => { try { localStorage.setItem(CLE_REGLAGES, JSON.stringify(reglages)); } catch (e) {} };

let etat = { phase: "accueil", n: 4, joueurs: [], ordre: [], i: 0, file: [], verdicts: {} };

/* ---------- sons des buzzers (Web Audio, débloqué au premier toucher) ---------- */
let ctx = null;
// Quand on quitte le jeu, l'iPad coupe le contexte audio et ne le rend pas toujours : il reste « interrupted »,
// ou se dit « running » avec une horloge figée. On le ferme donc en partant ; le premier toucher au retour en crée un neuf.
let sonArret = 0, sonRepere = null;
function sonPret() {
  if (!ctx) { const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null; ctx = new AC(); }
  if (ctx.state !== "running") try { const p = ctx.resume(); if (p) p.catch(() => {}); } catch (e) {}
  return ctx;
}
function sonFerme() {
  const c = ctx; ctx = null; sonArret = 0; sonRepere = null;
  if (c) try { const p = c.close(); if (p) p.catch(() => {}); } catch (e) {}
}
// à chaque geste (iOS n'autorise le son qu'à ce moment-là) : on réveille le contexte, ou on le remplace s'il est mort
function sonGeste() {
  if (!(true)) return;
  const t = performance.now();
  if (ctx) {
    const marche = ctx.state === "running";
    if (marche) sonArret = 0; else if (!sonArret) sonArret = t;
    const fige = marche && sonRepere && t - sonRepere.t > (sonRepere.c ? 500 : 3000) && ctx.currentTime === sonRepere.c;
    if (fige || (sonArret && t - sonArret > 1000)) sonFerme();
  }
  const c = sonPret();
  if (c && c.state === "running" && (!sonRepere || t - sonRepere.t > 500)) sonRepere = { t: performance.now(), c: c.currentTime };   // l'horloge peut rester à 0 une bonne seconde au démarrage
}
["pointerdown", "touchstart", "pointerup", "touchend", "click", "keydown"].forEach(ev =>
  window.addEventListener(ev, sonGeste, { capture: true, passive: true }));
document.addEventListener("visibilitychange", () => { if (document.hidden) sonFerme(); });
window.addEventListener("pagehide", sonFerme);
function bip(freqs, duree = 0.35, forme = "square", vol = 0.12) {
  const c = sonPret(); if (!c) return;
  const t = c.currentTime;
  freqs.forEach(f => {
    const o = c.createOscillator(), g = c.createGain();
    o.type = forme; o.frequency.value = f;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + duree);
    o.connect(g); g.connect(c.destination); o.start(t); o.stop(t + duree + 0.02);
  });
}
const SON_BUZZ = [[392, 494], [330, 415], [440, 554], [294, 370]];   // un son par joueur

/* ---------- outils ---------- */
const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
function melange(t) { for (let i = t.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [t[i], t[j]] = [t[j], t[i]]; } return t; }
const piste = () => PISTES[etat.ordre[etat.i]];
const horsJeu = () => etat.phase === "accueil" || etat.phase === "themes";
const pastille = j => `<span style="background:${COULEURS[j]}">${esc(etat.joueurs[j].nom)}</span>`;

/* ---------- buzzers ---------- */
function dessineBuzzers() {
  if (typeof montreQuitter === "function") montreQuitter();
  buzzers.forEach((b, j) => {
    const present = j < etat.n && !horsJeu();
    b.classList.toggle("absent", !present);
    if (!present) { b.innerHTML = ""; return; }
    const jr = etat.joueurs[j];
    const rang = etat.file.indexOf(j);
    const peutBuzzer = etat.phase === "ecoute" && rang < 0;
    b.classList.toggle("verrou", !peutBuzzer && rang < 0);
    b.classList.toggle("a-buzze", rang >= 0);
    let verdict = "";
    if (etat.phase === "revele" && rang >= 0) {
      const v = etat.verdicts[j];
      verdict = `<div class="verdict${v !== undefined ? " fait" : ""}">
        <button class="oui${v === true ? " choisi" : ""}" data-v="1" aria-label="J'avais bon">✓</button>
        <button class="non${v === false ? " choisi" : ""}" data-v="0" aria-label="Raté">✗</button></div>`;
    }
    b.classList.toggle("gagne-point", etat.phase === "revele" && gagnant() === j);
    b.innerHTML = `<div class="contenu">
      <div class="bouton"><span class="nom">${esc(jr.nom)}</span><span class="score">${jr.score}</span></div>
      ${rang >= 0 ? `<div class="rang">${rang + 1}</div>` : ""}${verdict}</div>`;
  });
}

// le premier, dans l'ordre des buzz, qui dit avoir bon
function gagnant() {
  for (const j of etat.file) if (etat.verdicts[j] === true) return j;
  return null;
}

buzzers.forEach((b, j) => {
  b.addEventListener("pointerdown", (e) => {
    const v = e.target.closest(".verdict button");
    if (v) { e.preventDefault(); return verdict(j, v.dataset.v === "1"); }
    if (j >= etat.n || horsJeu()) return;
    b.classList.add("appui");
    buzz(j);
  });
  ["pointerup", "pointercancel", "pointerleave"].forEach(ev => b.addEventListener(ev, () => b.classList.remove("appui")));
});

function buzz(j) {
  if (etat.phase !== "ecoute" || etat.file.includes(j)) return;
  etat.file.push(j);
  bip(SON_BUZZ[j]);
  if (etat.file.length === 1) audio.pause();   // la musique s'arrête au premier buzz
  if (navigator.vibrate) navigator.vibrate(60);
  dessineBuzzers();
  dessineEcoute();
}

function verdict(j, bon) {
  if (etat.phase !== "revele") return;
  etat.verdicts[j] = bon;
  bip(bon ? [660, 880] : [180], 0.2, bon ? "triangle" : "sawtooth", 0.1);
  dessineBuzzers();
}

/* ---------- écrans du centre ---------- */
const libelle = t => LIBELLES[t.id] || [t.nom, ""];
const nombre = n => n.toLocaleString("fr-FR");
const lisJoues = id => { try { return new Set(JSON.parse(localStorage.getItem(CLE_JOUES(id))) || []); } catch (e) { return new Set(); } };
const themeCourant = () => THEMES.find(t => t.id === reglages.theme);

// 1er écran : le choix du thème
function themes() {
  etat.phase = "themes";
  audio.pause();
  ecran.innerHTML = `<h1>Blind Test</h1>
    <p class="consigne">Choisissez un thème · ${nombre(THEMES.reduce((s, t) => s + t.n, 0))} titres disponibles</p>
    <div class="themes">${THEMES.map(t => {
      const [gros, petit] = libelle(t);
      return `<button data-id="${esc(t.id)}" class="${t.id === reglages.theme ? "choisi" : ""}"><b>${esc(gros)}</b>${petit ? `<small>${esc(petit)}</small>` : ""}<em>${nombre(t.n)} titres</em></button>`;
    }).join("")}</div>
    <p class="apple">Extraits musicaux fournis par Apple Music · jeu privé, non commercial</p>`;
  ecran.querySelectorAll(".themes button").forEach(b => b.onclick = () => choisitTheme(b.dataset.id));
  dessineBuzzers();
}

// charge pistes/<thème>.js (une seule fois par thème), puis l'écran des joueurs
function choisitTheme(id) {
  reglages.theme = id; sauveReglages();
  const ouvre = () => { PISTES = (window.PISTES && window.PISTES[id]) || []; accueil(); };
  if (window.PISTES && window.PISTES[id]) return ouvre();
  ecran.innerHTML = `<p class="consigne">Chargement des titres…</p>`;
  const s = document.createElement("script");
  s.src = `pistes/${encodeURIComponent(id)}.js?t=${Date.now()}`;
  s.onload = ouvre;
  s.onerror = () => { ecran.innerHTML = `<p class="consigne">Impossible de charger ce thème. Vérifiez la connexion.</p><button class="discret" id="retour">← Thèmes</button>`; ecran.querySelector("#retour").onclick = themes; };
  document.head.appendChild(s);
}

// tire n titres, en priorité ceux pas encore joués sur cet appareil (on repart à zéro quand tout a été joué)
function tirage(n) {
  const cle = CLE_JOUES(reglages.theme);
  let joues = lisJoues(reglages.theme);
  const idx = PISTES.map((_, i) => i);
  let neufs = melange(idx.filter(i => !joues.has(PISTES[i].extrait)));
  if (neufs.length < n) {                       // plus assez de titres neufs : on oublie l'historique
    const deja = melange(idx.filter(i => joues.has(PISTES[i].extrait)));
    neufs = neufs.concat(deja);
    joues = new Set();
  }
  const choix = neufs.slice(0, n);
  choix.forEach(i => joues.add(PISTES[i].extrait));
  try { localStorage.setItem(cle, JSON.stringify([...joues])); } catch (e) {}
  return choix;
}

// 2e écran : joueurs et nombre de titres
function accueil() {
  etat.phase = "accueil";
  const t = themeCourant();
  if (!t || !PISTES.length) return themes();
  let noms; try { noms = JSON.parse(localStorage.getItem(CLE_NOMS)); } catch (e) {}
  if (!Array.isArray(noms)) noms = ["Joueur 1", "Joueur 2", "Joueur 3", "Joueur 4"];
  const champs = () => Array.from({ length: etat.n }, (_, j) =>
    `<label><i style="background:${COULEURS[j]}"></i><input value="${esc(noms[j] || "Joueur " + (j + 1))}" data-j="${j}" maxlength="12" autocomplete="off"></label>`).join("");
  const [gros] = libelle(t);
  const joues = lisJoues(t.id), neufs = PISTES.filter(p => !joues.has(p.extrait)).length;
  ecran.innerHTML = `<h1>${esc(gros)}</h1>
    <p class="sous">${nombre(PISTES.length)} titres${neufs < PISTES.length ? ` · ${nombre(neufs)} pas encore joués` : " disponibles"}</p>
    <p class="consigne">Combien de joueurs ?</p>
    <div class="ligne nb" data-r="n">${[1, 2, 3, 4].map(n => `<button data-v="${n}" class="${n === etat.n ? "choisi" : ""}">${n}</button>`).join("")}</div>
    <div class="joueurs-reglage">${champs()}</div>
    <p class="consigne">Combien de titres ?</p>
    <div class="ligne nb" data-r="nb">${NB_TITRES.map(n => `<button data-v="${n}" class="${n === reglages.nb ? "choisi" : ""}">${n}</button>`).join("")}</div>
    <button class="gros" id="go">Commencer</button>
    <button class="discret" id="themes">← Changer de thème</button>
    <p class="consigne">iPad posé à plat : un joueur par coin, les buzzers du haut sont retournés.</p>`;
  const lit = () => ecran.querySelectorAll("input").forEach(x => { noms[+x.dataset.j] = x.value.trim() || "Joueur " + (+x.dataset.j + 1); });
  ecran.querySelectorAll('[data-r="n"] button').forEach(b => b.onclick = () => { lit(); etat.n = +b.dataset.v; accueil(); });
  ecran.querySelectorAll('[data-r="nb"] button').forEach(b => b.onclick = () => { lit(); reglages.nb = +b.dataset.v; sauveReglages(); accueil(); });
  ecran.querySelector("#themes").onclick = () => { lit(); themes(); };
  ecran.querySelector("#go").onclick = () => {
    lit();
    try { localStorage.setItem(CLE_NOMS, JSON.stringify(noms)); } catch (e) {}
    etat.joueurs = noms.slice(0, 4).map(nom => ({ nom, score: 0 }));
    etat.ordre = tirage(Math.min(reglages.nb, PISTES.length));
    etat.i = 0;
    pret();
  };
  dessineBuzzers();
}

function pret() {
  etat.phase = "pret"; etat.file = []; etat.verdicts = {};
  audio.pause();
  audio.src = piste().extrait;   // préchargement pendant que les joueurs se préparent
  audio.load();
  ecran.innerHTML = `<p class="sous">Titre ${etat.i + 1} / ${etat.ordre.length}</p>
    <button class="gros" id="ecouter">▶ Écouter</button>
    <p class="consigne">Buzzez dès que vous reconnaissez le titre ou l'artiste.</p>`;
  ecran.querySelector("#ecouter").onclick = ecoute;
  dessineBuzzers();
}

function ecoute() {
  etat.phase = "ecoute";
  audio.currentTime = 0;
  audio.play().catch(err => erreurAudio(err));
  dessineEcoute();
  dessineBuzzers();
}

function dessineEcoute() {
  const enPause = etat.file.length > 0 || audio.ended;
  ecran.innerHTML = `<p class="sous">Titre ${etat.i + 1} / ${etat.ordre.length}</p>
    <div class="egaliseur${enPause ? " pause" : ""}">${"<i></i>".repeat(7)}</div>
    <div class="barre"><b id="progression"></b></div>
    <div class="file">${etat.file.map(pastille).join("")}</div>
    <button class="gros" id="voir">Voir la réponse</button>
    <div class="ligne">
      ${etat.file.length ? `<button class="discret" id="reprendre">▶ Reprendre l'extrait</button>` : ""}
      <button class="discret" id="passer">Passer ce titre</button>
    </div>
    ${audio.ended && !etat.file.length ? `<p class="consigne">Extrait terminé.</p>` : ""}`;
  ecran.querySelector("#voir").onclick = revele;
  ecran.querySelector("#passer").onclick = suivant;
  const r = ecran.querySelector("#reprendre");
  if (r) r.onclick = () => { audio.play().catch(() => {}); ecran.querySelector(".egaliseur").classList.remove("pause"); };
}

function revele() {
  etat.phase = "revele";
  const p = piste();
  audio.play().catch(() => {});   // on réécoute le titre pendant la réponse
  ecran.innerHTML = `${p.pochette ? `<img class="pochette" src="${esc(p.pochette)}" alt="">` : ""}
    <p class="rep-titre">${esc(p.titre)}</p>
    <p class="rep-artiste">${esc(p.artiste)}</p>
    <p class="rep-annee">${p.annee || ""}</p>
    ${etat.file.length ? `<p class="consigne">Dans l'ordre des buzz, chacun touche ✓ ou ✗ sur son buzzer.</p>` : `<p class="consigne">Personne n'a buzzé.</p>`}
    <button class="gros" id="suivant">${etat.i + 1 < etat.ordre.length ? "Titre suivant" : "Résultats"}</button>
    ${p.lien ? `<a class="apple" href="${esc(p.lien)}" target="_blank" rel="noopener">Extrait fourni par Apple · Écouter sur Apple Music ↗</a>` : ""}`;
  ecran.querySelector("#suivant").onclick = suivant;
  dessineBuzzers();
}

function suivant() {
  const g = etat.phase === "revele" ? gagnant() : null;
  if (g !== null) {
    etat.joueurs[g].score++;
    bip([523, 659, 784], 0.5, "triangle", 0.1);
  }
  audio.pause();
  etat.i++;
  if (etat.i >= etat.ordre.length) return fin();
  pret();
  if (g !== null) {   // petit « +1 » sur le buzzer du gagnant
    const c = buzzers[g].querySelector(".contenu");
    c.insertAdjacentHTML("beforeend", `<div class="plus-un">+1</div>`);
  }
}

function fin() {
  etat.phase = "fin";
  const tri = etat.joueurs.map((x, j) => ({ ...x, j })).slice(0, etat.n).sort((a, b) => b.score - a.score);
  ecran.innerHTML = `<h1>Résultats</h1>
    <ol class="classement">${tri.map((x, k) => `<li>${["🥇", "🥈", "🥉", "4."][k]} ${pastille(x.j)} ${x.score} point${x.score > 1 ? "s" : ""}</li>`).join("")}</ol>
    <button class="gros" id="rejouer">Nouvelle partie</button>
    <button class="discret" id="themes">← Changer de thème</button>`;
  ecran.querySelector("#rejouer").onclick = accueil;
  ecran.querySelector("#themes").onclick = themes;
  dessineBuzzers();
}

function erreurAudio(err) {
  ecran.insertAdjacentHTML("beforeend", `<p class="consigne">Lecture impossible (${esc(err && err.name || "erreur")}). Vérifiez la connexion, puis « Passer ce titre ».</p>`);
}

/* ---------- quitter la partie à tout moment ---------- */
const quitter = document.getElementById("quitter");
let delaiQuitter = null;
function montreQuitter() {
  quitter.hidden = horsJeu() || etat.phase === "fin";
  quitter.classList.remove("confirme"); quitter.textContent = "✕ Quitter la partie";
  clearTimeout(delaiQuitter);
}
quitter.addEventListener("click", () => {
  if (!quitter.classList.contains("confirme")) {   // 1er toucher : on demande confirmation (évite les fausses manœuvres)
    quitter.classList.add("confirme"); quitter.textContent = "Toucher encore pour quitter";
    delaiQuitter = setTimeout(montreQuitter, 3000);
    return;
  }
  audio.pause();
  themes();
});

/* ---------- barre de progression ---------- */
(function boucle() {
  const b = document.getElementById("progression");
  if (b && audio.duration) b.style.width = (100 * audio.currentTime / audio.duration) + "%";
  requestAnimationFrame(boucle);
})();
audio.addEventListener("ended", () => { if (etat.phase === "ecoute") dessineEcoute(); });

if (!THEMES.length) ecran.innerHTML = `<h1>Blind Test</h1><p class="consigne">Aucun thème : lancez « python tools/prepare.py ».</p>`;
else themes();
})();
