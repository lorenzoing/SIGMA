"""Optional browser test for Auth and local fallback. Blocks attempts requests to Supabase."""
import os, tempfile, subprocess, sys, time, urllib.request, csv
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
root=Path(__file__).resolve().parents[1]
demo_password=os.environ.pop('SIGMA_DEMO_PASSWORD', None)
if not demo_password:
    sys.exit('Define SIGMA_DEMO_PASSWORD para ejecutar la prueba con la cuenta de demostración.')
port=8765
server=subprocess.Popen([sys.executable,'-m','http.server',str(port),'--bind','127.0.0.1'],cwd=root,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
url=f'http://127.0.0.1:{port}'
try:
    for _ in range(40):
        try: urllib.request.urlopen(url,timeout=.2).close(); break
        except OSError: time.sleep(.1)
    with sync_playwright() as p:
        browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or None,args=['--no-sandbox'])
        ctx=browser.new_context(accept_downloads=True,viewport={'width':1280,'height':850})
        ctx.route('**/rest/v1/attempts*', lambda route: route.abort())
        page=ctx.new_page(); errors=[];page.on('pageerror',lambda error: errors.append(str(error)))
        page.goto(url)
        expect(page.locator('#code')).to_be_enabled()
        page.locator('#code').fill('DEMO-01')
        page.get_by_role('button',name='Comenzar').click()
        assert not page.locator('#password').evaluate('(input) => input.validity.valid')
        def login():
            expect(page.locator('#code')).to_be_enabled()
            page.locator('#code').fill('DEMO-01')
            page.locator('#password').evaluate('(input, value) => { input.value = value; }', demo_password)
            page.get_by_role('button',name='Mostrar contraseña').click()
            expect(page.locator('#password')).to_have_attribute('type','text')
            page.get_by_role('button',name='Ocultar contraseña').click()
            page.get_by_role('button',name='Comenzar').click()
            expect(page.locator('#route-view')).to_be_visible(timeout=15000)
        login();expect(page.locator('.module')).to_have_count(5)
        if os.environ.get('SIGMA_SCREENSHOT_DIR'): page.screenshot(path=str(Path(os.environ['SIGMA_SCREENSHOT_DIR'])/'sigma-ruta.png'),full_page=True)
        page.get_by_role('button',name='Iniciar').click();page.get_by_role('button',name='Comprobar').click();expect(page.locator('#challenge-body .error')).to_contain_text('Selecciona')
        page.get_by_text('Martes',exact=True).click();page.get_by_role('button',name='Comprobar').click();expect(page.locator('.feedback')).to_contain_text('Respuesta correcta');page.get_by_role('button',name='Continuar').click()
        page.locator('input[name=answer]').fill('abc');expect(page.get_by_role('button',name='Comprobar')).to_be_disabled();page.locator('input[name=answer]').fill('0');page.get_by_role('button',name='Comprobar').click();expect(page.locator('.feedback')).to_contain_text('Revisa');
        if os.environ.get('SIGMA_SCREENSHOT_DIR'): page.screenshot(path=str(Path(os.environ['SIGMA_SCREENSHOT_DIR'])/'sigma-reto.png'),full_page=True)
        page.get_by_role('button',name='Continuar').click();page.get_by_text('Las proporciones son iguales:',exact=False).click();page.get_by_role('button',name='Comprobar').click();page.get_by_role('button',name='Finalizar y guardar').click();expect(page.get_by_text('¡Buen trabajo!')).to_be_visible();expect(page.locator('#challenge-body')).to_contain_text('2 de 3 aciertos')
        assert 'respaldo local' in (page.locator('#sync-status').get_attribute('aria-label') or ''), 'El indicador de sincronización no anuncia el respaldo local.'
        page.reload();expect(page.locator('#route-view')).to_be_visible(timeout=15000);expect(page.locator('#stats')).to_contain_text('20');page.get_by_role('button',name='Mi progreso').click();expect(page.locator('#progress-body')).to_contain_text('0 de 1 aciertos');
        with page.expect_download() as download: page.get_by_role('button',name='Exportar mis intentos CSV').click()
        with tempfile.TemporaryDirectory() as tmp:
            path=Path(tmp)/'result.csv';download.value.save_as(path)
            with path.open(encoding='utf-8-sig',newline='') as f: rows=list(csv.DictReader(f))
            assert len(rows)==3 and {r['mode'] for r in rows}=={'demo'} and sum(int(r['correct']) for r in rows)==2
        databases = page.evaluate("async () => (await indexedDB.databases()).map(d=>d.name)")
        assert len(databases) == 1 and databases[0].startswith('sigma-demo-auth-v1-')
        page.get_by_role('button',name='Mi ruta').click();page.get_by_role('button',name='Repetir').click();page.once('dialog',lambda d:d.accept());page.get_by_role('button',name='Volver a mi ruta').click();expect(page.locator('#stats')).to_contain_text('20')
        for width in [360,768,1280]:
            page.set_viewport_size({'width':width,'height':800});assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'),f'Overflow at {width}'
        page.set_viewport_size({'width':390,'height':844});
        if os.environ.get('SIGMA_SCREENSHOT_DIR'): page.screenshot(path=str(Path(os.environ['SIGMA_SCREENSHOT_DIR'])/'sigma-movil.png'),full_page=True)
        page.locator('.account-trigger').click();page.get_by_role('button',name='Cerrar sesión').click()
        expect(page.locator('#login')).to_be_visible()
        expect(page.locator('#code')).to_be_enabled(timeout=15000)
        expect(page.locator('#login-error')).to_be_empty()
        page.reload()
        expect(page.locator('#code')).to_be_enabled(timeout=15000)
        expect(page.locator('#app')).to_be_hidden()
        login()
        expect(page.locator('#stats')).to_contain_text('20')
        page.locator('.account-trigger').click();page.get_by_role('button',name='Cerrar sesión').click()
        expect(page.locator('#code')).to_be_enabled(timeout=15000)
        expect(page.locator('#login-error')).to_be_empty()
        assert not errors,errors
        browser.close()
    print('PASS: acceso, recuperación y cierre de sesión, ruta, reto, guardado, CSV, aislamiento demo y diseño responsive.')
finally: server.terminate();server.wait()
