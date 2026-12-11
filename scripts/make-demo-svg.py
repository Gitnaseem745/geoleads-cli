"""Builds public/demo.svg: an animated terminal showing a GeoLeads run.
The businesses are fictional examples. Run: python scripts/make-demo-svg.py"""
from html import escape

W, LINE, PAD = 900, 21, 22
C = {'fg': '#d0d7de', 'dim': '#7d8590', 'cyan': '#56d4dd', 'green': '#3fb950', 'yellow': '#d29922', 'red': '#f85149', 'blue': '#58a6ff', 'mag': '#bc8cff', 'white': '#f0f6fc'}

# (delay seconds, [(text, color, bold)])
lines = [
    (0.2, [('$ ', 'green', True), ('geoleads "dentists in Jaipur" -l 20 --no-website --score web-design', 'white', True)]),
    (1.4, [('  [INFO] ', 'blue', True), ('Using browser: Google Chrome', 'fg', False)]),
    (1.8, [('  [INFO] ', 'blue', True), ('Searching Maps: "dentists in Jaipur"', 'fg', False)]),
    (2.6, [('  [PROC] ', 'mag', True), ('█████░░░░░░░░░░░░░░░░░░░', 'cyan', False), ('  5/20  Smile Care Dental Clinic   ', 'fg', False), ('~1m 40s left', 'dim', False)]),
    (3.4, [('  [PROC] ', 'mag', True), ('██████████████░░░░░░░░░░', 'cyan', False), (' 12/20  Pink City Dental Studio', 'fg', False)]),
    (4.2, [('  [PROC] ', 'mag', True), ('████████████████████████', 'cyan', False), (' 20/20  Sharma Family Dentistry', 'fg', False)]),
    (4.9, [('  [  OK] ', 'green', True), ('Excel file saved: dentists.xlsx', 'green', False)]),
    (5.4, [('', 'fg', False)]),
    (5.5, [('  ▶ Best leads first', 'cyan', True)]),
    (5.8, [('    1. Sharma Family Dentistry   ', 'white', True), ('[92]', 'green', True), ('  ★ 4.8 (312)', 'yellow', False)]),
    (6.0, [('         ↳ no website, popular business, 312 reviews, phone', 'dim', False)]),
    (6.2, [('         📞 +91 98290 1xxxx (WhatsApp)   📍 Malviya Nagar, Jaipur', 'dim', False)]),
    (6.5, [('    2. Pink City Dental Studio   ', 'white', True), ('[85]', 'green', True), ('  ★ 4.6 (148)', 'yellow', False)]),
    (6.7, [('         ↳ no website, popular business, 148 reviews, phone', 'dim', False)]),
    (7.0, [('    3. Smile Care Dental Clinic  ', 'white', True), ('[71]', 'green', True), ('  ★ 4.4 (64)', 'yellow', False)]),
    (7.2, [('         ↳ no website, 64 reviews, phone', 'dim', False)]),
    (7.6, [('', 'fg', False)]),
    (7.7, [('  Total ', 'dim', False), ('20 leads', 'white', True), ('  ·  Elapsed ', 'dim', False), ('1m 52s', 'white', True), ('  ·  Press p to pause, Ctrl+C saves and stops', 'dim', False)]),
]

H = PAD * 2 + 30 + LINE * len(lines)
out = [f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}" role="img" aria-label="GeoLeads finding dentists in Jaipur without a website and ranking them by lead score">',
       '<title>GeoLeads demo: Google Maps leads ranked by lead score</title>',
       '<style>text{font:14px ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;white-space:pre}'
       '.l{opacity:0;animation:s .25s ease-out forwards}@keyframes s{to{opacity:1}}'
       '@media (prefers-reduced-motion:reduce){.l{animation:none;opacity:1}}</style>',
       f'<rect width="{W}" height="{H}" rx="10" fill="#0d1117"/>',
       f'<rect width="{W}" height="30" rx="10" fill="#161b22"/><rect y="20" width="{W}" height="10" fill="#161b22"/>',
       '<circle cx="20" cy="15" r="6" fill="#ff5f56"/><circle cx="40" cy="15" r="6" fill="#ffbd2e"/><circle cx="60" cy="15" r="6" fill="#27c93f"/>',
       f'<text x="{W/2}" y="20" text-anchor="middle" fill="{C["dim"]}" style="font-size:12px">geoleads — Google Maps leads</text>']
for i, (delay, parts) in enumerate(lines):
    y = 30 + PAD + LINE * (i + 1) - 6
    spans = ''.join(f'<tspan fill="{C[c]}"{" font-weight=\"bold\"" if b else ""}>{escape(t)}</tspan>' for t, c, b in parts)
    out.append(f'<text class="l" x="{PAD}" y="{y}" style="animation-delay:{delay}s">{spans}</text>')
out.append('</svg>')
open('public/demo.svg', 'w', encoding='utf-8').write('\n'.join(out) + '\n')
print('public/demo.svg', H)
