import asyncio, base64, sys
from playwright.async_api import async_playwright
async def main(times):
    async with async_playwright() as p:
        b = await p.chromium.launch()
        pg = await b.new_page(viewport={'width':1280,'height':720})
        errs=[]; pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('console', lambda m: errs.append(m.text) if m.type=='error' else None)
        await pg.goto('http://localhost:8765/film.html'); await pg.wait_for_function('window.ready===true', timeout=20000)
        for t in times:
            f=int(float(t)*30)
            data = await pg.evaluate(f"(()=>{{render({f});return document.getElementById('c').toDataURL('image/jpeg',0.92)}})()")
            open(f'/tmp/k_{t}.jpg','wb').write(base64.b64decode(data.split(',')[1]))
        print('errors', errs)
        await b.close()
asyncio.run(main(sys.argv[1:]))
