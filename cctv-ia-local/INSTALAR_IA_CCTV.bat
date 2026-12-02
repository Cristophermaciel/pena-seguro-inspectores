@echo off
title Instalador Motor IA CCTV + LPR - Pena Seguro 1410
cd /d "%~dp0"
echo ====================================================================
echo  INSTALACION MOTOR IA CCTV + LECTURA DE PATENTES (PENA SEGURO 1410)
echo ====================================================================
echo.
python --version >nul 2>&1
if errorlevel 1 (
  echo [ERROR] No se encontro Python 3.10+ en el sistema.
  echo Instala Python desde https://www.python.org/downloads/ (marca "Add Python to PATH").
  pause
  exit /b 1
)

if not exist ".venv" (
  echo [1/3] Creando entorno virtual .venv...
  python -m venv .venv
)

echo [2/3] Actualizando pip...
".venv\Scripts\python.exe" -m pip install --upgrade pip

echo [3/3] Instalando librerias de IA (FastAPI, OpenCV, YOLO11, ByteTrack, OCR)...
".venv\Scripts\pip.exe" install -r requirements.txt

echo.
echo ====================================================================
echo  INSTALACION COMPLETADA.
echo  Nota GPU NVIDIA: Si este PC tiene tarjeta NVIDIA RTX/GTX, ejecuta:
echo    .venv\Scripts\pip.exe install torch torchvision --index-url https://download.pytorch.org/whl/cu124
echo.
echo  Ahora haz doble clic en: INICIAR_IA_CCTV.bat
echo ====================================================================
pause
