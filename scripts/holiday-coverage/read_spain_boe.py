#!/usr/bin/env python3
"""Read the reviewed BOE 19-column work-holiday matrix from saved official HTML."""
import re
from collections import Counter
from datetime import date
from html.parser import HTMLParser

REGIONS = ("AN", "AR", "AS", "IB", "CN", "CB", "CM", "CL", "CT", "EX", "GA", "MD", "MC", "NC", "PV", "RI", "VC", "CE", "ML")
HEADERS = ("Andalucía","Aragón","Asturias","Illes Balears","Canarias","Cantabria","Castilla-La Mancha","Castilla y León","Cataluña","Extremadura","Galicia","Madrid","Murcia","Navarra","País Vasco","La Rioja","Comunitat Valenciana","Ciudad de Ceuta","Ciudad de Melilla")
MONTHS = 'enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre'.split()

class Matrix(HTMLParser):
    def __init__(self):
        super().__init__()
        self.active=False
        self.current=None
        self.text=None
        self.rows=[]
        self.head=[]
    def handle_starttag(self,tag,attrs):
        if tag=='table' and 'tabla_girada_condensada' in dict(attrs).get('class',''):
            if self.rows:
                raise ValueError('Multiple matrices')
            self.active=True
        if self.active and tag=='tr':
            self.current=[]
        if self.active and tag in ('td','th'):
            self.text=[]
    def handle_data(self,data):
        if self.active and self.text is not None:
            self.text.append(data)
    def handle_endtag(self,tag):
        if not self.active:
            return
        if tag in ('td','th') and self.text is not None:
            self.current.append(' '.join(''.join(self.text).split()))
            self.text=None
        if tag=='tr' and self.current is not None:
            cells=self.current
            if len(cells)==19:
                self.head=cells
            elif len(cells)==20:
                self.rows.append(cells)
            elif len(cells)!=2:
                raise ValueError(f'Unexpected BOE row length: {len(cells)}')
            self.current=None
        if tag=='table':
            self.active=False

def parse(html, year):
    matrix=Matrix()
    matrix.feed(html)
    if len(matrix.head)!=19 or not all(key.casefold() in name.casefold() for key,name in zip(HEADERS,matrix.head)):
        raise ValueError(f'Unknown BOE region header: {matrix.head}')
    month=0
    counts=Counter()
    data=[]
    for title,*columns in matrix.rows:
        if title.casefold() in MONTHS and not any(columns):
            month=MONTHS.index(title.casefold())+1
            continue
        m=re.fullmatch(r'(\d{1,2})\s+(.+)',title)
        if not m or not month:
            raise ValueError(f'Unexpected row: {title!r}')
        day=date(year,month,int(m[1]))
        if any(value not in ('','*','**','***') for value in columns):
            raise ValueError(f'Unexpected flags: {title} {columns}')
        selected=[code for code,value in zip(REGIONS,columns) if value]
        if not selected:
            raise ValueError(f'Unscoped holiday: {title}')
        counts.update(selected)
        data.append((day.isoformat()[5:], m[2].rstrip('.'), '*' if len(selected)==19 else ''.join(code+' ' for code in selected).strip()))
    if len(counts)!=19 or not all(11<=n<=13 for n in counts.values()):
        raise ValueError(f'Unexpected BOE day counts: {counts}')
    return data, counts

if __name__ == '__main__':
    import sys
    from pathlib import Path
    for raw in sys.argv[1:]:
        y=int('20'+Path(raw).stem[-2:])
        rows,counts=parse(Path(raw).read_text(),y)
        for item in rows:
            print(y, *item, sep='\t')
        print(y,counts,file=sys.stderr)
