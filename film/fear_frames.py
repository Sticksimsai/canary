import asyncio, base64, sys
from playwright.async_api import async_playwright
async def main(ts):
    async with async_playwright() as p:
        b = await p.chromium.launch(); pg = await b.new_page(viewport={'width':1920,'height':1080})
        errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto('http://localhost:8765/social.html?w=1920&h=1080'); await pg.wait_for_function('window.ready===true', timeout=20000)
        for t in ts:
            d = await pg.evaluate(f"(()=>{{renderF({int(float(t)*30)});return document.getElementById('c').toDataURL('image/jpeg',0.85)}})()")
            open(f'/tmp/f_{t}.jpg','wb').write(base64.b64decode(d.split(',')[1]))
        print(errs); await b.close()
asyncio.run(main(sys.argv[1:]))
