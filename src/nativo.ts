import { ir } from './hooks'

/** Verdadeiro só na montagem do aplicativo Android (vite build --mode apk); no site, este código nem entra no pacote. */
export const APK = import.meta.env.MODE === 'apk'
const PASTA = 'Vendas', PASTA_BACKUP = PASTA + '/Backup'
export const NOME_PASTA = 'Documentos/' + PASTA
export const NOME_PASTA_BACKUP = 'Documentos/' + PASTA_BACKUP
const ID_RESUMO = 1

const base64 = (b: Blob) => new Promise<string>((res, rej) => { const f = new FileReader(); f.onload = () => res((f.result as string).split(',')[1] ?? ''); f.onerror = () => rej(f.error); f.readAsDataURL(b) })
const semBarra = (nome: string) => nome.replace(/[\\/:*?"<>|]/g, '-')

/** Grava em uma pasta temporária do app, para abrir ou compartilhar. */
async function temporario(blob: Blob, nome: string): Promise<string> {
  const { Filesystem, Directory } = await import('@capacitor/filesystem')
  await Filesystem.rmdir({ path: 'enviar', directory: Directory.Cache, recursive: true }).catch(() => {})
  return (await Filesystem.writeFile({ path: 'enviar/' + semBarra(nome), data: await base64(blob), directory: Directory.Cache, recursive: true })).uri
}
/** Guarda na pasta Documentos/Vendas do celular. */
export async function guardarNoCelular(blob: Blob, nome: string, pasta = PASTA): Promise<void> {
  const { Filesystem, Directory } = await import('@capacitor/filesystem')
  await Filesystem.writeFile({ path: `${pasta}/${semBarra(nome)}`, data: await base64(blob), directory: Directory.Documents, recursive: true })
}
export async function guardarBackup(blob: Blob, nome: string, prefixo: string, manter: number): Promise<void> {
  const { Filesystem, Directory } = await import('@capacitor/filesystem')
  await guardarNoCelular(blob, nome, PASTA_BACKUP)
  const { files } = await Filesystem.readdir({ path: PASTA_BACKUP, directory: Directory.Documents })
  const antigos = files.map((f) => f.name).filter((n) => n.startsWith(prefixo) && n.endsWith('.json')).sort().reverse().slice(Math.max(1, manter))
  for (const n of antigos) await Filesystem.deleteFile({ path: `${PASTA_BACKUP}/${n}`, directory: Directory.Documents }).catch(() => {})
}
export async function abrirArquivo(blob: Blob, nome: string): Promise<void> {
  const uri = await temporario(blob, nome)
  const { FileViewer } = await import('@capacitor/file-viewer')
  await FileViewer.openDocumentFromLocalPath({ path: uri })
}

export async function corDasBarras(topoEscuro: boolean, noite: boolean) {
  const { SystemBars, SystemBarsStyle, SystemBarType } = await import('@capacitor/core')
  const semBordas = +(/Chrome\/(\d+)/.exec(navigator.userAgent)?.[1] ?? 0) < 140 // aí as faixas são sempre verde-escuras
  await SystemBars.setStyle({ bar: SystemBarType.StatusBar, style: topoEscuro || noite || semBordas ? SystemBarsStyle.Dark : SystemBarsStyle.Light })
  await SystemBars.setStyle({ bar: SystemBarType.NavigationBar, style: noite || semBordas ? SystemBarsStyle.Dark : SystemBarsStyle.Light })
}

/** Liga ou desliga o aviso de toda segunda-feira. Devolve falso se o Android não deixou avisar. */
export async function agendarResumo(ligado: boolean, hora: string, pedir: boolean): Promise<boolean> {
  const { LocalNotifications: N } = await import('@capacitor/local-notifications')
  await N.cancel({ notifications: [{ id: ID_RESUMO }] }).catch(() => {})
  if (!ligado) return true
  let p = (await N.checkPermissions()).display
  if (p !== 'granted' && pedir) p = (await N.requestPermissions()).display
  if (p !== 'granted') return false
  const [h, m] = hora.split(':').map(Number)
  await N.schedule({ notifications: [{ id: ID_RESUMO, title: 'Seu resumo da semana está pronto', body: 'Veja como foi a semana passada e o que fazer nesta.', smallIcon: 'ic_aviso', isExactNotification: false, iconColor: '#245D50', schedule: { on: { weekday: 2, hour: h || 0, minute: m || 0 }, allowWhileIdle: true } }] })
  return true
}

/** Liga o app às partes do Android que o navegador resolvia sozinho. */
export async function iniciarNativo() {
  const [{ App }, { Share }, { LocalNotifications }, { db }] = await Promise.all([import('@capacitor/app'), import('@capacitor/share'), import('@capacitor/local-notifications'), import('./db')])
  Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => true })
  Object.defineProperty(navigator, 'share', { configurable: true, value: async (d: ShareData) => {
    const f = d.files?.[0]
    if (f) await Share.share({ title: d.title, dialogTitle: d.title, files: [await temporario(f, f.name)] })
  } })
  // Voltar: fecha a folha aberta, depois volta uma tela e, no Início, sai para a tela do celular.
  await App.addListener('backButton', ({ canGoBack }) => {
    const folhas = document.querySelectorAll<HTMLElement>('.dim')
    if (folhas.length) folhas[folhas.length - 1].click()
    else if (canGoBack && !/^(#\/?(painel)?)?$/.test(location.hash)) history.back()
    else void App.minimizeApp()
  })
  await LocalNotifications.addListener('localNotificationActionPerformed', () => ir('mais/resumo'))
  const a = (await db.config.get('avisoResumo'))?.valor as { ligado: boolean; hora: string } | undefined
  if (a?.ligado) await agendarResumo(true, a.hora, false).catch(() => {})
}
