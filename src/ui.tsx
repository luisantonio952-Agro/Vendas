import type { ComponentChildren } from 'preact'
import { ir, voltar } from './hooks'

export function Cabecalho({ titulo, voltarPara, direita }: { titulo: string; voltarPara?: string; direita?: ComponentChildren }) {
  return (
    <div class="hdr">
      {voltarPara ? (
        <button class="back" onClick={() => voltar(voltarPara)}>‹ {titulo}</button>
      ) : (
        <span class="t">{titulo}</span>
      )}
      {direita}
    </div>
  )
}

export function Navegacao({ aba }: { aba: string }) {
  const it = [
    ['lancar', '＋', 'Lançar'],
    ['painel', '📊', 'Painel'],
    ['vendas', '📋', 'Vendas'],
    ['mais', '☰', 'Mais'],
  ]
  return (
    <nav class="nav">
      {it.map(([k, ic, nome]) => (
        <a key={k} href={'#/' + k} class={aba === k ? 'on' : ''}>
          <i>{ic}</i>
          {nome}
        </a>
      ))}
    </nav>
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
    <button type="button" class="tog" onClick={() => onChange(!ligado)}>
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
      <div class="sheet" role="dialog">
        <div class="grab" />
        {children}
      </div>
    </>
  )
}

export function Item({ icone, titulo, sub, onClick, apagado }: { icone?: string; titulo: string; sub?: string; onClick?: () => void; apagado?: boolean }) {
  return (
    <button type="button" class={'item' + (apagado ? ' off' : '')} onClick={onClick}>
      {icone && <div class="ic">{icone}</div>}
      <div>
        <b>{titulo}</b>
        {sub && <span class="s">{sub}</span>}
      </div>
      {onClick && <span class="ar">›</span>}
    </button>
  )
}

export { ir }

/** Campo de data que sempre mostra dd/mm/aaaa; o seletor nativo do Android abre ao tocar. */
export function CampoData({ valor, onChange, cabecalho, rotulo }: { valor: string; onChange: (v: string) => void; cabecalho?: boolean; rotulo: string }) {
  const texto = valor ? valor.split('-').reverse().join('/') : 'escolher data'
  return (
    <label class={cabecalho ? 'd datafield' : 'field datafield'} style="position:relative;cursor:pointer">
      <span>{cabecalho ? '📅 ' : ''}{texto}</span>
      {!cabecalho && <span style="color:#8a817b">📅</span>}
      <input type="date" value={valor} aria-label={rotulo} onInput={(e) => onChange((e.target as HTMLInputElement).value)}
        style="position:absolute;inset:0;width:100%;height:100%;opacity:0;cursor:pointer" />
    </label>
  )
}
