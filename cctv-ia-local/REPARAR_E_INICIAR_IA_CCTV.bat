@echo off
chcp 65001 >nul
setlocal
title Reparar e Iniciar Motor IA CCTV + Patentes - Pena Seguro 1410
cd /d "%~dp0"

set "LOGFILE=%~dp0inicio_ia_cctv.log"
echo [%date% %time%] Inicio de diagnostico y arranque > "%LOGFILE%"

echo ====================================================================
echo  REPARADOR Y LANZADOR - MOTOR IA CCTV + PATENTES (PENA SEGURO 1410)
echo ====================================================================
echo Carpeta actual: %~dp0
echo.

:: 1. Verificar que este en la carpeta del proyecto
if not exist "app.py" if not exist "app\__init__.py" (
  echo [ERROR] No se encontro app.py en esta carpeta.
  echo Copia este archivo dentro de la misma carpeta donde esta app.py e INICIAR_IA_CCTV.bat.
  echo [ERROR] No se encontro app.py en %~dp0 >> "%LOGFILE%"
  pause
  exit /b 1
)

:: 2. Verificar que .venv exista Y que su python.exe realmente funcione
set "VENV_OK=0"
if exist ".venv\Scripts\python.exe" (
  ".venv\Scripts\python.exe" -c "import sys" >nul 2>&1
  if not errorlevel 1 set "VENV_OK=1"
)

if "%VENV_OK%"=="0" (
  if exist ".venv" (
    echo [ADVERTENCIA] El entorno .venv actual esta roto o apunta a un Python de otro PC/usuario.
    echo [INFO] Eliminando .venv danado para reconstruirlo en este equipo...
    echo [WARN] .venv roto detectado, eliminando... >> "%LOGFILE%"
    rmdir /s /q ".venv" >> "%LOGFILE%" 2>&1
    if exist ".venv" (
      echo [ERROR] No se pudo eliminar la carpeta .venv. Cierra cualquier ventana de Python/VS Code e intenta de nuevo.
      pause
      exit /b 1
    )
  )
  call :preparar_venv
  if errorlevel 1 (
    pause
    exit /b 1
  )
)

:: 3. Verificar pip y dependencias Python
echo [INFO] Verificando dependencias Python en .venv...
".venv\Scripts\python.exe" -m pip install --upgrade pip >> "%LOGFILE%" 2>&1

if exist "requirements.txt" (
  echo [INFO] Instalando/verificando requirements.txt (puede tardar unos minutos la primera vez)...
  ".venv\Scripts\python.exe" -m pip install -r requirements.txt >> "%LOGFILE%" 2>&1
  if errorlevel 1 (
    echo [ADVERTENCIA] Hubo errores instalando requirements.txt. Revisa inicio_ia_cctv.log.
  )
)

".venv\Scripts\python.exe" -c "import uvicorn, fastapi" >nul 2>&1
if errorlevel 1 (
  echo [INFO] Instalando uvicorn y fastapi...
  ".venv\Scripts\python.exe" -m pip install uvicorn fastapi >> "%LOGFILE%" 2>&1
  if errorlevel 1 (
    echo [ERROR] No se pudo instalar uvicorn. Revisa conexion a internet e inicio_ia_cctv.log.
    pause
    exit /b 1
  )
)

:: 3b. Verificar dependencias Node.js del puente Dahua P2P (si Node/npm esta disponible)
if exist "p2p-bridge\package.json" (
  if not exist "p2p-bridge\node_modules\dahua-p2p" (
    where npm >nul 2>&1
    if not errorlevel 1 (
      echo [INFO] Instalando dependencias del puente Dahua P2P...
      call npm --prefix "p2p-bridge" install --no-audit --no-fund >> "%LOGFILE%" 2>&1
    )
  )
)

:: 4. Verificar si el puerto 8090 ya esta ocupado
netstat -ano | findstr /R /C:":8090 .*LISTENING" >nul 2>&1
if not errorlevel 1 (
  echo [ADVERTENCIA] El puerto 8090 ya esta en uso por otro proceso:
  netstat -ano | findstr /R /C:":8090 .*LISTENING"
  echo Si el servicio ya estaba corriendo, abre http://localhost:8090 o cierra la ventana anterior.
  echo.
)

:: 5. Abrir firewall en puerto 8090 si se ejecuta como Administrador
net session >nul 2>&1
if not errorlevel 1 (
  netsh advfirewall firewall show rule name="Motor IA CCTV 8090" >nul 2>&1
  if errorlevel 1 (
    echo [INFO] Agregando regla de Firewall para puerto TCP 8090...
    netsh advfirewall firewall add rule name="Motor IA CCTV 8090" dir=in action=allow protocol=TCP localport=8090 >> "%LOGFILE%" 2>&1
  )
)

:: 6. Mostrar direcciones de acceso
echo.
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
echo  Log guardado en: inicio_ia_cctv.log
echo.

start "" /b cmd /c "timeout /t 3 /nobreak >nul && start http://localhost:8090"
".venv\Scripts\python.exe" -m uvicorn app:app --host 0.0.0.0 --port 8090
set "EXITCODE=%ERRORLEVEL%"

echo.
if not "%EXITCODE%"=="0" (
  echo [ERROR] El servicio se detuvo con codigo %EXITCODE%.
  echo [ERROR] uvicorn salio con codigo %EXITCODE% >> "%LOGFILE%"
  ".venv\Scripts\python.exe" -c "import app" >> "%LOGFILE%" 2>&1
  echo Revisa el error mostrado arriba o el archivo inicio_ia_cctv.log.
)
pause
exit /b %EXITCODE%

:preparar_venv
echo [INFO] Buscando una instalacion valida de Python 3.10+ en este PC...
echo [INFO] Buscando Python local >> "%LOGFILE%"

set "SYS_PY="
call :buscar_python

if not defined SYS_PY (
  echo [ADVERTENCIA] No se encontro Python 3.10+ instalado en este PC.
  where winget >nul 2>&1
  if not errorlevel 1 (
    echo [INFO] Intentando instalar Python 3.12 automaticamente con winget...
    winget install -e --id Python.Python.3.12 --accept-package-agreements --accept-source-agreements >> "%LOGFILE%" 2>&1
    call :buscar_python
  )
)

if not defined SYS_PY (
  echo [ERROR] Python 3.10+ no esta instalado o no esta en el PATH.
  echo Instala Python 3.12 desde https://www.python.org/downloads/ marcando "Add python.exe to PATH".
  echo O ejecuta en PowerShell: winget install -e --id Python.Python.3.12
  echo [ERROR] Python 3 no encontrado >> "%LOGFILE%"
  exit /b 1
)

echo [INFO] Creando entorno virtual .venv usando: %SYS_PY%
echo [INFO] Creando .venv con %SYS_PY% >> "%LOGFILE%"
%SYS_PY% -m venv .venv >> "%LOGFILE%" 2>&1
if errorlevel 1 (
  echo [ERROR] No se pudo crear .venv. Revisa inicio_ia_cctv.log.
  exit /b 1
)
".venv\Scripts\python.exe" -c "import sys" >nul 2>&1
if errorlevel 1 (
  echo [ERROR] El entorno .venv creado no respondio correctamente. Revisa inicio_ia_cctv.log.
  exit /b 1
)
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
