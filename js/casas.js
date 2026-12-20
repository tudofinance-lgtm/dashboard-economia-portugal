/*
 * casas.js — partilhado por avaliador-casas.html e quanto-vale-a-minha-casa.html
 *  - avaliação bancária (INE, mensal, por concelho) para a zona escolhida
 *  - características opcionais da casa → fator multiplicativo Π exp(β), com β de estudos sobre
 *    256 mil escrituras em Portugal (Evangelista 2019/2020). Ver comentários junto de B, AGE e EPC.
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
      <summary>➕ Características da casa <small>(opcional — afinam o resultado com base em estudos de 256 mil vendas em Portugal, 189 mil anúncios em Espanha e 12 mil em Lisboa)</small></summary>
      <div class="row">
        <div class="field"><label for="c-ano">Ano de construção</label>
          <select id="c-ano"><option value="">Não sei</option><option value="antes1960">Antes de 1960</option><option value="1960-1990">1960 a 1990</option><option value="1991-2010">1991 a 2010</option><option value="depois2010">Depois de 2010</option></select></div>
        <div class="field"><label for="c-cons">Estado de conservação</label>
          <select id="c-cons"><option value="">Não sei</option><option value="remodelada">Remodelada / como nova</option><option value="bom">Bom estado</option><option value="obras">Precisa de obras</option></select></div>
      </div>
      <div class="row">
        <div class="field"><label for="c-andar">Andar</label>
          <select id="c-andar"><option value="">Não sei / moradia</option><option value="rc">Rés-do-chão</option><option value="intermedio">1.º a 3.º</option><option value="alto">4.º ou acima</option></select></div>
        <div class="field"><label for="c-elev">Elevador</label>
          <select id="c-elev"><option value="">Não sei</option><option value="sim">Sim</option><option value="nao">Não</option></select></div>
      </div>
      <div class="row">
        <div class="field"><label for="c-gar">Garagem / lugar</label>
          <select id="c-gar"><option value="">Não sei</option><option value="sim">Sim</option><option value="nao">Não</option></select></div>
        <div class="field"><label for="c-clim">Aquecimento central / AC</label>
          <select id="c-clim"><option value="">Não sei</option><option value="sim">Sim</option><option value="nao">Não</option></select></div>
      </div>
      <div class="row">
        <div class="field"><label for="c-pisc">Piscina (própria ou do condomínio)</label>
          <select id="c-pisc"><option value="">Não sei</option><option value="sim">Sim</option><option value="nao">Não</option></select></div>
        <div class="field"><label for="c-cond">Condomínio fechado</label>
          <select id="c-cond"><option value="">Não sei</option><option value="sim">Sim</option><option value="nao">Não</option></select></div>
      </div>
      <div class="row">
        <div class="field"><label for="c-vista">Vista</label>
          <select id="c-vista"><option value="">Não sei / normal</option><option value="boa">Boa vista</option><option value="excecional">Vista excecional (mar, rio, cidade)</option></select></div>
        <div class="field"><label for="c-ce">Certificado energético</label>
          <select id="c-ce"><option value="">Não sei</option><option value="A+">A+</option><option value="A">A</option><option value="B">B</option><option value="B-">B−</option><option value="C">C</option><option value="D">D</option><option value="E">E</option><option value="F">F</option><option value="G">G</option></select></div>
      </div>
      <div class="row">
        <div class="field"><label for="c-terr">Terraço ou varanda (apartamentos)</label>
          <select id="c-terr"><option value="">Não sei</option><option value="sim">Sim</option><option value="nao">Não</option></select></div>
        <div class="field"><label for="c-int">Exposição (apartamentos)</label>
          <select id="c-int"><option value="">Não sei</option><option value="exterior">Exterior (janelas para a rua)</option><option value="interior">Interior (só para logradouro/saguão)</option></select></div>
      </div>
      <div class="row">
        <div class="field"><label for="c-metro">Estação de metro a pé</label>
          <select id="c-metro"><option value="">Não sei</option><option value="sim">Sim, a 10 min ou menos</option><option value="nao">Não</option></select></div>
      </div>
    </details>`;

  const IDS = ['c-ano', 'c-cons', 'c-andar', 'c-elev', 'c-gar', 'c-clim', 'c-pisc', 'c-cond', 'c-vista', 'c-ce', 'c-terr', 'c-int', 'c-metro'];
  const URLKEY = { 'c-ano': 'ca', 'c-cons': 'cc', 'c-andar': 'cn', 'c-elev': 'cl', 'c-gar': 'cg', 'c-clim': 'cm', 'c-pisc': 'cp', 'c-cond': 'cd', 'c-vista': 'cv', 'c-ce': 'ce', 'c-terr': 'ct', 'c-int': 'ci', 'c-metro': 'cr' };

  function mountChars(id) { const el = document.getElementById(id); if (el) el.innerHTML = CHARS_HTML; }
  const valDom = id => (document.getElementById(id) || {}).value || '';
  const val = valDom;

  /*
   * Coeficientes β de ln(preço) — Evangelista (2019), tese de doutoramento, Universidade de Évora,
   * Apêndice V (modelo base), 256 145 escrituras 2009–2013 (IMT + IMI + ADENE). Prémio = exp(β) − 1.
   * Segmentos: ap_e apartamentos usados (Tab. 4.1, n=149 920), ap_nv apartamentos novos (n=59 410),
   * mo_e moradias usadas (n=33 282), mo_nv moradias novas (n=13 533).
   * null = variável não estimada nesse segmento → usa-se o valor indicado em FALLBACK (assinalado ao utilizador).
   */
  const B = {
    gar:   { ap_e: 0.057, ap_nv: null,  mo_e: 0.089, mo_nv: 0.039 },   // DPARKING / DPRIVPARK (moradias usadas: garagem individual)
    nolift:{ ap_e: -0.071, ap_nv: null, mo_e: null,  mo_nv: null },    // DABSLIFT: sem elevador em prédio com mais de 3 pisos
    clim:  { ap_e: 0.079, ap_nv: 0.070, mo_e: 0.095, mo_nv: 0.071 },   // DCSYSTEM: aquecimento central e/ou AC
    pisc:  { ap_e: 0.153, ap_nv: 0.169, mo_e: 0.240, mo_nv: 0.271 },   // DSWIMM
    cond:  { ap_e: 0.058, ap_nv: 0.065, mo_e: null,  mo_nv: 0.071 },   // DCOND: condomínio fechado
    vboa:  { ap_e: 0.100, ap_nv: 0.063, mo_e: 0.145, mo_nv: 0.098 },   // DSCENIC2
    vexc:  { ap_e: 0.266, ap_nv: 0.142, mo_e: 0.248, mo_nv: 0.131 },   // DSCENIC3
    obras: { ap_e: null,  ap_nv: null,  mo_e: null,  mo_nv: -0.147 }   // DBADCONSERVATION (só estimado em moradias novas)
  };
  const FALLBACK = { gar: { ap_nv: 'ap_e' }, nolift: { ap_nv: 'ap_e' }, cond: { mo_e: 'mo_nv' }, obras: { ap_e: 'mo_nv', ap_nv: 'mo_nv', mo_e: 'mo_nv' } };
  // Época de construção (só casas usadas), face a 1991–2010 = 0. Combina as dummies de período (DCONSTP, base: depois de 2006)
  // com √idade (SQRTDWELLTRANSA: −0,030 apart., −0,015 moradias), com idades médias de cada classe em 2026 (8, 25, 51, 85 anos).
  const AGE = { ap: { depois2010: 0.178, '1960-1990': -0.106, antes1960: -0.158 }, mo: { depois2010: 0.121, '1960-1990': -0.111, antes1960: -0.285 } };
  // Certificado energético — Evangelista, Ramalho & Andrade e Silva (2020), Energy Economics 86, Tabela 2, face à classe C.
  // Coeficientes não significativos (p ≥ 0,05) ou de sinal contrário ao esperado (D em apartamentos novos) = 0.
  const EPC = {
    ap_e:  { 'A+': 0.236, A: 0.207, B: 0.150, 'B-': 0.075, C: 0, D: -0.014, E: 0, F: -0.028, G: 0 },
    ap_nv: { 'A+': 0.229, A: 0.204, B: 0.135, 'B-': 0.057, C: 0, D: 0, E: -0.036, F: 0, G: 0 },
    mo_e:  { 'A+': 0, A: 0, B: 0, 'B-': 0.022, C: 0, D: -0.033, E: -0.041, F: -0.059, G: -0.076 },
    mo_nv: { 'A+': 0.088, A: 0.077, B: 0.048, 'B-': 0, C: 0, D: 0, E: -0.050, F: -0.046, G: -0.124 }
  };
  // Apartamentos — características sem estimativa portuguesa, estimadas pelo projeto com a base aberta idealista18
  // (Rey-Blanco, Arbués, López & Páez 2024, Environment and Planning B; 188 632 anúncios de venda de 2018 em Madrid,
  // Barcelona e Valência, licença ODbL): OLS de ln(€/m²) com efeitos fixos de células de ~300 m, área, quartos, WC,
  // qualidade cadastral, época, estado e trimestre; erros agrupados por célula. São preços PEDIDOS em Espanha → aproximação.
  //   rés-do-chão vs 1.º–3.º −9,5%; 4.º ou acima +5,6% (média ponderada de 4.º–6.º +4,4% e 7.º+ +9,7%);
  //   terraço/varanda +4,3%; interior −5,2%. Orientação, jardim e porteiro ≈ 0 → não entram.
  const ES = { rc: Math.log(0.905), alto: Math.log(1.056), terr: Math.log(1.043), int: Math.log(0.948) };
  // Metro — Martínez & Viegas (2009), Transportation Research Record 2115, Tabela 4: 12 488 anúncios de venda em
  // Lisboa, Amadora e Odivelas (2007). Dummy "estação de metro a ≤ 10 min a pé" (uma linha), modelo spatial lag
  // (o mais conservador: controla a dependência espacial dos preços) β = 0,0462 → +4,7%. No OLS era +6,4%.
  // Preços pedidos e estimado em Lisboa → aproximação; a mediana da freguesia já inclui parte deste efeito.
  const TR = { metro: 0.0462 };
  const CAP = [0.70, 1.50];   // limite ao fator total, para evitar somas extremas

  // Área: INE, avaliação bancária e Evangelista usam ÁREA BRUTA PRIVATIVA. Se a pessoa só tiver a área útil,
  // converte-se com área bruta ≈ área útil ÷ 0,85 (regra prática de mercado, não é um dado oficial).
  const UTIL_BRUTA = 0.85;
  function areaBruta(v, t) { return t === 'u' ? v / UTIL_BRUTA : v; }

  function seg(tipo, estado) { return (tipo === 'mo' ? 'mo' : 'ap') + '_' + (estado === 'nv' ? 'nv' : 'e'); }
  function coef(name, sg) {
    const v = B[name][sg];
    if (v !== null && v !== undefined) return { b: v, aprox: false };
    const fb = (FALLBACK[name] || {})[sg];
    return fb ? { b: B[name][fb], aprox: true } : null;
  }

  // Prevalência típica (p) de cada característica nas casas que formam a mediana do INE. A mediana já é uma casa "média",
  // que em parte tem estas características; por isso cada uma conta face ao típico: "sim" → β·(1 − p), "não" → −β·p,
  // "não sei" → 0. Fontes: Censos 2021 (INE), alojamentos de residência habitual em Portugal — 57,6% com lugar de
  // estacionamento ou garagem; 14,0% com aquecimento central e 16,6% com ar condicionado (sobrepõem-se em parte → ≈25%).
  // Sem dados por zona → p = 0,5 (metade do efeito). Raras (piscina, condomínio fechado, vista excecional) → p = 0.
  // Rés-do-chão, interior, sem elevador, obras, época e certificado já estão medidos face a uma categoria do meio → sem ajuste.
  const PREV = { gar: 0.576, clim: 0.25, metro: 0.5, alto: 0.5, terr: 0.5, vboa: 0.5, pisc: 0, cond: 0, vexc: 0 };

  // Fator total = Π exp(β·(x − p)) das características indicadas
  function adjust(tipo, estado, get) {
    const val = get || valDom;
    const sg = seg(tipo, estado), items = [];
    const cen = (b, k, yes) => b * ((yes ? 1 : 0) - (PREV[k] || 0));
    const add = (txt, name, yes = true, k = name) => { const c = coef(name, sg); if (c) items.push({ txt, b: cen(c.b, k, yes), aprox: c.aprox }); };
    const ano = val('c-ano'), cons = val('c-cons'), andar = tipo === 'mo' ? '' : val('c-andar'), elev = val('c-elev');
    if (estado !== 'nv' && ano && ano !== '1991-2010') {
      if (cons === 'remodelada' && ano !== 'depois2010') items.push({ txt: 'construção ' + ano.replace('antes', 'antes de ').replace('depois', 'depois de ') + ', remodelada (sem penalização)', b: 0, aprox: true });
      else items.push({ txt: 'construção ' + ano.replace('antes', 'antes de ').replace('depois', 'depois de '), b: AGE[tipo === 'mo' ? 'mo' : 'ap'][ano], aprox: false });
    }
    if (cons === 'obras') add('precisa de obras', 'obras');
    if (andar === 'alto' && elev === 'nao') add('4.º andar ou acima sem elevador', 'nolift');
    if (tipo !== 'mo') {
      const es = (txt, b) => items.push({ txt, b, aprox: false, es: true });
      if (andar === 'rc') es('rés-do-chão', ES.rc);
      if (andar === 'alto') es('4.º andar ou acima', cen(ES.alto, 'alto', true));
      const te = val('c-terr');
      if (te === 'sim') es('terraço/varanda', cen(ES.terr, 'terr', true));
      if (te === 'nao') es('sem terraço/varanda', cen(ES.terr, 'terr', false));
      if (val('c-int') === 'interior') es('interior', ES.int);
    }
    const yn = (id, txtY, txtN, fn) => { const v = val(id); if (v === 'sim') fn(txtY, true); else if (v === 'nao' && txtN) fn(txtN, false); };
    yn('c-metro', 'metro a ≤ 10 min a pé', 'sem metro a ≤ 10 min', (t, y) => items.push({ txt: t, b: cen(TR.metro, 'metro', y), aprox: false, tr: true }));
    yn('c-gar', 'garagem', 'sem garagem', (t, y) => add(t, 'gar', y));
    yn('c-clim', 'aquecimento central/AC', 'sem aquecimento central/AC', (t, y) => add(t, 'clim', y));
    yn('c-pisc', 'piscina', null, (t, y) => add(t, 'pisc', y));
    yn('c-cond', 'condomínio fechado', null, (t, y) => add(t, 'cond', y));
    if (val('c-vista') === 'boa') add('boa vista', 'vboa');
    if (val('c-vista') === 'excecional') add('vista excecional', 'vexc');
    const ce = val('c-ce');
    if (ce && EPC[sg][ce] !== undefined && ce !== 'C') items.push({ txt: 'certificado ' + ce, b: EPC[sg][ce], aprox: false, epc: true });
    let f = items.reduce((m, it) => m * Math.exp(it.b), 1);
    const capped = f < CAP[0] || f > CAP[1];
    f = Math.min(CAP[1], Math.max(CAP[0], f));
    return { f, items: items.filter(it => it.b !== 0 || it.aprox), any: items.length > 0, capped, ce };
  }

  const pct = b => { const x = (Math.exp(b) - 1) * 100; return (x >= 0 ? '+' : '−') + Math.abs(x).toFixed(1).replace('.', ',') + '%'; };
  function describe(a) {
    if (!a || !a.items.length) return '';
    return a.items.map(it => it.txt + ' ' + pct(it.b) + (it.aprox && it.b ? '*' : '') + (it.es ? '†' : '') + (it.tr ? '‡' : '')).join(', ');
  }

  function toParams(p) { IDS.forEach(i => { const v = val(i); if (v) p.set(URLKEY[i], v); }); }
  function fromParams(p) {
    let any = false;
    IDS.forEach(i => { const v = p.get(URLKEY[i]); const el = document.getElementById(i); if (v && el) { el.value = v; any = true; } });
    if (any) { const d = document.querySelector('details.chars'); if (d) d.open = true; }
  }

  // Referência principal — mesma regra nas duas páginas:
  // moradia → avaliação bancária de moradias do concelho (o INE não publica vendas só de moradias)
  // casa nova → mediana das novas; senão tipologia indicada → apartamentos → usadas → todas
  // Referência principal.
  // Moradia → avaliação bancária de moradias do concelho (o INE não publica vendas só de moradias).
  // Resto → mediana de todas as casas da zona × rácios publicados pelo INE para a mesma zona:
  //   tipo (apartamentos ÷ todas) × estado (novas ou usadas ÷ todas) × tipologia (Tn ÷ todas).
  // Se a freguesia não tiver um rácio, usa-se o do concelho. Sem nenhum rácio → mediana de todas as casas.
  const TIPN = { '1': 'T0/T1', '2': 'T2', '3': 'T3', '4': 'T4+' };
  function pickMain(refs, tipo, estado, av, ctx) {
    if (tipo === 'mo' && av && av.exact) return av;
    const tRef = refs.find(r => r.src === 't');
    if (!tRef) return refs[0] || null;
    const g = ctx.g, mun = ctx.mun;
    const ratio = get => {
      const a = get(g); if (a && g.t) return { r: a / g.t, mun: false };
      const b = mun && get(mun); if (b && mun.t) return { r: b / mun.t, mun: true };
      return null;
    };
    const fat = [];
    const addF = (k, txt, get) => { const x = ratio(get); if (x) fat.push({ k, txt, r: x.r, mun: x.mun }); };
    if (tipo === 'ap') addF('ap', 'apartamentos', x => x.ap);
    if (estado === 'nv') addF('nv', 'novas', x => x.nv);
    else if (estado === 'e') addF('e', 'usadas', x => x.e);
    if (ctx.tip) addF('tp', TIPN[ctx.tip], x => x.tp && x.tp[ctx.tip]);
    if (!fat.length) return tRef;
    const v = fat.reduce((p, x) => p * x.r, g.t);
    const desc = fat.map(x => x.txt + ' ' + (x.r >= 1 ? '+' : '−') + Math.abs((x.r - 1) * 100).toFixed(0) + '%' + (x.mun ? '¹' : '')).join(', ');
    return { v, src: 'comb', fat, label: 'Todas as casas · ' + ctx.where + ', ajustada a ' + desc, mun: fat.some(x => x.mun) };
  }

  // ───────── Estimativa sem formulário (usada em /minhas-casas) ─────────
  // Mesma regra da página "Quanto vale a minha casa": R (pickMain) × área bruta × Π exp(β).
  // p = URLSearchParams com as chaves da página (z, a, at, e, k, t + características).
  const TIPL = { '1': 'T0 ou T1', '2': 'T2', '3': 'T3', '4': 'T4 ou mais' };
  function estimate(DATA, p) {
    const g = DATA.geos[p.get('z')]; if (!g) return null;
    const z = { cod: p.get('z'), g };
    const munG = g.m ? DATA.geos[g.m] : null;
    const tipo = p.get('k') === 'mo' ? 'mo' : 'ap', estado = p.get('e') === 'nv' ? 'nv' : 'e', tip = p.get('t') || '';
    const area = areaBruta(+p.get('a'), p.get('at') === 'u' ? 'u' : 'b');
    if (!(area > 0)) return null;
    const where = g.l === 6 ? g.n : 'concelho de ' + g.n;
    const refs = [];
    const add = (label, v, src) => v && refs.push({ label, v, src });
    add('Todas as casas · ' + where, g.t, 't'); add('Casas usadas · ' + where, g.e, 'e');
    add('Casas novas · ' + where, g.nv, 'nv'); add('Apartamentos · ' + where, g.ap, 'ap');
    if (tip && g.tp && g.tp[tip]) add(TIPL[tip] + ' · ' + where, g.tp[tip], 'tp');
    if (munG && munG.t) refs.push({ label: 'Todas as casas · concelho de ' + munG.n, v: munG.t, src: 'mun' });
    const av = avalFor(DATA, z, tipo); if (av) refs.push(av);
    const main = pickMain(refs, tipo, estado, av, { g, mun: munG, where, tip });
    if (!main) return null;
    const getP = id => p.get(URLKEY[id]) || '';
    const adj = adjust(tipo, estado, getP);
    return { g, mun: g.l === 5 ? g : munG, munCod: g.l === 5 ? p.get('z') : g.m, tipo, estado, tip, area, main, adj, v: main.v * area * adj.f };
  }

  // Estimativa mensal: a referência do INE (vendas nos 12 meses até ao fim do trimestre publicado) é
  // levada a cada mês pela avaliação bancária do concelho: R × aval(mês) ÷ média da aval nesses 12 meses.
  // Moradias (referência = avaliação de moradias) seguem a própria avaliação mês a mês. Avaliação em média móvel de 3 meses.
  // Sem série do concelho (poucas avaliações) → série de Portugal.
  function monthly(DATA, AVM, est) {
    if (!est || !AVM) return null;
    const k = est.tipo === 'mo' ? 'mo' : (est.tipo === 'ap' ? 'ap' : 't');
    const pick = ser => ser && (ser[k] || ser.t);
    const s = est.munCod && AVM.m[est.munCod];
    let arr = pick(s), local = true;
    const ok = a => a && a.filter(v => v != null).length >= a.length * 0.75;
    if (!ok(arr)) { arr = pick(AVM.pt); local = false; }
    if (!arr) return null;
    // preenche falhas isoladas com o mês anterior
    const vals = arr.map((v, i) => v != null ? v : null);
    for (let i = 1; i < vals.length; i++) if (vals[i] == null) vals[i] = vals[i - 1];
    for (let i = vals.length - 2; i >= 0; i--) if (vals[i] == null) vals[i] = vals[i + 1];
    // média móvel de 3 meses: a avaliação de um concelho num só mês tem poucas observações e oscila
    const sm = vals.map((v, i) => { const w = vals.slice(Math.max(0, i - 2), i + 1); return w.reduce((x, y) => x + y, 0) / w.length; });
    vals.splice(0, vals.length, ...sm);
    const pc = String(DATA.periodo_cod || ''), y = +pc.slice(3, 7), q = +pc.slice(7, 8);
    const end = y + '-' + String(q * 3).padStart(2, '0');
    const ie = AVM.meses.indexOf(end);
    let base;
    if (est.main.src === 'av') base = null;
    else {
      if (ie < 11) return null;
      const win = vals.slice(ie - 11, ie + 1); base = win.reduce((a, b) => a + b, 0) / win.length;
    }
    const pts = AVM.meses.map((m, i) => [m, est.main.src === 'av' ? vals[i] * est.area * est.adj.f : est.main.v * vals[i] / base * est.area * est.adj.f]);
    return { pts, local, k, ineEnd: end, method: est.main.src === 'av' ? 'av' : 'ine×av' };
  }

  return { estimate, monthly, URLKEY, avalFor, mountChars, areaBruta, UTIL_BRUTA, adjust, describe, toParams, fromParams, pickMain, B, AGE, EPC, ES, TR, PREV, CAP };
})();
