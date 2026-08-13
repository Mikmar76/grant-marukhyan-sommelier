import re, os, sys

root = sys.argv[1]
p = os.path.join(root, 'index.html')
t = open(p, encoding='utf-8').read()

pat_attr = r'(?:src|href|data-src|poster|content)="((?:img|video)/[^"]+)"'
pat_css = r'url\("((?:img|video)/[^"]+)"\)'
pat_js = r"\.src\s*=\s*'((?:img|video)/[^']+)'"

refs = set(re.findall(pat_attr, t)) | set(re.findall(pat_css, t)) | set(re.findall(pat_js, t))
refs = sorted(refs)

stale = []
for r in refs:
    full = os.path.join(root, r.replace('/', os.sep))
    ok = os.path.exists(full)
    if not ok:
        stale.append(r)
    print(('OK   ' if ok else 'STALE'), r)

print('---')
print('referenced:', len(refs), 'stale:', len(stale))

used = {os.path.basename(r) for r in refs if r.startswith('img/')}
have = set(os.listdir(os.path.join(root, 'img')))
orphans = sorted(have - used)
print('orphan images (on disk, not referenced):', orphans if orphans else 'none')
print('cyrillic chars:', len(re.findall(r'[\u0400-\u04FF]', t)))
print('ends with </html>:', t.rstrip().endswith('</html>'))
