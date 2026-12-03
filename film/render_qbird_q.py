import asyncio, base64
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(); pg = await b.new_page(viewport={'width':1000,'height':1000})
        errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto('http://localhost:8765/social.html?w=1000&h=1000'); await pg.wait_for_function('window.ready===true', timeout=20000)
        d = await pg.evaluate("(async()=>{await renderQuantum();return document.getElementById('c').toDataURL('image/png')})()")
        open('qbird-quantum.png','wb').write(base64.b64decode(d.split(',')[1])); print(errs); await b.close()
asyncio.run(main())
