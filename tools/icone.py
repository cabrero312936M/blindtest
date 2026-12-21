"""Dessine l'icône du jeu (écran d'accueil iPad + onglet) : un buzzer doré vu de dessus, une double croche,
et les quatre couleurs des joueurs aux coins. python tools/icone.py → icones/*.png"""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter

S = 1024   # dessin en grand, réduit ensuite (bords lisses)
DOSSIER = Path(__file__).resolve().parent.parent / "icones"


def degrade_radial(taille, centre, interieur, exterieur, rayon):
    img = Image.new("RGB", (taille, taille), exterieur)
    d = ImageDraw.Draw(img)
    for i in range(rayon, 0, -4):
        t = i / rayon
        c = tuple(int(interieur[k] * (1 - t) + exterieur[k] * t) for k in range(3))
        d.ellipse([centre[0] - i, centre[1] - i, centre[0] + i, centre[1] + i], fill=c)
    return img


def dessine():
    img = degrade_radial(S, (S // 2, S // 2), (58, 30, 88), (9, 7, 14), int(S * 0.75))
    d = ImageDraw.Draw(img)
    # les 4 joueurs : une pastille de couleur à chaque coin
    r = 70
    for (x, y), c in zip([(150, 150), (S - 150, 150), (150, S - 150), (S - 150, S - 150)],
                         [(255, 200, 58), (63, 220, 122), (255, 77, 94), (58, 160, 255)]):
        d.ellipse([x - r, y - r, x + r, y + r], fill=c)
    # ombre portée du buzzer
    ombre = Image.new("L", (S, S), 0)
    ImageDraw.Draw(ombre).ellipse([212, 262, 812, 862], fill=170)
    img.paste((0, 0, 0), mask=ombre.filter(ImageFilter.GaussianBlur(30)))
    d = ImageDraw.Draw(img)
    # socle sombre puis bouton doré (relief : bord foncé en bas)
    d.ellipse([200, 215, 824, 839], fill=(138, 106, 44))
    d.ellipse([200, 185, 824, 809], fill=(231, 194, 106))
    reflet = degrade_radial(624, (250, 210), (255, 243, 207), (231, 194, 106), 470)
    masque = Image.new("L", (624, 624), 0)
    ImageDraw.Draw(masque).ellipse([0, 0, 623, 623], fill=255)
    img.paste(reflet, (200, 185), masque)
    d = ImageDraw.Draw(img)
    # double croche sombre au centre du bouton
    n = (42, 22, 52)
    d.ellipse([355, 555, 485, 645], fill=n)          # tête gauche
    d.ellipse([565, 515, 695, 605], fill=n)          # tête droite
    d.rectangle([447, 345, 485, 600], fill=n)        # hampe gauche
    d.rectangle([657, 305, 695, 560], fill=n)        # hampe droite
    d.polygon([(447, 345), (695, 305), (695, 375), (447, 415)], fill=n)   # barre de liaison
    return img


if __name__ == "__main__":
    DOSSIER.mkdir(exist_ok=True)
    img = dessine()
    for nom, t in [("apple-touch-icon.png", 180), ("icone-512.png", 512), ("icone-192.png", 192), ("favicon-32.png", 32)]:
        img.resize((t, t), Image.LANCZOS).save(DOSSIER / nom, optimize=True)
    print("icônes écrites dans", DOSSIER)
