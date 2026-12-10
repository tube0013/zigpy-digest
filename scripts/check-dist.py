"""Verify generated local links, fragment targets, and Atom structure."""
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlsplit, unquote
import xml.etree.ElementTree as ET

ROOT = Path('dist')
BASE = '/zigpy-digest'

class Page(HTMLParser):
    def __init__(self, path):
        super().__init__()
        self.links, self.ids = [], set()
        self.feed(path.read_text())
    def handle_starttag(self, tag, attrs):
        values = dict(attrs)
        if 'id' in values:
            self.ids.add(values['id'])
        for attr in ('href', 'src'):
            if attr in values:
                self.links.append(values[attr])

pages = {p: Page(p) for p in ROOT.rglob('*.html')}
checked = 0
for path, page in pages.items():
    for url in page.links:
        parts = urlsplit(url)
        if parts.scheme or parts.netloc or url.startswith('data:'):
            continue
        if not parts.path:
            target = path
        elif parts.path.startswith(BASE + '/'):
            target = ROOT / unquote(parts.path[len(BASE) + 1:])
        elif parts.path.startswith('/'):
            raise AssertionError(f'Link escaped Pages base: {path}: {url}')
        else:
            target = path.parent / unquote(parts.path)
        if target.is_dir():
            target /= 'index.html'
        assert target.exists(), f'Broken link: {path}: {url}'
        if parts.fragment and target in pages:
            assert unquote(parts.fragment) in pages[target].ids, f'Broken fragment: {url}'
        checked += 1
feed = ET.parse(ROOT / 'feed.xml').getroot()
ns = {'a': 'http://www.w3.org/2005/Atom'}
assert feed.tag == '{http://www.w3.org/2005/Atom}feed'
for field in ('id', 'title', 'updated', 'author', 'link'):
    assert feed.find(f'a:{field}', ns) is not None, f'Atom missing {field}'
ids = [entry.findtext('a:id', namespaces=ns) for entry in feed.findall('a:entry', ns)]
assert len(ids) == len(set(ids)), 'Duplicate Atom entry IDs'
for url in ids:
    target = ROOT / urlsplit(url).path[len(BASE) + 1:] / 'index.html'
    assert target.exists(), f'Atom points to missing edition: {url}'
print(f'Checked {checked} local links and {len(ids)} Atom entries across {len(pages)} pages.')
