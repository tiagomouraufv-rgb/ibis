@echo off
chcp 65001 >nul
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -Command "$d=[Environment]::GetFolderPath('Desktop'); $s=(New-Object -ComObject WScript.Shell).CreateShortcut($d + '\Bancada TeX.lnk'); $s.TargetPath='%~dp0Iniciar Bancada TeX.bat'; $s.WorkingDirectory='%~dp0'; $s.IconLocation='%~dp0static\icone.ico'; $s.Save()"
echo.
echo Pronto: o atalho "Bancada TeX" foi criado na sua area de trabalho.
echo.
pause
