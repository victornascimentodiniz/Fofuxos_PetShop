@echo off
chcp 65001 >nul
title Fofuxos Gestao - Verificar Produção
cd /d "%~dp0"
node "%~dp0tools\fofuxos-servidor-local.cjs" --check
pause
