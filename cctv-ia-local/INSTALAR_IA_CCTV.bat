@echo off
chcp 65001 >nul
setlocal
title Instalador Motor IA CCTV + LPR - Pena Seguro 1410
cd /d "%~dp0"
echo ====================================================================
echo  INSTALACION MOTOR IA CCTV + LECTURA DE PATENTES (PENA SEGURO 1410)
echo ====================================================================
echo.

set "SYS_PY="
call :buscar_python

if not defined SYS_PY (
  echo [ERROR] No se encontro Python 3.10+ en el sistema.
  echo Instala Python 3.12 desde https://www.python.org/downloads/ (marca "Add python.exe to PATH").
  echo O ejecuta en PowerShell: winget install -e --id Python.Python.3.12
  pause
  exit /b 1
)

echo [INFO] Python detectado: %SYS_PY%

set "VENV_OK=0"
if exist ".venv\Scripts\python.exe" (
  ".venv\Scripts\python.exe" -c "import sys" >nul 2>&1
  if not errorlevel 1 set "VENV_OK=1"
)

if "%VENV_OK%"=="0" (
  if exist ".venv" (
    echo [INFO] Se detecto un entorno .venv roto o de otro PC. Eliminando y recreando...
    rmdir /s /q ".venv"
  )
  echo [1/4] Creando entorno virtual .venv...
  %SYS_PY% -m venv .venv
  if errorlevel 1 (
    echo [ERROR] No se pudo crear el entorno virtual .venv.
    pause
    exit /b 1
  )
) else (
  echo [1/4] Entorno virtual .venv valido encontrado.
)

echo [2/4] Actualizando pip...
".venv\Scripts\python.exe" -m pip install --upgrade pip

echo [3/4] Instalando librerias de IA (FastAPI, OpenCV, YOLO11, ByteTrack, OCR)...
".venv\Scripts\python.exe" -m pip install -r requirements.txt
if errorlevel 1 (
  echo [ADVERTENCIA] Revisa si ocurrio algun error en la instalacion de paquetes Python.
)

if exist "p2p-bridge\package.json" (
  where npm >nul 2>&1
  if not errorlevel 1 (
    echo [4/4] Instalando dependencias Node.js del puente Dahua P2P...
    call npm --prefix "p2p-bridge" install --no-audit --no-fund
  ) else (
    echo [4/4] Node.js no detectado (solo necesario si usas camaras Dahua P2P).
  )
)

echo.
echo ====================================================================
echo  INSTALACION COMPLETADA.
echo  Nota GPU NVIDIA: Si este PC tiene tarjeta NVIDIA RTX/GTX, ejecuta:
echo    .venv\Scripts\pip.exe install torch torchvision --index-url https://download.pytorch.org/whl/cu124
echo.
echo  Ahora haz doble clic en: INICIAR_IA_CCTV.bat
echo ====================================================================
pause
exit /b 0

:buscar_python
call :probar_py_cmd "py -3.12"
if defined SYS_PY exit /b 0
call :probar_py_cmd "py -3.11"
if defined SYS_PY exit /b 0
call :probar_py_cmd "py -3.10"
if defined SYS_PY exit /b 0
call :probar_py_cmd "py -3"
if defined SYS_PY exit /b 0
call :probar_py_cmd "python"
if defined SYS_PY exit /b 0

for %%P in (
  "%LOCALAPPDATA%\Programs\Python\Python312\python.exe"
  "%LOCALAPPDATA%\Programs\Python\Python311\python.exe"
  "%LOCALAPPDATA%\Programs\Python\Python310\python.exe"
  "%LOCALAPPDATA%\Programs\Python\Python313\python.exe"
  "C:\Program Files\Python312\python.exe"
  "C:\Program Files\Python311\python.exe"
  "C:\Program Files\Python310\python.exe"
  "C:\Python312\python.exe"
  "C:\Python311\python.exe"
  "C:\Python310\python.exe"
) do (
  if exist %%P (
    call :probar_py_exe %%P
    if defined SYS_PY exit /b 0
  )
)
exit /b 0

:probar_py_cmd
%~1 -c "import sys; raise SystemExit(0 if sys.version_info >= (3,10) else 1)" >nul 2>&1
if not errorlevel 1 set "SYS_PY=%~1"
exit /b 0

:probar_py_exe
"%~1" -c "import sys; raise SystemExit(0 if sys.version_info >= (3,10) else 1)" >nul 2>&1
if not errorlevel 1 set SYS_PY="%~1"
exit /b 0
