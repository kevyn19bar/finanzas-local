#!/data/data/com.termux/files/usr/bin/bash
set -e

echo "=== Instalación de Finanzas Local (Termux + Node + SQLite) ==="
pkg update -y
pkg install -y nodejs git

if [ ! -d "$HOME/finanzas-local" ]; then
  echo "Copia o clona el repo en $HOME/finanzas-local y vuelve a ejecutar este script."
  exit 1
fi

cd "$HOME/finanzas-local"
npm install
npm --prefix client install
npm --prefix client run build

# Configurar auto-arranque con Termux:Boot
mkdir -p "$HOME/.termux/boot"
cat << 'EOF' > "$HOME/.termux/boot/start-finanzas-local.sh"
#!/data/data/com.termux/files/usr/bin/bash
termux-wake-lock
cd "$HOME/finanzas-local"
nohup node src/server.js > "$HOME/finanzas-local/server.log" 2>&1 &
EOF
chmod +x "$HOME/.termux/boot/start-finanzas-local.sh"

echo "=== Listo ==="
echo "Para iniciar ahora: cd ~/finanzas-local && npm start"
echo "Luego abre en Chrome Android: http://127.0.0.1:3000"
