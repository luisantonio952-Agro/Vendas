import { useEffect, useRef, useState } from 'preact/hooks'
import { db } from '../db'
import { ir, useLive } from '../hooks'
import { APK, guardarNoCelular, NOME_PASTA, NOME_PASTA_BACKUP } from '../nativo'
import { Cabecalho, Folha, Interruptor } from '../ui'
import { calcVenda, fmtData } from '../lib'
import {
  atrasado, blobBackup, CFG_PADRAO, DIAS, escolherPasta, fmtQuando, gerarBackup, gravarCfg, gravarNaPasta, lerCfg, lerPasta, nomeArquivoBackup, permissaoPasta,
  prepararCfg, proximoHorario, resumoAtual, resumoBackup, restaurarBackup, temSeletorDePasta, validarBackup, type Backup, type BackupCfg, type Freq, type ResumoBackup,
} from '../backup'

function useCfg() {
  const cfg = useLive(() => lerCfg(), [])
  return cfg
}

/** Botões para entregar um arquivo gerado: compartilhar, abrir e baixar. */
export function EntregaArquivo({ blob, nome, tipo, aoConcluir }: { blob: Blob; nome: string; tipo: string; aoConcluir?: (modo: 'compartilhado' | 'baixado') => void }) {
  const [url, setUrl] = useState('')
  const [guardou, setGuardou] = useState('')
  const baixar = async () => {
    if (APK) {
      try { await guardarNoCelular(blob, nome); setGuardou('Guardado em ' + NOME_PASTA) } catch (e) { return setGuardou('Não consegui guardar: ' + (e as Error).message) }
    } else { const a = document.createElement('a'); a.href = url; a.download = nome; a.click() }
    aoConcluir?.('baixado')
  }
  useEffect(() => { const u = URL.createObjectURL(blob); setUrl(u); return () => URL.revokeObjectURL(u) }, [blob])
  const arq = () => new File([blob], nome, { type: tipo })
  const pode = typeof navigator.canShare === 'function' && navigator.canShare({ files: [arq()] })
  return (
    <>
      {pode && <button class="btn2" onClick={async () => { try { await navigator.share({ files: [arq()], title: nome }); aoConcluir?.('compartilhado') } catch { /* cancelado */ } }}>Compartilhar (Drive, WhatsApp…)</button>}
      <button class="btn2" onClick={baixar}>{APK ? 'Guardar no celular' : 'Baixar no aparelho'}</button>
      {guardou && <p class="nota">{guardou}</p>}
    </>
  )
}

async function salvarBackupNaPasta(cfg: BackupCfg, pedir: boolean): Promise<{ ok: boolean; local?: string; nome?: string }> {
  const h = await lerPasta()
  if (!h) return { ok: false }
  if (!(await permissaoPasta(h, pedir))) return { ok: false }
  const nome = nomeArquivoBackup()
  await gravarNaPasta(h, nome, blobBackup(await gerarBackup()), cfg.manter)
  return { ok: true, local: h.name, nome }
}

async function registrarFeito(cfg: BackupCfg, modo: 'pasta' | 'compartilhado' | 'baixado', local?: string) {
  const novo = { ...cfg, ultimo: Date.now(), ultimoModo: modo, ultimoLocal: local ?? cfg.ultimoLocal }
  await gravarCfg(novo)
  return novo
}

