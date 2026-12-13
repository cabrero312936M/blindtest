"""Cherche l'extrait Apple (30 s) de chaque titre de pistes.txt et écrit pistes.js.
Usage : python tools/prepare.py
Utilise la recherche publique d'Apple (sans compte). Apple limite à ~20 recherches
par minute : on attend 3,5 s entre deux titres. On ne télécharge PAS les extraits :
le jeu les lit en direct depuis les serveurs d'Apple."""
import json, re, time, unicodedata, urllib.parse, urllib.request
from pathlib import Path

ICI = Path(__file__).resolve().parent.parent
EXCLUS = re.compile(r"\b(live|remix|mix|karaok|instrumental|acoustic|acoustique|version|edit|cover|tribute|demo|session)\b", re.I)

def norm(s):
    s = unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", " ", s).strip()

def cherche(artiste, titre):
    q = urllib.parse.urlencode({"term": f"{artiste} {titre}", "entity": "song", "country": "fr", "limit": 25})
    with urllib.request.urlopen(f"https://itunes.apple.com/search?{q}", timeout=20) as r:
        res = json.load(r)["results"]
    na, nt = norm(artiste), norm(titre)
    bons = [x for x in res if x.get("previewUrl")
            and na in norm(x.get("artistName", "")) and norm(x.get("trackName", "")).startswith(nt)
            and not EXCLUS.search(x.get("trackName", "") + " " + x.get("collectionName", ""))]
    if not bons:  # second essai, moins strict sur le titre
        bons = [x for x in res if x.get("previewUrl") and na in norm(x.get("artistName", ""))
                and nt in norm(x.get("trackName", "")) and not EXCLUS.search(x.get("trackName", ""))]
    if not bons:
        return None
    # la version la plus ancienne = en général l'originale (pas une compilation récente)
    bons.sort(key=lambda x: x.get("releaseDate", "9999"))
    x = bons[0]
    return {
        "artiste": x["artistName"], "titre": x["trackName"], "annee": int(x.get("releaseDate", "0000")[:4]),
        "album": x.get("collectionName", ""), "genre": x.get("primaryGenreName", ""),
        "pochette": x.get("artworkUrl100", "").replace("100x100bb", "600x600bb"),
        "extrait": x["previewUrl"], "id": x["trackId"], "lien": x.get("trackViewUrl", ""),
    }

def main():
    lignes = [l.strip() for l in (ICI / "pistes.txt").read_text(encoding="utf-8").splitlines()]
    lignes = [l for l in lignes if l and not l.startswith("#")]
    pistes, manquants = [], []
    for i, l in enumerate(lignes):
        l, _, annee = l.partition(" | ")          # « Artiste - Titre | 1982 » force l'année
        artiste, _, titre = l.partition(" - ")
        p = cherche(artiste.strip(), titre.strip())
        if p:
            # on affiche le titre et l'artiste tels qu'écrits dans pistes.txt (Apple ajoute souvent
            # « Remasterisé », « From … Soundtrack »…) ; ceux d'Apple restent pour vérifier
            p["titre_apple"], p["artiste_apple"] = p["titre"], p["artiste"]
            p["titre"], p["artiste"] = titre.strip(), artiste.strip()
            if annee.strip().isdigit():
                p["annee"] = int(annee.strip())
            pistes.append(p); print(f"OK  {l}  ->  {p['titre_apple']} | {p['album']} ({p['annee']})")
        else:
            manquants.append(l); print(f"??  {l}  : introuvable")
        if i < len(lignes) - 1:
            time.sleep(3.5)
    js = "/* Généré par tools/prepare.py à partir de pistes.txt — ne pas modifier à la main. */\nwindow.PISTES = " \
         + json.dumps(pistes, ensure_ascii=False, indent=1) + ";\n"
    (ICI / "pistes.js").write_text(js, encoding="utf-8")
    print(f"\n{len(pistes)} titres écrits dans pistes.js" + (f", introuvables : {manquants}" if manquants else ""))

if __name__ == "__main__":
    main()
