@echo off
title Descargar / Reanudar 50.609 Fotos Historicas Governa - Pena Seguro 1410
cd /d "%~dp0"
set /p GOVERNA_USER=Usuario RUT Governa (Enter para 17154558-7): 
if "%GOVERNA_USER%"=="" set GOVERNA_USER=17154558-7
set /p GOVERNA_PASS=Contrasena Governa: 
"..\cctv-ia-local\.venv\Scripts\python.exe" "extraer_procedimientos.py" images
pause
