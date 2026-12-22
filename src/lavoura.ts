/**
 * Desenho da lavoura: 20 fileiras, cada uma vale 5% da meta. As plantadas mostram o que já foi feito;
 * a bandeira marca onde deveria estar hoje. Devolve um SVG em texto, usado nas telas e no card do WhatsApp.
 */
let seq = 0
export function lavouraSVG(w: number, h: number, pct: number, esperado: number | null, noite = false): string {
  const N = 20, id = 'lav' + ++seq, hz = h * 0.27, cx = w / 2
  const r1 = (n: number) => Math.round(n * 10) / 10
  const topo = (i: number) => cx + (i - (N - 1) / 2) * w * 0.047
  const base = (i: number) => cx + (i - (N - 1) / 2) * w * 0.115
  const morro = (x: number) => hz - Math.sin((x / w) * Math.PI) * h * 0.13
  const ponto = (i: number, t: number) => { const e = t * t * 0.75 + t * 0.25, y0 = morro(topo(i)); return [topo(i) + (base(i) - topo(i)) * e, y0 + (h * 1.04 - y0) * e, e] }
  const [solo1, solo2, m1, m2, folha, luz] = noite ? ['#4A3328', '#2E201B', '#21493F', '#173A32', '#3E7A60', '#5C9C7C'] : ['#7A5040', '#512F2E', '#3B7363', '#2A5F51', '#4F9A73', '#84C79A']
  let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}"><defs><linearGradient id="${id}s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${solo1}"/><stop offset="1" stop-color="${solo2}"/></linearGradient><linearGradient id="${id}m" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${m1}"/><stop offset="1" stop-color="${m2}"/></linearGradient><clipPath id="${id}c"><path d="M0 ${r1(morro(0))} Q${w / 2} ${r1(hz - h * 0.27)} ${w} ${r1(morro(w))} V${h} H0Z"/></clipPath></defs>`
  s += `<path d="M0 ${r1(h * 0.2)} Q${r1(w * 0.2)} 0 ${r1(w * 0.42)} ${r1(h * 0.13)} T${w} ${r1(h * 0.05)} V${h} H0Z" fill="url(#${id}m)"/><g clip-path="url(#${id}c)"><rect width="${w}" height="${h}" fill="url(#${id}s)"/>`
  for (let i = 0; i < N; i++) { const [a, b] = ponto(i + 0.5, 0), [c, d] = ponto(i + 0.5, 1); s += `<path d="M${r1(a)} ${r1(b)} L${r1(c - w * 0.012)} ${r1(d)} H${r1(c + w * 0.012)}Z" fill="#000" opacity=".16"/>` }
  const K = 24, plantadas = (Math.max(0, Math.min(100, pct)) / 100) * N
  let sombras = '', copas = '', luzes = '', covas = ''
  for (let k = 0; k < K; k++) {
    const t = (k / (K - 1)) ** 1.15
    sombras = copas = luzes = covas = ''
    for (let i = 0; i < N; i++) {
      const [x, y, e] = ponto(i, t), r = w * (0.0085 + 0.036 * e)
      if (x < -r * 2 || x > w + r * 2) continue
      const cheia = i + 1 <= plantadas + 1e-9
      const parcial = !cheia && i < plantadas && 1 - t <= plantadas - i
      if (cheia || parcial) {
        sombras += `<ellipse cx="${r1(x + r * 0.3)}" cy="${r1(y + r * 0.5)}" rx="${r1(r * 1.1)}" ry="${r1(r * 0.5)}"/>`
        copas += `<circle cx="${r1(x)}" cy="${r1(y)}" r="${r1(r)}"/>`
        luzes += `<circle cx="${r1(x - r * 0.25)}" cy="${r1(y - r * 0.3)}" r="${r1(r * 0.62)}"/>`
      } else if (k % 2 === 0) covas += `<ellipse cx="${r1(x)}" cy="${r1(y)}" rx="${r1(r * 0.42)}" ry="${r1(r * 0.2)}"/>`
    }
    s += `<g fill="#C79C7F" opacity=".55">${covas}</g><g fill="#1D110F" opacity=".45">${sombras}</g><g fill="${folha}">${copas}</g><g fill="${luz}">${luzes}</g>`
  }
  s += '</g>'
  if (esperado !== null && esperado > 0) {
    const [x, y] = ponto(Math.min(N - 0.5, (Math.min(100, esperado) / 100) * N - 0.5), 0.06).map(r1)
    const lado = x > w - 24 ? -1 : 1
    s += `<path d="M${x} ${y} V${y - 30}" stroke="#fff" stroke-width="2"/><path d="M${x} ${y - 31} h${15 * lado} l${-4 * lado} 5.5 l${4 * lado} 5.5 h${-15 * lado}z" fill="#F4C64E"/>`
  }
  return s + '</svg>'
}
