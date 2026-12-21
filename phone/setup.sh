#!/data/data/com.termux/files/usr/bin/bash
# ألفا لاب — تجهيز جوال أندرويد (Termux) كمنصة تجارب:
#   prod    : الموقع :8080  +  PocketBase :8090
#   staging : الموقع :8081  +  PocketBase :8091  (نسخة مستقلة للتجارب)
#   sshd    : :8022 (تحكم من الكمبيوتر عبر adb forward)
# يُشغَّل مرة واحدة من Termux:  bash ~/storage/shared/alpha-lab/phone/setup.sh
set -euo pipefail

PB_VERSION="${PB_VERSION:-0.39.11}"
SHARED="$HOME/storage/shared/alpha-lab"   # ما يرفعه الكمبيوتر عبر adb push
LAB="$HOME/alpha-lab"

[ -d "$SHARED" ] || { echo "✗ لم أجد $SHARED — شغّل termux-setup-storage ثم ارفع الحزمة من الكمبيوتر"; exit 1; }

echo "▶ الحزم…"
export DEBIAN_FRONTEND=noninteractive
APT_OPTS=(-y -o Dpkg::Options::=--force-confnew -o Dpkg::Options::=--force-confdef)
apt-get update
apt-get "${APT_OPTS[@]}" full-upgrade
apt-get "${APT_OPTS[@]}" install nodejs-lts openssh wget unzip rsync iproute2 termux-api

echo "▶ PocketBase $PB_VERSION (linux_arm64)…"
mkdir -p "$LAB/bin" "$LAB/logs" "$LAB/secrets"
if ! "$LAB/bin/pocketbase" --version 2>/dev/null | grep -q "$PB_VERSION"; then
  tmp="$(mktemp -d)"
  wget -q --show-progress -O "$tmp/pb.zip" \
    "https://github.com/pocketbase/pocketbase/releases/download/v${PB_VERSION}/pocketbase_${PB_VERSION}_linux_arm64.zip"
  unzip -o -q "$tmp/pb.zip" pocketbase -d "$LAB/bin"
  chmod +x "$LAB/bin/pocketbase"
  rm -rf "$tmp"
fi
"$LAB/bin/pocketbase" --version

echo "▶ أداة التحكم lab…"
install -m 755 "$SHARED/phone/lab.sh" "$PREFIX/bin/lab"

echo "▶ SSH (منفذ 8022، مفتاح فقط)…"
mkdir -p "$HOME/.ssh"; chmod 700 "$HOME/.ssh"
if [ -f "$SHARED/ssh/id_ed25519.pub" ]; then
  grep -qxF "$(cat "$SHARED/ssh/id_ed25519.pub")" "$HOME/.ssh/authorized_keys" 2>/dev/null \
    || cat "$SHARED/ssh/id_ed25519.pub" >> "$HOME/.ssh/authorized_keys"
  chmod 600 "$HOME/.ssh/authorized_keys"
fi
cfg="$PREFIX/etc/ssh/sshd_config"
grep -q '^PasswordAuthentication no' "$cfg" || echo 'PasswordAuthentication no' >> "$cfg"

echo "▶ نشر البيئتين…"
lab deploy prod
lab deploy staging

for env in prod staging; do
  sf="$LAB/secrets/$env-admin.txt"
  if [ ! -f "$sf" ]; then
    pass="$(head -c 18 /dev/urandom | base64 | tr -dc 'A-Za-z0-9' | head -c 20)"
    ( cd "$LAB/$env/pb" && "$LAB/bin/pocketbase" superuser upsert "admin@alpha.lab" "$pass" --dir pb_data >/dev/null )
    printf 'email=admin@alpha.lab\npassword=%s\n' "$pass" > "$sf"; chmod 600 "$sf"
  fi
done

# تشغيل تلقائي عند فتح Termux (وعند الإقلاع إن ثُبّت Termux:Boot)
grep -q 'lab autostart' "$HOME/.bashrc" 2>/dev/null || echo 'lab autostart >/dev/null 2>&1 &' >> "$HOME/.bashrc"
mkdir -p "$HOME/.termux/boot"
printf '#!/data/data/com.termux/files/usr/bin/sh\n# Termux:Boot — يشغّل ssh والسيرفرات بعد إعادة تشغيل الجوال\nexec lab autostart\n' > "$HOME/.termux/boot/alpha-lab"
chmod +x "$HOME/.termux/boot/alpha-lab"

lab start
lab status
echo "✓ جاهز. كلمات مرور لوحة PocketBase في: $LAB/secrets/"