// ---------------- Backup automático (configuração) ----------------
export function BackupAuto() {
  const salvo = useCfg()
  const pasta = useLive(async () => (await lerPasta())?.name ?? '', [])
  const [cfg, setCfg] = useState<BackupCfg | null>(null)
  const [msg, setMsg] = useState('')
  const [fazendo, setFazendo] = useState(false)
  useEffect(() => { if (salvo && !cfg) setCfg(salvo) }, [salvo, cfg])
  if (!cfg) return <><Cabecalho titulo="Backup automático" voltarPara="mais" /><div class="main"><div class="vazio">Carregando…</div></div></>
  const agora = new Date()
  const atualiza = (p: Partial<BackupCfg>) => { setCfg({ ...cfg, ...p }); setMsg('') }
  const salvar = async () => {
    const novo = prepararCfg(cfg, new Date())
    await gravarCfg(novo); setCfg(novo); setMsg('Configuração salva.')
  }
  const trocarPasta = async () => {
    try { await escolherPasta(); setMsg('Pasta escolhida.') } catch { /* cancelado */ }
  }
  const agoraFazer = async () => {
    setFazendo(true); setMsg('')
    try {
      const r = await salvarBackupNaPasta(cfg, true)
      if (r.ok) { setCfg(await registrarFeito(cfg, 'pasta', r.local)); setMsg(`Backup salvo em ${r.local}: ${r.nome}`) }
      else { setMsg('Sem pasta liberada. Escolha a pasta ou use "Fazer backup agora" no menu para compartilhar o arquivo.') }
    } catch (e) { setMsg('Não consegui salvar: ' + (e as Error).message) }
    finally { setFazendo(false) }
  }
  const prox = cfg.ligado ? proximoHorario(prepararCfg(cfg, agora), agora) : null
  return (
    <>
      <Cabecalho titulo="Backup automático" voltarPara="mais" direita={<button class="d" onClick={salvar}>Salvar</button>} />
      <div class="main">
        <Interruptor rotulo="Backup automático" ligado={cfg.ligado} onChange={(v) => atualiza({ ligado: v })} />
        <div class="lbl">Frequência</div>
        <div class="fchips">{([['diario', 'Diário'], ['semanal', 'Semanal'], ['quinzenal', 'Quinzenal']] as [Freq, string][]).map(([k, n]) => <button key={k} class={'fc' + (cfg.freq === k ? ' on' : '')} onClick={() => atualiza({ freq: k })}>{n}</button>)}</div>
        {cfg.freq !== 'diario' && <>
          <div class="lbl">Dia da semana</div>
          <div class="fchips" style="flex-wrap:wrap">{DIAS.map((d, i) => <button key={d} class={'fc' + (cfg.dia === i ? ' on' : '')} onClick={() => atualiza({ dia: i })}>{d}</button>)}</div>
        </>}
        <div class="lbl">Horário</div>
        <input class="field" type="time" aria-label="Horário" value={cfg.hora} onInput={(e) => atualiza({ hora: (e.target as HTMLInputElement).value || '20:00' })} />
        <div class="lbl">Pasta no celular</div>
        {APK ? <div class="field">{NOME_PASTA_BACKUP}</div> : temSeletorDePasta()
          ? <button class="field" style="width:100%;text-align:left;display:flex;justify-content:space-between" onClick={trocarPasta}><span>{pasta || 'Nenhuma pasta escolhida'}</span><small style="color:var(--mut)">{pasta ? 'Trocar' : 'Escolher'}</small></button>
          : <div class="aviso">Este navegador não deixa o app escolher uma pasta. O backup será feito pelo botão Compartilhar (Drive, WhatsApp…).</div>}
        <div class="lbl">Guardar os últimos</div>
        <div class="fchips">{[3, 7, 14, 30].map((n) => <button key={n} class={'fc' + (cfg.manter === n ? ' on' : '')} onClick={() => atualiza({ manter: n })}>{n}</button>)}</div>
        <div class="okb" id="status-backup">
          {cfg.ultimo && cfg.ultimoModo ? <>Último: {fmtQuando(cfg.ultimo)}{cfg.ultimoLocal ? `, ${cfg.ultimoLocal}` : ''}<br /></> : <>Ainda não há backup feito.<br /></>}
          {prox ? <>Próximo: {fmtQuando(prox.getTime())}</> : <>Backup automático desligado.</>}
        </div>
        <div class="aviso"><b>Como funciona:</b> o app faz o backup quando você abre depois do horário marcado. {APK ? 'O arquivo fica no próprio celular. De vez em quando, compartilhe um backup no Drive, para não perder tudo se perder o aparelho.' : 'Com o app fechado, o Android não deixa um app instalado pela internet rodar sozinho na hora exata.'}</div>
        {msg && <div class="okb" id="msg-backup">{msg}</div>}
        <button class="btn2" disabled={fazendo} onClick={agoraFazer}>{fazendo ? 'Salvando…' : 'Fazer backup agora na pasta'}</button>
      </div>
    </>
  )
}

