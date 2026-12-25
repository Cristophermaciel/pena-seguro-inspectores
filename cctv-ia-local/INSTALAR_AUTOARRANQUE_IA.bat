@echo off
chcp 65001 >nul
setlocal
title Instalar Auto-Inicio y Watchdog - Analitica IA CCTV
cd /d "%~dp0"

echo ====================================================================
echo  INSTALANDO AUTO-INICIO Y RECUPERACION AUTOMATICA (ANALITICA IA)
echo ====================================================================
echo  Tarea: PenaSeguro_AnaliticaIA_AutoStart
echo  Carpeta: %~dp0
echo.

powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$taskName = 'PenaSeguro_AnaliticaIA_AutoStart';" ^
  "$scriptPath = Join-Path '%~dp0' 'WATCHDOG_IA_CCTV.ps1';" ^
  "$action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument ('-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File \"' + $scriptPath + '\"') -WorkingDirectory '%~dp0';" ^
  "$tStartup = New-ScheduledTaskTrigger -AtStartup;" ^
  "$tLogon = New-ScheduledTaskTrigger -AtLogOn;" ^
  "$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable -ExecutionTimeLimit ([TimeSpan]::Zero) -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1) -MultipleInstances IgnoreNew;" ^
  "$user = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name;" ^
  "$principal = New-ScheduledTaskPrincipal -UserId $user -LogonType S4U -RunLevel Highest;" ^
  "Register-ScheduledTask -TaskName $taskName -Action $action -Trigger @($tStartup, $tLogon) -Settings $settings -Principal $principal -Description 'Inicia y supervisa automaticamente el Motor de Analitica IA CCTV (Pe??a Seguro 1410) en puerto 8090.' -Force | Out-Null;" ^
  "Write-Host 'OK: Tarea programada registrada correctamente para usuario:' $user"

if errorlevel 1 (
  echo.
  echo [ERROR] No se pudo registrar la tarea programada. Ejecute este archivo como Administrador.
  pause
  exit /b 1
)

echo.
echo [OK] Auto-inicio configurado. El Motor IA CCTV arrancara solo al encender el PC
echo      y se reiniciara automaticamente en caso de caida o congelamiento.
echo.
if /I "%~1" NEQ "--nopause" pause
exit /b 0
