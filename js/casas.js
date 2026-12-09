/*
 * casas.js — partilhado por avaliador-casas.html e quanto-vale-a-minha-casa.html
 *  - avaliação bancária (INE, mensal, por concelho) para a zona escolhida
 *  - características opcionais da casa e posição dentro do intervalo de mercado
 *
 * A posição no intervalo é uma regra simples e transparente (não é um modelo estatístico):
 * cada característica acima da média soma 1, cada uma abaixo tira 1, e o total escolhe
 * uma faixa dentro do intervalo ±10% à volta da mediana da zona.
 */
window.CASAS = (function () {
  'use strict';
  const NOME_AV = { ap: 'apartamentos', mo: 'moradias', t: 'todas as casas' };

  // Avaliação bancária do concelho da zona (freguesias usam a do seu concelho)
  function avalFor(DATA, z, tipo) {
    const mun = z.g.l === 5 ? z.g : (z.g.m ? DATA.geos[z.g.m] : null);
    if (!mun || !mun.av) return null;
    const want = tipo === 'ap' || tipo === 'mo' ? tipo : 't';
    const k = mun.av[want] ? want : (mun.av.t ? 't' : null);
    if (!k) return null;
    const [v, mes] = mun.av[k];
    return { v, mes, k, exact: k === want, label: 'Avaliação bancária · ' + NOME_AV[k] + ' · concelho de ' + mun.n + ' (' + mes + ')', src: 'av' };
  }

  const CHARS_HTML = `
    <details class="chars">
      <summary>➕ Características da casa <small>(opcional — afinam o resultado)</small></summary>
      <div class="row">
        <div class="field"><label for="c-ano">Ano de construção</label>
          <select id="c-ano"><option value="">Não sei</option><option value="antes1960">Antes de 1960</option><option value="1960-1990">1960 a 1990</option><option value="1991-2010">1991 a 2010</option><option value="depois2010">Depois de 2010</option></select></div>
        <div class="field"><label for="c-cons">Estado de conservação</label>
          <select id="c-cons"><option value="">Não sei</option><option value="remodelada">Remodelada / como nova</option><option value="bom">Bom estado</option><option value="obras">Precisa de obras</option></select></div>
      </div>
      <div class="row">
        <div class="field"><label for="c-andar">Andar</label>
          <select id="c-andar"><option value="">Não sei / moradia</option><option value="rc">Rés-do-chão</option><option value="intermedio">Intermédio</option><option value="alto">Alto / último</option></select></div>
        <div class="field"><label for="c-elev">Elevador</label>
          <select id="c-elev"><option value="">Não sei</option><option value="sim">Sim</option><option value="nao">Não</option></select></div>
      </div>
      <div class="field"><label for="c-ce">Certificado energético</label>
        <select id="c-ce"><option value="">Não sei</option><option value="A+">A+</option><option value="A">A</option><option value="B">B</option><option value="B-">B−</option><option value="C">C</option><option value="D">D</option><option value="E">E</option><option value="F">F</option><option value="G">G</option></select></div>
      <div class="row">
        <div class="field"><label for="c-gar">Garagem / lugar</label>
          <select id="c-gar"><option value="">Não sei</option><option value="sim">Sim</option><option value="nao">Não</option></select></div>
        <div class="field"><label for="c-ext">Varanda, terraço ou jardim</label>
          <select id="c-ext"><option value="">Não sei</option><option value="sim">Sim</option><option value="nao">Não</option></select></div>
      </div>
    </details>`;

  const IDS = ['c-ano', 'c-cons', 'c-andar', 'c-elev', 'c-gar', 'c-ext', 'c-ce'];
  const URLKEY = { 'c-ano': 'ca', 'c-cons': 'cc', 'c-andar': 'cn', 'c-elev': 'cl', 'c-gar': 'cg', 'c-ext': 'cx', 'c-ce': 'ce' };

  function mountChars(id) { const el = document.getElementById(id); if (el) el.innerHTML = CHARS_HTML; }
  const val = id => (document.getElementById(id) || {}).value || '';

  function readChars(tipo, estado) {
    const ano = val('c-ano'), cons = val('c-cons'), andar = tipo === 'mo' ? '' : val('c-andar'),
      elev = val('c-elev'), gar = val('c-gar'), ext = val('c-ext');
    const plus = [], minus = [];
    if (cons === 'remodelada') plus.push('remodelada');
    if (cons === 'obras') minus.push('precisa de obras');
    // Idade: casas novas já são comparadas com a mediana das novas (não contar duas vezes).
    // Sem penalização para prédios antigos: Leal et al. (2025) não encontram efeito forte da idade
    // em Lisboa e a literatura que citam aponta para uma relação em U (muito novos e muito antigos valem mais).
    if (ano === 'depois2010' && estado !== 'nv') plus.push('construção recente');
    if (andar === 'rc') minus.push('rés-do-chão');
    if (andar === 'alto' && elev === 'sim') plus.push('andar alto com elevador');
    if (andar === 'alto' && elev === 'nao') minus.push('andar alto sem elevador');
    if (gar === 'sim') plus.push('garagem');
    if (ext === 'sim') plus.push('exterior (varanda/terraço/jardim)');
    const filled = IDS.filter(i => i !== 'c-ce').some(i => val(i));
    return { filled, plus, minus, score: plus.length - minus.length };
  }

  // Faixa dentro do intervalo ±10% (multiplicadores sobre a mediana)
  function band(c) {
    if (!c || !c.filled) return null;
    const s = c.score;
    if (s >= 2) return { lo: 1.03, hi: 1.10, txt: 'parte de cima do intervalo' };
    if (s === 1) return { lo: 1.00, hi: 1.07, txt: 'metade de cima do intervalo' };
    if (s === 0) return { lo: 0.97, hi: 1.03, txt: 'meio do intervalo (perto da mediana)' };
    if (s === -1) return { lo: 0.93, hi: 1.00, txt: 'metade de baixo do intervalo' };
    return { lo: 0.90, hi: 0.97, txt: 'parte de baixo do intervalo' };
  }

  function describe(c) {
    if (!c || !c.filled) return '';
    const parts = [];
    if (c.plus.length) parts.push('a favor: ' + c.plus.join(', '));
    if (c.minus.length) parts.push('contra: ' + c.minus.join(', '));
    return parts.length ? parts.join(' · ') : 'sem características que afastem a casa da mediana';
  }

  function toParams(p) { IDS.forEach(i => { const v = val(i); if (v) p.set(URLKEY[i], v); }); }
  function fromParams(p) {
    let any = false;
    IDS.forEach(i => { const v = p.get(URLKEY[i]); const el = document.getElementById(i); if (v && el) { el.value = v; any = true; } });
    if (any) { const d = document.querySelector('details.chars'); if (d) d.open = true; }
  }

  // Certificado energético — Evangelista, Ramalho & Andrade e Silva (2020), Energy Economics 86, 104699,
  // Tabela 2: coeficientes de ln(preço) face à classe C, 256 145 escrituras 2009–2013 (dados AT + ADENE).
  // Prémio = exp(β) − 1. Coeficientes sem significância estatística (p ≥ 0,05) ou de sinal contrário
  // ao esperado (D em apartamentos novos) entram como 0.
  const EPC = {
    ap_e:  { 'A+': 0.236, A: 0.207, B: 0.150, 'B-': 0.075, C: 0, D: -0.014, E: 0, F: -0.028, G: 0 },
    ap_nv: { 'A+': 0.229, A: 0.204, B: 0.135, 'B-': 0.057, C: 0, D: 0, E: -0.036, F: 0, G: 0 },
    mo_e:  { 'A+': 0, A: 0, B: 0, 'B-': 0.022, C: 0, D: -0.033, E: -0.041, F: -0.059, G: -0.076 },
    mo_nv: { 'A+': 0.088, A: 0.077, B: 0.048, 'B-': 0, C: 0, D: 0, E: -0.050, F: -0.046, G: -0.124 }
  };
  function energy(tipo, estado) {
    const ce = val('c-ce');
    if (!ce) return { f: 1, ce: '' };
    const seg = (tipo === 'mo' ? 'mo' : 'ap') + '_' + (estado === 'nv' ? 'nv' : 'e');
    const b = (EPC[seg] || {})[ce] || 0;
    return { f: Math.exp(b), ce, pct: Math.exp(b) - 1 };
  }

  // Referência principal — mesma regra nas duas páginas:
  // moradia → avaliação bancária de moradias do concelho (o INE não publica vendas só de moradias)
  // casa nova → mediana das novas; senão tipologia indicada → apartamentos → usadas → todas
  function pickMain(refs, tipo, estado, av) {
    const f = src => refs.find(r => r.src === src);
    return (tipo === 'mo' && av && av.exact && av)
      || (estado === 'nv' && f('nv'))
      || f('tp')
      || (tipo === 'ap' && f('ap'))
      || (estado === 'e' && f('e'))
      || f('t');
  }

  // Multiplicador central da faixa (1 = mediana): ≈ ±3,5% por ponto, no máximo ±6,5%
  function factor(bd) { return bd ? (bd.lo + bd.hi) / 2 : 1; }

  return { avalFor, mountChars, readChars, band, describe, toParams, fromParams, pickMain, factor, energy, EPC };
})();
