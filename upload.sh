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
git add .
git diff --cached --quiet || git commit -m "Kira AI $(date '+%d-%m %H:%M')"
if git remote get-url origin >/dev/null 2>&1; then git push -u origin main
elif gh repo view kira-ai >/dev/null 2>&1; then echo "Repo kira-ai sudah ada di akun Anda. Kirim screenshot ini."; exit 1
else gh repo create kira-ai --private --source=. --push; fi
echo; echo "SELESAI. Buka tab Actions:"; echo "$(gh repo view --json url -q .url)/actions"
