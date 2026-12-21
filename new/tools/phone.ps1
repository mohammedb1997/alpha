<#
  ألفا لاب — التحكم بالجوال من الكمبيوتر (عبر USB / ADB)

  .\tools\phone.ps1 push                 يرفع الحزمة الكاملة (أول تثبيت) إلى /sdcard/alpha-lab
  .\tools\phone.ps1 deploy staging       يرفع نسخة المجلد الحالي ويُنشرها في staging
  .\tools\phone.ps1 deploy prod          نفس الشيء للإنتاج
  .\tools\phone.ps1 promote              staging ← prod
  .\tools\phone.ps1 forward              يفتح المنافذ على الكمبيوتر (localhost:8080/8081/8090/8091/8022)
  .\tools\phone.ps1 lab status           أي أمر lab على الجوال عبر SSH
  .\tools\phone.ps1 ssh                  جلسة طرفية على الجوال
  .\tools\phone.ps1 apps                 يتأكد أن التطبيقات في ~\.alpha-lab\disabled-apps.txt معطّلة ومتوقفة
  .\tools\phone.ps1 boot                 بعد إعادة تشغيل الجوال: افتح القفل مرة (scrcpy) ثم هذا الأمر يشغّل كل شيء
#>
param([Parameter(Position = 0)][string]$Action = 'status', [Parameter(Position = 1, ValueFromRemainingArguments)][string[]]$Rest)
$ErrorActionPreference = 'Stop'

$Root = Split-Path $PSScriptRoot -Parent
$Adb = $env:ADB
if (-not $Adb) {
  $Adb = @("$env:USERPROFILE\Downloads\platform-tools-latest-windows\platform-tools\adb.exe",
           "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe", 'adb') |
         Where-Object { $_ -eq 'adb' -or (Test-Path $_) } | Select-Object -First 1
}
$Key = "$env:USERPROFILE\.ssh\alpha_lab_ed25519"
$Remote = '/sdcard/alpha-lab'
$Ports = 8080, 8081, 8090, 8091, 8022
$SshOpts = @('-i', $Key, '-p', '8022', '-o', 'HostKeyAlias=alpha-lab', '-o', 'StrictHostKeyChecking=accept-new',
             '-o', "UserKnownHostsFile=$env:USERPROFILE\.ssh\alpha_lab_known_hosts", '-o', 'ConnectTimeout=10')

function Invoke-Adb { & $Adb @args; if ($LASTEXITCODE) { throw "adb $($args -join ' ') فشل" } }

function Assert-Device {
  $st = (& $Adb get-state 2>&1) -join ''
  if ($st -ne 'device') { throw "الجوال غير جاهز ($st). وافق على «السماح بتصحيح USB» في الجوال." }
}

