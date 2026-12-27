#!/data/data/com.termux/files/usr/bin/bash
# Bancada TeX — instalação no Termux (Android). Cria o comando "bancada".
DIR="$(cd "$(dirname "$0")" && pwd)"
echo "Instalando o Python (se ainda não estiver instalado)..."
pkg install -y python >/dev/null 2>&1 || pkg install -y python
cat > "$PREFIX/bin/bancada" <<FIM
#!/data/data/com.termux/files/usr/bin/bash
# Abre a Bancada TeX. Para fechar: Ctrl+C (ou feche a sessão do Termux).
termux-wake-lock 2>/dev/null
trap 'termux-wake-unlock 2>/dev/null' EXIT
cd "$DIR" && python bancada.py "\$@"
FIM
chmod +x "$PREFIX/bin/bancada"
echo
echo "Pronto! Para abrir a Bancada TeX, digite:  bancada"
