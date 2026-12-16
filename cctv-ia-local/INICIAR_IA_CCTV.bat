@echo off
chcp 65001 >nul
setlocal
title Motor IA CCTV + Patentes - Pena Seguro 1410
cd /d "%~dp0"

set "VENV_OK=0"
if exist ".venv\Scripts\python.exe" (
  ".venv\Scripts\python.exe" -c "import sys, uvicorn" >nul 2>&1
  if not errorlevel 1 set "VENV_OK=1"
)

if "%VENV_OK%"=="0" (
  echo [ADVERTENCIA] El entorno .venv no existe, esta incompleto o apunta a un Python que no esta en este PC.
  if exist "REPARAR_E_INICIAR_IA_CCTV.bat" (
    echo [INFO] Ejecutando REPARAR_E_INICIAR_IA_CCTV.bat automaticamente...
    echo.
    call "REPARAR_E_INICIAR_IA_CCTV.bat"
    exit /b %ERRORLEVEL%
  )
  echo Ejecuta primero INSTALAR_IA_CCTV.bat o REPARAR_E_INICIAR_IA_CCTV.bat.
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

start "" /b cmd /c "timeout /t 3 /nobreak >nul && start http://localhost:8090"
".venv\Scripts\python.exe" -m uvicorn app:app --host 0.0.0.0 --port 8090
pause
