"""Descarga las fotos elegidas desde Wikimedia Commons y guarda sus créditos.

Lee data/fotos.json  ->  escribe fotos/<lugar>/NN.jpg (1280 px), NN-m.jpg (480 px)
y data/fotos_meta.json con autor, licencia y enlace de cada foto.
Se ejecuta en GitHub Actions (ver .github/workflows/fotos.yml).
"""
import io, json, os, re, sys, time, urllib.parse, urllib.request
from html.parser import HTMLParser
from PIL import Image, ImageOps

API = "https://commons.wikimedia.org/w/api.php"
UA = "ElQuintoEvangelio/1.0 (https://github.com/jmromerojohnson/El-Quinto-Evangelio; app personal sin fines de lucro)"
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FULL, MED = 1280, 480


class _Text(HTMLParser):
    def __init__(self):
        super().__init__(); self.parts = []
    def handle_data(self, d): self.parts.append(d)


def plain(html):
    p = _Text(); p.feed(html or ""); return re.sub(r"\s+", " ", "".join(p.parts)).strip()


def get(url, tries=6):
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=60) as r:
                return r.read()
        except urllib.error.HTTPError as e:
            if e.code in (429, 500, 502, 503, 504) and i < tries - 1:
                wait = int(e.headers.get("Retry-After") or 0) or 5 * (i + 1)
                print(f"  {e.code}, espero {wait}s…"); time.sleep(wait); continue
            raise
        except urllib.error.URLError:
            if i < tries - 1: time.sleep(5 * (i + 1)); continue
            raise


def info(titles):
    """Devuelve {título pedido: imageinfo} para una lista de títulos File:..."""
    out = {}
    for i in range(0, len(titles), 40):
        chunk = titles[i:i + 40]
        q = urllib.parse.urlencode({
            "action": "query", "format": "json", "formatversion": "2",
            "titles": "|".join(chunk), "prop": "imageinfo",
            "iiprop": "url|size|extmetadata|mime", "iiurlwidth": str(FULL),
            "iiextmetadatafilter": "Artist|LicenseShortName|LicenseUrl|ImageDescription",
        })
        d = json.loads(get(f"{API}?{q}"))["query"]
        norm = {n["to"]: n["from"] for n in d.get("normalized", [])}
        for pg in d["pages"]:
            asked = norm.get(pg["title"], pg["title"])
            if "imageinfo" in pg: out[asked] = pg["imageinfo"][0]
            else: print(f"  ⚠ no encontrada: {asked}")
        time.sleep(1)
    return out


def save_jpg(img, path, width, q):
    im = img.copy()
    if im.width > width:
        im = im.resize((width, round(im.height * width / im.width)), Image.LANCZOS)
    im.save(path, "JPEG", quality=q, optimize=True, progressive=True)
    return im.size


def main():
    sel = json.load(open(os.path.join(ROOT, "data/fotos.json"), encoding="utf-8"))["lugares"]
    meta_path = os.path.join(ROOT, "data/fotos_meta.json")
    old = json.load(open(meta_path, encoding="utf-8")) if os.path.exists(meta_path) else {}
    titles = sorted({"File:" + t for v in sel.values() for t in v})
    print(f"Consultando {len(titles)} fotos en Wikimedia…")
    ii = info(titles)

    meta, keep = {}, set()
    for place, files in sel.items():
        os.makedirs(os.path.join(ROOT, "fotos", place), exist_ok=True)
        prev = {m["titulo"]: m for m in old.get(place, [])}
        meta[place] = []
        n = 0
        for t in files:
            x = ii.get("File:" + t)
            if not x: continue
            n += 1
            f, m = f"fotos/{place}/{n:02d}.jpg", f"fotos/{place}/{n:02d}-m.jpg"
            em = x.get("extmetadata", {})
            entry = {
                "f": f, "m": m, "titulo": t,
                "autor": plain(em.get("Artist", {}).get("value")) or "Desconocido",
                "licencia": plain(em.get("LicenseShortName", {}).get("value")),
                "licencia_url": em.get("LicenseUrl", {}).get("value", ""),
                "fuente": x.get("descriptionurl", ""),
            }
            p_old = prev.get(t)
            if p_old and p_old["f"] == f and os.path.exists(os.path.join(ROOT, f)) and os.path.exists(os.path.join(ROOT, m)):
                entry["w"], entry["h"] = p_old["w"], p_old["h"]
            else:
                url = x.get("thumburl") or x["url"]
                print(f"↓ {place} {n:02d}  {t}")
                img = Image.open(io.BytesIO(get(url)))
                img = ImageOps.exif_transpose(img).convert("RGB")
                entry["w"], entry["h"] = save_jpg(img, os.path.join(ROOT, f), FULL, 80)
                save_jpg(img, os.path.join(ROOT, m), MED, 74)
                time.sleep(1)
            keep.update([f, m])
            meta[place].append(entry)

    for dp, _, fs in os.walk(os.path.join(ROOT, "fotos")):
        for fn in fs:
            rel = os.path.relpath(os.path.join(dp, fn), ROOT).replace(os.sep, "/")
            if rel not in keep: os.remove(os.path.join(ROOT, rel)); print(f"✗ borrada {rel}")

    json.dump(meta, open(meta_path, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    total = sum(len(v) for v in meta.values())
    print(f"Listo: {total} fotos en {len(meta)} lugares.")
    if total < len(titles): print("Algunas fotos no se encontraron (ver ⚠ arriba).")


if __name__ == "__main__":
    sys.exit(main())