function New-Bundle {
  $b = Join-Path ([IO.Path]::GetTempPath()) "alpha-lab-bundle"
  Remove-Item $b -Recurse -Force -ErrorAction SilentlyContinue
  New-Item -ItemType Directory "$b\site", "$b\phone", "$b\ssh" | Out-Null
  foreach ($i in 'css', 'fonts', 'js', 'vendor', 'index.html', 'host.html', 'play.html', 'live.html', 'race.html', 'snake.html', 'server.js', '.nojekyll') {
    if (Test-Path "$Root\$i") { Copy-Item "$Root\$i" "$b\site\" -Recurse }
  }
  $ver = (git -C $Root rev-parse --short HEAD) + $(if (git -C $Root status --porcelain) { '+dirty' } else { '' })
  [IO.File]::WriteAllText("$b\site\VERSION", "$ver $(Get-Date -Format s)")
  node "$Root\tools\export_qbank_json.js" "$b\phone\pb_seed\questions.json" | Out-Null
  Copy-Item "$Root\phone\pb_migrations", "$Root\phone\setup.sh", "$Root\phone\lab.sh" "$b\phone\" -Recurse
  if (-not (Test-Path $Key)) {
    New-Item -ItemType Directory -Force (Split-Path $Key) | Out-Null
    cmd /c "ssh-keygen -q -t ed25519 -N `"`" -C alpha-lab -f `"$Key`"" | Out-Null
  }
  Copy-Item "$Key.pub" "$b\ssh\id_ed25519.pub"
  return $b
}

function Push-Bundle([string]$Dest) {
  $b = New-Bundle
  Invoke-Adb shell "rm -rf '$Dest' && mkdir -p '$Dest'"
  Get-ChildItem $b -Force | ForEach-Object { Invoke-Adb push --sync $_.FullName "$Dest/" | Out-Null }
  Write-Host "✓ رُفعت الحزمة إلى $Dest"
}

function Open-Forward { foreach ($p in $Ports) { Invoke-Adb forward "tcp:$p" "tcp:$p" | Out-Null } }

function Invoke-Lab([string]$Cmd) {
  Open-Forward
  ssh @SshOpts 127.0.0.1 $Cmd
}

Assert-Device
switch ($Action) {
  'push'    { Push-Bundle $Remote }
  'deploy'  { $env_ = $Rest[0]; if ($env_ -notin 'prod', 'staging') { throw 'deploy prod|staging' }
              Push-Bundle "$Remote/incoming/$env_"; Invoke-Lab "install -m 755 ~/storage/shared/alpha-lab/incoming/$env_/phone/lab.sh `$PREFIX/bin/lab && lab deploy $env_ && lab restart $env_" }
  'promote' { Invoke-Lab 'lab promote' }
  'forward' { Open-Forward; $Ports | ForEach-Object { "http://localhost:$_" } }
  'lab'     { Invoke-Lab ("lab " + ($Rest -join ' ')) }
  'ssh'     { Open-Forward; ssh @SshOpts 127.0.0.1 }
  'status'  { Invoke-Lab 'lab status' }
  'boot'    { # Termux:Boot يحظره Play Protect، ومع قفل الشاشة لا يُقلع Termux قبل فتح القفل أصلاً،
              # فنشغّل Termux عبر adb و .bashrc يشغّل lab autostart (ssh + prod + staging)
              if (-not ((& $Adb shell dumpsys user) -match 'RUNNING_UNLOCKED')) {
                throw 'الجوال لم يُفتح قفله منذ التشغيل: افتح القفل مرة عبر scrcpy ثم أعد الأمر' }
              Invoke-Adb shell am start -n com.termux/.app.TermuxActivity | Out-Null
              Open-Forward; $ProgressPreference = 'SilentlyContinue'; $ok = $false
              foreach ($i in 1..30) {
                try { Invoke-WebRequest http://127.0.0.1:8080/api/info -UseBasicParsing -TimeoutSec 3 | Out-Null; $ok = $true; break }
                catch { Start-Sleep 2 } }
              if (-not $ok) { throw 'لم يستجب السيرفر خلال دقيقة — جرّب: .\tools\phone.ps1 lab start' }
              Invoke-Lab 'lab status' }
  'apps'    { $list = "$env:USERPROFILE\.alpha-lab\disabled-apps.txt"
              if (-not (Test-Path $list)) { throw "لا توجد قائمة: $list" }
              $pkgs = Get-Content $list -Encoding UTF8 | ForEach-Object { $_.Trim() } | Where-Object { $_ -and -not $_.StartsWith('#') }
              $disabled = (& $Adb shell pm list packages -d) -replace '^package:', ''
              $running = & $Adb shell ps -A -o NAME
              $fixed = 0
              foreach ($p in $pkgs) {
                if ($disabled -notcontains $p) {
                  & $Adb shell pm disable-user --user 0 $p | Out-Null; & $Adb shell am force-stop $p
                  Write-Host "↺ عاد للعمل فأُعيد تعطيله: $p" -ForegroundColor Yellow; $fixed++
                } elseif ($running -contains $p) {
                  & $Adb shell am force-stop $p
                  Write-Host "■ معطّل لكن عمليته باقية (أُوقفت إن أمكن): $p"
                }
              }
              Write-Host "✓ $($pkgs.Count) تطبيقاً في القائمة، أُعيد تعطيل $fixed" }
  default   { Get-Content $PSCommandPath -TotalCount 12 }
}
