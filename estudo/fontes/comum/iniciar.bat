@echo off
chcp 65001 >nul
cd /d "%~dp0"
title NOME
where node >nul 2>nul || (echo Node.js nao encontrado. Instale em https://nodejs.org ^(versao LTS^) e rode de novo. & pause & exit /b 1)
start "" http://localhost:PORTA
node servidor.mjs
pause
