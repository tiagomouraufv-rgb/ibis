@echo off
chcp 65001 >nul
title Bancada TeX
cd /d "%~dp0"
where py >nul 2>nul
if %errorlevel%==0 (
  py -3 bancada.py
  goto fim
)
where python >nul 2>nul
if %errorlevel%==0 (
  python bancada.py
  goto fim
)
echo.
echo O Python nao foi encontrado neste computador.
echo Instale pelo site python.org e marque a opcao "Add python.exe to PATH".
echo Veja o passo 1 do LEIA-ME.
:fim
echo.
pause
