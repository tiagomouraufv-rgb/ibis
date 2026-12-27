# -*- coding: utf-8 -*-
"""
Bancada TeX - atualizacao pelo botao.

Olha versao.json no site do programa, baixa o zip por HTTPS, confere o tamanho e o SHA-256 e so entao troca os
arquivos do programa. Os projetos (pasta BancadaTeX) nao sao tocados. A versao anterior fica em ".antes".
Somente biblioteca padrao do Python.
"""
import hashlib
import io
import json
import os
import re
import shutil
import threading
import urllib.error
import urllib.request
import zipfile
from pathlib import Path

SITE = os.environ.get("BANCADA_SITE", "https://tiagomouraufv-rgb.github.io/ibis/bancada/")
RAIZ = "bancada-tex/"
_trava = threading.Lock()


class ErroAtualizacao(Exception):
    pass


def _numero(v):
    return tuple(int(x) for x in v.split("."))


def _baixar(nome):
    try:
        with urllib.request.urlopen(urllib.request.Request(SITE + nome, headers={"Cache-Control": "no-cache"}), timeout=120) as r:
            return r.read()
    except (urllib.error.URLError, OSError):
        raise ErroAtualizacao("Não consegui baixar a versão nova. Confira a internet e tente de novo.")


def procurar(atual):
    v = json.loads(_baixar("versao.json").decode("utf-8"))
    if not re.fullmatch(r"\d+\.\d+\.\d+", v["versao"]) or not re.fullmatch(r"bancada-tex-[\d.]+\.zip", v["zip"]):
        raise ErroAtualizacao("O site respondeu algo inesperado.")
    v["nova"] = _numero(v["versao"]) > _numero(atual)
    return v


def _trocar(aqui, novos):
    """Guarda os atuais em .antes, grava os novos e, se algo falhar, devolve os de antes."""
    antes = aqui / ".antes"
    shutil.rmtree(antes, ignore_errors=True)
    for rel in novos:
        if (aqui / rel).exists():
            (antes / rel).parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(aqui / rel, antes / rel)
    feitos = []
    try:
        # o programa principal por ultimo
        for rel in sorted(novos, key=lambda r: (r == "bancada.py", r)):
            alvo = aqui / rel
            alvo.parent.mkdir(parents=True, exist_ok=True)
            tmp = alvo.with_name(alvo.name + ".novo~")
            tmp.write_bytes(novos[rel])
            if alvo.exists():
                shutil.copymode(alvo, tmp)
            feitos.append(rel)
            os.replace(tmp, alvo)
    except OSError as e:
        for rel in feitos:
            if (antes / rel).exists():
                shutil.copy2(antes / rel, aqui / rel)
        raise ErroAtualizacao("Não consegui gravar os arquivos novos (%s). A versão atual continua." % e)


def instalar(aqui, atual):
    if not _trava.acquire(blocking=False):
        raise ErroAtualizacao("A atualização já está em andamento.")
    try:
        v = procurar(atual)
        if not v["nova"]:
            raise ErroAtualizacao("Você já usa a versão mais nova.")
        dados = _baixar(v["zip"])
        if len(dados) != v["tam"] or hashlib.sha256(dados).hexdigest() != v["sha256"]:
            raise ErroAtualizacao("O arquivo baixado chegou diferente do esperado. Nada foi trocado. Tente de novo em alguns minutos.")
        novos = {}
        with zipfile.ZipFile(io.BytesIO(dados)) as z:
            for i in z.infolist():
                rel = i.filename[len(RAIZ):]
                if i.is_dir() or not i.filename.startswith(RAIZ):
                    continue
                if any(p in ("", ".", "..") for p in rel.split("/")) or re.search(r'[\\:]', rel):
                    raise ErroAtualizacao("O pacote veio com um nome de arquivo estranho. Nada foi trocado.")
                if not rel.lower().endswith(".bat"):  # o Windows esta executando o .bat agora
                    novos[rel] = z.read(i)
        if "bancada.py" not in novos or 'VERSAO = "%s"' % v["versao"] not in novos["bancada.py"].decode("utf-8"):
            raise ErroAtualizacao("O pacote não é o da Bancada TeX. Nada foi trocado.")
        for rel, b in novos.items():
            if rel.endswith(".py"):
                try:
                    compile(b, rel, "exec")
                except (SyntaxError, ValueError):
                    raise ErroAtualizacao("Esta versão nova não funciona com o Python deste aparelho. Nada foi trocado.")
        _trocar(Path(aqui), novos)
        return v["versao"]
    finally:
        _trava.release()
