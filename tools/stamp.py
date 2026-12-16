"""Add ?v=<stamp> to every local JS/CSS reference so browsers fetch the new files after a push.
Run before each commit: python3 tools/stamp.py"""
import re, time, pathlib
v = time.strftime('%Y%m%d%H%M%S')
root = pathlib.Path(__file__).resolve().parent.parent
files = [root/'index.html', root/'prediction'/'index.html', *sorted((root/'js').glob('*.js'))]
for f in files:
    s = f.read_text()
    s2 = re.sub(r"""((?:from\s+|import\s*\(\s*|src=|href=|new URL\(\s*)['"](?:\./|js/|css/)[\w/.-]+?\.(?:js|css))(\?v=\d+)?(['"])""", lambda m: f"{m.group(1)}?v={v}{m.group(3)}", s)
    if s2 != s: f.write_text(s2)
print('stamped', v)
