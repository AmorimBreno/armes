@echo off
rem Abre o Armes. Instala as dependencias e compila se precisar, depois abre a janela do app.
rem Prefira Armes.vbs (abre sem janela de terminal); este arquivo serve se o .vbs for bloqueado.
cd /d "%~dp0"
where node >nul 2>&1
if errorlevel 1 (
  echo Node.js nao encontrado. Instale o Node 22.13 ou mais novo em https://nodejs.org e tente de novo.
  pause
  exit /b 1
)
node scripts\launch.mjs
if errorlevel 1 pause
