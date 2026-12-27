import { render } from 'preact'
import { useState } from 'preact/hooks'
import { registerSW } from 'virtual:pwa-register'
import { App } from './app'
import { APK, iniciarNativo } from './nativo'
import './styles.css'

let aplicarAtualizacao: () => void = () => {}
let avisar: (v: boolean) => void = () => {}

function Raiz() {
  const [disponivel, setDisponivel] = useState(false)
  avisar = setDisponivel
  return <App atualizar={{ disponivel, aplicar: () => aplicarAtualizacao() }} />
}

// Service worker: guarda o app inteiro no aparelho (funciona sem internet).
// Atualizar o app não apaga os dados: eles ficam no banco do aparelho, separados do código.
const sw = APK ? async () => {} : registerSW({
  onNeedRefresh() { avisar(true) },
  onOfflineReady() { document.documentElement.dataset.offlineReady = '1' },
})
aplicarAtualizacao = () => { void sw(true) }

// Pede ao navegador para não apagar os dados do app quando faltar espaço.
if (APK) void iniciarNativo().catch((e) => console.error(e))
else void navigator.storage?.persist?.()

render(<Raiz />, document.getElementById('app')!)
