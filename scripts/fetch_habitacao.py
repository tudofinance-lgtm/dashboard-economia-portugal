"""
fetch_habitacao.py — Preços medianos da habitação (INE) para o Avaliador de Casas.

Corre no GitHub Actions uma vez por mês (.github/workflows/update-habitacao.yml) e
escreve data/habitacao.json, usado por avaliador-casas.html. O INE publica estes dados
trimestralmente: se o último trimestre já estiver no ficheiro, não descarrega nada.

Indicadores INE (Estatísticas de preços da habitação ao nível local, Metodologia 2022):
  0012234 — Valor mediano das vendas de alojamentos familiares nos últimos 12 meses (€/m²)
            por Localização geográfica (NUTS 2024) e Categoria (Total / Novos / Existentes)
            → todos os 308 municípios + freguesias das AM Lisboa/Porto, Algarve e cidades >100 mil hab.
  0012241 — Idem, por Tipologia do fogo (T0/T1, T2, T3, T4+) — mesma cobertura de freguesias,
            municípios só nas zonas acima.
  0012235 — Idem, só apartamentos (o INE não publica moradias à parte) — mesma cobertura do 0012241.
  0012248 — Valor mediano de avaliação bancária (€/m²), MENSAL, por município e tipo de construção
            (Total / Apartamentos / Moradias). Usa-se o mês mais recente com valor (até 3 meses atrás).

Usage: python scripts/fetch_habitacao.py
"""

import json
import logging
import os
import re
import sys
import time
from datetime import datetime, timezone

import requests

logging.basicConfig(level=logging.INFO, format="%(levelname)s %(message)s")
log = logging.getLogger(__name__)

INE = "https://www.ine.pt/ine/json_indicador"
IND_CATEGORIA = "0012234"
IND_TIPOLOGIA = "0012241"
IND_APARTAMENTOS = "0012235"
IND_AVALIACAO = "0012248"   # avaliação bancária mensal por município e tipo de construção
OUT = os.path.join(os.path.dirname(__file__), "..", "data", "habitacao.json")

SESSION = requests.Session()
SESSION.headers.update({"User-Agent": "DashboardPortugal/1.0 (cache bot)"})


def get_json(url, params, timeout=60):
    for attempt in range(4):
        try:
            r = SESSION.get(url, params=params, timeout=timeout)
            r.raise_for_status()
            if r.text.lstrip().startswith("<"):
                raise ValueError("INE devolveu HTML em vez de JSON")
            return r.json()
        except Exception as e:
            if attempt == 3:
                raise
            wait = 3 * 2 ** attempt
            log.warning(f"Tentativa {attempt+1} falhou ({e}); nova tentativa em {wait}s")
            time.sleep(wait)


def flatten_categories(meta):
    """Categoria_Dim é uma lista de dicts {chave: [categorias]} — devolve {dim_num: [cat, ...]}."""
    out = {}
    for block in meta["Dimensoes"]["Categoria_Dim"]:
        for cats in block.values():
            for c in cats:
                out.setdefault(str(c["dim_num"]), []).append(c)
    return out


def latest_periods(dims):
    """Devolve (código último trimestre, código mesmo trimestre do ano anterior, nomes)."""
    periods = [c for c in dims["1"] if re.fullmatch(r"S5A\d{5}", c["categ_cod"])]
    periods.sort(key=lambda c: c["categ_cod"])
    last = periods[-1]
    y, q = int(last["categ_cod"][3:7]), last["categ_cod"][7]
    prev_cod = f"S5A{y-1}{q}"
    prev = next((c for c in periods if c["categ_cod"] == prev_cod), None)
    return last, prev


def num(v):
    try:
        return int(round(float(str(v).replace(" ", "").replace(",", "."))))
    except (TypeError, ValueError):
        return None


def fetch_rows(varcd, period_cod, dim3=None):
    params = {"op": "2", "varcd": varcd, "Dim1": period_cod, "lang": "PT"}
    if dim3:
        params["Dim3"] = dim3
    j = get_json(f"{INE}/pindica.jsp", params)
    dados = j[0]["Dados"]
    rows = []
    for lst in dados.values():
        rows.extend(lst)
    return rows


def avaliacao_months():
    """Últimos 3 meses da avaliação bancária, do mais recente para o mais antigo: [(cod, nome), ...]."""
    meta = get_json(f"{INE}/pindicaMeta.jsp", {"varcd": IND_AVALIACAO, "lang": "PT"})[0]
    months = [c for c in flatten_categories(meta)["1"] if re.fullmatch(r"S3A\d{6}", c["categ_cod"])]
    months.sort(key=lambda c: c["categ_cod"], reverse=True)
    return [(c["categ_cod"], c["categ_dsg"]) for c in months[:3]]


def fetch_avaliacao(geos, months):
    """g["av"] = {"t"|"ap"|"mo": [valor, "nome do mês"]}, com o mês mais recente que tem valor."""
    key = {"T": "t", "1": "ap", "2": "mo"}
    for cod, nome in months:  # do mais recente para o mais antigo: só preenche o que falta
        for r in fetch_rows(IND_AVALIACAO, cod):
            g = geos.get(r.get("geocod"))
            v = num(r.get("valor"))
            k = key.get(str(r.get("dim_3", "")))
            if g is not None and v and k:
                g.setdefault("av", {}).setdefault(k, [v, nome])


