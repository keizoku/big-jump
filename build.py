# index.html と js/ を1つの HTML にまとめる。 使い方: python3 build.py
# あわせて index.html の js に番号を付け、更新後にブラウザが古いファイルを使い回さないようにする。
import hashlib, pathlib, re
root = pathlib.Path(__file__).resolve().parent
page = root / 'index.html'
TAG = r'<script src="(js/[^"?]+)(?:\?v=\w+)?"></script>'

def stamp(m):
    v = hashlib.sha256((root / m.group(1)).read_bytes()).hexdigest()[:8]
    return f'<script src="{m.group(1)}?v={v}"></script>'

def inline(m):
    code = (root / m.group(1)).read_text(encoding='utf-8')
    assert '</script' not in code.lower(), m.group(1)
    return '<script>\n' + code + '</script>'

html = re.sub(TAG, stamp, page.read_text(encoding='utf-8'))
page.write_text(html, encoding='utf-8')
html, n = re.subn(TAG, inline, html)
assert n and 'src="js/' not in html
out = root / '共有用' / 'big-jump.html'
out.parent.mkdir(exist_ok=True)
out.write_text(html, encoding='utf-8')
print(out, n, 'scripts', out.stat().st_size, 'bytes')
