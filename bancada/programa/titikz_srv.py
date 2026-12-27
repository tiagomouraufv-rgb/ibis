# -*- coding: utf-8 -*-
"""Bancada TeX - TiTikz: biblioteca de figuras, pacotes de desenhos (JSON), prévia compilada e pacotes LaTeX."""
import base64
import hashlib
import io
import json
import os
import re
import shutil
import subprocess
import time
import zipfile
from pathlib import Path

G = {}  # preenchido por iniciar(): DADOS, AQUI, LIXEIRA, rodar, seguro, nome_valido, E_WINDOWS


def iniciar(**kw):
    G.update(kw)


def base():
    b = G["DADOS"] / "titikz"
    (b / "figuras" / "Geral").mkdir(parents=True, exist_ok=True)
    (b / "pacotes").mkdir(parents=True, exist_ok=True)
    return b


def _favoritos():
    try:
        return set(json.loads((base() / "favoritos.json").read_text(encoding="utf-8")))
    except (OSError, ValueError):
        return set()


def _gravar_favoritos(f):
    (base() / "favoritos.json").write_text(json.dumps(sorted(f), ensure_ascii=False), encoding="utf-8")


# ------------------------------------------------------------------ biblioteca de figuras
def biblioteca():
    figs = base() / "figuras"
    fav = _favoritos()
    pastas = []
    for d in sorted(p for p in figs.iterdir() if p.is_dir() and not p.name.startswith(".")):
        itens = []
        for f in sorted(d.glob("*.tex")):
            chave = "%s/%s" % (d.name, f.stem)
            itens.append({"nome": f.stem, "mod": f.stat().st_mtime, "fav": chave in fav, "mini": (d / (f.stem + ".svg")).exists()})
        itens.sort(key=lambda x: -x["mod"])
        pastas.append({"nome": d.name, "figuras": itens})
    return {"pastas": pastas}


def _fig(pasta, nome, ext=".tex"):
    nv = G["nome_valido"]
    return G["seguro"](base() / "figuras", nv(pasta) + "/" + nv(nome) + ext)


def ler_fig(pasta, nome):
    p = _fig(pasta, nome)
    if not p.is_file():
        raise FileNotFoundError("Figura não encontrada")
    return {"codigo": p.read_text(encoding="utf-8")}


def miniatura(pasta, nome):
    p = _fig(pasta, nome, ".svg")
    if not p.is_file():
        raise FileNotFoundError("sem miniatura")
    return p.read_bytes()


def salvar_fig(pasta, nome, d):
    p = _fig(pasta, nome)
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(d.get("codigo", ""), encoding="utf-8")
    if d.get("svg"):
        _fig(pasta, nome, ".svg").write_text(d["svg"], encoding="utf-8")
    return {"ok": True, "pasta": p.parent.name, "nome": p.stem}


def acao_biblioteca(d):
    nv = G["nome_valido"]
    a = d.get("acao")
    figs = base() / "figuras"
    if a == "nova-pasta":
        (figs / nv(d["nome"])).mkdir(parents=True, exist_ok=True)
        return {"ok": True}
    if a == "apagar-pasta":
        p = G["seguro"](figs, nv(d["nome"]))
        if any(p.glob("*.tex")):
            raise ValueError("A pasta não está vazia.")
        shutil.rmtree(p, ignore_errors=True)
        return {"ok": True}
    origem = _fig(d["pasta"], d["nome"])
    if not origem.is_file():
        raise FileNotFoundError("Figura não encontrada")
    fav = _favoritos()
    chave = "%s/%s" % (d["pasta"], d["nome"])
    if a == "favorito":
        (fav.discard if chave in fav else fav.add)(chave)
        _gravar_favoritos(fav)
        return {"ok": True}
    svg = origem.with_suffix(".svg")
    if a == "apagar":
        lix = G["LIXEIRA"]
        lix.mkdir(parents=True, exist_ok=True)
        shutil.move(str(origem), str(lix / ("titikz__%s__%s__%d.tex" % (d["pasta"], d["nome"], time.time()))))
        if svg.exists():
            svg.unlink()
        fav.discard(chave)
        _gravar_favoritos(fav)
        return {"ok": True}
    if a in ("renomear", "mover"):
        destino = _fig(d.get("paraPasta") or d["pasta"], d.get("paraNome") or d["nome"])
        if destino.exists():
            raise ValueError("Já existe uma figura com esse nome.")
        destino.parent.mkdir(parents=True, exist_ok=True)
        shutil.move(str(origem), str(destino))
        if svg.exists():
            shutil.move(str(svg), str(destino.with_suffix(".svg")))
        if chave in fav:
            fav.discard(chave)
            fav.add("%s/%s" % (destino.parent.name, destino.stem))
            _gravar_favoritos(fav)
        return {"ok": True}
    raise ValueError("ação desconhecida")


