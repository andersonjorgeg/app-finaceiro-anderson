# Gera um PDF FICTÍCIO a partir do extrato de teste (colunas separadas, fonte embutida), só para testar a leitura de PDF.
# Uso: python3 test/fixtures/gerar_pdf.py   (precisa de reportlab)
import re, pathlib
from reportlab.pdfgen import canvas
from reportlab.lib.pagesizes import A4
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont

aqui = pathlib.Path(__file__).parent
pdfmetrics.registerFont(TTFont('Mono', '/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf'))
M = r'\d{1,3}(?:\.\d{3})*,\d{2}-?'
TX = re.compile(rf'^(\d{{2}}/\d{{2}})?\s*(\S.*?)\s{{2,}}(-|\d+)\s{{2,}}({M})(?:\s+({M}))?\s*$')
linhas = (aqui / 'extrato-ficticio-2026-01-janeiro.md').read_text().splitlines()

c = canvas.Canvas(str(aqui / 'extrato-ficticio-2026-01-janeiro.pdf'), pagesize=A4)
c.setTitle('Extrato fictício para testes')
TAM, LH, TOPO, BASE = 7, 8.6, 820, 40
y = TOPO
def txt(x, s, dir='l'):
    (c.drawRightString if dir == 'r' else c.drawString)(x, y, s)
c.setFont('Mono', TAM)
for l in linhas:
    if l.startswith('Extrato_PF') and y < TOPO:
        c.showPage(); c.setFont('Mono', TAM); y = TOPO
    if y < BASE:
        c.showPage(); c.setFont('Mono', TAM); y = TOPO
    m = TX.match(l.rstrip())
    if m:
        d, desc, doc, val, sal = m.groups()
        if d: txt(30, d)
        txt(85, desc); txt(330, doc); txt(480, val, 'r')
        if sal: txt(560, sal, 'r')
    elif l.strip():
        txt(85 if l.startswith(' ' * 8) else 30, l.strip())
    y -= LH
c.save()
