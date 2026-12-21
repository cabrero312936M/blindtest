"""Cherche l'extrait Apple (30 s) de chaque titre des thèmes (pistes/*.txt) et écrit pistes/<thème>.js
ainsi que pistes/themes.js (la liste des thèmes affichée au démarrage du jeu).

Usage : python tools/prepare.py            (tous les thèmes)
        python tools/prepare.py fr60 jazz  (seulement ceux-là)

Format d'une ligne de pistes/<thème>.txt :
    Artiste - Titre
    Artiste - Titre | 1982                       (force l'année affichée)
    Artiste - Titre | 1808 @ mots de recherche   (recherche libre : tous les mots doivent se retrouver
                                                  dans l'interprète, le morceau ou l'album chez Apple ;
                                                  utile pour le classique et les musiques de films)
Ce qui est affiché dans le jeu = « Titre » (en gros) et « Artiste », tels qu'écrits dans le fichier.
La 1re ligne « # nom: … » donne le nom du thème.

Utilise la recherche publique d'Apple (sans compte). Apple limite à ~20 recherches par minute :
on attend 3,5 s entre deux recherches. Les réponses sont gardées dans tools/cache.json : relancer
le script ne recherche que les lignes nouvelles ou modifiées. On ne télécharge PAS les extraits :
le jeu les lit en direct depuis les serveurs d'Apple."""
import json, re, sys, time, unicodedata, urllib.error, urllib.parse, urllib.request
from pathlib import Path

ICI = Path(__file__).resolve().parent.parent
DOSSIER = ICI / "pistes"
CACHE = Path(__file__).resolve().parent / "cache.json"
# ordre d'affichage des thèmes dans le jeu
ORDRE = ["fr60", "fr70", "fr80", "fr90", "fr2000", "international", "classique", "jazz", "bof"]

EXCLUS = re.compile(r"\b(live|remix|mix|karaok\w*|instrumental|acoustic|acoustique|cover|tribute|demo|session|made famous|in the style|reprise|concert|en public|enregistr\w* en public|cast|musical|unplugged)\b", re.I)
EXCLUS_ALBUM = re.compile(r"\b(live|karaok\w*|concert|acoustique|acoustic|cast|en public|unplugged|tribute|cover)\b", re.I)
EXCLUS_LIBRE = re.compile(r"\b(live at|en concert|en public|karaok\w*|tribute|cover|made famous|in the style|lounge|chill\w*|relax\w*|sleep\w*|lullaby|berceuse|bebe|baby|babies|meditation|spa|8 bit|ringtone|workout|rework|remix|recomposed)\b", re.I)


def norm(s):
    # œ et æ ne se décomposent pas : sans ça « cœur » devenait « c ur »
    for x, y in (("œ", "oe"), ("Œ", "OE"), ("æ", "ae"), ("Æ", "AE")):
        s = s.replace(x, y)
    # on ôte les accents, et tout autre signe (’, …) devient un espace au lieu de coller les mots
    s = "".join(c for c in unicodedata.normalize("NFKD", s) if not unicodedata.combining(c))
    s = "".join(c if c.isascii() else " " for c in s).lower()
    return re.sub(r"[^a-z0-9]+", " ", s).strip()


def demande(term):
    q = urllib.parse.urlencode({"term": term, "entity": "song", "country": "fr", "limit": 50})
    for essai in range(8):
        try:
            with urllib.request.urlopen(f"https://itunes.apple.com/search?{q}", timeout=30) as r:
                return json.load(r)["results"]
        except urllib.error.HTTPError as e:
            if e.code in (403, 429, 500, 502, 503):   # trop de recherches : on souffle une minute
                print("   (Apple demande de ralentir, pause 60 s)", flush=True)
                time.sleep(60); continue
            raise
        except (urllib.error.URLError, TimeoutError, json.JSONDecodeError, ConnectionError):
            time.sleep(15)
    raise RuntimeError("Apple ne répond pas")


def fiche(x):
    return {
        "titre_apple": x["trackName"], "artiste_apple": x["artistName"],
        "annee": int(x.get("releaseDate", "0000")[:4]), "album": x.get("collectionName", ""),
        "pochette": x.get("artworkUrl100", "").replace("100x100bb", "600x600bb"),
        "extrait": x["previewUrl"], "lien": x.get("trackViewUrl", ""),
    }


def cherche(artiste, titre):
    res = demande(f"{artiste} {titre}")
    parts = [re.sub(r"^the ", "", norm(p)) for p in re.split(r"\s+(?:et|&|and|feat\.?|avec|with|x)\s+|,\s*", artiste) if norm(p)]
    ok_art = lambda x: any(p in norm(x.get("artistName", "")) for p in parts)
    nt = norm(titre)
    # un mot exclu qui fait partie du titre cherché est permis (« Live Is Life »)
    exclu = lambda motif, texte: any(m not in nt.split() for m in motif.findall(norm(texte)))
    bons = [x for x in res if x.get("previewUrl") and ok_art(x) and norm(x.get("trackName", "")).startswith(nt)
            and not exclu(EXCLUS, x.get("trackName", "") + " " + x.get("collectionName", ""))]
    if not bons:  # second essai, moins strict
        bons = [x for x in res if x.get("previewUrl") and ok_art(x) and nt in norm(x.get("trackName", ""))
                and not exclu(EXCLUS, x.get("trackName", ""))
                and not exclu(EXCLUS_ALBUM, x.get("collectionName", ""))]
    if not bons:
        return None
    # la version la plus ancienne = en général l'originale (pas une compilation récente)
    bons.sort(key=lambda x: x.get("releaseDate", "9999"))
    return fiche(bons[0])


