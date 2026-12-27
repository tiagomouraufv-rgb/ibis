# -*- coding: utf-8 -*-
"""
Bancada TeX - sincronizacao com o Google Drive (Fase 3).

- Login OAuth 2.0 de "App para computador" (loopback em http://localhost:PORTA/), com PKCE.
- Escopo drive.file: o app so enxerga os arquivos que ele mesmo criou.
- Pasta no Drive: "Bancada TeX (sincronizacao)", com a mesma estrutura de pastas da BancadaTeX local.
- Algoritmo de 3 vias (local, Drive e o ultimo estado sincronizado). Conflito: as duas versoes ficam.
Somente biblioteca padrao do Python.
"""
import base64
import hashlib
import json
import os
import secrets
import shutil
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid
from pathlib import Path

ESCOPO = "https://www.googleapis.com/auth/drive.file openid email"
AUTH_URL = os.environ.get("BANCADA_AUTH_URL", "https://accounts.google.com/o/oauth2/v2/auth")
TOKEN_URL = os.environ.get("BANCADA_TOKEN_URL", "https://oauth2.googleapis.com/token")
API = os.environ.get("BANCADA_DRIVE_API", "https://www.googleapis.com/drive/v3")
UPLOAD = os.environ.get("BANCADA_DRIVE_UPLOAD", "https://www.googleapis.com/upload/drive/v3")
PASTA_MIME = "application/vnd.google-apps.folder"
NOME_RAIZ = "Bancada TeX (sincronização)"
CAMPOS = "nextPageToken,files(id,name,mimeType,parents,md5Checksum,modifiedTime,size,appProperties)"


class ErroSync(Exception):
    pass