// ---------------- Fazer backup agora ----------------
export function FazerBackup() {
  const [pronto, setPronto] = useState<{ blob: Blob; nome: string; resumo: ResumoBackup } | null>(null)
  const [msg, setMsg] = useState('')
  const pasta = useLive(async () => (await lerPasta())?.name ?? '', [])
  const gerar = async () => {
    const b = await gerarBackup()
    setPronto({ blob: blobBackup(b), nome: nomeArquivoBackup(), resumo: resumoBackup(b) }); setMsg('')
  }
  const naPasta = async () => {
    const cfg = await lerCfg()
    const h = await lerPasta()
    if (!h) return setMsg('Nenhuma pasta escolhida. Escolha em Mais, Backup automático.')
    if (!(await permissaoPasta(h, true))) return setMsg('O Android não liberou a pasta. Toque de novo ou use Compartilhar.')
    await gravarNaPasta(h, pronto!.nome, pronto!.blob, cfg.manter)
    await registrarFeito(cfg, 'pasta', h.name)
    setMsg(`Salvo na pasta ${h.name}: ${pronto!.nome}`)
  }
  const concluiu = async (modo: 'compartilhado' | 'baixado') => { await registrarFeito(await lerCfg(), modo); setMsg(modo === 'baixado' ? 'Arquivo baixado no aparelho.' : 'Backup compartilhado.') }
  return (
    <>
      <Cabecalho titulo="Fazer backup" voltarPara="mais" />
      <div class="main">
        <div class="mut" style="margin:0 4px">O backup é um arquivo com tudo: vendas, parceiros, produtos, budget e campanhas. Guarde no Drive ou em outro lugar fora do celular.</div>
        <button class="btn" onClick={gerar}>Gerar backup agora</button>
        {pronto && (
          <div class="okb" id="backup-pronto" style="margin-top:12px">
            <b>Backup pronto</b>
            <div style="font-size:14px;margin:2px 0 8px;word-break:break-word">{pronto.nome}<br />{pronto.resumo.vendas} vendas, {pronto.resumo.parceiros} parceiros, {pronto.resumo.produtos} produtos, {pronto.resumo.campanhas} campanhas</div>
            {pasta && <button class="btn" style="margin-top:0" onClick={naPasta}>Salvar na pasta {pasta}</button>}
            <EntregaArquivo blob={pronto.blob} nome={pronto.nome} tipo="application/json" aoConcluir={concluiu} />
          </div>
        )}
        {msg && <div class="okb" id="msg-backup">{msg}</div>}
      </div>
    </>
  )
}

// ---------------- Restaurar ----------------
export function Restaurar() {
  const [bk, setBk] = useState<Backup | null>(null)
  const [erro, setErro] = useState('')
  const [feito, setFeito] = useState('')
  const [confirma, setConfirma] = useState(false)
  const atual = useLive(() => resumoAtual(), [feito])
  const escolher = async (e: Event) => {
    const f = (e.target as HTMLInputElement).files?.[0]
    if (!f) return
    setErro(''); setFeito(''); setBk(null)
    try { setBk(validarBackup(JSON.parse(await f.text()))) } catch (x) { setErro(x instanceof SyntaxError ? 'Não consegui ler este arquivo. Ele precisa ser um backup .json deste app.' : (x as Error).message) }
  }
  const restaurar = async () => {
    try { await restaurarBackup(bk!); const r = resumoBackup(bk!); setFeito(`Pronto! Voltaram ${r.vendas} vendas, ${r.parceiros} parceiros, ${r.produtos} produtos e ${r.campanhas} campanhas.`); setBk(null) }
    catch (x) { setErro('Não consegui restaurar: ' + (x as Error).message) }
    setConfirma(false)
  }
  const r = bk ? resumoBackup(bk) : null
  return (
    <>
      <Cabecalho titulo="Restaurar backup" voltarPara="mais" />
      <div class="main">
        <div class="mut" style="margin:0 4px">Escolha um arquivo de backup (.json) feito por este app. <b>Os dados atuais serão trocados</b> pelos do arquivo.</div>
        <label class="btn" style="cursor:pointer">Escolher arquivo de backup<input type="file" accept=".json,application/json" onChange={escolher} /></label>
        {erro && <div class="aviso">{erro}</div>}
        {feito && <><div class="okb" id="msg-restaurado">{feito}</div><button class="btn" onClick={() => ir('painel')}>Ver o início</button></>}
        {r && (
          <>
            <div class="card">
              <div class="k">Backup escolhido</div>
              <div class="ln"><span>Feito em</span><b>{fmtData(r.criadoEm.slice(0, 10))}</b></div>
              <div class="ln"><span>Vendas</span><b>{r.vendas}</b></div>
              <div class="ln"><span>Parceiros</span><b>{r.parceiros}</b></div>
              <div class="ln"><span>Produtos</span><b>{r.produtos}</b></div>
              <div class="ln"><span>Campanhas</span><b>{r.campanhas}</b></div>
            </div>
            {atual && <div class="aviso">Hoje o aparelho tem {atual.vendas} vendas, {atual.parceiros} parceiros e {atual.produtos} produtos. Eles serão substituídos. Faça um backup antes se não tiver outro.<button class="lnk" onClick={() => ir('mais/backup')}>Fazer backup antes</button></div>}
            <button class="btn" onClick={() => setConfirma(true)}>Restaurar este backup</button>
          </>
        )}
      </div>
      <Folha aberto={confirma} fechar={() => setConfirma(false)}>
        <h2>Trocar os dados do aparelho?</h2>
        <div class="mut" style="margin-bottom:8px">Tudo que está no aparelho agora será substituído pelo conteúdo do backup. Isso não pode ser desfeito.</div>
        <button class="btn" style="background:var(--perigo);color:#fff" onClick={restaurar}>Sim, restaurar</button>
        <button class="btn2" onClick={() => setConfirma(false)}>Cancelar</button>
      </Folha>
    </>
  )
}

