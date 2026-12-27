# -*- coding: utf-8 -*-
"""Bancada TeX - molecula do PubChem (estrutura 2D) convertida em codigo chemfig."""
import json
import math
import os
import urllib.parse
import urllib.request

PUBCHEM = os.environ.get("BANCADA_PUBCHEM_URL", "https://pubchem.ncbi.nlm.nih.gov/rest/pug")
ELEMENTOS = {1: "H", 3: "Li", 5: "B", 6: "C", 7: "N", 8: "O", 9: "F", 11: "Na", 12: "Mg", 13: "Al", 14: "Si", 15: "P", 16: "S",
             17: "Cl", 19: "K", 20: "Ca", 26: "Fe", 29: "Cu", 30: "Zn", 34: "Se", 35: "Br", 47: "Ag", 53: "I", 79: "Au"}


class ErroQuimica(Exception):
    pass


def buscar_pubchem(consulta):
    q = (consulta or "").strip()
    if not q:
        raise ErroQuimica("Digite o nome da molécula (em inglês), o SMILES ou o CID.")
    if q.lower().startswith("cid:") or q.isdigit():
        caminho = "/compound/cid/%s" % urllib.parse.quote(q.split(":")[-1].strip())
    elif any(c in q for c in "=#()[]@") or (q.isalnum() and q.upper() == q and len(q) <= 3 and any(c.isdigit() for c in q)):
        caminho = "/compound/smiles/%s" % urllib.parse.quote(q, safe="")
    else:
        caminho = "/compound/name/%s" % urllib.parse.quote(q, safe="")
    url = PUBCHEM + caminho + "/record/JSON?record_type=2d"
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "BancadaTeX"}), timeout=25) as r:
            dados = json.loads(r.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        if e.code == 404:
            raise ErroQuimica("Não encontrei essa molécula no PubChem. Tente o nome em inglês (caffeine, ethanol), o SMILES ou o CID.")
        raise ErroQuimica("O PubChem respondeu com erro %s." % e.code)
    except Exception as e:  # noqa
        raise ErroQuimica("Não consegui falar com o PubChem (sem internet?): %s" % e)
    comp = dados["PC_Compounds"][0]
    nome, formula = "", ""
    for p in comp.get("props", []):
        u = p.get("urn", {})
        if u.get("label") == "IUPAC Name" and u.get("name") in ("Preferred", "Traditional") and not nome:
            nome = p["value"].get("sval", "")
        if u.get("label") == "Molecular Formula":
            formula = p["value"].get("sval", "")
    cid = comp.get("id", {}).get("id", {}).get("cid")
    return {"cid": cid, "nome": nome, "formula": formula, "chemfig": para_chemfig(comp)}


def para_chemfig(comp):
    atomos = comp["atoms"]
    aids = atomos["aid"]
    elem = dict(zip(aids, atomos["element"]))
    carga = {c["aid"]: c["value"] for c in atomos.get("charge", [])}
    conf = comp["coords"][0]
    xy = {a: (x, y) for a, x, y in zip(conf["aid"], conf["conformers"][0]["x"], conf["conformers"][0]["y"])}
    lig = comp.get("bonds", {"aid1": [], "aid2": [], "order": []})
    viz = {a: [] for a in aids}
    nh = {a: 0 for a in aids}
    for a, b, o in zip(lig["aid1"], lig["aid2"], lig["order"]):
        if elem[a] == 1 and elem[b] != 1:
            nh[b] += 1
            continue
        if elem[b] == 1 and elem[a] != 1:
            nh[a] += 1
            continue
        viz[a].append((b, o))
        viz[b].append((a, o))
    pesados = [a for a in aids if elem[a] != 1]
    if not pesados:
        pesados = aids

    def rotulo(a):
        s = ELEMENTOS.get(elem[a], "?")
        if s == "C" and not carga.get(a) and viz[a]:
            return ""
        h = nh[a]
        if h:
            s += "H" + ("_%d" % h if h > 1 else "")
        c = carga.get(a, 0)
        if c:
            s += "^{%s}" % (("+" if c > 0 else "-") if abs(c) == 1 else ("%d%s" % (abs(c), "+" if c > 0 else "-")))
        return s

    def angulo(a, b):
        (x1, y1), (x2, y2) = xy[a], xy[b]
        return int(round(math.degrees(math.atan2(y2 - y1, x2 - x1))))

    codigo_lig = {1: "-", 2: "=", 3: "~"}
    componentes, vistos = [], set()
    for inicio in sorted(pesados, key=lambda a: (len(viz[a]) != 1, a)):
        if inicio in vistos:
            continue
        # arvore de busca em profundidade
        ordem, pai, pilha = [], {inicio: None}, [inicio]
        vistos.add(inicio)
        while pilha:
            a = pilha.pop()
            ordem.append(a)
            for b, _ in sorted(viz[a], key=lambda t: -t[0]):
                if b not in vistos:
                    vistos.add(b)
                    pai[b] = a
                    pilha.append(b)
        filhos = {a: [] for a in ordem}
        for a in ordem:
            if pai[a] is not None:
                filhos[pai[a]].append(a)
        for a in ordem:
            filhos[a].sort(key=lambda b: len(_sub(b, filhos)))
        # ordem em que os atomos aparecem no texto (define quem abre e quem fecha cada anel)
        seq = []
        pilha2 = [inicio]
        while pilha2:
            a = pilha2.pop()
            seq.append(a)
            pilha2.extend(reversed(filhos[a]))
        pos = {a: i for i, a in enumerate(seq)}
        # fechamentos de anel (ligacoes que nao estao na arvore)
        ganchos = {a: [] for a in ordem}
        n_gancho = 0
        feitos = set()
        for a in ordem:
            for b, o in viz[a]:
                if b in pos and pai.get(b) != a and pai.get(a) != b and frozenset((a, b)) not in feitos:
                    feitos.add(frozenset((a, b)))
                    n_gancho += 1
                    nome = chr(ord("a") + (n_gancho - 1) % 26) + ("" if n_gancho <= 26 else str(n_gancho))
                    primeiro, segundo = (a, b) if pos[a] < pos[b] else (b, a)
                    ganchos[primeiro].append("?[%s]" % nome)
                    ganchos[segundo].append("?[%s%s]" % (nome, "" if o == 1 else ",%d" % o))
        ordem_lig = {}
        for a in ordem:
            for b, o in viz[a]:
                ordem_lig[(a, b)] = o

        def escreve(a):
            s = rotulo(a) + "".join(ganchos[a])
            fs = filhos[a]
            for i, b in enumerate(fs):
                parte = codigo_lig.get(ordem_lig[(a, b)], "-") + "[:%d]" % angulo(a, b) + escreve(b)
                s += ("(" + parte + ")") if i < len(fs) - 1 else parte
            return s
        componentes.append(escreve(inicio))
    return r"}\quad\chemfig{".join(componentes)


def _sub(a, filhos):
    res, pilha = [], [a]
    while pilha:
        x = pilha.pop()
        res.append(x)
        pilha.extend(filhos[x])
    return res
