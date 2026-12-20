# DashboardPortugal — Notas para Claude

## Regra obrigatória: séries novas → fetch_data.py

**Sempre que adicionar um gráfico novo com dados do BPstat:**
1. Identificar os IDs das séries usadas (ex: `12560943`)
2. Adicionar ao array `BPSTAT_SERIES` em `scripts/fetch_data.py`
3. Fazer commit de ambos os ficheiros (`index.html` + `fetch_data.py`) juntos

Se não fizer o passo 2, o gráfico funciona mas todos os utilizadores fazem chamadas diretas à API do BPstat em vez de usar a cache — mais lento e mais carga.

Para séries ECB/Eurostat: atualizar  as funções `fetch_ecb()` / `fetch_eurostat()` no mesmo ficheiro.

## Séries BPstat atualmente em cache (scripts/fetch_data.py)

| ID | Descrição |
|---|---|
| 12518356 | PIB anual preços correntes M€ |
| 12518283 | PIB trimestral vcsc M€ |
| 12512877 | Endividamento Particulares |
| 12710744 | Prestação Habitação mediana |
| 12457924 | Balança Corrente |
| 12645509 | Saldo AP anual M€ (Contas Nacionais) |
| 12645516 | Despesas de capital AP anual (investimento público) |
| 12645530 | Despesas totais AP anual |
| 12645533 | Receitas de capital AP anual |
| 12706759 | Deflator PIB — taxa variação anual (INE) |
| 12704650 | Taxa inflação IPC total anual (INE) |
| 88873 | Receita Estado |
| 88884 | Despesa Estado |
| 12560943 | Saldo mensal acumulado YTD |
| 12645918 | Petróleo Brent EUR/bbl |
| 12099459 | OT 10Y daily (spread) |
| 12561507 | Dívida AP % PIB (Eurostat/EDP) |
| 12414395–12456320 | Capacidade/Necessidade Financiamento por setor |
| 12560947 | Receitas totais AP (execução orçamental) |
| 12560951 | Receitas correntes AP |
| 12560959 | Despesas totais AP |
| 12560963 | Despesas correntes AP |
| 12560971–12560983 | Receitas AP por categoria (impostos diretos, indiretos, contribuições, outras) |
| 12560967, 12560987–12560992 | Despesas AP por categoria (capital, pessoal, transferências, etc.) |
| 88875 | Receitas correntes Estado |
| 88877 | Receitas IVA Estado |
| 88878 | Receitas ISP Estado (Imposto sobre Produtos Petrolíferos) |
| 88886 | Despesas correntes Estado |
| 88894 | Saldo Estado |
| 88898 | Impostos diretos Estado |
| 88899 | IRS Estado |
| 88900 | IRC Estado |
| 88901 | Impostos indiretos Estado |
| 88910 | Juros e encargos Estado |
| 12561508–12561512 | Confiança |

## Chaves Eurostat em cache (eurostat.*)

| Chave | Dataset | Descrição |
|---|---|---|
| `eurostat.unemp` | une_rt_q | Taxa desemprego PT trimestral |
| `eurostat.pibEU` | nama_10_pc | PIB per capita EU27 anual |
| `eurostat.salarios` | earn_nt_net | Salários PT + EU27 |
| `eurostat.ss.tr` | gov_10a_main / S1314 | SS Receitas totais anuais M€ |
| `eurostat.ss.te` | gov_10a_main / S1314 | SS Despesas totais anuais M€ |
| `eurostat.ss.b9` | gov_10a_main / S1314 | SS Saldo (net lending) anuais M€ |

*Nota: séries BPstat 88895/88896/88881/88885 (SS mensais) foram removidas do BPstat → substituídas por Eurostat gov_10a_main S.1314.*

## Arquitetura geral

- Site estático GitHub Pages + Cloudflare CDN
- Cache: `data/cache.json` gerado diariamente pelo GitHub Actions (07:00 UTC)
- Frontend: `getSeriesData(id)` → tenta cache primeiro, fallback direto à API
- AdSense: slots ocultos (`display:none`) até aprovação — uncommentar show-code em `loadAds()` nos 3 ficheiros (`index.html`, `euribor.html`, `inflacao-hicp.html`)
- CORS: site não funciona via `file://` — usar `python -m http.server 8000` para teste local
- git lock: se `git commit` falhar com "lock file exists", apagar `DashboardPortugal\.git\index.lock` manualmente

## Avaliador de Casas (avaliador-casas.html)

- Dados: `data/habitacao.json`, gerado por `scripts/fetch_habitacao.py` no workflow `update-habitacao.yml` (dias 5, 12 e 20 — o INE às vezes não responde aos runners do GitHub; o INE publica trimestralmente, se não houver trimestre novo não faz nada; `FORCE=1` força)
- Mostra só os valores do INE tal como publicados (sem ajuste à data de hoje — decisão do Gonçalo, dez 2026)
- Avaliação bancária: `0012248` (mensal, por município, Total/Apartamentos/Moradias; mês mais recente com valor até 3 meses atrás) → `g.av = {t|ap|mo: [valor, mês]}`; freguesias usam a do concelho; para moradias é a referência principal
- Indicadores INE: `0012234` (valor mediano vendas €/m², últimos 12 meses, por município/freguesia e Total/Novos/Existentes) e `0012241` (por tipologia), `0012235` (só apartamentos — moradias não existem à parte no INE)
- A API do INE não tem CORS → o browser nunca chama o INE diretamente, só o JSON em cache
- Os portais (Idealista, etc.) não são lidos pelo site: o utilizador cola o texto do anúncio e o parsing é feito no browser

