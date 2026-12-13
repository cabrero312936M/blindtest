/* Blind Test — prototype pour valider le concept sur iPad.
   4 buzzers aux coins. On écoute un extrait Apple de 30 s ; chacun peut buzzer (ou pas).
   « Voir la réponse » au centre ; chaque joueur qui a buzzé dit s'il avait bon (✓ / ✗) ;
   le premier dans l'ordre des buzz qui avait bon gagne le point. */
(() => {
"use strict";

const PISTES = window.PISTES || [];
const COULEURS = ["var(--j0)", "var(--j1)", "var(--j2)", "var(--j3)"];
const CLE_NOMS = "blindtest.noms";
const audio = document.getElementById("audio");
const ecran = document.getElementById("ecran");
const buzzers = [...document.querySelectorAll(".buzzer")].sort((a, b) => a.dataset.j - b.dataset.j);

let etat = { phase: "accueil", n: 4, joueurs: [], ordre: [], i: 0, file: [], verdicts: {} };

/* ---------- sons des buzzers (Web Audio, débloqué au premier toucher) ---------- */
let ctx = null;
function audioCtx() {
  if (!ctx) { const AC = window.AudioContext || window.webkitAudioContext; if (AC) ctx = new AC(); }
  if (ctx && ctx.state === "suspended") ctx.resume();
  return ctx;
}
window.addEventListener("pointerdown", audioCtx, { once: true, capture: true });
function bip(freqs, duree = 0.35, forme = "square", vol = 0.12) {
  const c = audioCtx(); if (!c) return;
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
const pastille = j => `<span style="background:${COULEURS[j]}">${esc(etat.joueurs[j].nom)}</span>`;

/* ---------- buzzers ---------- */
function dessineBuzzers() {
  buzzers.forEach((b, j) => {
    const present = j < etat.n && etat.phase !== "accueil";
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
    if (j >= etat.n || etat.phase === "accueil") return;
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
function accueil() {
  etat.phase = "accueil";
  let noms; try { noms = JSON.parse(localStorage.getItem(CLE_NOMS)); } catch (e) {}
  if (!Array.isArray(noms)) noms = ["Joueur 1", "Joueur 2", "Joueur 3", "Joueur 4"];
  const champs = () => Array.from({ length: etat.n }, (_, j) =>
    `<label><i style="background:${COULEURS[j]}"></i><input value="${esc(noms[j] || "Joueur " + (j + 1))}" data-j="${j}" maxlength="12" autocomplete="off"></label>`).join("");
  ecran.innerHTML = `<h1>Blind Test</h1>
    <p class="sous">${PISTES.length} titres · extraits de 30 secondes</p>
    <p class="consigne">Combien de joueurs ?</p>
    <div class="ligne nb">${[1, 2, 3, 4].map(n => `<button data-n="${n}" class="${n === etat.n ? "choisi" : ""}">${n}</button>`).join("")}</div>
    <div class="joueurs-reglage">${champs()}</div>
    <button class="gros" id="go">Commencer</button>
    <p class="consigne">iPad posé à plat : un joueur par coin, les buzzers du haut sont retournés.</p>
    <p class="apple">Extraits musicaux fournis par Apple Music · jeu privé, non commercial</p>`;
  const lit = () => ecran.querySelectorAll("input").forEach(x => { noms[+x.dataset.j] = x.value.trim() || "Joueur " + (+x.dataset.j + 1); });
  ecran.querySelectorAll(".nb button").forEach(b => b.onclick = () => { lit(); etat.n = +b.dataset.n; accueil(); });
  ecran.querySelector("#go").onclick = () => {
    lit();
    try { localStorage.setItem(CLE_NOMS, JSON.stringify(noms)); } catch (e) {}
    etat.joueurs = noms.slice(0, 4).map(nom => ({ nom, score: 0 }));
    etat.ordre = melange(PISTES.map((_, i) => i));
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
    <button class="gros" id="rejouer">Nouvelle partie</button>`;
  ecran.querySelector("#rejouer").onclick = accueil;
  dessineBuzzers();
}

function erreurAudio(err) {
  ecran.insertAdjacentHTML("beforeend", `<p class="consigne">Lecture impossible (${esc(err && err.name || "erreur")}). Vérifiez la connexion, puis « Passer ce titre ».</p>`);
}

/* ---------- barre de progression ---------- */
(function boucle() {
  const b = document.getElementById("progression");
  if (b && audio.duration) b.style.width = (100 * audio.currentTime / audio.duration) + "%";
  requestAnimationFrame(boucle);
})();
audio.addEventListener("ended", () => { if (etat.phase === "ecoute") dessineEcoute(); });

if (!PISTES.length) ecran.innerHTML = `<h1>Blind Test</h1><p class="consigne">Aucun titre : lancez « python tools/prepare.py ».</p>`;
else accueil();
})();