def cherche_libre(requete, artiste=""):
    res = demande(requete)
    # les mots du compositeur/artiste aident Apple à trouver mais ne sont pas exigés
    # (en classique, Apple nomme souvent l'interprète et pas le compositeur)
    mots = set(norm(requete).split()) - set(norm(artiste).split()) or set(norm(requete).split())
    for x in res:   # ordre de pertinence d'Apple
        tout = x.get("artistName", "") + " " + x.get("trackName", "") + " " + x.get("collectionName", "")
        # un mot exclu qui figure dans la requête elle-même est permis (« Baby Elephant Walk »)
        exclus = [m for m in EXCLUS_LIBRE.findall(norm(tout)) if m not in norm(requete).split()]
        if x.get("previewUrl") and mots <= set(norm(tout).split()) and not exclus:
            return fiche(x)
    return None


def lit_theme(chemin):
    nom, lignes = chemin.stem, []
    for l in chemin.read_text(encoding="utf-8").splitlines():
        l = l.strip()
        if l.startswith("# nom:"):
            nom = l[6:].strip()
        elif l and not l.startswith("#"):
            lignes.append(l)
    return nom, lignes


def decoupe(l):
    l, _, requete = l.partition(" @ ")
    l, _, annee = l.partition(" | ")
    artiste, _, titre = l.partition(" - ")
    return artiste.strip(), titre.strip(), annee.strip(), requete.strip()


def cle(l):
    artiste, titre, _, requete = decoupe(l)
    return "@" + norm(requete) if requete else norm(artiste) + " - " + norm(titre)


def themes(voulus=()):
    rang = lambda f: (ORDRE.index(f.stem) if f.stem in ORDRE else 99, f.stem)
    return [f for f in sorted(DOSSIER.glob("*.txt"), key=rang) if not voulus or f.stem in voulus]


def assemble(f, cache):
    """Les pistes trouvées du thème (sans doublon d'extrait) et les lignes introuvables."""
    nom, lignes = lit_theme(f)
    pistes, manquants, vus = [], [], set()
    for l in lignes:
        artiste, titre, annee, _ = decoupe(l)
        p = cache.get(cle(l))
        if not p:
            manquants.append(l); continue
        if p["extrait"] in vus:
            manquants.append(l + "   (même extrait qu'un autre titre)"); continue
        vus.add(p["extrait"])
        p = dict(p, titre=titre, artiste=artiste)
        if annee.isdigit():
            p["annee"] = int(annee)
        pistes.append(p)
    return nom, pistes, manquants


def ecrit(f, cache):
    nom, pistes, manquants = assemble(f, cache)
    corps = ",\n".join(json.dumps(p, ensure_ascii=False) for p in pistes)
    js = (f"/* Généré par tools/prepare.py à partir de pistes/{f.name} — ne pas modifier à la main. */\n"
          f"(window.PISTES = window.PISTES || {{}})[{json.dumps(f.stem)}] = [\n{corps}\n];\n")
    (DOSSIER / f"{f.stem}.js").write_text(js, encoding="utf-8")
    print(f"--> {f.stem}.js : {len(pistes)} titres" + (f" ; introuvables ({len(manquants)}) :" if manquants else ""), flush=True)
    for m in manquants:
        print("      " + m, flush=True)


def ecrit_index(cache):
    liste = []
    for f in themes():
        nom, pistes, _ = assemble(f, cache)
        if pistes and (DOSSIER / f"{f.stem}.js").exists():
            liste.append({"id": f.stem, "nom": nom, "n": len(pistes)})
    js = "/* Généré par tools/prepare.py — la liste des thèmes. */\nwindow.THEMES = " + json.dumps(liste, ensure_ascii=False, indent=1) + ";\n"
    (DOSSIER / "themes.js").write_text(js, encoding="utf-8")
    print(f"\nthemes.js : " + ", ".join(f"{t['id']} {t['n']}" for t in liste), flush=True)


def main():
    cache = json.loads(CACHE.read_text(encoding="utf-8")) if CACHE.exists() else {}
    voulus = sys.argv[1:]
    # on reboucle tant qu'il reste des lignes jamais cherchées (des fichiers peuvent être ajoutés pendant ce temps)
    while True:
        nouveau = False
        for f in themes(voulus):
            nom, lignes = lit_theme(f)
            a_faire = list(dict.fromkeys(l for l in lignes if cle(l) not in cache))
            if a_faire:
                nouveau = True
                print(f"\n=== {nom} : {len(a_faire)} titres à chercher", flush=True)
            for l in a_faire:
                if cle(l) in cache:
                    continue
                artiste, titre, _, requete = decoupe(l)
                p = cherche_libre(requete, artiste) if requete else cherche(artiste, titre)
                cache[cle(l)] = p
                print(("OK  " if p else "??  ") + l + (f"  ->  {p['artiste_apple']} | {p['titre_apple']} | {p['album']} ({p['annee']})" if p else "  : introuvable"), flush=True)
                CACHE.write_text(json.dumps(cache, ensure_ascii=False, indent=0), encoding="utf-8")
                time.sleep(3.5)
            if a_faire:
                ecrit(f, cache)
                ecrit_index(cache)
        if not nouveau:
            break
    for f in themes(voulus):
        ecrit(f, cache)
    ecrit_index(cache)


if __name__ == "__main__":
    main()
