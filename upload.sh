#!/usr/bin/env bash
# Jalankan dari folder ini: bash upload.sh
set -e
cd "$(dirname "$0")"
command -v git >/dev/null && command -v gh >/dev/null || pkg install -y git gh
gh auth status >/dev/null 2>&1 || gh auth login --web --git-protocol https --scopes workflow
gh auth setup-git
[ -d .git ] || git init -b main
git config user.name >/dev/null || git config user.name "Kira"
git config user.email >/dev/null || git config user.email "kira@users.noreply.github.com"
# Kunci APK dibuat sekali, disimpan sebagai secret (tidak ikut terunggah ke kode)
KUNCI="$HOME/kira-kunci.keystore"
buat_kunci(){
  command -v keytool >/dev/null || pkg install -y openjdk-17
  [ -f "$KUNCI" ] || keytool -genkeypair -keystore "$KUNCI" -storepass android -keypass android -alias androiddebugkey -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=Kira AI"
}
git add .
git diff --cached --quiet || git commit -m "Kira AI $(date '+%d-%m %H:%M')"
# Pasang secret sebelum push supaya build pertama sudah memakainya
if gh repo view kira-ai >/dev/null 2>&1 && ! gh secret list -R "$(gh api user -q .login)/kira-ai" | grep -q DEBUG_KEYSTORE; then
  buat_kunci; base64 -w0 "$KUNCI" | gh secret set DEBUG_KEYSTORE -R "$(gh api user -q .login)/kira-ai"
fi
if git remote get-url origin >/dev/null 2>&1; then git push -u origin main
elif gh repo view kira-ai >/dev/null 2>&1; then echo "Repo kira-ai sudah ada di akun Anda. Kirim screenshot ini."; exit 1
else gh repo create kira-ai --private --source=. --push; fi
# Update langsung di aplikasi: web diterbitkan lewat GitHub Pages
if [ "$(gh repo view --json visibility -q .visibility)" != "PUBLIC" ]; then
  echo; echo "Agar aplikasi bisa update sendiri, repo harus PUBLIK (kodenya bisa dilihat siapa saja)."
  read -r -p "Ketik YA untuk lanjut: " ok
  [ "$ok" = "YA" ] || { echo "Dibatalkan. Repo tetap privat, web tidak diterbitkan."; exit 0; }
  gh repo edit --visibility public --accept-visibility-change-consequences
fi
gh api "repos/{owner}/{repo}/pages" >/dev/null 2>&1 || gh api -X POST "repos/{owner}/{repo}/pages" -f build_type=workflow >/dev/null
gh workflow run pages.yml
echo; echo "SELESAI. Buka tab Actions:"; echo "$(gh repo view --json url -q .url)/actions"
