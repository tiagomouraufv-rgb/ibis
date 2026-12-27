# -*- coding: utf-8 -*-
"""
Bancada TeX - coedicao pelo GitHub (Fase 6).

- Cada projeto compartilhado vira um repositorio PRIVADO no GitHub do dono (nunca publico).
- Nao usa o programa git: fala direto com a API REST do GitHub (somente biblioteca padrao do Python),
  entao nao ha nada a instalar no Windows nem no Termux.
- Login: "device flow" (codigo de 8 letras em github.com/login/device) ou token pessoal colado.
- Sincronizacao de 3 vias por arquivo (local, GitHub e a ultima versao sincronizada). Em arquivos de texto,
  mudancas em linhas diferentes se juntam sozinhas; na mesma linha, o trecho fica marcado para escolher.
  Nada e perdido: tudo fica no historico do GitHub.
- Estado local de cada projeto em <projeto>/.coedicao/estado.json (pasta oculta: nao vai para o Drive).
"""
import base64
import difflib
import hashlib
import json
import os
import re
import shutil
import threading
import time
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

API = os.environ.get("BANCADA_GITHUB_API", "https://api.github.com").rstrip("/")
WEB = os.environ.get("BANCADA_GITHUB_WEB", "https://github.com").rstrip("/")
DESCRICAO = "Bancada TeX"
MARCA_A, MARCA_M, MARCA_B = "<<<<<<< ", "=======", ">>>>>>> "
LIMITE = 50 * 1024 * 1024


class ErroCoedicao(Exception):
    pass


def sha_git(dados: bytes) -> str:
    return hashlib.sha1(b"blob %d\0" % len(dados) + dados).hexdigest()


def e_texto(rel, dados: bytes):
    if rel.lower().endswith((".png", ".jpg", ".jpeg", ".pdf", ".eps", ".gif", ".tif", ".tiff", ".zip", ".svgz")):
        return False
    if b"\0" in dados[:8000]:
        return False
    try:
        dados.decode("utf-8")
        return True
    except UnicodeDecodeError:
        return False


def tem_conflito(txt: str):
    return bool(re.search(r"^<<<<<<< .*$", txt, re.M)) and bool(re.search(r"^>>>>>>> .*$", txt, re.M))


# ----------------------------------------------------------------- juncao de 3 vias (linhas)
def _blocos(base, outro):
    sm = difflib.SequenceMatcher(None, base, outro, autojunk=False)
    return [(i1, i2, outro[j1:j2]) for tag, i1, i2, j1, j2 in sm.get_opcodes() if tag != "equal"]


def _toca(lo, hi, i1, i2):
    if i1 == i2 or lo == hi:  # insercao: conflita se cai dentro ou na borda do outro trecho
        return lo <= i2 and i1 <= hi
    return i1 < hi and lo < i2


def _lado(base, blocos, lo, hi):
    res, p = [], lo
    for i1, i2, txt in sorted(blocos, key=lambda b: (b[0], b[1])):
        res += base[p:i1]
        res += txt
        p = i2
    return res + base[p:hi]


def _fim(linhas):
    if linhas and not linhas[-1].endswith("\n"):
        return linhas[:-1] + [linhas[-1] + "\n"]
    return linhas


def juntar(base, local, remoto, nome_local="Sua versão", nome_remoto="Versão do GitHub"):
    """Junta tres textos. Devolve (texto, numero_de_conflitos)."""
    L, R = local.splitlines(True), remoto.splitlines(True)
    if base is None:
        # sem versao comum: cada trecho diferente vira conflito
        sm = difflib.SequenceMatcher(None, L, R, autojunk=False)
        out, n = [], 0
        for tag, i1, i2, j1, j2 in sm.get_opcodes():
            if tag == "equal":
                out += L[i1:i2]
            else:
                n += 1
                out += [MARCA_A + nome_local + "\n"] + _fim(L[i1:i2]) + [MARCA_M + "\n"] + _fim(R[j1:j2]) + [MARCA_B + nome_remoto + "\n"]
        return "".join(out), n
    B = base.splitlines(True)
    todos = [(i1, i2, t, "L") for i1, i2, t in _blocos(B, L)] + [(i1, i2, t, "R") for i1, i2, t in _blocos(B, R)]
    todos.sort(key=lambda h: (h[0], h[1]))
    grupos = []
    for h in todos:
        if grupos and _toca(grupos[-1]["lo"], grupos[-1]["hi"], h[0], h[1]):
            g = grupos[-1]
            g["lo"], g["hi"] = min(g["lo"], h[0]), max(g["hi"], h[1])
            g[h[3]].append(h[:3])
        else:
            grupos.append({"lo": h[0], "hi": h[1], "L": [h[:3]] if h[3] == "L" else [], "R": [h[:3]] if h[3] == "R" else []})
    out, p, n = [], 0, 0
    for g in grupos:
        out += B[p:g["lo"]]
        vl, vr = _lado(B, g["L"], g["lo"], g["hi"]), _lado(B, g["R"], g["lo"], g["hi"])
        if not g["R"] or vl == vr:
            out += vl
        elif not g["L"]:
            out += vr
        else:
            n += 1
            out += [MARCA_A + nome_local + "\n"] + _fim(vl) + [MARCA_M + "\n"] + _fim(vr) + [MARCA_B + nome_remoto + "\n"]
        p = g["hi"]
    out += B[p:]
    return "".join(out), n


