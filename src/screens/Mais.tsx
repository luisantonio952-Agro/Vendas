import { useEffect, useState } from 'preact/hooks'
import { db } from '../db'
import { ir, useLive } from '../hooks'
import { Cabecalho, Item } from '../ui'
import { lerCfg, fmtQuando, proximoHorario, prepararCfg, DIAS_LONGOS } from '../backup'

export function Mais() {
  const nParc = useLive(() => db.parceiros.where('ativo').equals(1).count(), [])
  const nProd = useLive(() => db.produtos.where('ativo').equals(1).count(), [])
  const nCamp = useLive(() => db.campanhas.count(), [])
  const cfg = useLive(() => lerCfg(), [])
  const [protegido, setProtegido] = useState<boolean | null>(null)
  useEffect(() => { navigator.storage?.persisted?.().then(setProtegido).catch(() => setProtegido(null)) }, [])
  const agora = new Date()
  const hora = (c: NonNullable<typeof cfg>) => `${c.freq === 'diario' ? 'Diário' : c.freq === 'semanal' ? 'Semanal' : 'Quinzenal'}${c.freq === 'diario' ? '' : ', ' + DIAS_LONGOS[c.dia]}, ${c.hora}`
  return (
    <>
      <Cabecalho titulo="Mais" direita={<span class="d">v1.0</span>} />
      <div class="main">
        <button class="btn" style="margin-top:2px" onClick={() => ir('mais/produtos/novo')}>＋ Cadastrar produto</button>
        {cfg && (cfg.ligado
          ? <div class="okb" id="faixa-backup">✓ <b>Backup automático ligado</b><br />{hora(cfg)}{cfg.ultimo && cfg.ultimoModo ? ` · último em ${fmtQuando(cfg.ultimo).split(', ').slice(1).join(', ')}` : ''}<br /><span style="font-size:12px">Próximo: {fmtQuando(proximoHorario(prepararCfg(cfg, agora), agora).getTime())}</span></div>
          : <div class="aviso" id="faixa-backup"><b>Backup automático desligado.</b> Seus dados ficam só neste aparelho.<button class="lnk" onClick={() => ir('mais/backup-auto')}>Ligar o backup automático</button></div>)}
        <div class="sec">Dados</div>
        <Item icone="🕗" titulo="Backup automático" sub="Frequência, horário e pasta" onClick={() => ir('mais/backup-auto')} />
        <Item icone="💾" titulo="Fazer backup agora" sub="Salvar tudo em um arquivo" onClick={() => ir('mais/backup')} />
        <Item icone="♻️" titulo="Restaurar backup" sub="Voltar dados de um arquivo" onClick={() => ir('mais/restaurar')} />
        <Item icone="📥" titulo="Importar planilha do BI" sub="Carregar vendas do Excel" onClick={() => ir('mais/importar-bi')} />
        <Item icone="📤" titulo="Exportar para Excel" sub="Todos os lançamentos" onClick={() => ir('mais/excel')} />
        <div class="sec">Cadastros</div>
        <Item icone="📦" titulo="Produtos" sub={`${nProd ?? 0} ativos · cadastrar, editar, desativar`} onClick={() => ir('mais/produtos')} />
        <Item icone="🤝" titulo="Parceiros" sub={`${nParc ?? 0} ativos`} onClick={() => ir('mais/parceiros')} />
        <Item icone="🏆" titulo="Campanhas" sub={`${nCamp ?? 0} cadastradas · metas e prêmios dos parceiros`} onClick={() => ir('mais/campanhas')} />
        <Item icone="🎯" titulo="Budget mensal" sub="Editar metas e histórico" onClick={() => ir('mais/budget')} />
        <Item icone="📥" titulo="Carregar planilha de budget" sub="Parceiros, metas e histórico (Excel)" onClick={() => ir('mais/importar-budget')} />
        <div class="sec">Relatórios</div>
        <Item icone="📄" titulo="Relatórios em PDF" sub="Fechamento do mês, por parceiro, por linha e produto" onClick={() => ir('mais/relatorios')} />
        <div class="sec">Este aparelho</div>
        <div class="card" style="margin-top:0">
          <div class="ln"><span>Armazenamento protegido</span><b>{protegido === null ? 'sem informação' : protegido ? 'sim' : 'ainda não'}</b></div>
          <div style="font-size:12.5px;color:#6b6460;line-height:1.4;margin-top:4px">Os dados ficam só neste aparelho. O backup em arquivo é a proteção principal contra perda.</div>
        </div>
      </div>
    </>
  )
}
