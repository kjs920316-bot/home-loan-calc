# 알림 메일 계정 등록. 실행: powershell -ExecutionPolicy Bypass -File scripts/set-alert-mail.ps1
# 값은 이 PC와 Google Secret Manager 밖으로 나가지 않고, 임시 파일은 끝나면 지운다.
Set-Location (Join-Path $PSScriptRoot "..")
while ($true) {
  $user = (Read-Host "네이버 메일 주소 (알림을 받을 주소)").Trim()
  if ($user -match '^[^@\s]+@naver\.com$') { break }
  Write-Host "아이디@naver.com 형식으로 입력해 주세요." -ForegroundColor Yellow
}
while ($true) {
  $pass = ((Read-Host "애플리케이션 비밀번호 (네이버 로그인 비밀번호 아님, 입력한 글자가 보입니다)") -replace '\s', '')
  if ($pass.Length -ge 8) { break }
  Write-Host "지금 $($pass.Length)자입니다. 네이버에서 만든 애플리케이션 비밀번호를 그대로 입력해 주세요." -ForegroundColor Yellow
}
$tmp = Join-Path $env:TEMP ("mail-" + [guid]::NewGuid().ToString("N"))
try {
  [IO.File]::WriteAllText($tmp, (@{ user = $user; pass = $pass } | ConvertTo-Json -Compress))
  npx firebase functions:secrets:set ALERT_MAIL --data-file $tmp --force --project home-loan-calc-j1
  $code = $LASTEXITCODE
} finally {
  if (Test-Path $tmp) { Remove-Item $tmp -Force }
}
if ($code -eq 0) { Write-Host "알림 메일 등록 완료" -ForegroundColor Green } else { Write-Host "등록 실패 (코드 $code)" -ForegroundColor Red }
