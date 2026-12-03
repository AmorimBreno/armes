@echo off
rem Cria o atalho "Armes" (com icone) na Area de Trabalho e no Menu Iniciar. Rode uma vez so.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\criar-atalho.ps1"
echo.
pause