def _contagem(antes: str, depois: str):
    a, d = 0, 0
    for tag, i1, i2, j1, j2 in difflib.SequenceMatcher(None, antes.splitlines(), depois.splitlines(), autojunk=False).get_opcodes():
        if tag != "equal":
            d += i2 - i1
            a += j2 - j1
    return a, d


def _slug(nome):
    s = unicodedata.normalize("NFKD", nome).encode("ascii", "ignore").decode().lower()
    s = re.sub(r"[^a-z0-9._-]+", "-", s).strip("-.")
    return (s or "projeto")[:80]


def _iso(t):
    try:
        return time.mktime(time.strptime(t.replace("Z", ""), "%Y-%m-%dT%H:%M:%S")) - time.timezone
    except (ValueError, AttributeError):
        return 0


# ----------------------------------------------------------------- servico
class Coedicao:
    def __init__(self, dados: Path, aparelho: str, lixeira: Path):
        self.dados = Path(dados)
        self.aparelho = aparelho
        self.lixeira = Path(lixeira)
        self.conf_dir = Path(os.environ.get("BANCADA_CONF", str(Path.home() / ".bancada-tex")))
        self.conf_arq = self.conf_dir / ("github-%s.json" % hashlib.md5(str(self.dados.resolve()).encode()).hexdigest()[:8])
        self.travas = {}
        self.trava_geral = threading.Lock()
        self.dispositivo = {}

    # ------------------------------------------------------------ conta
    def conf(self):
        try:
            return json.loads(self.conf_arq.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            return {}

    def gravar_conf(self, c):
        self.conf_dir.mkdir(parents=True, exist_ok=True)
        tmp = self.conf_arq.with_suffix(".tmp")
        tmp.write_text(json.dumps(c, indent=1, ensure_ascii=False), encoding="utf-8")
        os.replace(tmp, self.conf_arq)
        try:
            os.chmod(self.conf_arq, 0o600)
        except OSError:
            pass

    def resumo(self):
        c = self.conf()
        return {"ligado": bool(c.get("token")), "login": c.get("login", ""), "nome": c.get("nome", ""), "email": c.get("email", ""),
                "client_id": c.get("client_id", ""), "doisfatores": c.get("doisfatores")}

    def iniciar_dispositivo(self, client_id):
        client_id = (client_id or "").strip()
        if not re.match(r"^[A-Za-z0-9._-]{8,}$", client_id):
            raise ErroCoedicao("O Client ID do GitHub parece incompleto (veja o LEIA-ME, seção Coedição).")
        c = self.conf()
        c["client_id"] = client_id
        self.gravar_conf(c)
        r = self._form(WEB + "/login/device/code", {"client_id": client_id, "scope": "repo read:user user:email"})
        if r.get("error"):
            raise ErroCoedicao("O GitHub recusou: %s. Confira se o \"Device Flow\" está ligado no app do GitHub." % r.get("error_description", r["error"]))
        self.dispositivo = {"device_code": r["device_code"], "intervalo": int(r.get("interval", 5)), "ate": time.time() + int(r.get("expires_in", 900))}
        return {"codigo": r["user_code"], "url": r.get("verification_uri", WEB + "/login/device"), "intervalo": self.dispositivo["intervalo"]}

    def verificar_dispositivo(self):
        if not self.dispositivo:
            return {"estado": "parado"}
        if time.time() > self.dispositivo["ate"]:
            self.dispositivo = {}
            return {"estado": "expirou"}
        c = self.conf()
        r = self._form(WEB + "/login/oauth/access_token", {"client_id": c.get("client_id", ""), "device_code": self.dispositivo["device_code"],
                                                          "grant_type": "urn:ietf:params:oauth:grant-type:device_code"})
        if r.get("access_token"):
            self.dispositivo = {}
            self._entrou(r["access_token"])
            return {"estado": "ok", **self.resumo()}
        err = r.get("error", "")
        if err in ("authorization_pending", "slow_down"):
            return {"estado": "esperando"}
        self.dispositivo = {}
        return {"estado": "recusado", "msg": r.get("error_description", err)}

    def entrar_token(self, token):
        token = (token or "").strip()
        if len(token) < 20:
            raise ErroCoedicao("Token incompleto. Ele começa com ghp_ (token clássico).")
        self._entrou(token)
        return self.resumo()

    def _entrou(self, token):
        c = self.conf()
        c["token"] = token
        self.gravar_conf(c)
        try:
            u = self._api("GET", "/user")
        except ErroCoedicao as e:
            c.pop("token", None)
            self.gravar_conf(c)
            if "expirou" in str(e):
                raise ErroCoedicao("O GitHub não aceitou esse token. Confira se copiou inteiro e se marcou o acesso \"repo\".")
            raise
        c.update(login=u["login"], id=u.get("id"), doisfatores=u.get("two_factor_authentication"))
        c.setdefault("nome", u.get("name") or u["login"])
        if not c.get("email"):
            c["email"] = "%s+%s@users.noreply.github.com" % (u.get("id", 0), u["login"])
        self.gravar_conf(c)

    def identidade(self, nome, email):
        c = self.conf()
        if (nome or "").strip():
            c["nome"] = nome.strip()
        if (email or "").strip():
            c["email"] = email.strip()
        self.gravar_conf(c)
        return self.resumo()

    def sair(self):
        c = self.conf()
        for k in ("token", "login", "id", "doisfatores"):
            c.pop(k, None)
        self.gravar_conf(c)
        return self.resumo()

    # ------------------------------------------------------------ HTTP
    def _form(self, url, campos):
        req = urllib.request.Request(url, urllib.parse.urlencode(campos).encode(), {"Accept": "application/json", "User-Agent": "BancadaTeX"})
        try:
            with urllib.request.urlopen(req, timeout=30) as r:
                return json.loads(r.read().decode("utf-8") or "{}")
        except urllib.error.HTTPError as e:
            try:
                return json.loads(e.read().decode("utf-8"))
            except ValueError:
                raise ErroCoedicao("O GitHub respondeu com erro %s." % e.code)
        except (urllib.error.URLError, OSError) as e:
            raise ErroCoedicao("Sem conexão com o GitHub (%s)." % getattr(e, "reason", e))

    def _api(self, metodo, caminho, corpo=None, aceita_erro=()):
        c = self.conf()
        if not c.get("token"):
            raise ErroCoedicao("Entre com a sua conta do GitHub primeiro.")
        url = caminho if caminho.startswith("http") else API + caminho
        dados = json.dumps(corpo).encode() if corpo is not None else None
        req = urllib.request.Request(url, dados, method=metodo, headers={
            "Authorization": "Bearer " + c["token"], "Accept": "application/vnd.github+json",
            "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "BancadaTeX", "Content-Type": "application/json"})
        for tentativa in range(3):
            try:
                with urllib.request.urlopen(req, timeout=60) as r:
                    txt = r.read().decode("utf-8")
                    return json.loads(txt) if txt.strip() else {}
            except urllib.error.HTTPError as e:
                if e.code in aceita_erro:
                    return {"_erro": e.code}
                try:
                    msg = json.loads(e.read().decode("utf-8")).get("message", "")
                except ValueError:
                    msg = ""
                if e.code in (502, 503, 504) and tentativa < 2:
                    time.sleep(1.5 * (tentativa + 1))
                    continue
                if e.code == 401:
                    raise ErroCoedicao("O acesso ao GitHub expirou ou foi revogado. Entre de novo (botão Compartilhar).")
                if e.code == 403 and "rate limit" in msg.lower():
                    raise ErroCoedicao("O GitHub pediu uma pausa (limite de acessos por hora). Tente daqui a alguns minutos.")
                if e.code == 404:
                    raise ErroCoedicao("Repositório não encontrado ou sem acesso. Confira se o convite foi aceito.")
                raise ErroCoedicao("GitHub: erro %s %s" % (e.code, msg))
            except (urllib.error.URLError, OSError) as e:
                if tentativa < 2:
                    time.sleep(1)
                    continue
                raise ErroCoedicao("Sem conexão com o GitHub (%s)." % getattr(e, "reason", e))

    # ------------------------------------------------------------ estado por projeto
    def _trava(self, proj):
        with self.trava_geral:
            return self.travas.setdefault(str(proj), threading.Lock())

    @staticmethod
    def _estado(proj):
        try:
            return json.loads((proj / ".coedicao" / "estado.json").read_text(encoding="utf-8"))
        except (OSError, ValueError):
            return {}

    @staticmethod
    def _gravar_estado(proj, e):
        d = proj / ".coedicao"
        d.mkdir(exist_ok=True)
        tmp = d / "estado.tmp"
        tmp.write_text(json.dumps(e, indent=1, ensure_ascii=False), encoding="utf-8")
        os.replace(tmp, d / "estado.json")

    @staticmethod
    def _cfg(proj):
        try:
            return json.loads((proj / ".bancada.json").read_text(encoding="utf-8"))
        except (OSError, ValueError):
            return {}

    def repo_de(self, proj):
        return (self._cfg(proj).get("coedicao") or {}).get("repo")

    def _incluir(self, proj, rel):
        partes = rel.split("/")
        if any(p.startswith(".") for p in partes) and rel != ".bancada.json":
            return False
        if rel.endswith((".tmp~", ".bancada-tmp", "~")):
            return False
        if len(partes) == 1 and rel.lower().endswith(".pdf") and (proj / (rel[:-4] + ".tex")).exists():
            return False  # PDF compilado (main.pdf ao lado de main.tex): cada um gera o seu
        return True

    def _locais(self, proj):
        res = {}
        for p in proj.rglob("*"):
            if p.is_file():
                rel = p.relative_to(proj).as_posix()
                if self._incluir(proj, rel):
                    res[rel] = p
        return res

    def _arvore(self, repo, sha):
        t = self._api("GET", "/repos/%s/git/trees/%s?recursive=1" % (repo, sha))
        return {i["path"]: i["sha"] for i in t.get("tree", []) if i.get("type") == "blob"}

    def _blob(self, repo, sha):
        b = self._api("GET", "/repos/%s/git/blobs/%s" % (repo, sha))
        return base64.b64decode(b.get("content", "")) if b.get("encoding", "base64") == "base64" else b.get("content", "").encode()

    def _para_lixeira(self, proj, rel):
        p = proj / rel
        if not p.exists():
            return
        self.lixeira.mkdir(parents=True, exist_ok=True)
        shutil.move(str(p), str(self.lixeira / ("github__%d__%s" % (time.time(), p.name))))

    # ------------------------------------------------------------ compartilhar / baixar
    def compartilhar(self, proj, nome_repo=""):
        if self.repo_de(proj):
            raise ErroCoedicao("Este projeto já está compartilhado.")
        nome = _slug(nome_repo or proj.name)
        r = None
        for k in range(1, 20):
            tent = nome if k == 1 else "%s-%d" % (nome, k)
            r = self._api("POST", "/user/repos", {"name": tent, "private": True, "auto_init": True,
                                                 "description": "%s: %s" % (DESCRICAO, proj.name),
                                                 "has_issues": False, "has_wiki": False, "has_projects": False}, aceita_erro=(422,))
            if r.get("_erro") != 422:
                break
        if not r or r.get("_erro"):
            raise ErroCoedicao("Não consegui criar o repositório no GitHub.")
        if not r.get("private"):
            raise ErroCoedicao("O GitHub não criou o repositório como privado. Nada foi enviado.")
        cfg = self._cfg(proj)
        cfg["coedicao"] = {"repo": r["full_name"], "branch": r.get("default_branch") or "main"}
        (proj / ".bancada.json").write_text(json.dumps(cfg, ensure_ascii=False, indent=1), encoding="utf-8")
        self._ref(r["full_name"], cfg["coedicao"]["branch"], tentativas=6)  # espera o GitHub criar o README inicial
        # primeiro envio: a arvore do projeto substitui o README criado pelo GitHub
        res = self.sincronizar(proj, primeira=True)
        return {"repo": r["full_name"], "url": r.get("html_url", WEB + "/" + r["full_name"]), **res}

    def _ref(self, repo, branch, tentativas=1):
        for k in range(tentativas):
            r = self._api("GET", "/repos/%s/git/ref/heads/%s" % (repo, branch), aceita_erro=(404, 409))
            if not r.get("_erro"):
                return r["object"]["sha"]
            time.sleep(1 + k)
        raise ErroCoedicao("O repositório ainda está vazio no GitHub. Tente de novo em alguns segundos.")

    def disponiveis(self, projetos_dir: Path):
        """Convites pendentes e repositorios da Bancada TeX que ainda nao estao neste aparelho."""
        locais = {}
        for cfgp in projetos_dir.glob("*/*/.bancada.json"):
            try:
                rr = (json.loads(cfgp.read_text(encoding="utf-8")).get("coedicao") or {}).get("repo")
            except (OSError, ValueError):
                rr = None
            if rr:
                locais[rr.lower()] = "%s/%s" % (cfgp.parent.parent.name, cfgp.parent.name)
        conv = []
        for i in self._api("GET", "/user/repository_invitations?per_page=100"):
            rp = i.get("repository", {})
            conv.append({"id": i["id"], "repo": rp.get("full_name"), "de": (i.get("inviter") or {}).get("login", ""),
                         "descricao": rp.get("description") or "", "privado": rp.get("private", True)})
        repos = []
        for rp in self._api("GET", "/user/repos?per_page=100&sort=pushed&affiliation=owner,collaborator"):
            if not (rp.get("description") or "").startswith(DESCRICAO):
                continue
            repos.append({"repo": rp["full_name"], "dono": rp["owner"]["login"], "descricao": rp.get("description", ""),
                          "nome": (rp.get("description") or "").split(":", 1)[-1].strip() or rp["name"],
                          "privado": rp.get("private"), "atualizado": _iso(rp.get("pushed_at", "")),
                          "local": locais.get(rp["full_name"].lower())})
        return {"convites": conv, "repos": repos}

    def baixar(self, projetos_dir: Path, repo, pasta, nome, convite=None):
        if convite:
            self._api("PATCH", "/user/repository_invitations/%s" % convite, {})
        info = self._api("GET", "/repos/%s" % repo)
        branch = info.get("default_branch") or "main"
        destino = projetos_dir / pasta / nome
        if destino.exists():
            raise ErroCoedicao("Já existe um projeto com esse nome nessa pasta.")
        sha = self._ref(repo, branch, tentativas=3)
        arv = self._arvore(repo, sha)
        destino.mkdir(parents=True)
        try:
            for rel, bsha in arv.items():
                alvo = (destino / rel).resolve()
                if destino.resolve() not in alvo.parents:
                    continue
                alvo.parent.mkdir(parents=True, exist_ok=True)
                alvo.write_bytes(self._blob(repo, bsha))
        except Exception:
            shutil.rmtree(destino, ignore_errors=True)
            raise
        cfg = self._cfg(destino)
        cfg["coedicao"] = {"repo": info["full_name"], "branch": branch}
        (destino / ".bancada.json").write_text(json.dumps(cfg, ensure_ascii=False, indent=1), encoding="utf-8")
        locais = {rel: sha_git(p.read_bytes()) for rel, p in self._locais(destino).items()}
        self._gravar_estado(destino, {"commit": sha, "arquivos": {k: v for k, v in arv.items() if k in locais}, "quando": time.time()})
        return {"pasta": pasta, "nome": nome, "arquivos": len(arv)}

    # ------------------------------------------------------------ sincronizar
    def sincronizar(self, proj, primeira=False):
        repo = self.repo_de(proj)
        if not repo:
            raise ErroCoedicao("Este projeto não está compartilhado.")
        tr = self._trava(proj)
        if not tr.acquire(blocking=False):
            return {"ok": False, "ocupado": True}
        try:
            for _ in range(4):
                r = self._uma_rodada(proj, repo, primeira)
                if r != "repetir":
                    return r
            raise ErroCoedicao("O projeto mudou no GitHub enquanto enviava. Tente de novo.")
        finally:
            tr.release()

    def _uma_rodada(self, proj, repo, primeira):
        c = self.conf()
        cfg = self._cfg(proj)
        branch = (cfg.get("coedicao") or {}).get("branch") or "main"
        est = self._estado(proj)
        base = {} if primeira else est.get("arquivos", {})  # sem estado: base vazia (tudo que difere vira conflito)
        remoto_commit = self._ref(repo, branch)
        remoto = base if (remoto_commit == est.get("commit") and not primeira) else self._arvore(repo, remoto_commit)
        comparar = {} if primeira else remoto  # no primeiro envio o README criado pelo GitHub e substituido
        locais = self._locais(proj)
        bytes_local = {}

        def ler(rel):
            if rel not in bytes_local:
                bytes_local[rel] = locais[rel].read_bytes() if rel in locais else None
            return bytes_local[rel]

        L = {rel: sha_git(ler(rel)) for rel in locais}
        mudou, conflitos, apagados = [], [], []
        autor_remoto = None
        for rel in sorted(set(L) | set(comparar) | set(base)):
            b, l, r = base.get(rel), L.get(rel), comparar.get(rel)
            if l == r or r == b:
                continue  # iguais, ou so mudou aqui (vai no envio)
            if l == b:  # so mudou no GitHub
                if r is None:
                    self._para_lixeira(proj, rel)
                    apagados.append(rel)
                else:
                    self._escrever(proj, rel, self._blob(repo, r))
                mudou.append(rel)
                continue
            # mudou dos dois lados
            if l is None:  # apagado aqui, editado la: volta a versao de la
                self._escrever(proj, rel, self._blob(repo, r))
                mudou.append(rel)
                continue
            if r is None:
                continue  # apagado la, editado aqui: fica a versao daqui
            dl, dr = ler(rel), self._blob(repo, r)
            if rel == ".bancada.json":
                try:
                    j = json.loads(dr.decode("utf-8"))
                    j.update(json.loads(dl.decode("utf-8")))
                    self._escrever(proj, rel, json.dumps(j, ensure_ascii=False, indent=1).encode())
                except ValueError:
                    pass
                continue
            if e_texto(rel, dl) and e_texto(rel, dr):
                if autor_remoto is None:
                    try:
                        cm = self._api("GET", "/repos/%s/git/commits/%s" % (repo, remoto_commit))
                        autor_remoto = (cm.get("author") or {}).get("name") or "GitHub"
                    except ErroCoedicao:
                        autor_remoto = "GitHub"
                db = self._blob(repo, b).decode("utf-8", "replace") if b else None
                txt, n = juntar(db, dl.decode("utf-8"), dr.decode("utf-8"),
                                "Sua versão (%s)" % (c.get("nome") or "você"), "Versão de %s" % autor_remoto)
                self._escrever(proj, rel, txt.encode("utf-8"))
                mudou.append(rel)
                if n:
                    conflitos.append({"arquivo": rel, "trechos": n})
            else:
                # binario editado dos dois lados: fica o daqui e o de la vira copia
                pp = Path(rel)
                copia = str(pp.with_name("%s (conflito %s)%s" % (pp.stem, time.strftime("%Y-%m-%d %Hh%M"), pp.suffix))).replace("\\", "/")
                self._escrever(proj, copia, dr)
                mudou.append(copia)
                conflitos.append({"arquivo": rel, "trechos": 0, "copia": copia})
        # o que existe agora aqui
        locais = self._locais(proj)
        bytes_local.clear()
        L2 = {rel: sha_git(ler(rel)) for rel in locais}
        novo_estado = {"commit": remoto_commit, "arquivos": dict(remoto), "quando": time.time()}
        envio = {rel for rel in set(L2) | set(comparar) if L2.get(rel) != comparar.get(rel)}
        marcados = sorted(rel for rel in envio if rel in L2 and e_texto(rel, ler(rel)) and tem_conflito(ler(rel).decode("utf-8", "replace")))
        if marcados or not envio:
            if not primeira:
                self._gravar_estado(proj, novo_estado)
            return {"ok": True, "enviado": False, "mudou": mudou, "apagados": apagados, "conflitos": conflitos,
                    "pendentes": marcados, "commit": remoto_commit,
                    "msg": "Há trechos em conflito para resolver. O envio espera até você escolher." if marcados else ""}
        grandes = [rel for rel in envio if rel in locais and len(ler(rel)) > LIMITE]
        if grandes:
            raise ErroCoedicao("Arquivo grande demais para o GitHub (mais de 50 MB): " + ", ".join(grandes))
        # envio
        itens, resumo = [], []
        for rel in sorted(envio):
            if rel in L2:
                dados = ler(rel)
                bl = self._api("POST", "/repos/%s/git/blobs" % repo, {"content": base64.b64encode(dados).decode(), "encoding": "base64"})
                itens.append({"path": rel, "mode": "100644", "type": "blob", "sha": bl["sha"]})
                if rel == ".bancada.json":
                    continue
                if comparar.get(rel) is None:
                    resumo.append((rel, "novo", None))
                elif e_texto(rel, dados):
                    try:
                        antes = self._blob(repo, comparar[rel]).decode("utf-8", "replace")
                        resumo.append((rel, "editado", _contagem(antes, dados.decode("utf-8", "replace"))))
                    except ErroCoedicao:
                        resumo.append((rel, "editado", None))
                else:
                    resumo.append((rel, "editado", None))
            elif not primeira:
                itens.append({"path": rel, "mode": "100644", "type": "blob", "sha": None})
                resumo.append((rel, "apagado", None))
        corpo = {"tree": itens} if primeira else {"base_tree": remoto_commit, "tree": itens}
        arv = self._api("POST", "/repos/%s/git/trees" % repo, corpo)
        nome = c.get("nome") or c.get("login") or "Bancada TeX"
        msg = self._mensagem(nome, resumo, primeira)
        quando = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
        cm = self._api("POST", "/repos/%s/git/commits" % repo, {
            "message": msg, "tree": arv["sha"], "parents": [remoto_commit],
            "author": {"name": nome, "email": c.get("email") or "bancada@localhost", "date": quando}})
        up = self._api("PATCH", "/repos/%s/git/refs/heads/%s" % (repo, branch), {"sha": cm["sha"], "force": bool(primeira)}, aceita_erro=(409, 422))
        if up.get("_erro"):
            return "repetir"  # alguem enviou antes: junta de novo
        self._gravar_estado(proj, {"commit": cm["sha"], "arquivos": dict(L2), "quando": time.time()})
        return {"ok": True, "enviado": True, "mudou": mudou, "apagados": apagados, "conflitos": conflitos, "pendentes": [],
                "commit": cm["sha"], "mensagem": msg.split("\n")[0]}

    @staticmethod
    def _escrever(proj, rel, dados: bytes):
        p = (proj / rel).resolve()
        if proj.resolve() not in p.parents:
            raise ErroCoedicao("caminho inválido vindo do GitHub: " + rel)
        p.parent.mkdir(parents=True, exist_ok=True)
        tmp = p.with_name(p.name + ".bancada-tmp")
        tmp.write_bytes(dados)
        os.replace(tmp, p)

    @staticmethod
    def _mensagem(nome, resumo, primeira):
        if primeira:
            titulo = "%s compartilhou o projeto (%d arquivos)" % (nome, len(resumo))
        elif len(resumo) == 1:
            rel, tipo, ct = resumo[0]
            verbo = {"novo": "adicionou", "editado": "editou", "apagado": "apagou"}[tipo]
            titulo = "%s %s %s" % (nome, verbo, rel) + (" (+%d −%d)" % ct if ct else "")
        elif not resumo:
            titulo = "%s alterou as configurações do projeto" % nome
        else:
            partes = []
            for tipo, verbo in (("editado", "editou"), ("novo", "adicionou"), ("apagado", "apagou")):
                nomes = [r[0].split("/")[-1] for r in resumo if r[1] == tipo]
                if nomes:
                    partes.append("%s %s" % (verbo, ", ".join(nomes[:3]) + (" e mais %d" % (len(nomes) - 3) if len(nomes) > 3 else "")))
            titulo = nome + " " + (" e ".join(partes) if len(partes) <= 2 else ", ".join(partes[:-1]) + " e " + partes[-1])
        linhas = []
        for rel, tipo, ct in resumo[:60]:
            linhas.append("%s: %s" % (rel, ("+%d −%d" % ct) if ct else tipo))
        return titulo + ("\n\n" + "\n".join(linhas) if len(resumo) > 1 or primeira else "")

    # ------------------------------------------------------------ pessoas
    def pessoas(self, proj):
        repo = self.repo_de(proj)
        if not repo:
            return {"repo": None}
        info = self._api("GET", "/repos/%s" % repo)
        dono = info["owner"]["login"]
        login = self.conf().get("login")
        pode = bool((info.get("permissions") or {}).get("admin"))
        colab, conv = [], []
        try:
            for u in self._api("GET", "/repos/%s/collaborators?per_page=100" % repo):
                colab.append({"login": u["login"], "dono": u["login"] == dono, "voce": u["login"] == login})
        except ErroCoedicao:
            colab = [{"login": dono, "dono": True, "voce": dono == login}]
        if pode:
            for i in self._api("GET", "/repos/%s/invitations?per_page=100" % repo):
                conv.append({"id": i["id"], "login": (i.get("invitee") or {}).get("login", "?")})
        return {"repo": repo, "url": info.get("html_url", WEB + "/" + repo), "privado": info.get("private"), "dono": dono,
                "admin": pode, "pessoas": colab, "convites": conv}

    def convidar(self, proj, usuario):
        repo = self.repo_de(proj)
        usuario = (usuario or "").strip().lstrip("@")
        if not re.match(r"^[A-Za-z0-9-]{1,39}$", usuario):
            raise ErroCoedicao("Digite o nome de usuário do GitHub (ex.: maria-silva), não o e-mail.")
        u = self._api("GET", "/users/%s" % usuario, aceita_erro=(404,))
        if u.get("_erro"):
            raise ErroCoedicao("Não existe usuário \"%s\" no GitHub. Peça para a pessoa conferir o nome de usuário." % usuario)
        r = self._api("PUT", "/repos/%s/collaborators/%s" % (repo, usuario), {"permission": "push"})
        return {"convidado": usuario, "ja_tinha": not r}

    def remover(self, proj, usuario=None, convite=None):
        repo = self.repo_de(proj)
        if convite:
            self._api("DELETE", "/repos/%s/invitations/%s" % (repo, convite))
        elif usuario:
            self._api("DELETE", "/repos/%s/collaborators/%s" % (repo, usuario))
        return self.pessoas(proj)

    # ------------------------------------------------------------ historico
    def historico(self, proj, pagina=1):
        repo = self.repo_de(proj)
        branch = (self._cfg(proj).get("coedicao") or {}).get("branch") or "main"
        lista = self._api("GET", "/repos/%s/commits?sha=%s&per_page=40&page=%d" % (repo, branch, pagina))
        res = []
        for cm in lista:
            a = cm["commit"].get("author") or {}
            msg = cm["commit"].get("message", "")
            if msg.startswith("Initial commit"):
                continue
            res.append({"sha": cm["sha"], "autor": a.get("name") or (cm.get("author") or {}).get("login", "?"),
                        "login": (cm.get("author") or {}).get("login", ""), "quando": _iso(a.get("date", "")),
                        "titulo": msg.split("\n")[0], "detalhes": [l for l in msg.split("\n")[2:] if l.strip()][:8]})
        est = self._estado(proj)
        return {"repo": repo, "commits": res, "sincronizado": est.get("commit"), "quando": est.get("quando")}

    def detalhe(self, proj, sha):
        repo = self.repo_de(proj)
        if not re.match(r"^[0-9a-f]{7,40}$", sha or ""):
            raise ErroCoedicao("versão inválida")
        cm = self._api("GET", "/repos/%s/commits/%s" % (repo, sha))
        return {"sha": sha, "autor": (cm["commit"].get("author") or {}).get("name", "?"), "titulo": cm["commit"]["message"].split("\n")[0],
                "arquivos": [{"arquivo": f["filename"], "estado": f.get("status"), "mais": f.get("additions", 0), "menos": f.get("deletions", 0),
                              "diff": f.get("patch", "")[:60000]} for f in cm.get("files", [])]}

    def textos_em(self, proj, sha, extensoes):
        """Arquivos de texto do projeto numa versao do GitHub: {caminho: texto}."""
        repo = self.repo_de(proj)
        if not re.match(r"^[0-9a-f]{7,40}$", sha or ""):
            raise ErroCoedicao("versão inválida")
        cm = self._api("GET", "/repos/%s/git/commits/%s" % (repo, sha)) if len(sha) == 40 else self._api("GET", "/repos/%s/commits/%s" % (repo, sha))["commit"]
        arv = self._arvore(repo, cm["tree"]["sha"])
        res = {}
        for rel, b in arv.items():
            if os.path.splitext(rel)[1].lower() in extensoes:
                res[rel] = self._blob(repo, b).decode("utf-8", "replace")
        return res

    def desligar(self, proj):
        cfg = self._cfg(proj)
        cfg.pop("coedicao", None)
        (proj / ".bancada.json").write_text(json.dumps(cfg, ensure_ascii=False, indent=1), encoding="utf-8")
        shutil.rmtree(proj / ".coedicao", ignore_errors=True)
        return {"ok": True}
