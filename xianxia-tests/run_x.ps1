# 修仙版验收 runner (ASCII-only on purpose: PowerShell 5.1 reads .ps1 as ANSI).
#
# Machine discipline: only ONE heavy browser job at a time on this box.
# So the default is "print the plan"; -Run is required to actually launch a browser.
#
#   pwsh -File xianxia-tests\run_x.ps1 -Py <python.exe>
#   pwsh -File xianxia-tests\run_x.ps1 -Py <python.exe> -Run
#   pwsh -File xianxia-tests\run_x.ps1 -Py <python.exe> -Run -Only parity
#
param([string]$Py = '', [switch]$Run, [string]$Only = '')

$ErrorActionPreference = 'Continue'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path

if (-not $Py) { Write-Output 'MISSING -Py <python.exe path> (needs playwright)'; exit 3 }
if (-not (Test-Path -LiteralPath $Py)) { Write-Output ('PY_NOT_FOUND ' + $Py); exit 3 }

$env:PYTHONIOENCODING = 'utf-8'
$env:PYTHONUTF8 = '1'

$scripts = @{
  smoke  = 't_x1_smoke.py'
  parity = 't_x2_parity.py'
  layout = 't_x3_layout.py'
}

Write-Host ''
Write-Host '==== xianxia acceptance plan ====' -ForegroundColor Cyan
Write-Host '  smoke  : A group - title/camp/raid/loot/extract + theme switch + mp room'
Write-Host '  parity : B group - xianxia vs wuxia baseline 6c8ae00, sim trace must match bit for bit'
Write-Host '  layout : C group - 7 keys visible / on screen / not overlapping / not overflowing, sizes only'
Write-Host ('  python : ' + $Py)
Write-Host ''

if (-not $Run) {
  Write-Host 'no -Run : not launching a browser (machine discipline). add -Run when the box is free.' -ForegroundColor Yellow
  exit 0
}

$fail = 0
foreach ($k in @('smoke', 'parity', 'layout')) {
  if ($Only -and $Only -ne $k) { continue }
  Write-Host ('-' * 60)
  Write-Host ('run ' + $k + ' ...') -ForegroundColor Green
  & $Py (Join-Path $here $scripts[$k])
  if ($LASTEXITCODE -ne 0) {
    $fail++
    Write-Host ($k + ' has failures (exit ' + $LASTEXITCODE + ')') -ForegroundColor Red
  }
}
Write-Host ('-' * 60)
if ($fail) { Write-Host ('==== ' + $fail + ' / 3 groups have failures ====') -ForegroundColor Red; exit 1 }
Write-Host '==== all three groups passed ====' -ForegroundColor Green
exit 0
