import type { ComponentChildren } from 'preact'
import { useEffect } from 'preact/hooks'
import { ir, voltar } from './hooks'
import { fmtDiaMes, hoje } from './lib'
import { Icone, type NomeIcone } from './icones'
import { noturno } from './tema'
import { APK, corDasBarras } from './nativo'

/** Pinta a barra de cima do Android com a cor do topo da tela. */
export function useCorDoTopo(escuro: boolean) {
  useEffect(() => {
    const pintar = () => APK ? void corDasBarras(escuro, noturno()).catch(() => {}) : document.querySelector('meta[name=theme-color]')?.setAttribute('content', escuro ? (noturno() ? '#081512' : '#12342D') : noturno() ? '#0E1F1B' : '#F6F3EE')
    pintar()
    window.addEventListener('tema', pintar)
    return () => window.removeEventListener('tema', pintar)
  }, [escuro])
}

export function Cabecalho({ titulo, voltarPara, direita }: { titulo: string; voltarPara?: string; direita?: ComponentChildren }) {
  useCorDoTopo(false)
  return (
    <div class="hdr">
      {voltarPara ? (
        <button class={'back' + (titulo.length > 15 ? ' longo' : '')} onClick={() => voltar(voltarPara)}><Icone n="arrow-left" t={24} />{titulo}</button>
      ) : (
        <span class="t">{titulo}</span>
      )}
      {direita}
    </div>
  )
}

const ABAS: [string, string, NomeIcone, string][] = [
  ['painel', 'painel', 'house', 'Início'],
  ['vendas', 'vendas', 'list', 'Vendas'],
  ['lancar', 'lancar', 'plus', 'Lançar'],
  ['campanhas', 'mais/campanhas', 'trophy', 'Campanhas'],
  ['mais', 'mais', 'menu', 'Mais'],
]
export function Navegacao({ aba }: { aba: string }) {
  return (
    <nav class="nav">
      {ABAS.map(([k, rota, ic, nome]) => (
        <a key={k} href={'#/' + rota} class={(k === 'lancar' ? 'add' : '') + (aba === k ? ' on' : '')} aria-current={aba === k ? 'page' : undefined}>
          {k === 'lancar' ? <b><Icone n={ic} t={28} /></b> : <Icone n={ic} t={24} />}
          {nome}
        </a>
      ))}
    </nav>
  )
}

/** Barra de progresso com a marca do esperado até hoje. */
export function Barra({ pct, marca, baixo }: { pct: number; marca?: number | null; baixo?: boolean }) {
  return <div class={'bar' + (baixo ? ' low' : '')}><div style={{ width: Math.min(100, Math.max(0, pct)) + '%' }} />{!!marca && marca > 0 && <span class="mk" style={{ left: Math.min(99.5, marca) + '%' }} />}</div>
}

/** Linha de lista com ícone, texto e seta. */
export function Atalho({ icone, titulo, sub, onClick }: { icone: NomeIcone; titulo: string; sub?: string; onClick?: () => void }) {
  return (
    <button type="button" onClick={onClick}>
      <Icone n={icone} t={22} />
      <div class="tx"><b>{titulo}</b>{sub && <small>{sub}</small>}</div>
      {onClick && <Icone n="chevron-right" t={18} />}
    </button>
  )
}

export function Chips<T extends string | number>({ opcoes, valor, onChange }: { opcoes: [T, string][]; valor: T | null; onChange: (v: T) => void }) {
  return (
    <div class="chips">
      {opcoes.map(([v, nome]) => (
        <button key={String(v)} type="button" class={'chip' + (valor === v ? ' on' : '')} onClick={() => onChange(v)}>
          {nome}
        </button>
      ))}
    </div>
  )
}

export function Seg<T extends string>({ opcoes, valor, onChange }: { opcoes: [T, string][]; valor: T | null; onChange: (v: T) => void }) {
  return (
    <div class="seg">
      {opcoes.map(([v, nome]) => (
        <button key={v} type="button" class={valor === v ? 'on' : ''} onClick={() => onChange(v)}>
          {nome}
        </button>
      ))}
    </div>
  )
}

export function Interruptor({ rotulo, ligado, onChange }: { rotulo: string; ligado: boolean; onChange: (v: boolean) => void }) {
  return (
    <button type="button" class="tog" role="switch" aria-checked={ligado} onClick={() => onChange(!ligado)}>
      <span>{rotulo}</span>
      <span class={'sw' + (ligado ? ' on' : '')} />
    </button>
  )
}

export function Folha({ aberto, fechar, children }: { aberto: boolean; fechar: () => void; children: ComponentChildren }) {
  if (!aberto) return null
  return (
    <>
      <div class="dim" onClick={fechar} />
      <div class="sheet" role="dialog" aria-modal="true">
        <div class="grab" />
        {children}
      </div>
    </>
  )
}

export { ir }

/** Campo de data que sempre mostra dd/mm/aaaa; o seletor nativo do Android abre ao tocar. */
export function CampoData({ valor, onChange, cabecalho, rotulo }: { valor: string; onChange: (v: string) => void; cabecalho?: boolean; rotulo: string }) {
  const texto = !valor ? 'escolher data' : cabecalho && valor === hoje() ? `Hoje, ${fmtDiaMes(valor)}` : valor.split('-').reverse().join('/')
  return (
    <label class={cabecalho ? 'd datafield' : 'field datafield'} style="position:relative;cursor:pointer">
      {cabecalho && <Icone n="calendar" t={17} />}<span>{texto}</span>{!cabecalho && <Icone n="calendar" t={20} />}
      <input type="date" value={valor} aria-label={rotulo} onInput={(e) => onChange((e.target as HTMLInputElement).value)}
        style="position:absolute;inset:0;width:100%;height:100%;opacity:0;cursor:pointer" />
    </label>
  )
}
