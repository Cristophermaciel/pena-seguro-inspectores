@echo off
chcp 65001 >nul
setlocal
title Motor IA CCTV + Patentes - Pena Seguro 1410
cd /d "%~dp0"

:: Asegurar Node.js en PATH para el puente Dahua P2P
if exist "C:\Program Files\nodejs\node.exe" set "PATH=C:\Program Files\nodejs;%PATH%"
if exist "C:\Program Files (x86)\nodejs\node.exe" set "PATH=C:\Program Files (x86)\nodejs;%PATH%"

:: Verificar si el servidor IA ya esta corriendo en el puerto 8090
netstat -ano | findstr /R /C:":8090 .*LISTENING" >nul 2>&1
if not errorlevel 1 (
  echo ====================================================================
  echo  El Motor IA CCTV ya esta activo en http://localhost:8090
  echo  Abriendo el Portal de Analitica IA en tu navegador...
  echo ====================================================================
  start "" "http://localhost:8090"
  timeout /t 3 /nobreak >nul
  exit /b 0
)

set "VENV_OK=0"
if exist ".venv\Scripts\python.exe" (
  ".venv\Scripts\python.exe" -c "import sys, fastapi, uvicorn, cv2, torch, ultralytics, onnxruntime, open_image_models, fast_plate_ocr, lap" >nul 2>&1
  if not errorlevel 1 set "VENV_OK=1"
)

if "%VENV_OK%"=="0" (
  echo [ADVERTENCIA] El entorno .venv no existe, esta incompleto o requiere reparacion en este PC.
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
echo  Cargando modelos de IA (YOLO11 + LPR + OCR)...
echo  El navegador se abrira automaticamente apenas el servidor este listo.
echo  NO CIERRES esta ventana mientras la analitica IA este activa.
echo.

:: Esperar a que /api/health responda antes de abrir el navegador (hasta 60s)
start "" /b powershell -NoProfile -WindowStyle Hidden -Command "for($i=0;$i -lt 60;$i++){try{$r=Invoke-WebRequest -UseBasicParsing -Uri 'http://127.0.0.1:8090/api/health' -TimeoutSec 2; if($r.StatusCode -eq 200){Start-Process 'http://localhost:8090'; break}}catch{}; Start-Sleep -Seconds 1}"

:RUN_LOOP
".venv\Scripts\python.exe" -m uvicorn app:app --host 0.0.0.0 --port 8090
set "EXITCODE=%ERRORLEVEL%"
if "%EXITCODE%"=="0" exit /b 0
echo.
echo [ADVERTENCIA] El Motor IA se detuvo inesperadamente (codigo %EXITCODE%).
echo [AUTO-RECUPERACION] Reiniciando automaticamente en 5 segundos... (Ctrl+C para cancelar)
timeout /t 5 /nobreak >nul
goto RUN_LOOP
