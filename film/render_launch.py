import asyncio, base64, subprocess, os
from playwright.async_api import async_playwright
FPS = 30
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        pg = await b.new_page(viewport={'width': 1080, 'height': 1080})
        await pg.goto('http://localhost:8765/social.html?w=1080&h=1080'); await pg.wait_for_function('window.ready===true', timeout=20000)
        scenes = await pg.evaluate('window.VSCENES')
        os.makedirs('lparts', exist_ok=True); names = []
        for i, (name, a, bb) in enumerate(scenes):
            tmp, final = f'lparts/{i:02d}_{name}.tmp.mp4', f'lparts/{i:02d}_{name}.mp4'
            ff = subprocess.Popen(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', str(FPS), '-c:v', 'mjpeg', '-i', '-',
                                   '-c:v', 'libx264', '-crf', '20', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-r', str(FPS), tmp], stdin=subprocess.PIPE)
            for f in range(round(a * FPS), round(bb * FPS)):
                d = await pg.evaluate(f"(()=>{{renderV({f});return document.getElementById('c').toDataURL('image/jpeg',0.92)}})()")
                ff.stdin.write(base64.b64decode(d.split(',')[1]))
            ff.stdin.close()
            if ff.wait() != 0: raise SystemExit('ffmpeg failed ' + name)
            os.replace(tmp, final); names.append(os.path.basename(final)); print('scene', name, flush=True)
        await b.close()
    open('lparts/list.txt', 'w').write(''.join(f"file '{n}'\n" for n in names))
asyncio.run(main())