def backup():
    buf = io.BytesIO()
    b = base()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        for p in b.rglob("*"):
            if p.is_file() and not any(x.startswith(".") for x in p.relative_to(b).parts):
                z.write(p, p.relative_to(b).as_posix())
    return buf.getvalue()


def restaurar(dados):
    b = base()
    n = 0
    with zipfile.ZipFile(io.BytesIO(dados)) as z:
        for nome in z.namelist():
            if nome.endswith("/") or ".." in nome or nome.startswith("/"):
                continue
            if not (nome.startswith("figuras/") or nome.startswith("pacotes/") or nome == "favoritos.json"):
                continue
            alvo = G["seguro"](b, nome)
            alvo.parent.mkdir(parents=True, exist_ok=True)
            alvo.write_bytes(z.read(nome))
            n += 1
    return {"ok": True, "arquivos": n}


# ------------------------------------------------------------------ pacotes de desenhos (JSON)
def _pacotes_embutidos():
    d = G["AQUI"] / "titikz-pacotes"
    return sorted(d.glob("*.json")) if d.exists() else []


def validar_pacote(obj):
    erros = []
    if not isinstance(obj, dict):
        return ["O arquivo não é um objeto JSON."]
    if obj.get("formato") != "titikz-pacote":
        erros.append('Falta "formato": "titikz-pacote".')
    if not str(obj.get("nome", "")).strip():
        erros.append('Falta o "nome" do pacote.')
    pecas = obj.get("pecas")
    if not isinstance(pecas, list):
        erros.append('Falta a lista "pecas".')
        return erros
    ids = set()
    for i, p in enumerate(pecas):
        if not isinstance(p, dict):
            erros.append("Peça %d não é um objeto." % (i + 1))
            continue
        if not p.get("id") or not p.get("nome"):
            erros.append('Peça %d: precisa de "id" e "nome".' % (i + 1))
        if p.get("id") in ids:
            erros.append('Peça %d: id "%s" repetido.' % (i + 1, p.get("id")))
        ids.add(p.get("id"))
        if not p.get("tikz") and not p.get("objetos"):
            erros.append('Peça "%s": precisa de "tikz" (código) ou "objetos" (desenho do TiTikz).' % p.get("id"))
    return erros


def listar_pacotes():
    res = []
    for f in _pacotes_embutidos():
        try:
            o = json.loads(f.read_text(encoding="utf-8"))
            res.append({"arquivo": "embutido:" + f.name, "nome": o.get("nome"), "descricao": o.get("descricao", ""), "n": len(o.get("pecas", [])), "editavel": False})
        except (OSError, ValueError):
            pass
    for f in sorted((base() / "pacotes").glob("*.json")):
        try:
            o = json.loads(f.read_text(encoding="utf-8"))
            res.append({"arquivo": f.name, "nome": o.get("nome", f.stem), "descricao": o.get("descricao", ""), "n": len(o.get("pecas", [])), "editavel": True, "erros": validar_pacote(o)})
        except ValueError as e:
            res.append({"arquivo": f.name, "nome": f.stem, "descricao": "", "n": 0, "editavel": True, "erros": ["JSON inválido: %s" % e]})
    return res


def _arquivo_pacote(arq):
    if arq.startswith("embutido:"):
        p = G["seguro"](G["AQUI"] / "titikz-pacotes", arq.split(":", 1)[1])
    else:
        p = G["seguro"](base() / "pacotes", arq)
    if p.suffix != ".json":
        raise ValueError("O pacote precisa ser .json")
    return p


def ler_pacote(arq):
    p = _arquivo_pacote(arq)
    if not p.is_file():
        raise FileNotFoundError("Pacote não encontrado")
    return json.loads(p.read_text(encoding="utf-8"))


def salvar_pacote(arq, obj):
    if arq.startswith("embutido:"):
        raise ValueError("Os pacotes que vêm com o app não podem ser alterados. Use Duplicar para criar uma cópia editável.")
    erros = validar_pacote(obj)
    if erros:
        raise ValueError("Pacote inválido: " + " ".join(erros))
    nome = re.sub(r"[^a-zA-Z0-9._-]+", "-", arq or obj.get("nome", "pacote")).strip("-") or "pacote"
    if not nome.endswith(".json"):
        nome += ".json"
    p = _arquivo_pacote(nome)
    p.write_text(json.dumps(obj, ensure_ascii=False, indent=1), encoding="utf-8")
    return {"ok": True, "arquivo": p.name}