## Quanto vale a minha casa (quanto-vale-a-minha-casa.html)

- Versão para vendedores do avaliador: mesmos dados (`data/habitacao.json`), estimativa = área × referência €/m² × fator das características, intervalo ±10%
- Referência principal (igual nas duas páginas, `CASAS.pickMain`): moradia → avaliação bancária de moradias do concelho; senão R = mediana todas as casas da zona × (apartamentos÷todas, se ap) × (novas÷todas ou usadas÷todas) × (Tn÷todas, se tipologia). Rácios da própria zona; se a freguesia não tiver, usa o do concelho (¹). Sem rácios → todas as casas
- Fórmula: referência ajustada = R (INE, `pickMain`) × Π exp(β·(x − p)) das características indicadas (limite 0,70–1,50); intervalo ±10% à volta da referência ajustada
- Centragem (`CASAS.PREV`, dez 2026): a mediana já é uma casa típica, por isso cada característica conta face à prevalência p: "sim" → β·(1−p), "não" → −β·p, "não sei" → 0. p: garagem 0,576 e aquecimento central/AC ≈0,25 (Censos 2021, Portugal); metro, 4.º+, terraço, boa vista 0,5 (sem dados → metade do efeito); piscina, condomínio fechado, vista excecional 0 (raras). Rés-do-chão, interior, sem elevador, obras, época e certificado sem centragem (já são face a uma categoria do meio). Não há dados dos Censos 2021 por freguesia acessíveis na API do INE para estas variáveis
- A página do comprador mostra as duas comparações: face à mediana da zona e face a uma casa com as características indicadas
- β (`CASAS.B`, `CASAS.AGE`): Evangelista (2019), tese doutoramento Univ. Évora, Apêndice V — garagem, sem elevador (>3 pisos), aquecimento central/AC, piscina, condomínio fechado, vista boa/excecional, obras (só moradias novas; resto aproximado), época de construção (dummies + √idade, face a 1991–2010, só casas usadas; remodelada anula a penalização)
- Certificado energético (`CASAS.EPC`): Evangelista, Ramalho & Andrade e Silva (2020), Energy Economics 86, Tabela 2, face à classe C; não significativos = 0
- Apartamentos, sem estimativa portuguesa (`CASAS.ES`, marcados †): estimativa própria com idealista18 (188 632 anúncios de venda Madrid/Barcelona/Valência 2018, ODbL; OLS ln €/m² com efeitos fixos de células ~300 m) — rés-do-chão −9,5%, 4.º+ +5,6%, terraço/varanda +4,3% (`c-terr`/`ct`), interior −5,2% (`c-int`/`ci`). Script em /home/claude/idealista/reg.py (fora do repo)
- Metro (`CASAS.TR`, campo `c-metro`/`cr`, marcado ‡): Martínez & Viegas (2009), Transportation Research Record 2115, Tabela 4 — 12 488 anúncios Lisboa/Amadora/Odivelas 2007; estação a ≤10 min a pé, modelo spatial lag β = 0,0462 (+4,7%). O parser do anúncio deteta "junto ao metro", "a 5 min do metro", etc. Os efeitos de estrada e das linhas de Cascais/Sintra do mesmo estudo não entram (específicos de Lisboa e confundidos com o bairro)
- Sem efeito (≈0 nos dados espanhóis ou sem estudo): orientação, jardim, porteiro
- Área: tudo em ÁREA BRUTA PRIVATIVA (INE, avaliação bancária e tese usam esta). Campo `area-tipo` (b/u); área útil convertida ÷ 0,85 (`CASAS.areaBruta`, regra prática); o parser do anúncio prefere a área bruta
- Preço de anúncio sugerido ≈ +7% e logo abaixo de um limiar de filtro (ex. 349 000)
- O script de dados/autocomplete é cópia do de `avaliador-casas.html` — se mudar um, mudar o outro
- `js/casas.js` (partilhado pelas duas páginas): avaliação bancária da zona, regra da referência principal e ajuste das características (coeficientes com fonte). **Sempre que mudar este ficheiro, atualizar o `?v=` no `<script src="js/casas.js?v=...">` das duas páginas** (o CDN/browser guarda-o 4 h e a página nova com o JS antigo parte)
- `CASAS.estimate(DATA, params)` e `CASAS.monthly(DATA, AVM, est)`: a mesma conta sem formulário, para o portfólio do precodascasas.pt (/minhas-casas). **`estimate` repete a lógica de `compute()` da página do vendedor — se mudar uma, mudar a outra.** `adjust(tipo, estado, get)` aceita um leitor de valores (por defeito, os campos da página)
- As duas páginas ligam entre si pelo seletor "Vou comprar / Vou vender"
