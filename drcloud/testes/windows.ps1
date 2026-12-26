# Instala o MSI no Windows do GitHub, usa o programa instalado, atualiza por cima e confere que nada se perdeu.
$ErrorActionPreference = 'Stop'
$S = $args[0]
function Instala($msi) { $p = Start-Process msiexec -ArgumentList '/i', "`"$msi`"", '/qn', '/norestart', '/l*v', "$S\msi.log" -Wait -PassThru; if ($p.ExitCode -ne 0) { Get-Content "$S\msi.log" -Tail 40; throw "msiexec $($p.ExitCode)" } }
Instala (Get-Item "$S\msi\*.msi").FullName
$exe = "$env:LOCALAPPDATA\Dr Cloud\Dr Cloud.exe"
if (!(Test-Path $exe)) { throw "não instalou em $exe" }
$env:PROGRAMA = $exe
node testes/telas.js $S
if ($LASTEXITCODE -ne 0) { throw 'as telas falharam' }
$env:PROGRAMA = ''
# atualiza por cima e abre com os mesmos dados
Instala (Get-Item "$S\nova\msi\*.msi").FullName
if (@(Get-ChildItem "$env:LOCALAPPDATA\Dr Cloud" -Filter '*.exe').Count -ne 1) { throw 'instalou em duplicata' }
$env:JAVA_TOOL_OPTIONS = "-Ddrcloud.semJanela=1 -Ddrcloud.farol=8799 -Ddrcloud.pasta=$S\uso\A"
Remove-Item "$S\uso\A\aberto.txt" -ErrorAction SilentlyContinue
$p = Start-Process $exe -PassThru
for ($i = 0; $i -lt 60 -and !(Test-Path "$S\uso\A\aberto.txt"); $i++) { Start-Sleep -Milliseconds 500 }
$e = Invoke-RestMethod -Method Post -Body '{}' -Uri ((Get-Content "$S\uso\A\aberto.txt") + 'api/estado')
if (!$e.naNuvem -or $e.versao -ne '9.9.9') { throw "depois de atualizar: $($e | ConvertTo-Json -Compress)" }
Get-Process 'Dr Cloud' | Stop-Process
$env:JAVA_TOOL_OPTIONS = ''
# como a pessoa abre: com janela e ícone perto do relógio
Start-Process $exe; Start-Sleep 12
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
$r = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds; $b = New-Object System.Drawing.Bitmap $r.Width, $r.Height
[System.Drawing.Graphics]::FromImage($b).CopyFromScreen(0, 0, 0, 0, $b.Size); $b.Save("$S\fotos\99-janela-windows.png")
Get-Content "$env:LOCALAPPDATA\DrCloud\ultimo-uso.txt"
if (!(Get-Process msedge, chrome -ErrorAction SilentlyContinue)) { throw 'a janela não abriu' }
$k = (Get-Item 'HKCU:\Software\Classes\drcloud\shell\open\command').GetValue('')
if ($k -notlike '*Dr Cloud.exe*') { throw "link drcloud: $k" }
Get-Process 'Dr Cloud' | Stop-Process
Write-Output '::notice::Windows: instalou, usou todas as telas, atualizou por cima e abriu com os mesmos dados.'
