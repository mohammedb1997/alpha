#!/data/data/com.termux/files/usr/bin/bash
# lab — التحكم بمنصة ألفا لاب على الجوال
#   lab start|stop|restart [prod|staging|all]
#   lab status
#   lab deploy prod|staging        ينشر آخر حزمة رفعها الكمبيوتر إلى البيئة
#   lab promote                    ينسخ موقع staging إلى prod (بدون لمس بيانات prod)
#   lab reset-staging              يعيد بيانات staging نسخةً من prod
#   lab logs [prod|staging] [site|pb]
set -uo pipefail

LAB="$HOME/alpha-lab"
SHARED="$HOME/storage/shared/alpha-lab"
PB="$LAB/bin/pocketbase"
declare -A SITE_PORT=([prod]=8080 [staging]=8081)
declare -A PB_PORT=([prod]=8090 [staging]=8091)

envs() { case "${1:-all}" in all) echo prod staging;; prod|staging) echo "$1";; *) echo "✗ بيئة غير معروفة: $1" >&2; exit 2;; esac; }
pidf() { echo "$LAB/run/$1-$2.pid"; }
alive() { local f; f="$(pidf "$1" "$2")"; [ -f "$f" ] && kill -0 "$(cat "$f")" 2>/dev/null; }
ip_wlan() { ip -4 addr show wlan0 2>/dev/null | awk '/inet /{sub(/\/.*/,"",$2);print $2}'; }

# spawn <pidfile> <logfile> <dir> <cmd...>
# جلسة مستقلة (لا يوقفها Ctrl+C ولا إغلاق الطرفية/SSH)، والعملية تكتب رقمها بنفسها قبل exec
spawn() {
  local pf=$1 log=$2 dir=$3; shift 3
  ( cd "$dir" || exit 1; exec setsid sh -c 'echo $$ >"$0"; exec "$@"' "$pf" "$@" ) </dev/null >>"$log" 2>&1 &
}

start_one() {
  local env=$1; mkdir -p "$LAB/run" "$LAB/logs"
  [ -d "$LAB/$env/site" ] || { echo "✗ $env غير منشورة (lab deploy $env)"; return 1; }
  alive "$env" pb || spawn "$(pidf "$env" pb)" "$LAB/logs/$env-pb.log" "$LAB/$env/pb" \
    "$PB" serve --http="0.0.0.0:${PB_PORT[$env]}" --dir pb_data --migrationsDir pb_migrations
  alive "$env" site || spawn "$(pidf "$env" site)" "$LAB/logs/$env-site.log" "$LAB/$env/site" \
    env PORT="${SITE_PORT[$env]}" PB_URL="http://127.0.0.1:${PB_PORT[$env]}" ALPHA_ENV="$env" node server.js
}
stop_one() {
  local env=$1 s pid n
  for s in site pb; do
    if alive "$env" "$s"; then
      pid=$(cat "$(pidf "$env" "$s")"); kill "$pid" 2>/dev/null
      # ننتظر الخروج الفعلي (حتى 10 ث) كي لا يتسابق التشغيل التالي على المنفذ أو قاعدة البيانات
      for n in $(seq 50); do kill -0 "$pid" 2>/dev/null || break; sleep 0.2; done
      kill -0 "$pid" 2>/dev/null && kill -9 "$pid" 2>/dev/null
    fi
    rm -f "$(pidf "$env" "$s")"
  done
}

deploy() {
  local env=$1 src="$SHARED/incoming/$1"
  [ -d "$src/site" ] || src="$SHARED"     # أول تثبيت: الحزمة في الجذر
  [ -f "$src/site/server.js" ] || { echo "✗ لا توجد حزمة في $src"; return 1; }
  mkdir -p "$LAB/$env/site" "$LAB/$env/pb/pb_migrations" "$LAB/$env/pb/pb_seed"
  rsync -a --delete "$src/site/" "$LAB/$env/site/"
  rsync -a "$src/phone/pb_migrations/" "$LAB/$env/pb/pb_migrations/"
  rsync -a "$src/phone/pb_seed/" "$LAB/$env/pb/pb_seed/"
  echo "✓ نُشر $env ($(cat "$LAB/$env/site/VERSION" 2>/dev/null || echo '?'))"
  if alive "$env" site; then stop_one "$env"; start_one "$env"; fi
}

case "${1:-status}" in
  start)   for e in $(envs "${2:-all}"); do start_one "$e"; done; sleep 2; "$0" status ;;
  stop)    for e in $(envs "${2:-all}"); do stop_one "$e"; done; echo "✓ أُوقف" ;;
  restart) for e in $(envs "${2:-all}"); do stop_one "$e"; start_one "$e"; done; sleep 2; "$0" status ;;
  autostart) termux-wake-lock 2>/dev/null; pgrep -x sshd >/dev/null || sshd; for e in prod staging; do start_one "$e"; done ;;
  deploy)  deploy "${2:?prod أو staging}" ;;
  promote) rsync -a --delete "$LAB/staging/site/" "$LAB/prod/site/"
           rsync -a "$LAB/staging/pb/pb_migrations/" "$LAB/prod/pb/pb_migrations/"
           stop_one prod; start_one prod; echo "✓ رُقّي staging إلى prod" ;;
  reset-staging) # نوقف prod لحظياً كي تُنسخ قاعدة SQLite (مع ملفات WAL) في حالة متّسقة
           prod_up=0; alive prod pb && prod_up=1
           stop_one staging; [ "$prod_up" = 1 ] && stop_one prod
           rm -rf "$LAB/staging/pb/pb_data"; cp -r "$LAB/prod/pb/pb_data" "$LAB/staging/pb/pb_data"
           [ "$prod_up" = 1 ] && start_one prod; start_one staging; echo "✓ staging = نسخة من prod" ;;
  logs)    tail -n 60 -f "$LAB/logs/${2:-prod}-${3:-site}.log" ;;
  status)
    ip="$(ip_wlan)"
    pgrep -x sshd >/dev/null && echo "ssh      : يعمل :8022" || echo "ssh      : متوقف"
    for e in prod staging; do
      for s in site pb; do
        port=$([ "$s" = site ] && echo "${SITE_PORT[$e]}" || echo "${PB_PORT[$e]}")
        st=$(alive "$e" "$s" && echo "✓ يعمل" || echo "✗ متوقف")
        printf '%-8s %-4s : %s  http://%s:%s%s\n' "$e" "$s" "$st" "${ip:-127.0.0.1}" "$port" "$([ "$s" = pb ] && echo /_/)"
      done
    done ;;
  *) sed -n '2,9p' "$0"; exit 2 ;;
esac
