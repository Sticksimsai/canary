import asyncio, base64, sys
from playwright.async_api import async_playwright
async def main(args):
    async with async_playwright() as p:
        b = await p.chromium.launch()
        if 'posts' in args:
            pg = await b.new_page(viewport={'width': 1200, 'height': 675})
            errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
            await pg.goto('http://localhost:8765/social.html?w=1200&h=675'); await pg.wait_for_function('window.ready===true', timeout=20000)
            for n in [int(a[4:]) for a in args if a.startswith('post') and a[4:].isdigit()] or [1,2,3,4]:
                d = await pg.evaluate(f"(()=>{{renderPost({n});return document.getElementById('c').toDataURL('image/png')}})()")
                open(f'post{n}.png','wb').write(base64.b64decode(d.split(',')[1]))
            print('posts', errs)
        frames = [float(x) for x in args if x.replace('.','').isdigit()]
        if frames:
            pg = await b.new_page(viewport={'width': 1080, 'height': 1080})
            errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
            await pg.goto('http://localhost:8765/social.html?w=1080&h=1080'); await pg.wait_for_function('window.ready===true', timeout=20000)
            for t in frames:
                d = await pg.evaluate(f"(()=>{{renderV({int(t*30)});return document.getElementById('c').toDataURL('image/jpeg',0.9)}})()")
                open(f'/tmp/v_{t}.jpg','wb').write(base64.b64decode(d.split(',')[1]))
            print('frames', errs)
        await b.close()
asyncio.run(main(sys.argv[1:]))
