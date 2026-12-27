#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Bancada TeX - servidor local (Fase 1).

Roda no Windows (Python + TeX Live) e no Android (Termux + TeX Live).
Usa somente a biblioteca padrao do Python: nada para instalar com pip.

Uso:  python bancada.py            (abre o navegador sozinho)
      python bancada.py --sem-navegador
Variaveis opcionais: BANCADA_PORTA (padrao 8765), BANCADA_DIR (pasta dos projetos).
"""
import json
import os
import platform
import re
import shutil
import socket
import subprocess
import sys
import threading
import time
import traceback
import urllib.parse
import webbrowser
import zipfile
import io
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

VERSAO = "0.8.0"
PORTA = int(os.environ.get("BANCADA_PORTA", "8765"))
AQUI = Path(__file__).resolve().parent
ESTATICO = AQUI / "static"
MODELOS = AQUI / "modelos"

E_TERMUX = "com.termux" in os.environ.get("PREFIX", "") or Path("/data/data/com.termux").exists()
E_WINDOWS = os.name == "nt"
APARELHO = "tablet" if E_TERMUX else "notebook"


def pasta_dados() -> Path:
    if os.environ.get("BANCADA_DIR"):
        return Path(os.environ["BANCADA_DIR"]).expanduser()
    casa = Path.home()
    if E_TERMUX and (casa / "storage" / "shared").exists():
        return casa / "storage" / "shared" / "BancadaTeX"
    return casa / "BancadaTeX"


DADOS = pasta_dados()
PROJETOS = DADOS / "projetos"
LIXEIRA = DADOS / ".lixeira"
ESTADO = DADOS / ".bancada" / "estado.json"
MEUS_MODELOS = DADOS / "modelos"
EMBUTIDOS = [
    {"id": "artigo", "titulo": "Artigo", "classe": "article", "desc": "Seções em arquivos, .bib e figuras/"},
    {"id": "aps", "titulo": "APS / AIP", "classe": "revtex4-2", "desc": "PRB, PRL, JAP, APL"},
    {"id": "carta", "titulo": "Carta", "classe": "letter", "desc": "Cover letter, ofícios, revisores"},
    {"id": "tese", "titulo": "Livro / tese", "classe": "book", "desc": "Capítulos em arquivos"},
    {"id": "apresentacao", "titulo": "Apresentação", "classe": "beamer", "desc": "Slides em PDF, com sequências"},
    {"id": "elsevier", "titulo": "Elsevier", "classe": "elsarticle", "desc": "Revistas da Elsevier"},
    {"id": "poster", "titulo": "Pôster / banner", "classe": "tikzposter", "desc": "A0 ou tamanho exato"},
]
from sincronizacao import Sincronizador, ErroSync  # noqa: E402
from nuvem import Sincronia, SincronizadorDrCloud  # noqa: E402
import atualizacao  # noqa: E402
import quimica  # noqa: E402
from coedicao import Coedicao, ErroCoedicao  # noqa: E402
import titikz_srv  # noqa: E402
SINC = Sincronizador(DADOS, PORTA, APARELHO)
SINCRONIA = Sincronia(SINC, SincronizadorDrCloud(DADOS, PORTA, APARELHO))
REINICIAR = threading.Event()
COED = Coedicao(DADOS, APARELHO, LIXEIRA)
BLOQUEIOS = {}
BLOQUEIO_GERAL = threading.Lock()

TIPOS = {
    ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8",
    ".mjs": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
    ".json": "application/json", ".webmanifest": "application/manifest+json",
    ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
    ".gif": "image/gif", ".webp": "image/webp", ".pdf": "application/pdf",
    ".woff2": "font/woff2", ".woff": "font/woff", ".ttf": "font/ttf", ".ico": "image/x-icon",
    ".eps": "application/postscript",
}
TEXTO = {".tex", ".bib", ".cls", ".sty", ".bst", ".txt", ".md", ".csv", ".dat", ".bbx", ".cbx",
         ".def", ".cfg", ".clo", ".dtx", ".ins", ".ltx", ".tikz", ".pgf", ".log", ".json", ".py"}
OCULTOS = {".build", ".git", ".bancada.json", "__pycache__", ".historico", ".coedicao"}

# ---------------------------------------------------------------- TeX ---------------------------

def _caminhos_extra():
    """Pastas onde o TeX Live costuma ficar, caso nao esteja no PATH."""
    extra = []
    if E_WINDOWS:
        for raiz in [Path("C:/texlive"), Path(os.environ.get("LOCALAPPDATA", "C:/x")) / "texlive"]:
            if raiz.exists():
                for ano in sorted(raiz.glob("20*"), reverse=True):
                    for sub in ("windows", "win64", "win32"):
                        if (ano / "bin" / sub).exists():
                            extra.append(str(ano / "bin" / sub))
    else:
        prefixo = os.environ.get("PREFIX", "/usr")
        for raiz in [Path(prefixo) / "share" / "texlive", Path(prefixo) / "opt" / "texlive",
                     Path("/usr/local/texlive"), Path.home() / "texlive"]:
            if raiz.exists():
                for d in sorted(list(raiz.glob("bin/*")) + list(raiz.glob("*/bin/*")), reverse=True):
                    if (d / "pdflatex").exists():
                        extra.append(str(d))
                        break
    return extra


for _p in _caminhos_extra():
    if _p not in os.environ.get("PATH", ""):
        os.environ["PATH"] = os.environ.get("PATH", "") + os.pathsep + _p


def programa(nome):
    return shutil.which(nome)


def info_tex():
    return {n: bool(programa(n)) for n in ("latexmk", "pdflatex", "xelatex", "lualatex",
                                            "bibtex", "biber", "synctex", "perl")}


MOTOR = {"pdflatex": "-pdf", "xelatex": "-xelatex", "lualatex": "-lualatex"}


def compilar(proj: Path, cfg: dict):
    principal = cfg.get("main") or achar_principal(proj)
    if not principal:
        return {"ok": False, "pdf": False, "tempo": 0, "erros": [{
            "arquivo": "", "linha": 0, "msg": "Nenhum arquivo com \\documentclass foi encontrado.",
            "tipo": "geral", "trecho": ""}], "avisos": [], "log": ""}
    motor = cfg.get("compiler", "pdflatex")
    build = proj / ".build"
    build.mkdir(exist_ok=True)
    # espelha as subpastas (necessario para \include de arquivos em subpastas)
    for d in proj.rglob("*"):
        if d.is_dir() and not any(p in OCULTOS for p in d.relative_to(proj).parts):
            (build / d.relative_to(proj)).mkdir(parents=True, exist_ok=True)
    env = dict(os.environ, max_print_line="10000", error_line="254", half_error_line="238")
    base = Path(principal).stem
    t0 = time.time()
    saida = ""
    lmk = programa("latexmk") or ""
    if lmk and (programa("perl") or (E_WINDOWS and "miktex" not in lmk.lower())):
        cmd = ["latexmk", MOTOR.get(motor, "-pdf"), "-f", "-interaction=nonstopmode",
               "-file-line-error", "-synctex=1", "-outdir=.build", principal]
        saida = _rodar(cmd, proj, env)
    else:
        args = [motor, "-interaction=nonstopmode", "-file-line-error", "-synctex=1",
                "-output-directory=.build", principal]
        saida += _rodar(args, proj, env)
        aux = build / (base + ".aux")
        if aux.exists() and "\\bibdata" in aux.read_text(errors="ignore") and programa("bibtex"):
            saida += _rodar(["bibtex", base], build, env)
        saida += _rodar(args, proj, env)
        saida += _rodar(args, proj, env)
    tempo = round(time.time() - t0, 1)
    logp = build / (base + ".log")
    log = logp.read_text(encoding="utf-8", errors="replace") if logp.exists() else saida
    erros, avisos = ler_log(log, proj)
    pdf = build / (base + ".pdf")
    # sem mudancas o latexmk nao regera o PDF: um PDF antigo vale se a compilacao nao teve erros
    tem_pdf = pdf.exists() and (pdf.stat().st_mtime >= t0 - 1 or (not erros and "up-to-date" in saida))
    if tem_pdf:
        try:
            shutil.copy2(pdf, proj / (base + ".pdf"))
        except OSError:
            pass
    if not programa(motor) and not programa("latexmk"):
        erros.insert(0, {"arquivo": "", "linha": 0, "tipo": "semtex", "trecho": "",
                         "msg": "O TeX Live nao foi encontrado neste aparelho. Veja o LEIA-ME, passo de instalacao do TeX Live."})
    return {"ok": tem_pdf and not erros, "pdf": tem_pdf, "tempo": tempo, "erros": erros,
            "avisos": avisos, "principal": principal, "log": log[-60000:]}


def _rodar(cmd, cwd, env):
    try:
        r = subprocess.run(cmd, cwd=str(cwd), env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                           stdin=subprocess.DEVNULL, timeout=1800,
                           creationflags=(0x08000000 if E_WINDOWS else 0))
        return r.stdout.decode("utf-8", errors="replace")
    except subprocess.TimeoutExpired:
        return "\n! A compilacao passou de 30 minutos e foi interrompida.\n"
    except FileNotFoundError:
        return "\n! Programa nao encontrado: %s\n" % cmd[0]


RE_ERRO = re.compile(r"^(\.?/?[^\s:][^:]*\.(?:tex|sty|cls|bib|ltx|def|clo|bbl)):(\d+): (.*)$")


def _rel(arquivo, proj):
    a = arquivo.replace("\\", "/")
    if a.startswith("./"):
        a = a[2:]
    try:
        p = Path(a)
        if p.is_absolute():
            a = p.resolve().relative_to(proj.resolve()).as_posix()
    except (ValueError, OSError):
        pass
    return a


def ler_log(log, proj):
    erros, avisos = [], []
    linhas = log.splitlines()
    for i, l in enumerate(linhas):
        m = RE_ERRO.match(l)
        if m:
            trecho = [l]
            for k in range(i + 1, min(i + 8, len(linhas))):
                trecho.append(linhas[k])
                if linhas[k].startswith("l.") or linhas[k].strip() == "":
                    if linhas[k].startswith("l.") and k + 1 < len(linhas):
                        trecho.append(linhas[k + 1])
                    break
            erros.append({"arquivo": _rel(m.group(1), proj), "linha": int(m.group(2)),
                          "msg": m.group(3).strip(), "tipo": tipo_erro(m.group(3)),
                          "trecho": "\n".join(trecho)})
        elif l.startswith("! ") and not any(e["trecho"].startswith(l) for e in erros):
            if "Emergency stop" in l or "==> Fatal error" in l:
                if erros:
                    continue
            erros.append({"arquivo": "", "linha": 0, "msg": l[2:].strip(), "tipo": tipo_erro(l),
                          "trecho": "\n".join(linhas[i:i + 4])})
        elif "Warning:" in l and ("LaTeX" in l or "Package" in l or "Class" in l):
            txt = l
            k = i + 1
            while k < len(linhas) and linhas[k].startswith("(") and len(txt) < 400:
                txt += " " + linhas[k].strip()
                k += 1
            ml = re.search(r"on input line (\d+)", txt)
            tipo = "citacao" if "Citation" in txt else ("referencia" if "Reference" in txt else "aviso")
            avisos.append({"arquivo": "", "linha": int(ml.group(1)) if ml else 0, "msg": txt.strip(), "tipo": tipo})
        elif l.startswith("Overfull \\hbox") or l.startswith("Underfull \\hbox"):
            ml = re.search(r"at lines? (\d+)", l)
            if l.startswith("Overfull"):
                avisos.append({"arquivo": "", "linha": int(ml.group(1)) if ml else 0, "msg": l.strip(), "tipo": "overfull"})
    vistos, unicos = set(), []
    for e in erros:
        ch = (e["arquivo"], e["linha"], e["msg"])
        if ch not in vistos:
            vistos.add(ch)
            unicos.append(e)
    return unicos[:50], avisos[:200]


def tipo_erro(msg):
    m = msg.lower()
    if "undefined control sequence" in m: return "undefined"
    if "missing $ inserted" in m: return "dolar"
    if ".sty' not found" in m or ".cls' not found" in m: return "pacote"
    if "not found" in m: return "arquivo"
    if "ended by \\end" in m or "\\begin{" in m and "ended" in m: return "ambiente"
    if "runaway argument" in m or "too many }" in m or "missing } inserted" in m or "paragraph ended before" in m: return "chaves"
    if "misplaced alignment tab" in m: return "tab"
    if "unicode character" in m: return "unicode"
    if "option clash" in m: return "clash"
    return "outro"


def achar_principal(proj: Path):
    candidatos = sorted(proj.glob("*.tex"), key=lambda p: (p.name != "main.tex", p.name))
    for p in candidatos:
        try:
            t = p.read_text(encoding="utf-8", errors="ignore")
        except OSError:
            continue
        if re.search(r"^\s*\\documentclass", t, re.M) and "\\begin{document}" in t:
            return p.name
    return None


# ------------------------------------------------------------ Fase 4 ----------------------------

def info_imagem(p: Path):
    """Tamanho natural em pontos (bp), do jeito que o pdfLaTeX calcula (DPI do arquivo; sem DPI = 72)."""
    b = p.read_bytes()[:400000]
    w = h = 0
    dx = dy = 72.0
    if b[:8] == b"\x89PNG\r\n\x1a\n":
        import struct
        w, h = struct.unpack(">II", b[16:24])
        i = 8
        while i + 8 < len(b):
            n, tipo = struct.unpack(">I4s", b[i:i + 8])
            if tipo == b"pHYs":
                px, py, un = struct.unpack(">IIB", b[i + 8:i + 17])
                if un == 1 and px and py:
                    dx, dy = px * 0.0254, py * 0.0254
                break
            if tipo == b"IDAT":
                break
            i += 12 + n
    elif b[:2] == b"\xff\xd8":
        import struct
        i = 2
        while i + 4 < len(b):
            if b[i] != 0xFF:
                i += 1
                continue
            m = b[i + 1]
            n = struct.unpack(">H", b[i + 2:i + 4])[0]
            if m == 0xE0 and b[i + 4:i + 9] == b"JFIF\x00":
                un, x, y = b[i + 11], *struct.unpack(">HH", b[i + 12:i + 16])
                if un == 1 and x and y:
                    dx, dy = float(x), float(y)
                elif un == 2 and x and y:
                    dx, dy = x * 2.54, y * 2.54
            if m in (0xC0, 0xC1, 0xC2, 0xC3, 0xC5, 0xC6, 0xC7, 0xC9, 0xCA, 0xCB, 0xCD, 0xCE, 0xCF):
                h, w = struct.unpack(">HH", b[i + 5:i + 9])
                break
            i += 2 + n
    else:
        return None
    return {"px": [w, h], "dpi": [round(dx, 2), round(dy, 2)], "bp": [round(w * 72 / dx, 3), round(h * 72 / dy, 3)]}


DOI_URL = os.environ.get("BANCADA_DOI_URL", "https://doi.org/")


def buscar_doi(doi):
    import urllib.request
    doi = re.sub(r"^(https?://(dx\.)?doi\.org/|doi:\s*)", "", (doi or "").strip(), flags=re.I)
    if not re.match(r"^10\.\d{4,9}/\S+$", doi):
        raise ValueError("Isso não parece um DOI (exemplo: 10.1364/OL.11.000288).")
    req = urllib.request.Request(DOI_URL + urllib.parse.quote(doi, safe="/:;()"), headers={
        "Accept": "application/x-bibtex; charset=utf-8", "User-Agent": "BancadaTeX/" + VERSAO})
    try:
        with urllib.request.urlopen(req, timeout=25) as r:
            bib = r.read().decode("utf-8", errors="replace").strip()
    except Exception as e:  # noqa
        if "404" in str(e):
            raise ValueError("DOI não encontrado.")
        raise ValueError("Não consegui buscar o DOI (sem internet?): %s" % e)
    if not bib.startswith("@"):
        raise ValueError("O serviço de DOI não devolveu um BibTeX.")
    return doi, formatar_bibtex(bib)


def formatar_bibtex(bib):
    m = re.match(r"@(\w+)\s*\{\s*([^,\s]+)\s*,(.*)\}\s*$", bib, re.S)
    if not m:
        return bib + "\n"
    tipo, chave, corpo = m.groups()
    campos, i, n = [], 0, len(corpo)
    while i < n:
        mm = re.compile(r"\s*([A-Za-z_-]+)\s*=\s*").match(corpo, i)
        if not mm:
            break
        nome, i = mm.group(1).lower(), mm.end()
        if i < n and corpo[i] == "{":
            prof, j = 0, i
            while j < n:
                if corpo[j] == "{": prof += 1
                elif corpo[j] == "}":
                    prof -= 1
                    if prof == 0: break
                j += 1
            valor, i = corpo[i:j + 1], j + 1
        elif i < n and corpo[i] == '"':
            j = corpo.index('"', i + 1)
            valor, i = corpo[i:j + 1], j + 1
        else:
            mm2 = re.compile(r"[^,}]+").match(corpo, i)
            valor, i = mm2.group(0).strip(), mm2.end()
        campos.append((nome, valor))
        while i < n and corpo[i] in " ,\n\t": i += 1
    larg = max([len(c) for c, _ in campos] + [4])
    return "@%s{%s,\n%s\n}\n" % (tipo.lower(), chave, ",\n".join("  %s = %s" % (c.ljust(larg), v) for c, v in campos))


def adicionar_doi(proj: Path, doi_txt, bib_rel=None):
    doi, entrada = buscar_doi(doi_txt)
    chave = re.match(r"@\w+\{([^,]+),", entrada).group(1)
    bibs = sorted(p.relative_to(proj).as_posix() for p in proj.rglob("*.bib") if not any(x.startswith(".") for x in p.relative_to(proj).parts))
    alvo = bib_rel or (bibs[0] if bibs else "referencias.bib")
    p = seguro(proj, alvo)
    atual = p.read_text(encoding="utf-8", errors="ignore") if p.exists() else ""
    if doi.lower() in atual.lower():
        m = re.search(r"@\w+\{([^,]+),[^@]*?" + re.escape(doi), atual, re.I | re.S)
        return {"chave": m.group(1) if m else chave, "arquivo": alvo, "ja_existia": True, "entrada": ""}
    base, k = chave, 1
    while re.search(r"@\w+\{" + re.escape(chave) + r",", atual):
        k += 1
        chave = "%s_%d" % (base, k)
    entrada = entrada.replace("{" + base + ",", "{" + chave + ",", 1)
    p.write_text(atual.rstrip() + ("\n\n" if atual.strip() else "") + entrada, encoding="utf-8")
    return {"chave": chave, "arquivo": alvo, "ja_existia": False, "entrada": entrada}


HIST_EXT = {".tex", ".bib", ".sty", ".cls", ".bst", ".txt", ".md", ".csv", ".dat", ".tikz", ".json"}


def _arquivos_texto(proj: Path):
    for p in sorted(proj.rglob("*")):
        rel = p.relative_to(proj)
        if p.is_file() and p.suffix.lower() in HIST_EXT and not any(x.startswith(".") for x in rel.parts):
            yield rel.as_posix(), p


def _hist_indice(proj):
    try:
        return json.loads((proj / ".historico" / "indice.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return []


def salvar_versao(proj: Path, nome="", auto=False):
    import hashlib
    arqs = list(_arquivos_texto(proj))
    h = hashlib.md5()
    for rel, p in arqs:
        h.update(rel.encode()); h.update(p.read_bytes())
    hs = h.hexdigest()
    ind = _hist_indice(proj)
    if ind and ind[-1].get("hash") == hs:
        if not auto and nome and not ind[-1].get("nome"):
            ind[-1]["nome"] = nome
            (proj / ".historico" / "indice.json").write_text(json.dumps(ind, ensure_ascii=False, indent=1), encoding="utf-8")
        return None
    if auto and ind and time.time() - ind[-1]["quando"] < 600:
        return None
    d = proj / ".historico"
    d.mkdir(exist_ok=True)
    vid = time.strftime("%Y%m%d-%H%M%S")
    with zipfile.ZipFile(d / (vid + ".zip"), "w", zipfile.ZIP_DEFLATED) as z:
        for rel, p in arqs:
            z.write(p, rel)
    ind.append({"id": vid, "quando": time.time(), "nome": nome, "auto": auto, "hash": hs, "aparelho": APARELHO, "arquivos": len(arqs)})
    autos = [v for v in ind if v.get("auto") and not v.get("nome")]
    for v in autos[:-40]:
        ind.remove(v)
        try:
            (d / (v["id"] + ".zip")).unlink()
        except OSError:
            pass
    (d / "indice.json").write_text(json.dumps(ind, ensure_ascii=False, indent=1), encoding="utf-8")
    return vid


def _ler_versao(proj, vid):
    if not re.match(r"^\d{8}-\d{6}$", vid or ""):
        raise ValueError("versão inválida")
    with zipfile.ZipFile(proj / ".historico" / (vid + ".zip")) as z:
        return {n: z.read(n).decode("utf-8", errors="replace") for n in z.namelist()}


def diff_versao(proj, vid):
    import difflib
    antigo = _ler_versao(proj, vid)
    atual = {rel: p.read_text(encoding="utf-8", errors="replace") for rel, p in _arquivos_texto(proj)}
    res = []
    for rel in sorted(set(antigo) | set(atual)):
        a, b = antigo.get(rel), atual.get(rel)
        if a == b:
            continue
        linhas = list(difflib.unified_diff((a or "").splitlines(), (b or "").splitlines(), "versão", "atual", lineterm="", n=2))
        res.append({"arquivo": rel, "estado": "novo" if a is None else ("apagado" if b is None else "alterado"),
                    "diff": "\n".join(linhas[2:])[:60000]})
    return res


def restaurar_versao(proj, vid, arquivo=None, antigo=None):
    antigo = antigo if antigo is not None else _ler_versao(proj, vid)
    salvar_versao(proj, "antes de restaurar " + vid)
    alvo = [arquivo] if arquivo else list(antigo)
    for rel in alvo:
        if rel in antigo:
            p = seguro(proj, rel)
            p.parent.mkdir(parents=True, exist_ok=True)
            p.write_text(antigo[rel], encoding="utf-8")
    return {"restaurados": alvo}


def latexdiff_versao(proj, cfg, vid):
    return latexdiff_textos(proj, cfg, _ler_versao(proj, vid))


def latexdiff_textos(proj, cfg, antigo):
    if not programa("latexdiff"):
        raise ValueError("O latexdiff não foi encontrado (ele vem no TeX Live completo).")
    principal = cfg.get("main") or achar_principal(proj)
    tmp = proj / ".build" / "latexdiff"
    shutil.rmtree(tmp, ignore_errors=True)
    for rel, txt in antigo.items():
        p = tmp / "antigo" / rel
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(txt, encoding="utf-8")
    if principal not in antigo:
        raise ValueError("Essa versão não tem o arquivo principal (%s)." % principal)
    r = subprocess.run(["latexdiff", "--encoding=utf8", "--flatten", str(tmp / "antigo" / principal), principal],
                       cwd=str(proj), stdout=subprocess.PIPE, stderr=subprocess.PIPE, stdin=subprocess.DEVNULL, timeout=600,
                       creationflags=(0x08000000 if E_WINDOWS else 0))
    if r.returncode != 0 or not r.stdout:
        raise ValueError("O latexdiff falhou: " + r.stderr.decode("utf-8", "replace")[-600:])
    (tmp / "diferencas.tex").write_bytes(r.stdout)
    motor = cfg.get("compiler", "pdflatex")
    env = dict(os.environ, max_print_line="10000",
               TEXINPUTS=str(proj) + os.pathsep, BIBINPUTS=str(proj) + os.pathsep, BSTINPUTS=str(proj) + os.pathsep)
    lmk = programa("latexmk") or ""
    if lmk and (programa("perl") or (E_WINDOWS and "miktex" not in lmk.lower())):
        _rodar(["latexmk", MOTOR.get(motor, "-pdf"), "-f", "-interaction=nonstopmode", "-file-line-error", "diferencas.tex"], tmp, env)
    else:
        for _ in range(2):
            _rodar([motor, "-interaction=nonstopmode", "diferencas.tex"], tmp, env)
    pdf = tmp / "diferencas.pdf"
    log = (tmp / "diferencas.log").read_text(encoding="utf-8", errors="replace") if (tmp / "diferencas.log").exists() else ""
    erros, _ = ler_log(log, proj)
    return {"ok": pdf.exists(), "erros": erros[:3]}


def previa_standalone(proj, cfg, codigo, preambulo):
    """Compila um trecho (chemfig, TikZ, pgfplots) num documento standalone e devolve o PDF."""
    tmp = proj / ".build" / "previa"
    shutil.rmtree(tmp, ignore_errors=True)
    tmp.mkdir(parents=True)
    doc = "\\documentclass[border=6pt]{standalone}\n\\usepackage[utf8]{inputenc}\n\\usepackage[T1]{fontenc}\n%s\n\\begin{document}\n%s\n\\end{document}\n" % (preambulo or "", codigo or "")
    (tmp / "previa.tex").write_text(doc, encoding="utf-8")
    motor = cfg.get("compiler", "pdflatex")
    env = dict(os.environ, max_print_line="10000", TEXINPUTS=str(proj) + os.pathsep)
    saida = _rodar([motor, "-interaction=nonstopmode", "-file-line-error", "previa.tex"], tmp, env)
    pdf = tmp / "previa.pdf"
    log = (tmp / "previa.log").read_text(encoding="utf-8", errors="replace") if (tmp / "previa.log").exists() else saida
    erros, _ = ler_log(log, proj)
    if pdf.exists() and not erros:
        return pdf.read_bytes(), None
    return None, (erros[0]["msg"] if erros else "A prévia não compilou.")


def contar_palavras(proj, cfg):
    principal = cfg.get("main") or achar_principal(proj)
    if not principal:
        raise ValueError("Sem arquivo principal.")
    if programa("texcount"):
        r = subprocess.run(["texcount", "-merge", "-utf8", "-sum", "-sub=section", "-nocol", principal], cwd=str(proj),
                           stdout=subprocess.PIPE, stderr=subprocess.STDOUT, stdin=subprocess.DEVNULL, timeout=120,
                           creationflags=(0x08000000 if E_WINDOWS else 0))
        txt = r.stdout.decode("utf-8", "replace")
        m = re.search(r"Sum count:\s*(\d+)", txt) or re.search(r"Words in text:\s*(\d+)", txt)
        secoes = []
        for mm in re.finditer(r"^\s*(\d+)\+(\d+)\+(\d+) \(\d+/\d+/\d+/\d+\)\s+(Section|Subsection|Chapter|Part)[^:]*:\s*(.*)$", txt, re.M):
            secoes.append({"titulo": mm.group(5).strip(), "palavras": int(mm.group(1)) + int(mm.group(2)) + int(mm.group(3)), "tipo": mm.group(4)})
        return {"total": int(m.group(1)) if m else None, "secoes": secoes, "bruto": txt[-6000:], "ferramenta": "texcount"}
    tot = 0
    for rel, p in _arquivos_texto(proj):
        if rel.endswith(".tex"):
            t = re.sub(r"(?<!\\)%.*", "", p.read_text(encoding="utf-8", errors="ignore"))
            t = re.sub(r"\\[a-zA-Z@]+\*?(\[[^\]]*\])?", " ", t)
            tot += len(re.findall(r"[A-Za-zÀ-ÿ0-9]+", t))
    return {"total": tot, "secoes": [], "bruto": "", "ferramenta": "estimativa"}


def synctex_edit(proj, base, pagina, x, y):
    pdf = (proj / ".build" / (base + ".pdf")).resolve()
    out = _rodar(["synctex", "edit", "-o", "%s:%s:%s:%s" % (pagina, x, y, pdf)], proj, os.environ)
    m1 = re.search(r"^Input:(.*)$", out, re.M)
    m2 = re.search(r"^Line:(\d+)", out, re.M)
    if not (m1 and m2):
        return None
    arq = os.path.normpath(m1.group(1).strip())
    try:
        arq = Path(arq).resolve().relative_to(proj.resolve()).as_posix()
    except ValueError:
        arq = _rel(m1.group(1).strip(), proj)
    return {"arquivo": arq, "linha": int(m2.group(1))}


def synctex_view(proj, base, arquivo, linha):
    pdf = (proj / ".build" / (base + ".pdf")).resolve()
    for nome in ("./" + arquivo, arquivo, str((proj / arquivo).resolve())):
        out = _rodar(["synctex", "view", "-i", "%s:0:%s" % (linha, nome), "-o", str(pdf)], proj, os.environ)
        res = []
        for bloco in out.split("Output:")[1:]:
            d = dict(re.findall(r"^(\w+):([-\d.]+)$", bloco, re.M))
            if "Page" in d:
                res.append({k: float(v) for k, v in d.items()})
        if res:
            r = res[0]
            return {"pagina": int(r["Page"]), "x": r.get("h", 0), "y": r.get("v", 0) - r.get("H", 0),
                    "w": r.get("W", 0), "h": r.get("H", 12)}
    return None

# ------------------------------------------------------------ Projetos -------------------------

def seguro(base: Path, rel: str) -> Path:
    rel = urllib.parse.unquote(rel or "").replace("\\", "/").lstrip("/")
    p = (base / rel).resolve()
    if p != base.resolve() and base.resolve() not in p.parents:
        raise PermissionError("caminho fora do projeto")
    return p


def nome_valido(n):
    n = (n or "").strip()
    if not n or n in (".", "..") or re.search(r'[<>:"/\\|?*\x00-\x1f]', n):
        raise ValueError("Nome invalido: evite / \\ : * ? \" < > |")
    return n


def ler_estado():
    try:
        return json.loads(ESTADO.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {"recentes": []}


def gravar_estado(e):
    ESTADO.parent.mkdir(parents=True, exist_ok=True)
    tmp = ESTADO.with_suffix(".tmp")
    tmp.write_text(json.dumps(e, ensure_ascii=False, indent=1), encoding="utf-8")
    os.replace(tmp, ESTADO)


def cfg_projeto(proj: Path):
    try:
        c = json.loads((proj / ".bancada.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        c = {}
    c.setdefault("compiler", "pdflatex")
    if not c.get("main") or not (proj / c["main"]).exists():
        c["main"] = achar_principal(proj)
    return c


def gravar_cfg(proj, c):
    (proj / ".bancada.json").write_text(json.dumps(c, ensure_ascii=False, indent=1), encoding="utf-8")


def listar_projetos():
    PROJETOS.mkdir(parents=True, exist_ok=True)
    pastas = []
    for pasta in sorted([p for p in PROJETOS.iterdir() if p.is_dir() and not p.name.startswith(".")], key=lambda p: p.name.lower()):
        projs = []
        for pr in sorted([p for p in pasta.iterdir() if p.is_dir() and not p.name.startswith(".")], key=lambda p: p.name.lower()):
            mt = max([f.stat().st_mtime for f in pr.glob("*.tex")] + [pr.stat().st_mtime])
            c = cfg_projeto(pr)
            projs.append({"nome": pr.name, "pasta": pasta.name, "modificado": mt,
                          "compilador": c.get("compiler"), "principal": c.get("main"), "classe": classe_doc(pr, c),
                          "compartilhado": (c.get("coedicao") or {}).get("repo")})
        pastas.append({"nome": pasta.name, "projetos": projs})
    est = ler_estado()
    rec = [r for r in est.get("recentes", []) if (PROJETOS / r["pasta"] / r["nome"]).exists()][:5]
    return {"pastas": pastas, "recentes": rec}


def classe_doc(pr, c):
    try:
        t = (pr / c["main"]).read_text(encoding="utf-8", errors="ignore")[:4000]
        m = re.search(r"\\documentclass(?:\[[^\]]*\])?\{([^}]+)\}", t)
        return m.group(1) if m else ""
    except (OSError, TypeError, KeyError):
        return ""


def criar_projeto(pasta, nome, modelo, arquivos=None):
    pasta, nome = nome_valido(pasta), nome_valido(nome)
    destino = PROJETOS / pasta / nome
    if destino.exists():
        raise ValueError("Ja existe um projeto com esse nome nessa pasta.")
    if arquivos is not None:
        destino.mkdir(parents=True)
        for rel, txt in arquivos.items():
            alvo = seguro(destino, rel)
            if rel.endswith("/"):
                alvo.mkdir(parents=True, exist_ok=True)
                continue
            alvo.parent.mkdir(parents=True, exist_ok=True)
            alvo.write_text(txt, encoding="utf-8")
        return {"pasta": pasta, "nome": nome}
    modelo = modelo or "branco"
    if modelo.startswith("meu:"):
        origem = seguro(MEUS_MODELOS, nome_valido(modelo[4:]))
    else:
        origem = MODELOS / modelo
    if not origem.is_dir():
        raise ValueError("Modelo nao encontrado.")
    shutil.copytree(origem, destino, ignore=shutil.ignore_patterns(".build", ".git"))
    for g in destino.rglob(".gitkeep"):
        g.unlink()
    return {"pasta": pasta, "nome": nome}


def listar_modelos():
    meus = []
    if MEUS_MODELOS.exists():
        for d in sorted(MEUS_MODELOS.iterdir(), key=lambda p: p.name.lower()):
            if d.is_dir() and not d.name.startswith("."):
                c = cfg_projeto(d)
                meus.append({"nome": d.name, "principal": c.get("main"), "classe": classe_doc(d, c), "criado": d.stat().st_mtime})
    return {"embutidos": EMBUTIDOS, "meus": meus}


def salvar_como_modelo(pasta, nome, modelo):
    origem = seguro(PROJETOS, nome_valido(pasta) + "/" + nome_valido(nome))
    destino = MEUS_MODELOS / nome_valido(modelo)
    if destino.exists():
        raise ValueError("Ja existe um modelo com esse nome.")
    base = Path(cfg_projeto(origem).get("main") or "main.tex").stem
    shutil.copytree(origem, destino, ignore=shutil.ignore_patterns(".build", ".git", base + ".pdf", "*.tmp~"))
    return {"nome": destino.name}


def importar_zip(nome, dados: bytes):
    nome = nome_valido(nome)
    destino = MEUS_MODELOS / nome
    if destino.exists():
        raise ValueError("Ja existe um modelo com esse nome.")
    try:
        z = zipfile.ZipFile(io.BytesIO(dados))
    except zipfile.BadZipFile:
        raise ValueError("O arquivo enviado nao e um .zip valido.")
    tmp = MEUS_MODELOS / (".importando-%d" % time.time())
    tmp.mkdir(parents=True)
    try:
        for m in z.infolist():
            n = m.filename.replace("\\", "/")
            if n.startswith("__MACOSX/") or n.endswith(".DS_Store") or m.is_dir():
                continue
            alvo = seguro(tmp, n)
            alvo.parent.mkdir(parents=True, exist_ok=True)
            with z.open(m) as fo, open(alvo, "wb") as fd:
                shutil.copyfileobj(fo, fd)
        raiz = tmp
        if not achar_principal(raiz):
            cands = [p.parent for p in sorted(tmp.rglob("*.tex"), key=lambda p: len(p.parts))
                     if re.search(r"^\s*\\documentclass", p.read_text(encoding="utf-8", errors="ignore"), re.M)
                     and "\\begin{document}" in p.read_text(encoding="utf-8", errors="ignore")]
            if not cands:
                raise ValueError("Nao encontrei no .zip um arquivo .tex com \\documentclass e \\begin{document}.")
            raiz = cands[0]
        shutil.move(str(raiz), str(destino))
        return {"nome": nome, "principal": achar_principal(destino)}
    finally:
        if tmp.exists():
            shutil.rmtree(tmp, ignore_errors=True)


def buscar_global(q):
    res = []
    q = (q or "").strip()
    if len(q) < 2 or not PROJETOS.exists():
        return res
    rx = re.compile(re.escape(q), re.I)
    for pasta in sorted(PROJETOS.iterdir()):
        if not pasta.is_dir() or pasta.name.startswith("."):
            continue
        for pr in sorted(pasta.iterdir()):
            if not pr.is_dir() or pr.name.startswith("."):
                continue
            if rx.search(pr.name):
                res.append({"pasta": pasta.name, "nome": pr.name, "arquivo": "", "linha": 0, "texto": "(nome do projeto)"})
            for r in buscar(pr, q)[:30]:
                res.append(dict(r, pasta=pasta.name, nome=pr.name))
                if len(res) >= 200:
                    return res
    return res


def arvore(proj: Path):
    itens = []

    def anda(d, prof=0):
        if prof > 15:
            return
        try:
            filhos = sorted(d.iterdir(), key=lambda p: (p.is_file(), p.name.lower()))
        except OSError:
            return
        for p in filhos:
            if p.name in OCULTOS or p.name.startswith(".") or p.name.endswith(".tmp~"):
                continue
            itens.append({"caminho": p.relative_to(proj).as_posix(), "pasta": p.is_dir(),
                          "tamanho": p.stat().st_size if p.is_file() else 0})
            if p.is_dir():
                anda(p, prof + 1)
    anda(proj)
    return itens


RE_INPUT = re.compile(r"\\(?:input|include|subfile)\{([^}]+)\}")
RE_SECAO = re.compile(r"\\(part|chapter|section|subsection|subsubsection|paragraph)\*?(?:\[[^\]]*\])?\{([^}]*)\}")
RE_LABEL = re.compile(r"\\label\{([^}]+)\}")


def simbolos(proj: Path, cfg):
    estrutura, rotulos, pacotes, visitados = [], [], [], set()

    def visita(rel, prof=0):
        if prof > 12:
            return
        p = proj / rel
        if not p.exists() and not rel.endswith(".tex"):
            rel += ".tex"
            p = proj / rel
        if rel in visitados or not p.exists():
            return
        visitados.add(rel)
        try:
            linhas = p.read_text(encoding="utf-8", errors="ignore").splitlines()
        except OSError:
            return
        for n, l in enumerate(linhas, 1):
            sem_coment = re.sub(r"(?<!\\)%.*$", "", l)
            for m in RE_SECAO.finditer(sem_coment):
                estrutura.append({"nivel": m.group(1), "titulo": m.group(2), "arquivo": rel, "linha": n})
            for m in re.finditer(r"\\usepackage(?:\[[^\]]*\])?\{([^}]+)\}", sem_coment):
                pacotes.extend(x.strip() for x in m.group(1).split(","))
            for m in RE_INPUT.finditer(sem_coment):
                visita(m.group(1).strip(), prof + 1)

    if cfg.get("main"):
        visita(cfg["main"])
    for p in proj.rglob("*.tex"):
        rel = p.relative_to(proj).as_posix()
        if rel.startswith("."):
            continue
        try:
            for n, l in enumerate(p.read_text(encoding="utf-8", errors="ignore").splitlines(), 1):
                for m in RE_LABEL.finditer(re.sub(r"(?<!\\)%.*$", "", l)):
                    rotulos.append({"chave": m.group(1), "arquivo": rel, "linha": n})
        except OSError:
            pass
    siglas = []
    for p in proj.rglob("*.tex"):
        if any(x.startswith(".") for x in p.relative_to(proj).parts):
            continue
        try:
            for m in re.finditer(r"\\(?:acrodef|acro|newacro)\{([^}]+)\}(?:\[([^\]]*)\])?\{([^}]*)\}", p.read_text(encoding="utf-8", errors="ignore")):
                siglas.append({"sigla": m.group(1), "curta": m.group(2) or m.group(1), "longa": m.group(3), "arquivo": p.relative_to(proj).as_posix()})
        except OSError:
            pass
    citas = []
    for b in proj.rglob("*.bib"):
        if any(x.startswith(".") for x in b.relative_to(proj).parts):
            continue
        try:
            t = b.read_text(encoding="utf-8", errors="ignore")
        except OSError:
            continue
        for m in re.finditer(r"@(\w+)\s*\{\s*([^,\s]+)\s*,", t):
            if m.group(1).lower() in ("string", "comment", "preamble"):
                continue
            corpo = t[m.end():m.end() + 2500]
            def campo(nome):
                mm = re.search(r"\b" + nome + r"\s*=\s*[{\"]((?:[^{}\"]|\{[^{}]*\})*)[}\"]", corpo, re.I)
                if not mm:
                    mm = re.search(r"\b" + nome + r"\s*=\s*(\d+)", corpo, re.I)
                return re.sub(r"[{}]", "", mm.group(1)).strip() if mm else ""
            citas.append({"chave": m.group(2), "titulo": campo("title"), "autor": campo("author"),
                          "ano": campo("year"), "arquivo": b.relative_to(proj).as_posix()})
    return {"estrutura": estrutura, "rotulos": rotulos, "citacoes": citas, "pacotes": sorted(set(pacotes)), "siglas": siglas}


def buscar(proj: Path, q, maiusc=False):
    res = []
    if not q:
        return res
    rx = re.compile(re.escape(q), 0 if maiusc else re.I)
    for p in sorted(proj.rglob("*")):
        rel = p.relative_to(proj)
        if not p.is_file() or p.suffix.lower() not in TEXTO or any(x.startswith(".") for x in rel.parts):
            continue
        try:
            for n, l in enumerate(p.read_text(encoding="utf-8", errors="ignore").splitlines(), 1):
                if rx.search(l):
                    res.append({"arquivo": rel.as_posix(), "linha": n, "texto": l.strip()[:200]})
                    if len(res) >= 500:
                        return res
        except OSError:
            pass
    return res

# ------------------------------------------------------------- HTTP -----------------------------

class Manipulador(BaseHTTPRequestHandler):
    server_version = "BancadaTeX/" + VERSAO
    protocol_version = "HTTP/1.1"

    def log_message(self, fmt, *args):
        if os.environ.get("BANCADA_DEBUG"):
            sys.stderr.write("%s - %s\n" % (self.address_string(), fmt % args))

    # utilidades
    def _envia(self, codigo, corpo=b"", tipo="application/json", extra=None):
        if isinstance(corpo, (dict, list)):
            corpo = json.dumps(corpo, ensure_ascii=False).encode("utf-8")
        elif isinstance(corpo, str):
            corpo = corpo.encode("utf-8")
        self.send_response(codigo)
        self.send_header("Content-Type", tipo)
        self.send_header("Content-Length", str(len(corpo)))
        self.send_header("Cache-Control", "no-store")
        for k, v in (extra or {}).items():
            self.send_header(k, v)
        if REINICIAR.is_set():
            self.send_header("Connection", "close")  # o proximo pedido ja vai para a versao nova
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(corpo)

    def _json(self):
        b = self._corpo()
        return json.loads(b.decode("utf-8") or "{}") if b else {}

    def _corpo(self):
        # le o corpo uma unica vez; se a rota nao o usar, ele e descartado no fim (evita sujar a conexao keep-alive)
        if getattr(self, "_lido", None) is None:
            n = int(self.headers.get("Content-Length") or 0)
            self._lido = self.rfile.read(n) if n else b""
        return self._lido

    def _projeto(self, partes):
        pasta, nome = urllib.parse.unquote(partes[0]), urllib.parse.unquote(partes[1])
        p = seguro(PROJETOS, pasta + "/" + nome)
        if not p.is_dir():
            raise FileNotFoundError("Projeto nao encontrado")
        return p

    def do_HEAD(self):
        self.do_GET()

    def do_GET(self):
        self._trata("GET")

    def do_POST(self):
        self._trata("POST")

    def do_PUT(self):
        self._trata("PUT")

    def _trata(self, metodo):
        self._lido = None
        try:
            self._corpo()
            # outra pagina aberta no navegador nao pode mandar na Bancada
            origem = self.headers.get("Origin")
            if metodo != "GET" and origem and origem not in ("http://localhost:%d" % PORTA, "http://127.0.0.1:%d" % PORTA):
                raise PermissionError("Pedido recusado.")
            url = urllib.parse.urlparse(self.path)
            q = {k: v[0] for k, v in urllib.parse.parse_qs(url.query).items()}
            caminho = url.path
            if caminho.startswith("/api/"):
                return self._api(metodo, caminho[5:].strip("/").split("/"), q)
            if caminho == "/" and "state" in q and ("code" in q or "error" in q):
                return self._oauth(q)
            return self._estatico(caminho)
        except PermissionError as e:
            self._envia(403, {"erro": str(e)})
        except FileNotFoundError as e:
            self._envia(404, {"erro": str(e) or "nao encontrado"})
        except ValueError as e:
            self._envia(400, {"erro": str(e)})
        except Exception as e:  # noqa
            traceback.print_exc()
            self._envia(500, {"erro": "Erro interno: %s" % e})

    def _oauth(self, q):
        try:
            email = SINC.callback(q)
            SINCRONIA.escolher("drive")
            msg, ok = "Conta %s conectada. A sincronização está ligada." % email, True
        except ErroSync as e:
            msg, ok = str(e), False
        html = ("<!doctype html><meta charset=utf-8><meta name=viewport content='width=device-width'>"
                "<title>Bancada TeX</title><body style='font-family:system-ui,sans-serif;background:#E9EBEE;display:flex;"
                "align-items:center;justify-content:center;height:100vh;margin:0'><div style='background:#fff;border-radius:14px;"
                "padding:28px;max-width:420px;text-align:center'><h2 style='margin:0 0 10px;color:%s'>%s</h2><p>%s</p>"
                "<p><a href='/' style='color:#0B4D47'>Voltar à Bancada TeX</a></p></div><script>try{new BroadcastChannel('bancada-tex')"
                ".postMessage({tipo:'sync-login',ok:%s})}catch(e){};setTimeout(function(){window.close()},1500)</script>"
                % ("#0B4D47" if ok else "#B42318", "Pronto!" if ok else "Não foi possível entrar", msg, "true" if ok else "false"))
        self._envia(200, html, "text/html; charset=utf-8")

    def _estatico(self, caminho):
        if caminho in ("", "/"):
            caminho = "/index.html"
        p = seguro(ESTATICO, caminho)
        if not p.is_file():
            raise FileNotFoundError(caminho)
        tipo = TIPOS.get(p.suffix.lower(), "application/octet-stream")
        extra = {"Cache-Control": "no-cache"}
        if caminho == "/sw.js":
            extra["Service-Worker-Allowed"] = "/"
        self._envia(200, p.read_bytes(), tipo, extra)

    def _api(self, metodo, partes, q):
        r = partes[0]
        if r == "info" and metodo == "GET":
            return self._envia(200, {"versao": VERSAO, "dados": str(DADOS), "aparelho": APARELHO,
                                     "sistema": platform.system(), "tex": info_tex()})
        if r == "projetos":
            if metodo == "GET":
                return self._envia(200, listar_projetos())
            d = self._json()
            acao = d.get("acao")
            if acao == "criar":
                return self._envia(200, criar_projeto(d.get("pasta") or "Geral", d.get("nome"), d.get("modelo"), d.get("arquivos")))
            if acao == "nova-pasta":
                (PROJETOS / nome_valido(d.get("nome"))).mkdir(parents=True, exist_ok=True)
                return self._envia(200, {"ok": True})
            if acao in ("renomear", "mover", "apagar"):
                origem = seguro(PROJETOS, nome_valido(d["pasta"]) + "/" + nome_valido(d["nome"]))
                if not origem.is_dir():
                    raise FileNotFoundError("Projeto nao encontrado")
                if acao == "apagar":
                    LIXEIRA.mkdir(parents=True, exist_ok=True)
                    shutil.move(str(origem), str(LIXEIRA / ("%s__%s__%d" % (d["pasta"], d["nome"], time.time()))))
                else:
                    novo_p = nome_valido(d.get("paraPasta") or d["pasta"])
                    novo_n = nome_valido(d.get("paraNome") or d["nome"])
                    destino = PROJETOS / novo_p / novo_n
                    if destino.exists():
                        raise ValueError("Ja existe um projeto com esse nome no destino.")
                    destino.parent.mkdir(parents=True, exist_ok=True)
                    shutil.move(str(origem), str(destino))
                est = ler_estado()
                est["recentes"] = [x for x in est.get("recentes", []) if not (x["pasta"] == d["pasta"] and x["nome"] == d["nome"])]
                gravar_estado(est)
                return self._envia(200, {"ok": True})
            if acao == "apagar-pasta":
                p = seguro(PROJETOS, nome_valido(d["nome"]))
                if any(p.iterdir()):
                    raise ValueError("A pasta nao esta vazia.")
                p.rmdir()
                return self._envia(200, {"ok": True})
            raise ValueError("acao desconhecida")
        if r == "modelos":
            if metodo == "GET":
                return self._envia(200, listar_modelos())
            if metodo == "PUT" and len(partes) > 1 and partes[1] == "importar":
                return self._envia(200, importar_zip(q.get("nome", ""), self._corpo()))
            d = self._json()
            if d.get("acao") == "salvar-projeto":
                return self._envia(200, salvar_como_modelo(d["pasta"], d["nome"], d["modelo"]))
            if d.get("acao") == "apagar":
                origem = seguro(MEUS_MODELOS, nome_valido(d["nome"]))
                LIXEIRA.mkdir(parents=True, exist_ok=True)
                shutil.move(str(origem), str(LIXEIRA / ("modelo__%s__%d" % (origem.name, time.time()))))
                return self._envia(200, {"ok": True})
            raise ValueError("acao desconhecida")
        if r == "titikz":
            return titikz_srv.rota(self, metodo, partes[1:], q)
        if r == "buscar":
            return self._envia(200, {"resultados": buscar_global(q.get("q", ""))})
        if r == "quimica":
            try:
                return self._envia(200, quimica.buscar_pubchem(q.get("q", "")))
            except quimica.ErroQuimica as e:
                raise ValueError(str(e))
        if r == "sync":
            if metodo == "GET":
                return self._envia(200, SINCRONIA.resumo())
            d = self._json()
            try:
                if d.get("acao") == "login":
                    return self._envia(200, {"url": SINC.url_login(d.get("client_id"), d.get("client_secret"))})
                if d.get("acao") == "agora":
                    return self._envia(200, SINCRONIA.sincronizar())
                if d.get("acao") == "pedir":
                    return self._envia(200, SINCRONIA.nuvem.pedir())
                if d.get("acao") == "verificar":
                    return self._envia(200, SINCRONIA.nuvem.verificar())
                if d.get("acao") == "via":
                    SINCRONIA.escolher(d.get("via"))
                    return self._envia(200, SINCRONIA.resumo())
                if d.get("acao") == "desligar":
                    SINCRONIA.desligar()
                    return self._envia(200, {"ok": True})
            except ErroSync as e:
                raise ValueError(str(e))
            raise ValueError("acao desconhecida")
        if r == "atualizacao":
            try:
                if metodo == "GET":
                    v = atualizacao.procurar(VERSAO)
                    return self._envia(200, {"atual": VERSAO, "versao": v["versao"], "nova": v["nova"]})
                nova = atualizacao.instalar(AQUI, VERSAO)
            except atualizacao.ErroAtualizacao as e:
                raise ValueError(str(e))
            self._envia(200, {"versao": nova})
            REINICIAR.set()
            return None
        if r == "github":
            if metodo == "GET":
                return self._envia(200, COED.resumo())
            d = self._json()
            a = d.get("acao")
            try:
                if a == "dispositivo":
                    return self._envia(200, COED.iniciar_dispositivo(d.get("client_id")))
                if a == "verificar":
                    return self._envia(200, COED.verificar_dispositivo())
                if a == "token":
                    return self._envia(200, COED.entrar_token(d.get("token")))
                if a == "identidade":
                    return self._envia(200, COED.identidade(d.get("nome"), d.get("email")))
                if a == "sair":
                    return self._envia(200, COED.sair())
                if a == "disponiveis":
                    return self._envia(200, COED.disponiveis(PROJETOS))
                if a == "baixar":
                    return self._envia(200, COED.baixar(PROJETOS, d["repo"], nome_valido(d.get("pasta") or "Compartilhados"),
                                                        nome_valido(d["nome"]), d.get("convite")))
            except ErroCoedicao as e:
                raise ValueError(str(e))
            raise ValueError("acao desconhecida")
        if r == "estado":
            est = ler_estado()
            if metodo == "GET":
                return self._envia(200, est)
            d = self._json()
            rec = [x for x in est.get("recentes", []) if not (x["pasta"] == d["pasta"] and x["nome"] == d["nome"])]
            ant = next((x for x in est.get("recentes", []) if x["pasta"] == d["pasta"] and x["nome"] == d["nome"]), {})
            item = dict(ant, pasta=d["pasta"], nome=d["nome"], quando=time.time(), aparelho=APARELHO)
            for k in ("arquivo", "linha", "abertos"):
                if k in d:
                    item[k] = d[k]
            est["recentes"] = ([item] + rec)[:20]
            gravar_estado(est)
            return self._envia(200, {"ok": True})
        if r == "p" and len(partes) >= 4:
            proj = self._projeto(partes[1:3])
            return self._api_projeto(metodo, proj, partes[3], q)
        raise FileNotFoundError("rota desconhecida")

    def _api_projeto(self, metodo, proj, r, q):
        cfg = cfg_projeto(proj)
        base = Path(cfg.get("main") or "main.tex").stem
        if r == "arvore":
            return self._envia(200, {"itens": arvore(proj), "config": cfg})
        if r == "config":
            if metodo == "POST":
                d = self._json()
                for k in ("main", "compiler"):
                    if k in d:
                        cfg[k] = d[k]
                gravar_cfg(proj, cfg)
            return self._envia(200, cfg)
        if r == "arquivo":
            p = seguro(proj, q.get("caminho", ""))
            if metodo == "GET":
                if not p.is_file():
                    raise FileNotFoundError(q.get("caminho"))
                tipo = TIPOS.get(p.suffix.lower(), "text/plain; charset=utf-8")
                return self._envia(200, p.read_bytes(), tipo)
            if metodo == "PUT":
                p.parent.mkdir(parents=True, exist_ok=True)
                tmp = p.with_name(p.name + ".tmp~")
                tmp.write_bytes(self._corpo())
                os.replace(tmp, p)
                return self._envia(200, {"ok": True, "modificado": p.stat().st_mtime})
        if r == "acao" and metodo == "POST":
            d = self._json()
            a = d.get("acao")
            if a == "nova-pasta":
                seguro(proj, d["caminho"]).mkdir(parents=True, exist_ok=True)
            elif a == "renomear":
                origem, destino = seguro(proj, d["de"]), seguro(proj, d["para"])
                if destino.exists():
                    raise ValueError("Ja existe um arquivo com esse nome.")
                destino.parent.mkdir(parents=True, exist_ok=True)
                origem.rename(destino)
                if cfg.get("main") == d["de"]:
                    cfg["main"] = d["para"]
                    gravar_cfg(proj, cfg)
            elif a == "apagar":
                p = seguro(proj, d["caminho"])
                if p == proj.resolve():
                    raise PermissionError("nao")
                lix = LIXEIRA / ("arquivos__%d__%s" % (time.time(), p.name))
                lix.parent.mkdir(parents=True, exist_ok=True)
                shutil.move(str(p), str(lix))
            else:
                raise ValueError("acao desconhecida")
            return self._envia(200, {"ok": True})
        if r == "compilar" and metodo == "POST":
            with BLOQUEIO_GERAL:
                trava = BLOQUEIOS.setdefault(str(proj), threading.Lock())
            with trava:
                try:
                    salvar_versao(proj, auto=True)
                except Exception:  # noqa
                    traceback.print_exc()
                return self._envia(200, compilar(proj, cfg))
        if r == "pdf":
            p = proj / ".build" / (base + ".pdf")
            if not p.is_file():
                raise FileNotFoundError("PDF ainda nao gerado")
            nome = urllib.parse.quote(proj.name + ".pdf")
            disp = "attachment" if q.get("baixar") else "inline"
            return self._envia(200, p.read_bytes(), "application/pdf",
                               {"Content-Disposition": "%s; filename*=UTF-8''%s" % (disp, nome)})
        if r == "simbolos":
            return self._envia(200, simbolos(proj, cfg))
        if r == "previa" and metodo == "POST":
            d = self._json()
            pdf, erro = previa_standalone(proj, cfg, d.get("codigo"), d.get("preambulo"))
            if pdf:
                return self._envia(200, pdf, "application/pdf")
            return self._envia(200, {"erro": erro})
        if r == "imagem-info":
            info = info_imagem(seguro(proj, q.get("caminho", "")))
            return self._envia(200, info or {"erro": "formato sem informação de tamanho"})
        if r == "doi" and metodo == "POST":
            d = self._json()
            return self._envia(200, adicionar_doi(proj, d.get("doi"), d.get("bib")))
        if r == "palavras":
            return self._envia(200, contar_palavras(proj, cfg))
        if r == "historico":
            if metodo == "GET":
                return self._envia(200, {"versoes": list(reversed(_hist_indice(proj)))})
            d = self._json()
            a = d.get("acao")
            if a == "salvar":
                vid = salvar_versao(proj, d.get("nome") or "")
                return self._envia(200, {"id": vid, "igual": vid is None})
            if a == "diff":
                return self._envia(200, {"arquivos": diff_versao(proj, d["id"])})
            if a == "restaurar":
                return self._envia(200, restaurar_versao(proj, d["id"], d.get("arquivo")))
            if a == "latexdiff":
                with BLOQUEIO_GERAL:
                    trava = BLOQUEIOS.setdefault(str(proj), threading.Lock())
                with trava:
                    return self._envia(200, latexdiff_versao(proj, cfg, d["id"]))
            raise ValueError("acao desconhecida")
        if r == "coedicao":
            if metodo == "GET":
                est = COED._estado(proj)
                return self._envia(200, {"repo": COED.repo_de(proj), "commit": est.get("commit"), "quando": est.get("quando"), "conta": COED.resumo()})
            d = self._json()
            a = d.get("acao")
            try:
                if a == "compartilhar":
                    return self._envia(200, COED.compartilhar(proj, d.get("nome") or ""))
                if a == "sincronizar":
                    return self._envia(200, COED.sincronizar(proj))
                if a == "pessoas":
                    return self._envia(200, COED.pessoas(proj))
                if a == "convidar":
                    COED.convidar(proj, d.get("usuario"))
                    return self._envia(200, COED.pessoas(proj))
                if a == "remover":
                    return self._envia(200, COED.remover(proj, d.get("usuario"), d.get("convite")))
                if a == "historico":
                    return self._envia(200, COED.historico(proj, int(d.get("pagina") or 1)))
                if a == "detalhe":
                    return self._envia(200, COED.detalhe(proj, d.get("sha")))
                if a == "restaurar":
                    antigo = COED.textos_em(proj, d.get("sha"), HIST_EXT)
                    if d.get("arquivo"):
                        antigo = {k: v for k, v in antigo.items() if k == d["arquivo"]}
                    return self._envia(200, restaurar_versao(proj, "GitHub " + d["sha"][:7], None, antigo))
                if a == "latexdiff":
                    antigo = COED.textos_em(proj, d.get("sha"), HIST_EXT)
                    with BLOQUEIO_GERAL:
                        trava = BLOQUEIOS.setdefault(str(proj), threading.Lock())
                    with trava:
                        return self._envia(200, latexdiff_textos(proj, cfg, antigo))
                if a == "desligar":
                    return self._envia(200, COED.desligar(proj))
            except ErroCoedicao as e:
                raise ValueError(str(e))
            raise ValueError("acao desconhecida")
        if r == "diferencas.pdf":
            p = proj / ".build" / "latexdiff" / "diferencas.pdf"
            if not p.is_file():
                raise FileNotFoundError("PDF das diferenças ainda não gerado")
            return self._envia(200, p.read_bytes(), "application/pdf")
        if r == "buscar":
            return self._envia(200, {"resultados": buscar(proj, q.get("q", ""))})
        if r == "synctex":
            if not programa("synctex"):
                return self._envia(200, {"erro": "synctex nao encontrado"})
            if q.get("modo") == "edit":
                res = synctex_edit(proj, base, q["pagina"], q["x"], q["y"])
            else:
                res = synctex_view(proj, base, q["arquivo"], q["linha"])
            return self._envia(200, res or {"erro": "posicao nao encontrada"})
        raise FileNotFoundError("rota desconhecida")


def porta_ocupada(porta):
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.settimeout(0.5)
        return s.connect_ex(("127.0.0.1", porta)) == 0


def abrir_navegador(url):
    try:
        if E_TERMUX and shutil.which("termux-open-url"):
            subprocess.Popen(["termux-open-url", url])
        else:
            webbrowser.open(url)
    except Exception:  # noqa
        pass


def primeira_vez():
    if not PROJETOS.exists() or not any(PROJETOS.iterdir()):
        try:
            criar_projeto("Exemplos", "artigo-exemplo", "exemplo")
        except Exception:  # noqa
            traceback.print_exc()


titikz_srv.iniciar(DADOS=DADOS, AQUI=AQUI, LIXEIRA=LIXEIRA, rodar=_rodar, seguro=seguro, nome_valido=nome_valido, E_WINDOWS=E_WINDOWS)


def main():
    url = "http://localhost:%d/" % PORTA
    sem_nav = "--sem-navegador" in sys.argv
    if porta_ocupada(PORTA):
        print("A Bancada TeX ja esta aberta. Abrindo o navegador em", url)
        if not sem_nav:
            abrir_navegador(url)
        return
    DADOS.mkdir(parents=True, exist_ok=True)
    primeira_vez()
    srv = ThreadingHTTPServer(("127.0.0.1", PORTA), Manipulador)
    srv.daemon_threads = True
    tex = info_tex()
    print("=" * 60)
    print(" Bancada TeX %s  -  %s" % (VERSAO, url))
    print(" Projetos em: %s" % PROJETOS)
    print(" TeX: " + ", ".join("%s %s" % (k, "ok" if v else "FALTANDO") for k, v in tex.items()))
    print(" Deixe esta janela aberta enquanto usa o app. Para fechar: Ctrl+C.")
    print("=" * 60)
    if not sem_nav:
        threading.Timer(0.8, abrir_navegador, args=(url,)).start()
    def reabrir():
        REINICIAR.wait()
        time.sleep(0.5)  # a resposta chega ao navegador antes
        srv.shutdown()

    threading.Thread(target=reabrir, daemon=True).start()
    try:
        srv.serve_forever()
        srv.server_close()
        print("Abrindo a versao nova...")
        # este processo espera o novo, para a janela preta continuar sendo a mesma
        sys.exit(subprocess.call([sys.executable, str(AQUI / "bancada.py"), "--sem-navegador"]))
    except KeyboardInterrupt:
        print("\nBancada TeX encerrada.")


if __name__ == "__main__":
    main()
