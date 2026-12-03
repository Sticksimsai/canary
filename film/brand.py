import asyncio, base64
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        for name, w, h, fn in [('qanary-pfp', 1000, 1000, 'renderPfp'), ('qanary-banner', 1500, 500, 'renderBanner')]:
            pg = await b.new_page(viewport={'width': w, 'height': h})
            errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
            await pg.goto(f'http://localhost:8765/brand.html?w={w}&h={h}'); await pg.wait_for_function('window.ready===true', timeout=20000)
            data = await pg.evaluate(f"(()=>{{{fn}();return document.getElementById('c').toDataURL('image/png')}})()")
            open(f'{name}.png','wb').write(base64.b64decode(data.split(',')[1])); print(name, errs)
        await b.close()
asyncio.run(main())
