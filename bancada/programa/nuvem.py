# -*- coding: utf-8 -*-
"""
Bancada TeX - sincronizacao pelo Dr Cloud, a nuvem dos celulares do dono (opcional).

Usa o mesmo algoritmo de 3 vias do Google Drive (sincronizacao.py): aqui so muda onde os arquivos ficam.
A Bancada conversa apenas com o programa Dr Cloud deste aparelho (127.0.0.1), que cifra tudo e fala com os servidores.
Na primeira vez, a pessoa confere um codigo na tela do Dr Cloud e permite.
Somente biblioteca padrao do Python.
"""
import hashlib
import json
import os
import re
import threading
import urllib.error
import urllib.parse
import urllib.request

from sincronizacao import ErroSync, PASTA_MIME, Sincronizador

PONTE = os.environ.get("BANCADA_DRCLOUD", "http://127.0.0.1:8776")
APP = "Bancada TeX"
FECHADO = ("O Dr Cloud não respondeu neste aparelho. Abra o Dr Cloud e tente de novo. "
           "No tablet, ligue também “Apps do navegador e do Termux”, nos Ajustes dele.")
# 127.0.0.1 nunca passa por proxy
_ABRE = urllib.request.build_opener(urllib.request.ProxyHandler({})).open


def nome_na_nuvem(rel):
    """Caminho -> nome plano. O Dr Cloud nao aceita barra no nome, nem nome com mais de 200 bytes."""
    n = re.sub(r'[%\\/:*?"<>|\x00-\x1f]', lambda m: "%%%02X" % ord(m.group()), rel)
    n = "a." + n + "~"  # o Dr Cloud apara pontos e espacos das pontas
    return n if len(n.encode("utf-8")) <= 190 else "l." + hashlib.sha256(rel.encode("utf-8")).hexdigest()


def caminho_do_nome(n):
    return urllib.parse.unquote(n[2:-1]) if n.startswith("a.") and n.endswith("~") else None


class SincronizadorDrCloud(Sincronizador):
    ONDE = "Dr Cloud"

    def __init__(self, dados, porta, aparelho):
        super().__init__(dados, porta, aparelho)
        self.conf_arq = self.conf_arq.with_name(self.conf_arq.name.replace("conta-", "drcloud-"))
        self.estado_arq = self.estado_arq.with_name("sync-drcloud-%s.json" % aparelho)
        self.pedido = None
        self.longos = {}

    # ------------------------------------------------------------ ligacao
    def ligado(self):
        return bool(self.conf().get("base"))

    @staticmethod
    def resumo_de(dados):
        return hashlib.sha256(dados).hexdigest()

    def _http(self, url, metodo="GET", corpo=None, cru=False):
        req = urllib.request.Request(url, data=corpo, method=metodo, headers={"X-DrCloud-Programa": "1"})
        try:
            with _ABRE(req, timeout=300) as r:
                d = r.read()
            return d if cru else json.loads(d.decode("utf-8") or "{}")
        except urllib.error.HTTPError as e:
            if e.code == 401:
                c = self.conf()
                c.pop("base", None)
                self.gravar_conf(c)
                raise ErroSync("O Dr Cloud não reconhece mais a Bancada TeX. Ligue de novo.")
            try:
                msg = json.loads(e.read().decode("utf-8")).get("erro")
            except (ValueError, OSError):
                msg = None
            raise ErroSync(msg or "O Dr Cloud não atendeu (%s)." % e.code)
        except (urllib.error.URLError, OSError):
            raise ErroSync(FECHADO)

    def pedir(self):
        """Pede a permissao. Devolve o codigo que a pessoa confere no Dr Cloud."""
        if not self._http(PONTE + "/ola").get("pronto"):
            raise ErroSync("O Dr Cloud está aberto, mas ainda não entrou na sua nuvem. Entre por ele primeiro.")
        p = self._http(PONTE + "/pede", "POST", json.dumps({"app": APP}).encode("utf-8"))
        self.pedido = p["id"]
        return {"codigo": p["codigo"]}

    def verificar(self):
        """A pessoa ja permitiu?"""
        if not self.pedido:
            raise ErroSync("O pedido venceu. Tente de novo.")
        r = self._http(PONTE + "/pedido/" + urllib.parse.quote(self.pedido))
        if r.get("base"):
            if not re.fullmatch(r"http://127\.0\.0\.1:\d+/t/[0-9a-f]+/", r["base"]):
                raise ErroSync("O Dr Cloud respondeu algo inesperado.")
            self.gravar_conf({"base": r["base"]})
            self.pedido = None
            return {"ligado": True}
        if r.get("acabou"):
            self.pedido = None
            raise ErroSync("O pedido não foi permitido no Dr Cloud.")
        return {"ligado": False}

    def desligar(self):
        self.status.update(estado="parado", msg="")

    def _app(self, nome="", metodo="GET", corpo=None, cru=False):
        base = self.conf().get("base")
        if not base:
            raise ErroSync("A Bancada TeX ainda não está ligada ao Dr Cloud neste aparelho.")
        return self._http(base + "app" + ("/" + urllib.parse.quote(nome, safe="") if nome else ""), metodo, corpo, cru)

    # ------------------------------------------- o mesmo que o Drive oferece
    def listar(self):
        itens = [{"id": "raiz", "name": "raiz", "mimeType": PASTA_MIME, "appProperties": {"bancada": "raiz"}}]
        for nome, quando, _tam, resumo in self._app():
            rel = caminho_do_nome(nome)
            if rel is None:
                if not re.fullmatch(r"l\.[0-9a-f]{64}", nome):
                    continue
                if nome not in self.longos:
                    self.longos[nome] = self._app(nome + ".nome", cru=True).decode("utf-8")
                rel = self.longos[nome]
            if not self._seguro(rel):
                continue
            itens.append({"id": nome, "name": rel, "mimeType": "", "parents": ["raiz"], "md5Checksum": resumo,
                          "modifiedTime": "%020d" % int(quando), "appProperties": {"bancada": "arquivo"}})
        return itens

    def varrer_local(self, cache):
        # nome que o Windows nao aceita (com : ou ?) nao vai para a nuvem
        return {k: v for k, v in super().varrer_local(cache).items() if self._seguro(k)}

    @staticmethod
    def _seguro(rel):
        return bool(rel) and not re.search(r'[\\:*?"<>|\x00-\x1f]', rel) and not any(p in ("", ".", "..") for p in rel.split("/"))

    def criar_pasta(self, nome, pai, rel):
        return rel or "raiz"

    def enviar(self, conteudo, nome=None, pai=None, rel=None, fid=None):
        n = nome_na_nuvem(rel)
        if n.startswith("l.") and n not in self.longos:
            self._app(n + ".nome", "PUT", rel.encode("utf-8"))
            self.longos[n] = rel
        self._app(n, "PUT", conteudo)
        return {"id": n}

    def baixar(self, fid):
        return self._app(fid, cru=True)

    def lixeira(self, fid):
        self._app(fid, "DELETE")