class Sincronizador:
    def __init__(self, dados: Path, porta: int, aparelho: str):
        self.dados = Path(dados)
        self.porta = porta
        self.aparelho = aparelho
        # credenciais ficam fora da pasta de dados (que no tablet e visivel por outros apps)
        self.conf_dir = Path(os.environ.get("BANCADA_CONF", str(Path.home() / ".bancada-tex")))
        self.conf_arq = self.conf_dir / ("conta-%s.json" % hashlib.md5(str(self.dados.resolve()).encode()).hexdigest()[:8])
        self.estado_arq = self.dados / ".bancada" / ("sync-%s.json" % aparelho)
        self.trava = threading.Lock()
        self.pkce = {}
        self.status = {"estado": "parado", "msg": "", "ultimo": 0, "conflitos": []}

    # ------------------------------------------------------------ configuracao
    def conf(self):
        try:
            return json.loads(self.conf_arq.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            return {}

    def gravar_conf(self, c):
        self.conf_dir.mkdir(parents=True, exist_ok=True)
        tmp = self.conf_arq.with_suffix(".tmp")
        tmp.write_text(json.dumps(c, indent=1), encoding="utf-8")
        os.replace(tmp, self.conf_arq)
        try:
            os.chmod(self.conf_arq, 0o600)
        except OSError:
            pass

    def resumo(self):
        c = self.conf()
        return {"configurado": bool(c.get("client_id")), "ligado": bool(c.get("refresh_token")),
                "email": c.get("email", ""), "client_id": c.get("client_id", ""), **self.status}

    def redirect(self):
        return "http://localhost:%d/" % self.porta

    def url_login(self, client_id, client_secret):
        client_id, client_secret = (client_id or "").strip(), (client_secret or "").strip()
        if not client_id.endswith(".apps.googleusercontent.com"):
            raise ErroSync("O ID do cliente deve terminar em .apps.googleusercontent.com (veja o LEIA-ME).")
        if not client_secret:
            raise ErroSync("Falta a chave secreta do cliente (client secret).")
        c = self.conf()
        c.update(client_id=client_id, client_secret=client_secret)
        self.gravar_conf(c)
        verificador = secrets.token_urlsafe(64)
        estado = secrets.token_urlsafe(16)
        desafio = base64.urlsafe_b64encode(hashlib.sha256(verificador.encode()).digest()).decode().rstrip("=")
        self.pkce = {"state": estado, "verifier": verificador, "quando": time.time()}
        q = {"client_id": client_id, "redirect_uri": self.redirect(), "response_type": "code", "scope": ESCOPO,
             "access_type": "offline", "prompt": "consent", "state": estado,
             "code_challenge": desafio, "code_challenge_method": "S256"}
        if c.get("email"):
            q["login_hint"] = c["email"]
        return AUTH_URL + "?" + urllib.parse.urlencode(q)

    def callback(self, q):
        """Recebe ?code=...&state=... do Google."""
        if q.get("error"):
            raise ErroSync("O Google recusou o login: %s" % q["error"])
        if not self.pkce or q.get("state") != self.pkce.get("state"):
            raise ErroSync("Login expirado. Toque de novo em 'Entrar com a conta Google'.")
        c = self.conf()
        r = self._post_form(TOKEN_URL, {"code": q.get("code", ""), "client_id": c["client_id"], "client_secret": c["client_secret"],
                                        "redirect_uri": self.redirect(), "grant_type": "authorization_code",
                                        "code_verifier": self.pkce["verifier"]})
        self.pkce = {}
        if not r.get("refresh_token"):
            raise ErroSync("O Google nao devolveu o token de renovacao. Tente entrar de novo.")
        c.update(refresh_token=r["refresh_token"], access_token=r.get("access_token"),
                 expira=time.time() + int(r.get("expires_in", 3600)) - 60, email=_email_do_id_token(r.get("id_token")))
        self.gravar_conf(c)
        return c.get("email", "")

    def desligar(self):
        c = self.conf()
        for k in ("refresh_token", "access_token", "expira"):
            c.pop(k, None)
        self.gravar_conf(c)
        self.status.update(estado="parado", msg="")

    # ------------------------------------------------------------- HTTP
    def _post_form(self, url, dados):
        req = urllib.request.Request(url, data=urllib.parse.urlencode(dados).encode(), method="POST",
                                     headers={"Content-Type": "application/x-www-form-urlencoded"})
        try:
            with urllib.request.urlopen(req, timeout=40) as r:
                return json.loads(r.read().decode())
        except urllib.error.HTTPError as e:
            corpo = e.read().decode(errors="replace")
            if "invalid_grant" in corpo:
                c = self.conf()
                c.pop("refresh_token", None)
                self.gravar_conf(c)
                raise ErroSync("O acesso ao Google expirou ou foi revogado. Entre de novo na conta Google.")
            raise ErroSync("Erro do Google (%s): %s" % (e.code, corpo[:300]))
        except urllib.error.URLError as e:
            raise ErroSync("Sem conexão com a internet (%s)." % e.reason)

    def _token(self):
        c = self.conf()
        if not c.get("refresh_token"):
            raise ErroSync("A sincronização está desligada.")
        if c.get("access_token") and c.get("expira", 0) > time.time():
            return c["access_token"]
        r = self._post_form(TOKEN_URL, {"client_id": c["client_id"], "client_secret": c["client_secret"],
                                        "refresh_token": c["refresh_token"], "grant_type": "refresh_token"})
        c.update(access_token=r["access_token"], expira=time.time() + int(r.get("expires_in", 3600)) - 60)
        self.gravar_conf(c)
        return c["access_token"]

    def _req(self, metodo, url, corpo=None, tipo=None, json_resp=True, extra=None, tentativas=4):
        for t in range(tentativas):
            h = {"Authorization": "Bearer " + self._token()}
            if tipo:
                h["Content-Type"] = tipo
            h.update(extra or {})
            req = urllib.request.Request(url, data=corpo, method=metodo, headers=h)
            try:
                with urllib.request.urlopen(req, timeout=120) as r:
                    dados = r.read()
                    if json_resp:
                        return json.loads(dados.decode() or "{}"), r.headers
                    return dados, r.headers
            except urllib.error.HTTPError as e:
                corpo_erro = e.read().decode(errors="replace")
                if e.code == 401 and t == 0:
                    c = self.conf(); c.pop("access_token", None); self.gravar_conf(c)
                    continue
                if e.code in (403, 429, 500, 502, 503) and t < tentativas - 1 and ("rate" in corpo_erro.lower() or e.code != 403):
                    time.sleep(1.5 * (t + 1))
                    continue
                raise ErroSync("Erro do Google Drive (%s): %s" % (e.code, corpo_erro[:300]))
            except urllib.error.URLError as e:
                raise ErroSync("Sem conexão com a internet (%s)." % e.reason)
        raise ErroSync("O Google Drive não respondeu.")

    # ----------------------------------------------------------- Drive
    def listar(self):
        itens, token = [], None
        while True:
            q = {"q": "trashed=false", "fields": CAMPOS, "pageSize": "1000", "spaces": "drive"}
            if token:
                q["pageToken"] = token
            r, _ = self._req("GET", API + "/files?" + urllib.parse.urlencode(q))
            itens += r.get("files", [])
            token = r.get("nextPageToken")
            if not token:
                return itens

    def criar_pasta(self, nome, pai, rel):
        # o caminho NAO vai em appProperties (limite de 124 bytes): ele e refeito pela arvore de pastas
        meta = {"name": nome, "mimeType": PASTA_MIME, "appProperties": {"bancada": "pasta" if rel else "raiz"}}
        if pai:
            meta["parents"] = [pai]
        r, _ = self._req("POST", API + "/files?fields=id", json.dumps(meta).encode(), "application/json; charset=UTF-8")
        return r["id"]

    def enviar(self, conteudo, nome=None, pai=None, rel=None, fid=None):
        """Upload resumivel (serve para arquivos de qualquer tamanho)."""
        if fid:
            url = UPLOAD + "/files/" + fid + "?uploadType=resumable&fields=id,md5Checksum,modifiedTime"
            meta, metodo = {}, "PATCH"
        else:
            url = UPLOAD + "/files?uploadType=resumable&fields=id,md5Checksum,modifiedTime"
            meta = {"name": nome, "parents": [pai], "appProperties": {"bancada": "arquivo"}}
            metodo = "POST"
        _, cab = self._req(metodo, url, json.dumps(meta).encode(), "application/json; charset=UTF-8",
                           extra={"X-Upload-Content-Length": str(len(conteudo))})
        local = cab.get("Location") or cab.get("location")
        if not local:
            raise ErroSync("O Google Drive não aceitou o envio.")
        r, _ = self._req("PUT", local, conteudo, "application/octet-stream")
        return r

    def baixar(self, fid):
        d, _ = self._req("GET", API + "/files/" + fid + "?alt=media", json_resp=False)
        return d

    def lixeira(self, fid):
        self._req("PATCH", API + "/files/" + fid + "?fields=id", json.dumps({"trashed": True}).encode(), "application/json")

    @staticmethod
    def resumo_de(dados):
        """O mesmo resumo que a nuvem calcula de cada arquivo (no Drive, MD5)."""
        return hashlib.md5(dados).hexdigest()

    # --------------------------------------------------------- local
    def _incluir(self, rel):
        partes = rel.split("/")
        if partes[0] == "titikz":  # biblioteca de figuras e pacotes do TiTikz
            return len(partes) >= 2 and not any(p.startswith(".") for p in partes)
        if partes[0] not in ("projetos", "modelos") or len(partes) < 3:
            return False
        for p in partes:
            if p.startswith(".") and p != ".bancada.json":
                return False
        if rel.endswith(".tmp~") or rel.endswith("~"):
            return False
        # PDF gerado pela compilacao (na raiz do projeto, com o mesmo nome de um .tex): cada aparelho gera o seu
        if partes[0] == "projetos" and len(partes) == 4 and rel.lower().endswith(".pdf"):
            if (self.dados / rel).with_suffix(".tex").exists():
                return False
        if partes[0] == "modelos" and len(partes) == 3 and rel.lower().endswith(".pdf"):
            if (self.dados / rel).with_suffix(".tex").exists():
                return False
        return True

    def varrer_local(self, cache):
        res = {}
        for raiz in ("projetos", "modelos", "titikz"):
            base = self.dados / raiz
            if not base.exists():
                continue
            for p in base.rglob("*"):
                if not p.is_file():
                    continue
                rel = p.relative_to(self.dados).as_posix()
                if not self._incluir(rel):
                    continue
                st = p.stat()
                c = cache.get(rel)
                if c and c.get("tam") == st.st_size and c.get("mt") == st.st_mtime and c.get("md5l"):
                    md5 = c["md5l"]
                else:
                    md5 = self.resumo_de(p.read_bytes())
                res[rel] = {"md5": md5, "tam": st.st_size, "mt": st.st_mtime}
        return res

    def _ler_estado(self):
        try:
            return json.loads(self.estado_arq.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            return {"arquivos": {}, "raiz": None}

    def _gravar_estado(self, e):
        self.estado_arq.parent.mkdir(parents=True, exist_ok=True)
        tmp = self.estado_arq.with_suffix(".tmp")
        tmp.write_text(json.dumps(e, ensure_ascii=False), encoding="utf-8")
        os.replace(tmp, self.estado_arq)

    def _escrever(self, rel, dados):
        p = self.dados / rel
        p.parent.mkdir(parents=True, exist_ok=True)
        tmp = p.with_name(p.name + ".sync~")
        tmp.write_bytes(dados)
        os.replace(tmp, p)

    def _para_lixeira(self, rel):
        p = self.dados / rel
        if p.exists():
            # so o final do caminho, quando ele nao cabe em um nome de arquivo (255 bytes)
            fim = rel.replace("/", "__").encode("utf-8")[-200:].decode("utf-8", "ignore")
            lix = self.dados / ".lixeira" / ("sync__%d__%s" % (time.time(), fim))
            lix.parent.mkdir(parents=True, exist_ok=True)
            shutil.move(str(p), str(lix))
            # remove pastas que ficaram vazias (sem apagar a pasta do projeto)
            d = p.parent
            while d != self.dados and len(d.relative_to(self.dados).parts) > 2 and d.exists() and not any(d.iterdir()):
                d.rmdir()
                d = d.parent

    # ------------------------------------------------------ sincronizar
    def sincronizar(self):
        if not self.trava.acquire(blocking=False):
            return {"ok": False, "ocupado": True, "erro": "Já está sincronizando."}
        self.status.update(estado="rodando", msg="Sincronizando…")
        try:
            r = self._sincronizar()
            self.status.update(estado="ok", msg="", ultimo=time.time(), conflitos=r["conflitos"])
            return r
        except ErroSync as e:
            self.status.update(estado="erro", msg=str(e))
            return {"ok": False, "erro": str(e)}
        except Exception as e:  # noqa
            import traceback
            traceback.print_exc()
            self.status.update(estado="erro", msg="Erro inesperado: %s" % e)
            return {"ok": False, "erro": "Erro inesperado: %s" % e}
        finally:
            self.trava.release()

    def _sincronizar(self):
        est = self._ler_estado()
        base = est.get("arquivos", {})
        remotos = self.listar()
        pastas = {}
        raiz = None
        arquivos_r = {}
        for f in remotos:
            ap = f.get("appProperties") or {}
            if f["mimeType"] == PASTA_MIME and ap.get("bancada") == "raiz":
                if raiz is None or f["id"] == est.get("raiz"):
                    raiz = f["id"]
        # caminho de cada item refeito pela arvore (nome + pasta-mae ate a raiz)
        por_id = {f["id"]: f for f in remotos}
        memo = {}

        def caminho(fid, prof=0):
            if fid == raiz:
                return ""
            if fid in memo:
                return memo[fid]
            f = por_id.get(fid)
            if f is None or prof > 40 or not f.get("parents"):
                return None
            pai = caminho(f["parents"][0], prof + 1)
            memo[fid] = None if pai is None else (f["name"] if not pai else pai + "/" + f["name"])
            return memo[fid]
        if raiz is not None:
            for f in remotos:
                ap = f.get("appProperties") or {}
                if f["id"] == raiz or ap.get("bancada") not in ("pasta", "arquivo"):
                    continue
                rel = caminho(f["id"]) or ap.get("rel")
                if not rel:
                    continue
                if f["mimeType"] == PASTA_MIME:
                    pastas.setdefault(rel, f["id"])
                else:
                    ant = arquivos_r.get(rel)
                    if not ant or f.get("modifiedTime", "") > ant.get("modifiedTime", ""):
                        arquivos_r[rel] = f
        if raiz is None:
            raiz = self.criar_pasta(NOME_RAIZ, None, "")
        est["raiz"] = raiz

        def pasta_de(rel_dir):
            if not rel_dir:
                return raiz
            if rel_dir in pastas:
                return pastas[rel_dir]
            pai = pasta_de(rel_dir.rsplit("/", 1)[0] if "/" in rel_dir else "")
            pastas[rel_dir] = self.criar_pasta(rel_dir.rsplit("/", 1)[-1], pai, rel_dir)
            return pastas[rel_dir]

        especiais = {k: v for k, v in arquivos_r.items() if k.startswith("_bancada/")}
        arquivos_r = {k: v for k, v in arquivos_r.items() if self._incluir(k)}
        local = self.varrer_local(base)
        if base and not arquivos_r:
            base = {}  # a nuvem veio vazia (pasta apagada ou nuvem nova): manda tudo de novo, em vez de apagar aqui
        enviados, recebidos, apagados, conflitos, alterados = 0, 0, 0, [], []
        novo = {}

        def enviar(rel, fid=None):
            nonlocal enviados
            dados = (self.dados / rel).read_bytes()
            d = rel.rsplit("/", 1)
            r = self.enviar(dados, nome=d[-1], pai=pasta_de(d[0]), rel=rel, fid=fid)
            enviados += 1
            return {"id": r["id"], "md5": self.resumo_de(dados)}

        def receber(rel, f):
            nonlocal recebidos
            dados = self.baixar(f["id"])
            self._escrever(rel, dados)
            recebidos += 1
            alterados.append(rel)
            return {"id": f["id"], "md5": self.resumo_de(dados)}

        def copia_conflito(rel, f):
            pasta, nome = rel.rsplit("/", 1)
            raiz_n, ext = os.path.splitext(nome)
            marca = time.strftime("%Y-%m-%d %Hh%M")
            alvo = "%s/%s (conflito %s)%s" % (pasta, raiz_n, marca, ext)
            self._escrever(alvo, self.baixar(f["id"]))
            conflitos.append({"arquivo": rel, "copia": alvo})
            alterados.append(alvo)
            return alvo

        for rel in sorted(set(local) | set(arquivos_r) | set(base)):
            L = local.get(rel)
            R = arquivos_r.get(rel)
            B = base.get(rel)
            lm = L["md5"] if L else None
            rm = R.get("md5Checksum") if R else None
            bm = B.get("md5") if B else None
            reg = None
            if lm and rm and lm == rm:
                reg = {"id": R["id"], "md5": lm}
            elif B is None:
                if lm and not rm:
                    reg = enviar(rel)
                elif rm and not lm:
                    reg = receber(rel, R)
                elif lm and rm:
                    alvo = copia_conflito(rel, R)
                    reg = enviar(rel, fid=R["id"])
                    novo[alvo] = enviar(alvo)
            else:
                mudou_l = lm != bm
                mudou_r = rm != bm
                if not mudou_l and mudou_r:
                    if rm is None:
                        self._para_lixeira(rel)
                        apagados += 1
                        alterados.append(rel)
                    else:
                        reg = receber(rel, R)
                elif mudou_l and not mudou_r:
                    if lm is None:
                        if R:
                            self.lixeira(R["id"])
                            apagados += 1
                    else:
                        reg = enviar(rel, fid=R["id"] if R else None)
                elif mudou_l and mudou_r:
                    if lm is None and rm:
                        reg = receber(rel, R)
                    elif rm is None and lm:
                        reg = enviar(rel)
                    elif lm and rm:
                        alvo = copia_conflito(rel, R)
                        reg = enviar(rel, fid=R["id"])
                        novo[alvo] = enviar(alvo)
            if reg:
                p = self.dados / rel
                st = p.stat()
                novo[rel] = {"id": reg["id"], "md5": reg["md5"], "md5l": reg["md5"], "tam": st.st_size, "mt": st.st_mtime}
        for k, v in novo.items():
            if "tam" not in v:
                st = (self.dados / k).stat()
                v.update(md5l=v["md5"], tam=st.st_size, mt=st.st_mtime)
        est["arquivos"] = novo
        self._gravar_estado(est)
        self._sincronizar_recentes(especiais, pasta_de)
        return {"ok": True, "enviados": enviados, "recebidos": recebidos, "apagados": apagados,
                "conflitos": conflitos, "alterados": alterados}

    def _sincronizar_recentes(self, arquivos_r, pasta_de):
        """Junta a lista de recentes dos aparelhos (para o 'Continuar de onde parou')."""
        rel = "_bancada/recentes.json"
        loc_p = self.dados / ".bancada" / "estado.json"
        try:
            loc = json.loads(loc_p.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            loc = {"recentes": []}
        R = arquivos_r.get(rel)
        rem = {"recentes": []}
        if R:
            try:
                rem = json.loads(self.baixar(R["id"]).decode("utf-8"))
            except (ValueError, ErroSync):
                pass
        junto = {}
        for r in rem.get("recentes", []) + loc.get("recentes", []):
            ch = (r.get("pasta"), r.get("nome"))
            if ch not in junto or r.get("quando", 0) > junto[ch].get("quando", 0):
                junto[ch] = r
        lista = sorted(junto.values(), key=lambda r: -r.get("quando", 0))[:20]
        if lista != loc.get("recentes"):
            loc["recentes"] = lista
            loc_p.parent.mkdir(parents=True, exist_ok=True)
            loc_p.write_text(json.dumps(loc, ensure_ascii=False, indent=1), encoding="utf-8")
        dados = json.dumps({"recentes": lista}, ensure_ascii=False).encode("utf-8")
        if not R or R.get("md5Checksum") != self.resumo_de(dados):
            self.enviar(dados, nome="recentes.json", pai=pasta_de("_bancada"), rel=rel, fid=R["id"] if R else None)


def _email_do_id_token(tok):
    try:
        carga = tok.split(".")[1]
        carga += "=" * (-len(carga) % 4)
        return json.loads(base64.urlsafe_b64decode(carga)).get("email", "")
    except Exception:  # noqa
        return ""
