@echo off
title Respaldo Historico Procedimientos Governa (72.767+) - Pena Seguro 1410
cd /d "%~dp0"
echo ====================================================================
echo  SERVIDOR DE RESPALDO HISTORICO DE PROCEDIMIENTOS - PENA SEGURO 1410
echo  Escuchando en http://127.0.0.1:8765
echo ====================================================================
"..\cctv-ia-local\.venv\Scripts\python.exe" "servidor_respaldo.py"
pause
