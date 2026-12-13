# index.html と js/ を1つの HTML にまとめる。 使い方: python3 build.py
import pathlib, re
root = pathlib.Path(__file__).resolve().parent
html = (root / 'index.html').read_text(encoding='utf-8')

def inline(m):
    code = (root / m.group(1)).read_text(encoding='utf-8')
    assert '</script' not in code.lower(), m.group(1)
    return '<script>\n' + code + '</script>'

html, n = re.subn(r'<script src="(js/[^"]+)"></script>', inline, html)
assert n and 'src="js/' not in html
out = root / '共有用' / 'big-jump.html'
out.parent.mkdir(exist_ok=True)
out.write_text(html, encoding='utf-8')
print(out, n, 'scripts', out.stat().st_size, 'bytes')
