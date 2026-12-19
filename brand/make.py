import math
# every mark lives on a 100x100 grid, drawn with currentColor
M={
'A':('Mirror','Huruf A dan V saling mencerminkan: penjual dan pembeli.',
 '<path d="M4 84 30 16h14L18 84z"/><path d="M30 16h14l26 68H56z"/><path d="M56 84h14l26-68H82z"/>'),
'B':('Quarter K','K dari satu batang dan dua busur yang bertemu di satu titik.',
 '<path d="M16 8h18v84H16z"/><path d="M40 50A42 42 0 0 0 82 8H64A24 24 0 0 1 40 32z"/><path d="M40 50A42 42 0 0 1 82 92H64A24 24 0 0 0 40 68z"/>'),
'C':('Slot','K dipotong dari kotak, seperti lubang koin mesin penjual.',
 '<path fill-rule="evenodd" d="M6 6h88v88H6zM28 24v52h9V24zM45 50 63 24h12L57 50l18 26H63z"/>'),
'D':('Handoff','Dua panah berhadapan, satu membayar dan satu mengirim.',
 '<path d="M8 10h22l26 40-26 40H8l26-40z"/><path d="M92 10H74L62 28l9 14zM92 90H74L62 72l9-14z"/>'),
'E':('Aperture','Lingkaran terbelah oleh sudut K, terasa seperti segel.',
 '<path d="M36 6.3A46 46 0 0 0 36 93.7z"/><path d="M44 4.4A46 46 0 0 1 78 13.9L44 45z"/><path d="M44 95.6A46 46 0 0 0 78 86.1L44 55z"/><path d="M84 19.3A46 46 0 0 1 84 80.7L51 50z"/>'),
'F':('Hairline','Garis tipis sejajar yang berbelok, paling mewah dan halus.',
 '<g fill="none" stroke="currentColor" stroke-width="3.2"><path d="M14 6v88M23 6v88M32 6v88"/><path d="M62 6 36 50l26 44M74 6 48 50l26 44M86 6 60 50l26 44"/></g>'),
}
def svg(k,size=100,extra=''):return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="{size}" height="{size}" fill="currentColor" {extra}>{M[k][2]}</svg>'
# wordmark: drawn letters, A has no bar so that it mirrors V
WORD='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 470 80" height="{h}" fill="none" stroke="currentColor" stroke-width="{w}" stroke-linejoin="miter" stroke-miterlimit="10"><path d="M6 4v72M58 4 10 44M25 32l35 44"/><path d="M96 76 128 6l32 70"/><path d="M196 7h56l-56 66h58"/><path d="M290 4l32 70 32-70"/><circle cx="426" cy="40" r="35"/></svg>'
def word(h,w=6):return WORD.format(h=h,w=w)
if __name__=='__main__':
    cells=''
    for i,(k,(n,d,_)) in enumerate(M.items()):
        dark=i in(1,3,5)
        cells+=f'<div class="c {"k" if dark else ""}"><header><b>{k}</b><span>{n}</span></header><div class="m">{svg(k,210)}</div><div class="l">{svg(k,44)}{word(26)}<i>{svg(k,22)}</i></div><p>{d}</p></div>'
    open('/tmp/board.html','w').write('''<meta charset=utf-8><style>*{box-sizing:border-box}body{margin:0;width:1200px;font:24px/1.35 "DM Sans";background:#fff;color:#000}.g{display:grid;grid-template-columns:1fr 1fr}.c{padding:36px 40px;border:1px solid #000;margin:-1px 0 0 -1px;height:560px;display:flex;flex-direction:column;justify-content:space-between}.k{background:#000;color:#fff}header{display:flex;justify-content:space-between}header b{font-size:34px;line-height:1}.m{text-align:center}.l{display:flex;gap:18px;align-items:center}.l i{margin-left:auto;line-height:0}p{margin:0}</style><div class=g>'''+cells+'</div>')
    for k in M: open(f'brand/logo-{k.lower()}.svg','w').write(svg(k))
    open('brand/wordmark.svg','w').write(word(80))
    from playwright.sync_api import sync_playwright
    with sync_playwright() as p:
        b=p.chromium.launch(executable_path='/usr/bin/google-chrome');g=b.new_page(viewport={'width':1200,'height':1600});g.goto('file:///tmp/board.html');g.screenshot(path='/home/claude/kazvo-logo-options.png',full_page=True);b.close()