def apagar_pacote(arq):
    p = _arquivo_pacote(arq)
    if arq.startswith("embutido:"):
        raise ValueError("Os pacotes que vêm com o app não podem ser apagados.")
    lix = G["LIXEIRA"]
    lix.mkdir(parents=True, exist_ok=True)
    shutil.move(str(p), str(lix / ("titikz-pacote__%d__%s" % (time.time(), p.name))))
    return {"ok": True}


# ------------------------------------------------------------------ compilação de trechos (prévia real)
def renderizar(d):
    codigo = d.get("codigo", "")
    completo = bool(d.get("completo"))
    pac = [p for p in d.get("pacotes", []) if re.match(r"^[A-Za-z0-9-]+$", p)]
    libs = [b for b in d.get("bibliotecas", []) if re.match(r"^[A-Za-z0-9.\-]+$", b)]
    extras = [e for e in d.get("extras", []) if e.startswith("\\pgfplotsset")]
    fig = d.get("figOpts") or "line cap=round, line join=round"
    chave = hashlib.sha1(json.dumps([codigo, completo, pac, libs, extras, fig]).encode()).hexdigest()[:16]
    cache = G["DADOS"] / ".titikz-cache" / chave
    if (cache / "r.json").exists():
        return json.loads((cache / "r.json").read_text(encoding="utf-8"))
    shutil.rmtree(cache, ignore_errors=True)
    cache.mkdir(parents=True)
    pre = ["\\documentclass[border=%s]{standalone}" % ("4pt" if completo else "0pt"), "\\usepackage[utf8]{inputenc}", "\\usepackage[T1]{fontenc}", "\\usepackage{amsmath,amssymb}", "\\usepackage{tikz}"]
    pre += ["\\usepackage{%s}" % p for p in pac if p not in ("tikz", "amsmath", "amssymb")]
    if libs:
        pre.append("\\usetikzlibrary{%s}" % ",".join(libs))
    pre += extras
    if completo:
        corpo = codigo
    else:
        corpo = ("\\begin{tikzpicture}[%s]\n%s\n\\pgfpointanchor{current bounding box}{south west}\\pgfgetlastxy{\\ttbbx}{\\ttbby}"
                 "\\typeout{TITIKZBB \\ttbbx\\space\\ttbby}\n\\end{tikzpicture}" % (fig, codigo))
    (cache / "t.tex").write_text("\n".join(pre) + "\n\\begin{document}\n" + corpo + "\n\\end{document}\n", encoding="utf-8")
    env = dict(os.environ, max_print_line="10000")
    saida = G["rodar"](["pdflatex", "-interaction=nonstopmode", "-halt-on-error", "t.tex"], cache, env)
    log = (cache / "t.log").read_text(encoding="utf-8", errors="replace") if (cache / "t.log").exists() else saida
    pdf = cache / "t.pdf"
    if not pdf.exists():
        m = re.search(r"^! (.*)$", log, re.M)
        falta = re.search(r"File `([^']+)\.(sty|cls)' not found", log)
        r = {"erro": (m.group(1) if m else "Não compilou."), "falta": falta.group(1) if falta else None}
        shutil.rmtree(cache, ignore_errors=True)
        return r
    m = re.search(r"TITIKZBB (-?[\d.]+)pt (-?[\d.]+)pt", log)
    r = {"pdf": base64.b64encode(pdf.read_bytes()).decode(), "bb": [float(m.group(1)), float(m.group(2))] if m else None}
    (cache / "r.json").write_text(json.dumps(r), encoding="utf-8")
    for f in cache.glob("t.*"):
        f.unlink()
    return r


# ------------------------------------------------------------------ pacotes LaTeX: verificar e instalar
def _cmd(cmd, timeout=900):
    try:
        r = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, stdin=subprocess.DEVNULL, timeout=timeout,
                           creationflags=(0x08000000 if G.get("E_WINDOWS") else 0))
        return r.returncode, r.stdout.decode("utf-8", "replace")
    except FileNotFoundError:
        return 127, "programa não encontrado: %s" % cmd[0]
    except subprocess.TimeoutExpired:
        return 124, "demorou demais"


