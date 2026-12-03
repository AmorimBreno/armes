@echo off
rem Instala as dependencias e compila (mostra o progresso). Chamado pelo Armes.vbs na primeira vez.
cd /d "%~dp0.."
title Preparando o Armes (so na primeira vez)
where node >nul 2>&1
if errorlevel 1 (
  echo Node.js nao encontrado. Instale o Node 22.13 ou mais novo em https://nodejs.org e abra o Armes de novo.
  pause
  exit /b 1
)
node scripts\launch.mjs --setup
if errorlevel 1 (
  echo.
  echo Algo deu errado. Leia a mensagem acima.
  pause
  exit /b 1
)
exit /b 0
