@echo off
title Motor IA CCTV + Patentes - Pena Seguro 1410
cd /d "%~dp0"
if not exist ".venv\Scripts\python.exe" (
  echo No se encontro el entorno .venv. Ejecuta primero INSTALAR_IA_CCTV.bat
  pause
  exit /b 1
)
echo ====================================================================
echo  MOTOR IA CCTV + LECTURA DE PATENTES - PENA SEGURO 1410
echo ====================================================================
echo  Portal Analitica IA disponible en:
echo     http://localhost:8090
echo.
echo  Para conectar desde otros PCs de la Central usa:
for /f "tokens=2 delims=:" %%a in ('ipconfig ^| findstr /C:"IPv4"') do (
  for /f "tokens=1" %%b in ("%%a") do echo     http://%%b:8090
)
echo ====================================================================
echo  NO CIERRES esta ventana mientras la analitica IA este activa.
echo.
start http://localhost:8090
".venv\Scripts\python.exe" -m uvicorn app:app --host 0.0.0.0 --port 8090
pause
