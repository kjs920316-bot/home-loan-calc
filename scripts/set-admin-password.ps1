# 관리자 화면 비밀번호 등록. 실행: powershell -ExecutionPolicy Bypass -File scripts/set-admin-password.ps1
# 비밀번호는 이 PC와 Google Secret Manager 밖으로 나가지 않고, 임시 파일은 끝나면 지운다.
Set-Location (Join-Path $PSScriptRoot "..")
while ($true) {
  $k = (Read-Host "새 관리자 비밀번호 (16자 이상, 입력한 글자가 보입니다)").Trim()
  if ($k.Length -ge 16) { break }
  Write-Host "지금 $($k.Length)자입니다. 16자 이상으로 다시 입력해 주세요." -ForegroundColor Yellow
}
$tmp = Join-Path $env:TEMP ("adm-" + [guid]::NewGuid().ToString("N"))
try {
  [IO.File]::WriteAllText($tmp, $k)
  npx firebase functions:secrets:set ADMIN_DASHBOARD_KEY --data-file $tmp --force --project home-loan-calc-j1
  $code = $LASTEXITCODE
} finally {
  if (Test-Path $tmp) { Remove-Item $tmp -Force }
}
if ($code -eq 0) { Write-Host "$($k.Length)자 비밀번호 등록 완료" -ForegroundColor Green } else { Write-Host "등록 실패 (코드 $code)" -ForegroundColor Red }
