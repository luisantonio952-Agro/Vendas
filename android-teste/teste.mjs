// Testa o aplicativo em um Android simulado (roda no GitHub Actions). Só usa dados inventados.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
const ID = 'br.app.vendas.campo', OUT = 'saida', sleep = (ms) => new Promise((r) => setTimeout(r, ms)); fs.mkdirSync(OUT, { recursive: true })
const adb = (...a) => { try { return execFileSync('adb', a, { maxBuffer: 5e7, stdio: ['ignore', 'pipe', 'pipe'] }).toString() } catch (e) { return String(e.stdout ?? '') + String(e.stderr ?? '') } }
const sh = (c) => adb('shell', c)
let falhas = 0; const ok = (c, n, x = '') => { if (!c) falhas++; console.log(c ? 'ok    ' : 'FALHOU', n, c ? '' : JSON.stringify(x).slice(0, 900)) }
const foto = (n) => fs.writeFileSync(`${OUT}/${n}.png`, execFileSync('adb', ['exec-out', 'screencap', '-p'], { maxBuffer: 5e7 }))
const topo = () => (sh('dumpsys activity activities').match(/(?:topResumedActivity|mResumedActivity|ResumedActivity)[^\n]*/g) ?? []).join(' ')
let ws, n = 0, espera = new Map(), erros = []
async function ligar() {
  for (let i = 0; i < 40; i++) {
    const pid = sh('pidof ' + ID).trim()
    if (pid) { adb('forward', 'tcp:9333', `localabstract:webview_devtools_remote_${pid}`); try {
      const p = (await (await fetch('http://127.0.0.1:9333/json')).json()).find((x) => x.type === 'page' && x.url.startsWith('http'))
      if (p) { ws = new WebSocket(p.webSocketDebuggerUrl); await new Promise((r, j) => { ws.onopen = r; ws.onerror = j })
        ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id) { espera.get(d.id)?.(d); espera.delete(d.id) } else if (d.method === 'Runtime.exceptionThrown') erros.push(d.params.exceptionDetails.exception?.description ?? d.params.exceptionDetails.text) }
        await cdp('Runtime.enable'); return } } catch { /* ainda abrindo */ } }
    await sleep(1000)
  }
  throw new Error('o app não abriu')
}
const cdp = (method, params = {}) => new Promise((r) => { const id = ++n; espera.set(id, r); ws.send(JSON.stringify({ id, method, params })) })
const js = async (e) => { const r = await cdp('Runtime.evaluate', { expression: `(async()=>{${e}})()`, awaitPromise: true, returnByValue: true, userGesture: true }); if (r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description); return r.result.result.value }
const rota = async (h) => { await js(`location.hash='#/${h}'`); await sleep(700) }
const toque = async (s, t = '') => { ok(await js(`const e=[...document.querySelectorAll(${JSON.stringify(s)})].find(e=>e.textContent.includes(${JSON.stringify(t)}));e?.click();return !!e`), `tocar ${s} ${t}`); await sleep(700) }
const txt = () => js(`return document.body.innerText`)
// Toque de dedo: soma a posição do WebView na tela.
const dedo = async (s) => {
  sh('uiautomator dump /sdcard/u.xml'); const w = sh('cat /sdcard/u.xml').match(/class="android\.webkit\.WebView"[^>]*bounds="\[(\d+),(\d+)\]/) ?? [0, 0, 0]
  const [x, y] = await js(`const e=document.querySelector(${JSON.stringify(s)});e.scrollIntoView({block:'center'});const r=e.getBoundingClientRect();return [(r.x+r.width/2)*devicePixelRatio,(r.y+r.height/2)*devicePixelRatio]`)
  sh(`input tap ${Math.round(x + +w[1])} ${Math.round(y + +w[2])}`)
}
const abrir = async () => { sh(`am start -W -n ${ID}/.MainActivity`); await sleep(1500); await ligar(); await sleep(1500) }
const voltar = async () => { sh('input keyevent 4'); await sleep(1200) }

console.log('Android', sh('getprop ro.build.version.release').trim(), 'WebView', (sh('dumpsys webviewupdate').match(/Current WebView package[^\n]*/) ?? [''])[0])
await abrir(); await sleep(1500); foto('01-abriu')
const tela = await js(`const s=getComputedStyle(document.body);const d=document.createElement('div');d.style.cssText='position:fixed;padding-top:env(safe-area-inset-top);padding-bottom:env(safe-area-inset-bottom)';document.body.append(d);const c=getComputedStyle(d);const r={topo:c.paddingTop,base:c.paddingBottom,alt:innerHeight,tela:screen.height,nav:document.querySelector('.nav').getBoundingClientRect().bottom,sw:(await navigator.serviceWorker?.getRegistrations?.())?.length??0};d.remove();return r`)
console.log('tela', JSON.stringify(tela)); ok(tela.nav <= tela.alt + 0.5, 'menu dentro da tela', tela)

// ---- seletor de arquivo de verdade e restauração do backup
await rota('mais/restaurar'); await dedo('label.btn'); await sleep(3500); ok(/documentsui|Picker|Chooser|resolver/i.test(topo()), 'abre o seletor de arquivos', topo()); foto('02-seletor'); await voltar()
if (!topo().includes(ID)) await voltar()
await rota('mais/restaurar')
const dados = fs.readFileSync(new URL('./backup-exemplo.json', import.meta.url), 'utf8')
await js(`const f=new File([${JSON.stringify(dados)}],'b.json',{type:'application/json'});const i=document.querySelector('input[type=file]'),d=new DataTransfer();d.items.add(f);i.files=d.files;i.dispatchEvent(new Event('change',{bubbles:true}))`); await sleep(800)
await toque('button', 'Restaurar este backup'); await toque('button', 'Sim, restaurar'); await sleep(800); ok((await txt()).includes('Voltaram 4 vendas'), 'restaura o backup', await txt())
await rota('painel'); foto('03-inicio'); await rota('vendas'); foto('04-vendas')

// ---- teclado
await rota('lancar'); await dedo('#qtd'); await sleep(2500); foto('05-teclado')
const k = await js(`return {salvar:document.querySelector('.salvar').getBoundingClientRect().bottom,alt:innerHeight,vv:visualViewport.height,tela:screen.height}`); console.log('teclado', JSON.stringify(k), /mInputShown=true/.test(sh('dumpsys input_method'))); ok(k.salvar <= k.vv + 1 && k.alt < tela.alt - 100, 'Salvar fica acima do teclado', k)
await voltar(); await js(`document.activeElement?.blur()`)
// ---- botão voltar fecha a folha e depois a tela
await toque('#produto'); ok(await js(`return !!document.querySelector('.sheet')`), 'folha aberta'); await voltar(); ok(!(await js(`return !!document.querySelector('.sheet')`)) && (await js('return location.hash')).includes('lancar'), 'voltar fecha a folha'); await voltar(); ok(!(await js('return location.hash')).includes('lancar'), 'voltar sai da tela', await js('return location.hash'))

// ---- PDF e pastas
await rota('mais/relatorios'); await toque('button', 'Gerar PDF'); await sleep(4000); foto('06-pdf'); await toque('button', 'Guardar no celular'); await sleep(1200)
let ls = sh('ls -la /sdcard/Documents/Vendas'); ok(/Fechamento.*\.pdf/.test(ls), 'PDF guardado em Documentos/Vendas', ls + await txt())
await toque('button', 'Compartilhar'); await sleep(3000); ok(/chooser|resolver/i.test(topo()), 'PDF: abre o compartilhar', topo()); foto('07-compartilhar'); await voltar(); if (!topo().includes(ID)) await voltar()
await toque('button', 'Abrir para ver'); await sleep(3500); console.log('abrir PDF ->', topo().slice(0, 200)); foto('08-abrir-pdf'); ok(!topo().includes(ID + '/') || (await txt()).includes('leitor de PDF'), 'PDF: abre no leitor ou avisa', topo()); while (!topo().includes(ID + '/')) await voltar()
await rota('mais/backup-auto'); ok((await txt()).includes('Documentos/Vendas/Backup'), 'pasta fixa do backup'); await toque('button', 'Fazer backup agora na pasta'); await sleep(1500); foto('09-backup')
ls = sh('ls /sdcard/Documents/Vendas/Backup'); ok(/Backup Vendas.*\.json/.test(ls), 'backup gravado', ls + await txt())
await rota('mais/campanhas/1'); console.log('peças do card', await js(`const t=performance.now(),l=[],m=(n)=>l.push(n+' '+Math.round(performance.now()-t)),lim=(p)=>Promise.race([p,new Promise(r=>setTimeout(()=>r('PAROU'),8000))]);
  m('fontes '+(await lim(Promise.all([400,600,760].map(w=>document.fonts.load(w+' 40px Archivo'))))==='PAROU'?'PAROU':'ok'));
  const im=new Image();im.src=URL.createObjectURL(new Blob(['<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="500"><rect width="900" height="400"/></svg>'],{type:'image/svg+xml'}));m('svg '+await lim(new Promise(r=>{im.onload=()=>r('ok');im.onerror=()=>r('erro')})));
  const c=document.createElement('canvas');c.width=1080;c.height=1350;c.getContext('2d').drawImage(im,0,0);m('png '+await lim(new Promise(r=>c.toBlob(b=>r(b?.size)))));return l.join(' | ')`))
await toque('#btn-card'); const t0 = Date.now(); while (Date.now() - t0 < 60000 && !(await js(`return !!document.querySelector('#card-img')`))) await sleep(500); console.log('card pronto em', Date.now() - t0, 'ms; botão:', await js(`return document.querySelector('#btn-card')?.textContent`)); foto('10a-card'); await toque('.sheet .seg button', 'Em pé'); await sleep(1500); foto('10-card'); await toque('.sheet button', 'Compartilhar'); await sleep(3000); ok(/chooser|resolver/i.test(topo()), 'card: abre o compartilhar', topo()); while (!topo().includes(ID + '/')) await voltar()
if (await js(`return !!document.querySelector('.dim')`)) await voltar()

// ---- resumo: WhatsApp e aviso de segunda
sh(`pm grant ${ID} android.permission.POST_NOTIFICATIONS`); await rota('mais/resumo'); await toque('#aviso-semanal .tog'); await sleep(1200); foto('11-resumo'); await js(`document.querySelector('#aviso-semanal').scrollIntoView({block:'center'})`); await sleep(300); foto('12-aviso'); ok(await js(`return document.querySelector('#aviso-semanal .tog').getAttribute('aria-checked')==='true'`), 'aviso ligado', await txt())
ok(topo().includes(ID + '/'), 'não abre tela de permissão extra', topo()); ok(sh('dumpsys alarm').includes(ID), 'aviso agendado no Android')
await js(`const i=document.querySelector('#meu-zap');i.value='11900000000';i.dispatchEvent(new Event('input',{bubbles:true}))`); await sleep(400); await toque('#enviar-resumo'); await sleep(4000); const ab = adb('logcat', '-d', '-t', '800', 'ActivityTaskManager:I', '*:S'); console.log('WhatsApp ->', topo().slice(0, 200)); ok(/wa\.me|whatsapp/i.test(ab) || /chrome|whatsapp/i.test(topo()), 'link do WhatsApp sai do app', topo()); foto('13-whatsapp')
sh(`am start -n ${ID}/.MainActivity`); await sleep(1500); ok(await js('return location.hash') === '#/mais/resumo', 'app continua onde estava')
ok(erros.length === 0, 'sem erros no app', erros)
// fecha o app e adianta o relógio até segunda, 7h
sh('input keyevent 3'); await sleep(1500); sh(`am kill ${ID}`); await sleep(1000); console.log('processo depois de fechar:', sh('pidof ' + ID).trim() || 'nenhum')
adb('root'); await sleep(3000); adb('wait-for-device'); sh('settings put global auto_time 0'); console.log(sh('date'))
const agora = new Date(sh('date +%Y-%m-%dT%H:%M:%SZ').trim()), seg = new Date(agora); seg.setUTCDate(seg.getUTCDate() + ((8 - seg.getUTCDay()) % 7 || 7)); const p2 = (x) => String(x).padStart(2, '0')
sh(`date ${p2(seg.getUTCMonth() + 1)}${p2(seg.getUTCDate())}0659${seg.getUTCFullYear()}.40`); sh('am broadcast -a android.intent.action.TIME_SET'); console.log(sh('date')); console.log((sh('dumpsys alarm').match(new RegExp(`[^\\n]*${ID}[^\\n]*(\\n[^\\n]*){3}`)) ?? [''])[0])
let chegou = false; for (let i = 0; i < 48 && !chegou; i++) { await sleep(5000); chegou = sh('dumpsys notification --noredact').includes('Seu resumo da semana') }
console.log(sh('date')); ok(chegou, 'aviso chega com o app fechado'); sh('cmd statusbar expand-notifications'); await sleep(2500); foto('14-notificacao')
sh('uiautomator dump /sdcard/u.xml'); const u = sh('cat /sdcard/u.xml'), m = u.match(/text="Seu resumo da semana[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/)
if (m) { sh(`input tap ${(+m[1] + +m[3]) >> 1} ${(+m[2] + +m[4]) >> 1}`); await sleep(5000); ws.close(); await ligar(); await sleep(1500); ok(await js('return location.hash') === '#/mais/resumo', 'tocar no aviso abre o resumo', await js('return location.hash')); foto('15-abriu-pelo-aviso') } else ok(false, 'achar o aviso na tela')
// instala por cima: os dados ficam
ws.close(); console.log(adb('install', '-r', process.argv[2]).trim()); await abrir(); await rota('vendas'); ok(await js(`return new Promise(r=>{const q=indexedDB.open('vendas-allterra');q.onsuccess=()=>{const g=q.result.transaction('vendas').objectStore('vendas').count();g.onsuccess=()=>r(g.result)}})`) === 4, 'instalar por cima mantém as vendas')
console.log(falhas ? falhas + ' FALHAS' : 'TUDO CERTO'); fs.writeFileSync(`${OUT}/logcat.txt`, adb('logcat', '-d', '-t', '1500')); process.exit(0)