// ---------------- Exportar Excel ----------------
export function ExportarExcel() {
  const [pronto, setPronto] = useState<{ blob: Blob; nome: string; n: number } | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const gerar = async () => {
    setOcupado(true)
    const [vendas, parceiros, produtos] = await Promise.all([db.vendas.toArray(), db.parceiros.toArray(), db.produtos.toArray()])
    const P = new Map(parceiros.map((p) => [p.id!, p])), R = new Map(produtos.map((p) => [p.id!, p]))
    const linhas = vendas.sort((a, b) => (a.data < b.data ? -1 : 1)).map((v) => {
      const c = calcVenda(v), p = R.get(v.produtoId), pa = P.get(v.parceiroId)
      return {
        Data: fmtData(v.data), Parceiro: pa?.nome ?? '', Canal: pa?.canal ?? '', Produto: p?.nome ?? '', Embalagem: p?.embalagem ?? '', Linha: v.linha,
        Quantidade: v.quantidade, Unidade: v.unidade, 'Preço normal': v.precoNormal, 'Preço com desconto': v.precoDesconto, Valor: Math.round(c.valor * 100) / 100,
        'Desconto (R$)': Math.round(c.desconto * 100) / 100, 'Desconto (%)': Math.round(c.descontoPct * 100) / 100, Faturado: v.faturado ? 'Sim' : 'Não',
        'Data do faturamento': v.dataFaturamento ? fmtData(v.dataFaturamento) : '', Observação: v.obs, Origem: v.origem === 'importada' ? 'Importada do BI' : 'Manual',
      }
    })
    const XLSX = await import('xlsx')
    const ws = XLSX.utils.json_to_sheet(linhas)
    ws['!cols'] = [10, 26, 14, 22, 14, 11, 11, 8, 12, 14, 13, 13, 11, 9, 14, 24, 14].map((wch) => ({ wch }))
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Lançamentos')
    const buf = XLSX.write(wb, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer
    const d = new Date(), pad = (n: number) => String(n).padStart(2, '0')
    setPronto({ blob: new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), nome: `Lançamentos ${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}.xlsx`, n: linhas.length })
    setOcupado(false)
  }
  return (
    <>
      <Cabecalho titulo="Exportar para Excel" voltarPara="mais" />
      <div class="main">
        <div class="mut" style="margin:0 4px">Gera uma planilha com todos os lançamentos: data, parceiro, produto, quantidade, preços, valor, desconto e situação de faturamento.</div>
        <button class="btn" disabled={ocupado} onClick={gerar}>{ocupado ? 'Gerando…' : 'Gerar planilha'}</button>
        {pronto && (
          <div class="okb" id="excel-pronto" style="margin-top:12px"><b>Planilha pronta</b>
            <div style="font-size:14px;margin:2px 0 8px;word-break:break-word">{pronto.nome}, {pronto.n} lançamentos</div>
            <EntregaArquivo blob={pronto.blob} nome={pronto.nome} tipo="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" />
          </div>
        )}
      </div>
    </>
  )
}

