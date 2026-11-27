"""Compose intact before/after captures; no source pixels are retouched."""
from pathlib import Path
from html import escape
from PIL import Image, ImageDraw, ImageFont

root = Path(__file__).resolve().parent.parent / "reports" / "v1.1-visual-renaissance"
out = root / "comparisons"
out.mkdir(parents=True, exist_ok=True)
names = [
    ("01-login", "Entrada"), ("02-central-vistanology", "Central pessoal"),
    ("03-dashboard-cali", "Visão da clínica"), ("04-agenda", "Agenda"),
    ("05-recepcao", "Recepção"), ("06-financeiro", "Financeiro"),
    ("07-mobile-recepcao", "Recepção no celular"),
]
try:
    font = ImageFont.truetype("C:/Windows/Fonts/segoeui.ttf", 22)
except OSError:
    font = ImageFont.load_default()
sections = []
for name, title in names:
    originals = [Image.open(root / stage / (name + ".png")).convert("RGB") for stage in ("before", "after")]
    width = 390 if "mobile" in name else 720
    scaled = [pic.resize((width, round(pic.height * width / pic.width)), Image.Resampling.LANCZOS) for pic in originals]
    canvas = Image.new("RGB", (width * 2 + 24, max(pic.height for pic in scaled) + 70), "#edf3f5")
    draw = ImageDraw.Draw(canvas)
    draw.text((16, 20), "V1 · Antes", font=font, fill="#244556")
    draw.text((width + 40, 20), "V1.1 · Depois", font=font, fill="#244556")
    for index, pic in enumerate(scaled):
        canvas.paste(pic, (index * (width + 24), 70))
    canvas.save(out / (name + ".png"))
    sections.append('<section id="' + name + '"><h2>' + escape(title) + '</h2><div class="pair">'
        + ''.join('<figure><figcaption>' + label + '</figcaption><a href="' + stage + '/' + name + '.png"><img loading="lazy" src="' + stage + '/' + name + '.png" alt="' + escape(title + " · " + label) + '"></a></figure>'
            for stage, label in (("before", "V1"), ("after", "V1.1"))) + '</div></section>')
(root / "index.html").write_text('''<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Vistanology · Visual Renaissance</title><style>body{font:16px/1.5 system-ui;background:#f2f6f8;color:#244556;margin:0 auto;padding:32px;max-width:1500px}h1{font-size:2rem}.pair{display:grid;grid-template-columns:1fr 1fr;gap:20px;align-items:start}figure{margin:0;background:white;border:1px solid #d4e3e7;border-radius:12px;overflow:hidden}figcaption{padding:14px;font-weight:600}img{width:100%;height:auto;display:block}section{margin:40px 0}a{color:#146f7b}@media(max-width:700px){body{padding:18px}.pair{grid-template-columns:1fr}}</style><h1>Vistanology OS · Visual Renaissance</h1><p>Capturas integrais com dados sintéticos persistidos. Cada imagem abre em tamanho original.</p>'''
    + ''.join(sections)
    + '<p>Mais capturas nas pastas desktop, mobile e after. Consulte verification.md para testes e limites.</p></html>', encoding="utf-8")
print("7 comparações integrais e galeria HTML geradas.")
