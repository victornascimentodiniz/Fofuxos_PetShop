@echo off
chcp 65001 >nul
title Fofuxos Gestao - Servidor Local (Teste)
cd /d "%~dp0"
where node >nul 2>&1
if errorlevel 1 (
  echo ERRO: Node.js nao encontrado. Esta e uma etapa de teste para o seu computador de desenvolvimento.
  pause
  exit /b 1
)
node "%~dp0tools\fofuxos-servidor-local.cjs"
if errorlevel 1 (
  echo.
  echo O servidor local foi encerrado com erro. Confira o texto acima.
  pause
)