// ---------------- Aviso de backup atrasado / feito (fica sempre ligado no app) ----------------
export function AvisoBackup() {
  const [toast, setToast] = useState('')
  const [atrasadoSheet, setAtrasadoSheet] = useState<BackupCfg | null>(null)
  const [adiado, setAdiado] = useState(0)
  const rodando = useRef(false)

  const verificar = async () => {
    if (rodando.current) return
    rodando.current = true
    try {
      const cfg = await lerCfg()
      if (!atrasado(cfg, new Date()) || Date.now() < adiado) return
      const r = await salvarBackupNaPasta(cfg, false).catch(() => ({ ok: false } as { ok: boolean; local?: string; nome?: string }))
      if (r.ok) {
        await registrarFeito(cfg, 'pasta', r.local)
        setToast(`Backup automático feito, ${fmtQuando(Date.now())}, salvo em ${r.local}`)
        setTimeout(() => setToast(''), 9000)
      } else setAtrasadoSheet(cfg)
    } finally { rodando.current = false }
  }
  useEffect(() => {
    verificar()
    const f = () => { if (document.visibilityState === 'visible') verificar() }
    document.addEventListener('visibilitychange', f)
    const t = setInterval(verificar, 60000)
    return () => { document.removeEventListener('visibilitychange', f); clearInterval(t) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [adiado])

  const salvarAgora = async () => {
    if (!atrasadoSheet) return
    try {
      const r = await salvarBackupNaPasta(atrasadoSheet, true)
      if (r.ok) { await registrarFeito(atrasadoSheet, 'pasta', r.local); setAtrasadoSheet(null); setToast(`Backup automático feito, salvo em ${r.local}`); setTimeout(() => setToast(''), 9000) }
    } catch { /* continua aberto */ }
  }
  const [arq, setArq] = useState<{ blob: Blob; nome: string } | null>(null)
  const prepararCompartilhar = async () => setArq({ blob: blobBackup(await gerarBackup()), nome: nomeArquivoBackup() })
  const temPasta = useLive(async () => !!(await lerPasta()), [atrasadoSheet])

  return (
    <>
      {toast && <div class="okb" id="toast-backup" style="position:fixed;top:calc(env(safe-area-inset-top) + 8px);left:50%;transform:translateX(-50%);width:calc(100% - 24px);max-width:496px;z-index:40;box-shadow:0 6px 18px rgba(0,0,0,.2)">{toast}</div>}
      <Folha aberto={!!atrasadoSheet} fechar={() => { setAdiado(Date.now() + 3600000); setAtrasadoSheet(null); setArq(null) }}>
        <h2>Backup atrasado</h2>
        <div class="mut" style="margin:6px 0 10px;line-height:1.45">Estava marcado para {atrasadoSheet ? (atrasadoSheet.freq === 'diario' ? 'todo dia' : DIAS[atrasadoSheet.dia]) : ''}, às {atrasadoSheet?.hora}. {temPasta ? 'O Android pediu para você liberar a pasta de novo. Toque abaixo para salvar agora.' : 'Nenhuma pasta foi escolhida. Compartilhe o arquivo para guardar fora do celular.'}</div>
        {temPasta && <button class="btn" onClick={salvarAgora}>Salvar na pasta</button>}
        {!arq && <button class="btn2" onClick={prepararCompartilhar}>Gerar arquivo para compartilhar</button>}
        {arq && <EntregaArquivo blob={arq.blob} nome={arq.nome} tipo="application/json" aoConcluir={async (m) => { await registrarFeito(await lerCfg(), m); setAtrasadoSheet(null); setArq(null) }} />}
        <button class="lnk" onClick={() => { setAdiado(Date.now() + 3600000); setAtrasadoSheet(null); setArq(null) }}>Lembrar mais tarde</button>
      </Folha>
    </>
  )
}
export { CFG_PADRAO }
