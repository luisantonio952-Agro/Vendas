import { useEffect, useMemo, useState } from 'preact/hooks'
import { db } from '../db'
import { ir, useLive } from '../hooks'
import { Cabecalho, Interruptor } from '../ui'
import { agendarResumo, APK } from '../nativo'
import { Icone } from '../icones'
import { hoje } from '../lib'
import { linkZap, numeroZap, periodo, resumoSemana, segundaDe, semanaPassada } from '../semana'

interface Aviso { ligado: boolean; hora: string }
/** Só no aplicativo instalado: avisa toda segunda, mesmo com o app fechado. */
function AvisoSemanal() {
  const cfg = useLive(async () => ((await db.config.get('avisoResumo'))?.valor as Aviso) ?? { ligado: false, hora: '07:00' }, [])
  const [negado, setNegado] = useState(false)
  if (!cfg) return null
  const mudar = async (n: Aviso) => {
    const ok = await agendarResumo(n.ligado, n.hora, true).catch(() => false)
    setNegado(!ok); await db.config.put({ chave: 'avisoResumo', valor: { ...n, ligado: n.ligado && ok } })
  }
  return (
    <div class="card" id="aviso-semanal">
      <Interruptor rotulo="Me avisar toda segunda" ligado={cfg.ligado} onChange={(v) => mudar({ ...cfg, ligado: v })} />
      {cfg.ligado && <input class="field" style="background:var(--bg)" type="time" aria-label="Horário do aviso" value={cfg.hora} onChange={(e) => mudar({ ...cfg, hora: (e.target as HTMLInputElement).value || '07:00' })} />}
      <p class="nota">{negado ? 'O Android não deixou o app avisar. Libere em Configurações, Apps, Vendas, Notificações.' : 'O aviso chega mesmo com o app fechado e pode atrasar alguns minutos.'}</p>
    </div>
  )
}

const jaVi = () => db.config.put({ chave: 'resumoVisto', valor: segundaDe(hoje()) })

export function ResumoSemana() {
  const dados = useLive(async () => {
    const [vendas, budgetMensal, historico, parceiros, campanhas] = await Promise.all([db.vendas.toArray(), db.budgetMensal.toArray(), db.historico.toArray(), db.parceiros.toArray(), db.campanhas.toArray()])
    return { vendas, budgetMensal, historico, parceiros, campanhas }
  }, [])
  const [numero, setNumero] = useState<string | null>(null)
  const [copiou, setCopiou] = useState(false)
  useEffect(() => { void db.config.get('meuWhatsApp').then((c) => setNumero((c?.valor as string) ?? '')) }, [])
  const texto = useMemo(() => dados && resumoSemana({ ...dados, hoje: hoje() }), [dados])
  if (!texto || numero === null) return <><Cabecalho titulo="Resumo da semana" voltarPara="mais" /><div class="main" /></>
  const guardar = (v: string) => { setNumero(v); void db.config.put({ chave: 'meuWhatsApp', valor: v.trim() }) }
  const valido = numeroZap(numero) !== ''
  const copiar = async () => { try { await navigator.clipboard.writeText(texto); setCopiou(true); setTimeout(() => setCopiou(false), 2500); void jaVi() } catch { /* sem permissão: o texto continua na tela para selecionar */ } }
  return (
    <>
      <Cabecalho titulo="Resumo da semana" voltarPara="mais" />
      <div class="main">
        <div class="zap" id="texto-resumo">{texto.split(/(\*[^*\n]+\*)/).map((t, i) => (i % 2 ? <b key={i}>{t.slice(1, -1)}</b> : t))}</div>
        <a class="btn" id="enviar-resumo" href={linkZap(numero, texto)} target="_blank" rel="noopener" onClick={() => void jaVi()}><Icone n="send" t={20} />{valido ? 'Enviar para o meu WhatsApp' : 'Enviar pelo WhatsApp'}</a>
        <button class="btn2" id="copiar-resumo" onClick={copiar}><Icone n={copiou ? 'check' : 'copy'} t={20} />{copiou ? 'Texto copiado' : 'Copiar texto'}</button>
        {APK && <AvisoSemanal />}
        <label class="lbl" for="meu-zap">Seu número, com DDD</label>
        <input id="meu-zap" class="field" type="tel" inputMode="tel" autoComplete="tel" placeholder="(00) 00000-0000" value={numero} onInput={(e) => guardar((e.target as HTMLInputElement).value)} />
        <p class="nota">{numero.trim() && !valido ? 'Confira o número: falta algum dígito.' : 'Com o número, o WhatsApp abre direto na conversa com você. Ele fica só neste celular. Sem o número, você escolhe a conversa na hora.'}</p>
      </div>
    </>
  )
}

/** Aviso no Início, a partir de segunda-feira, até você abrir ou fechar. */
export function AvisoResumo() {
  const mostrar = useLive(async () => ((await db.vendas.count()) > 0) && (await db.config.get('resumoVisto'))?.valor !== segundaDe(hoje()), [])
  if (!mostrar) return null
  const { ini, fim } = semanaPassada(hoje())
  return (
    <div class="fechado" id="aviso-resumo" style="margin:0 0 12px">
      <button class="ab" onClick={() => { void jaVi(); ir('mais/resumo') }}><Icone n="send" t={22} /><span style="flex:1;min-width:0"><b>Seu resumo da semana</b><small>{periodo(ini, fim)}</small></span></button>
      <button class="xis" aria-label="Fechar aviso" onClick={() => void jaVi()}><Icone n="x" t={19} /></button>
    </div>
  )
}
