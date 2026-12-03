import asyncio, base64, subprocess, os, json
from playwright.async_api import async_playwright
FPS = 30
ENC = ['-c:v', 'libx264', '-crf', '18', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-r', str(FPS)]

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        pg = await b.new_page(viewport={'width': 1280, 'height': 720})
        await pg.goto('http://localhost:8765/film.html'); await pg.wait_for_function('window.ready===true', timeout=20000)
        scenes = await pg.evaluate('window.SCENES')
        os.makedirs('parts', exist_ok=True)
        names = []
        import sys
        only = sys.argv[1:]
        for i, (name, a, bb) in enumerate(scenes):
            if only and name not in only:
                names.append(f'parts/{i:02d}_{name}.mp4'); continue
            f0, f1 = round(a * FPS), round(bb * FPS)
            tmp, final = f'parts/{i:02d}_{name}.tmp.mp4', f'parts/{i:02d}_{name}.mp4'
            ff = subprocess.Popen(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', str(FPS), '-c:v', 'mjpeg', '-i', '-', *ENC, tmp], stdin=subprocess.PIPE)
            for f in range(f0, f1):
                data = await pg.evaluate(f"(()=>{{render({f});return document.getElementById('c').toDataURL('image/jpeg',0.92)}})()")
                ff.stdin.write(base64.b64decode(data.split(',')[1]))
            ff.stdin.close(); rc = ff.wait()
            if rc != 0: raise SystemExit(f'ffmpeg failed on {name}')
            os.replace(tmp, final); names.append(final)
            print('scene', name, f1 - f0, 'frames', flush=True)
        await b.close()
    with open('parts/list.txt', 'w') as f:
        for n in names: f.write(f"file '{os.path.basename(n)}'\n")

asyncio.run(main())