def _existe(pkg):
    if not shutil.which("kpsewhich"):
        return None
    for ext in (".sty", ".cls"):
        code, out = _cmd(["kpsewhich", pkg + ext], 60)
        if code == 0 and out.strip():
            return True
    return False


def verificar_pacotes(pacotes):
    faltando, desconhecido = [], False
    for p in pacotes:
        if not re.match(r"^[A-Za-z0-9-]+$", p):
            continue
        e = _existe(p)
        if e is None:
            desconhecido = True
        elif not e:
            faltando.append(p)
    gerenciador = "miktex" if shutil.which("miktex") or shutil.which("mpm") else ("tlmgr" if shutil.which("tlmgr") else None)
    return {"faltando": faltando, "verificado": not desconhecido, "gerenciador": gerenciador}


def instalar_pacotes(pacotes):
    res = []
    for p in pacotes:
        if not re.match(r"^[A-Za-z0-9-]+$", p):
            continue
        if _existe(p):
            res.append({"pacote": p, "ok": True, "msg": "já estava instalado"})
            continue
        log = ""
        if shutil.which("miktex"):
            code, out = _cmd(["miktex", "packages", "install", p]); log += out
        elif shutil.which("mpm"):
            code, out = _cmd(["mpm", "--install=" + p]); log += out
        elif shutil.which("tlmgr"):
            code, out = _cmd(["tlmgr", "install", p]); log += out
            if code != 0 and re.search(r"not present|unknown package|no such package", out, re.I):
                c2, busca = _cmd(["tlmgr", "search", "--global", "--file", "/%s.sty" % p], 300)
                log += busca
                m = re.search(r"^([A-Za-z0-9-]+):\s*$", busca, re.M)
                if m:
                    code, out = _cmd(["tlmgr", "install", m.group(1)]); log += out
            if code != 0 and re.search(r"permission|not writable|cannot write|denied", log, re.I):
                _cmd(["tlmgr", "init-usertree"], 120)
                code, out = _cmd(["tlmgr", "--usermode", "install", p]); log += out
        else:
            res.append({"pacote": p, "ok": False, "msg": "Não achei o gerenciador de pacotes do TeX (tlmgr ou MiKTeX)."})
            continue
        ok = bool(_existe(p))
        res.append({"pacote": p, "ok": ok, "msg": "instalado" if ok else (log.strip().splitlines() or ["falhou"])[-1][:300]})
    return {"resultados": res}


# ------------------------------------------------------------------ rotas
def rota(h, metodo, partes, q):
    r = partes[0] if partes else ""
    if r == "biblioteca" and metodo == "GET":
        return h._envia(200, biblioteca())
    if r == "fig":
        if metodo == "GET":
            return h._envia(200, ler_fig(q.get("pasta", "Geral"), q.get("nome", "")))
        return h._envia(200, salvar_fig(q.get("pasta", "Geral"), q.get("nome", ""), h._json()))
    if r == "miniatura":
        return h._envia(200, miniatura(q.get("pasta", "Geral"), q.get("nome", "")), "image/svg+xml")
    if r == "acao":
        return h._envia(200, acao_biblioteca(h._json()))
    if r == "backup":
        return h._envia(200, backup(), "application/zip", {"Content-Disposition": 'attachment; filename="titikz-backup-%s.zip"' % time.strftime("%Y-%m-%d")})
    if r == "restaurar" and metodo == "PUT":
        return h._envia(200, restaurar(h._corpo()))
    if r == "pacotes" and metodo == "GET":
        return h._envia(200, {"pacotes": listar_pacotes()})
    if r == "pacote":
        if metodo == "GET":
            return h._envia(200, ler_pacote(q.get("arquivo", "")))
        if metodo == "PUT":
            try:
                obj = json.loads(h._corpo().decode("utf-8"))
            except ValueError as e:
                raise ValueError("JSON inválido: %s" % e)
            return h._envia(200, salvar_pacote(q.get("arquivo", ""), obj))
        d = h._json()
        if d.get("acao") == "apagar":
            return h._envia(200, apagar_pacote(d.get("arquivo", "")))
        raise ValueError("ação desconhecida")
    if r == "render":
        return h._envia(200, renderizar(h._json()))
    if r == "verificar-pacotes":
        return h._envia(200, verificar_pacotes(h._json().get("pacotes", [])))
    if r == "instalar-pacotes":
        return h._envia(200, instalar_pacotes(h._json().get("pacotes", [])))
    raise FileNotFoundError("rota do TiTikz desconhecida")