def build():
    meta = get_json(f"{INE}/pindicaMeta.jsp", {"varcd": IND_CATEGORIA, "lang": "PT"})[0]
    dims = flatten_categories(meta)
    last, prev = latest_periods(dims)
    try:
        months = avaliacao_months()
    except Exception as e:
        log.warning(f"Avaliação bancária indisponível: {e}")
        months = []
    try:
        with open(OUT, encoding="utf-8") as f:
            old = json.load(f)
        same_av = not months or old.get("aval_cod") == months[0][0]
        if old.get("periodo_cod") == last["categ_cod"] and same_av and not os.environ.get("FORCE"):
            log.info(f"Sem dados novos ({last['categ_dsg']}; avaliação {old.get('aval_periodo')}) — nada a fazer.")
            return None
    except (FileNotFoundError, ValueError):
        pass
    log.info(f"Último período: {last['categ_dsg']} | ano anterior: {prev and prev['categ_dsg']}")

    # Geografia: só Portugal, municípios (nível 5) e freguesias (nível 6)
    geos = {}
    for c in dims["2"]:
        nivel = str(c.get("categ_nivel"))
        cod = c["categ_cod"]
        if cod == "PT" or nivel in ("5", "6"):
            g = {"n": c["categ_dsg"], "l": 1 if cod == "PT" else int(nivel)}
            if nivel == "6":
                g["m"] = cod[:-2]  # código do município = código da freguesia sem os 2 últimos dígitos
            geos[cod] = g

    cat_key = {"H1": "t", "H11": "nv", "H12": "e"}
    for r in fetch_rows(IND_CATEGORIA, last["categ_cod"]):
        g = geos.get(r.get("geocod"))
        v = num(r.get("valor"))
        k = cat_key.get(str(r.get("dim_3", "")).replace(".", ""))
        if g is not None and v and k:
            g[k] = v

    if prev:
        for r in fetch_rows(IND_CATEGORIA, prev["categ_cod"], dim3="H1"):
            g = geos.get(r.get("geocod"))
            v = num(r.get("valor"))
            if g is not None and v:
                g["ta"] = v

    try:
        for r in fetch_rows(IND_TIPOLOGIA, last["categ_cod"]):
            g = geos.get(r.get("geocod"))
            v = num(r.get("valor"))
            k = str(r.get("dim_3", ""))
            if g is not None and v and k in ("1", "2", "3", "4"):
                g.setdefault("tp", {})[k] = v
    except Exception as e:  # tipologia é um extra — não bloqueia
        log.warning(f"Tipologia indisponível: {e}")

    try:
        for r in fetch_rows(IND_APARTAMENTOS, last["categ_cod"]):
            g = geos.get(r.get("geocod"))
            v = num(r.get("valor"))
            if g is not None and v:
                g["ap"] = v
    except Exception as e:  # apartamentos é um extra — não bloqueia
        log.warning(f"Apartamentos indisponível: {e}")

    if months:
        try:
            fetch_avaliacao(geos, months)
            log.info(f"Avaliação bancária até {months[0][1]}: {sum(1 for g in geos.values() if g.get('av'))} zonas")
        except Exception as e:  # extra — não bloqueia
            log.warning(f"Avaliação bancária falhou: {e}")
            months = []

    # Remove zonas sem valor total (INE não publica quando há poucas vendas)
    geos = {k: v for k, v in geos.items() if v.get("t")}
    n_mun = sum(1 for g in geos.values() if g["l"] == 5)
    n_freg = sum(1 for g in geos.values() if g["l"] == 6)
    log.info(f"Zonas com valor: {n_mun} municípios, {n_freg} freguesias")
    if n_mun < 200:
        raise RuntimeError(f"Só {n_mun} municípios com valor — resposta do INE suspeita, não escrevo.")

    return {
        "atualizado": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "periodo": last["categ_dsg"],
        "aval_periodo": months[0][1] if months else None,
        "aval_cod": months[0][0] if months else None,
        "periodo_cod": last["categ_cod"],
        "periodo_ant": prev["categ_dsg"] if prev else None,
        "fonte": "INE, Estatísticas de preços da habitação ao nível local — valor mediano das vendas "
                 "de alojamentos familiares nos últimos 12 meses (€/m²), indicadores 0012234, 0012241 e 0012235; avaliação bancária mensal por município (0012248), Inquérito à avaliação bancária na habitação",
        "geos": geos,
    }


def main():
    try:
        data = build()
    except Exception as e:
        log.error(f"Falhou: {e} — mantém-se o habitacao.json anterior")
        sys.exit(1)
    if data is None:
        return
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, separators=(",", ":"))
    log.info(f"Escrito {OUT} ({os.path.getsize(OUT)//1024} KB)")


if __name__ == "__main__":
    main()