class Sincronia:
    """A chave: desligada, Google Drive ou Dr Cloud. Um de cada vez."""

    def __init__(self, drive, nuvem):
        self.drive, self.nuvem = drive, nuvem
        self.arq = drive.conf_arq.with_name(drive.conf_arq.name.replace("conta-", "caminho-"))
        self.trava = threading.Lock()

    def via(self):
        try:
            v = json.loads(self.arq.read_text(encoding="utf-8")).get("via")
            if v in ("", "drive", "drcloud"):
                return v
        except (OSError, ValueError):
            pass
        return "drive" if self.drive.conf().get("refresh_token") else ""  # quem ja usava o Drive continua nele

    def escolher(self, via):
        if via not in ("", "drive", "drcloud"):
            raise ErroSync("Escolha desconhecida.")
        if via == "drcloud" and not self.nuvem.ligado():
            raise ErroSync("A Bancada TeX ainda não está ligada ao Dr Cloud neste aparelho.")
        if via == "drive" and not self.drive.conf().get("refresh_token"):
            raise ErroSync("Entre primeiro na conta Google.")
        self.arq.parent.mkdir(parents=True, exist_ok=True)
        self.arq.write_text(json.dumps({"via": via}), encoding="utf-8")

    def resumo(self):
        via, d = self.via(), self.drive.resumo()
        r = dict(d, via=via, onde="Google Drive", tem_drive=d["ligado"], tem_nuvem=self.nuvem.ligado(), ligado=via == "drive" and d["ligado"])
        if via == "drcloud":
            r.update(self.nuvem.status, ligado=True, onde="Dr Cloud")
        return r

    def sincronizar(self):
        via = self.via()
        if not via:
            return {"ok": False, "erro": "A sincronização está desligada."}
        # um de cada vez, mesmo se a chave mudar no meio
        if not self.trava.acquire(blocking=False):
            return {"ok": False, "ocupado": True, "erro": "Já está sincronizando."}
        try:
            return (self.nuvem if via == "drcloud" else self.drive).sincronizar()
        finally:
            self.trava.release()

    def desligar(self):
        """Para de sincronizar. A conta Google so e esquecida quando era ela a escolhida."""
        if self.via() == "drive":
            self.drive.desligar()
        self.nuvem.desligar()
        self.escolher("")
