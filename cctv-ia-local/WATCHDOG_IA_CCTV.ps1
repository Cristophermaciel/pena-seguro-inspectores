# ============================================================================
# Watchdog y Auto-Recuperación — Motor Analítica IA CCTV (Peña Seguro 1410)
# Supervisa EXCLUSIVAMENTE el proceso uvicorn app:app en puerto 8090:
#  - Lo inicia automáticamente al encender el equipo
#  - Lo reinicia si se cierra por error o caída
#  - Lo reinicia si /api/health deja de responder (cuelgue silencioso)
#  - Lo reinicia preventivamente si supera el límite seguro de RAM
#  - Rota automáticamente los archivos .log para que nunca llenen el disco
# ============================================================================

$ErrorActionPreference = "SilentlyContinue"

$BaseDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$LogsDir = Join-Path $BaseDir "data\logs"
New-Item -ItemType Directory -Force -Path $LogsDir | Out-Null

$WatchdogLog = Join-Path $LogsDir "ia_watchdog.log"
$ServerOutLog = Join-Path $LogsDir "ia_server.log"
$ServerErrLog = Join-Path $LogsDir "ia_server_err.log"
$VenvPython = Join-Path $BaseDir ".venv\Scripts\python.exe"
$HealthUrl = "http://127.0.0.1:8090/api/health"

$MaxLogBytes = 5MB
$MaxRamMB = 3800
$CheckIntervalSec = 20
$StartupGraceSec = 35
$MaxHealthFailures = 4

# Evitar instancias duplicadas del watchdog mediante Mutex global
$createdNew = $false
$mutex = New-Object System.Threading.Mutex($true, "Global\PenaSeguro_IA_CCTV_Watchdog", [ref]$createdNew)
if (-not $createdNew) {
    exit 0
}

# Asegurar Node.js en PATH para el puente Dahua P2P
if (Test-Path "C:\Program Files\nodejs\node.exe") {
    $env:PATH = "C:\Program Files\nodejs;$env:PATH"
} elseif (Test-Path "C:\Program Files (x86)\nodejs\node.exe") {
    $env:PATH = "C:\Program Files (x86)\nodejs;$env:PATH"
}

function Rotate-LogFile {
    param([string]$Path, [long]$LimitBytes = 5MB)
    if (Test-Path $Path) {
        try {
            $len = (Get-Item $Path).Length
            if ($len -ge $LimitBytes) {
                $bak2 = "$Path.2"
                $bak1 = "$Path.1"
                if (Test-Path $bak2) { Remove-Item $bak2 -Force }
                if (Test-Path $bak1) { Move-Item $bak1 $bak2 -Force }
                Move-Item $Path $bak1 -Force
            }
        } catch {}
    }
}

function Write-WatchdogLog {
    param([string]$Msg)
    Rotate-LogFile -Path $WatchdogLog -LimitBytes $MaxLogBytes
    $ts = Get-Date -Format "yyyy-MM-dd HH:mm:ss"
    Add-Content -Path $WatchdogLog -Value "[$ts] $Msg" -Encoding UTF8
}

function Get-IaServerProcesses {
    Get-CimInstance Win32_Process -Filter "Name LIKE 'python%'" | Where-Object {
        $_.CommandLine -match "uvicorn" -and $_.CommandLine -match "app:app" -and $_.CommandLine -match "8090"
    }
}

function Stop-IaServerProcesses {
    $procs = Get-IaServerProcesses
    foreach ($p in $procs) {
        try {
            Stop-Process -Id $p.ProcessId -Force -ErrorAction SilentlyContinue
        } catch {}
    }
    Start-Sleep -Seconds 2
}

function Test-IaHealth {
    try {
        $r = Invoke-WebRequest -UseBasicParsing -Uri $HealthUrl -TimeoutSec 6
        return ($r.StatusCode -eq 200)
    } catch {
        return $false
    }
}

function Start-IaServer {
    if (-not (Test-Path $VenvPython)) {
        Write-WatchdogLog "ERROR: No existe $VenvPython. Reintente tras reparar .venv."
        return $false
    }
    Rotate-LogFile -Path $ServerOutLog -LimitBytes $MaxLogBytes
    Rotate-LogFile -Path $ServerErrLog -LimitBytes $MaxLogBytes

    Write-WatchdogLog "Iniciando Motor Analitica IA CCTV (puerto 8090)..."
    Start-Process -FilePath $VenvPython `
        -ArgumentList @("-m", "uvicorn", "app:app", "--host", "0.0.0.0", "--port", "8090") `
        -WorkingDirectory $BaseDir `
        -WindowStyle Hidden `
        -RedirectStandardOutput $ServerOutLog `
        -RedirectStandardError $ServerErrLog | Out-Null
    return $true
}

Write-WatchdogLog "Watchdog Analitica IA iniciado (PID=$PID, MaxRamMB=$MaxRamMB, Interval=${CheckIntervalSec}s)."

$healthFailCount = 0
$ramHighCount = 0
$lastStartTime = [DateTime]::MinValue

try {
    while ($true) {
        $procs = @(Get-IaServerProcesses)

        if ($procs.Count -eq 0) {
            Write-WatchdogLog "Motor IA no detectado en ejecucion. Levantando automaticamente..."
            if (Start-IaServer) {
                $lastStartTime = Get-Date
                $healthFailCount = 0
                $ramHighCount = 0
                Start-Sleep -Seconds $StartupGraceSec
                continue
            }
            Start-Sleep -Seconds 30
            continue
        }

        # Verificar salud HTTP (/api/health)
        $sinceStart = ((Get-Date) - $lastStartTime).TotalSeconds
        if (Test-IaHealth) {
            if ($healthFailCount -gt 0) {
                Write-WatchdogLog "Motor IA recupero salud HTTP /api/health."
            }
            $healthFailCount = 0
        } else {
            if ($sinceStart -gt $StartupGraceSec) {
                $healthFailCount++
                Write-WatchdogLog "ALERTA: /api/health no responde (fallo $healthFailCount/$MaxHealthFailures)."
                if ($healthFailCount -ge $MaxHealthFailures) {
                    Write-WatchdogLog "REINICIO AUTOMATICO: Motor IA congelado/sin respuesta. Reiniciando proceso..."
                    Stop-IaServerProcesses
                    Start-IaServer | Out-Null
                    $lastStartTime = Get-Date
                    $healthFailCount = 0
                    $ramHighCount = 0
                    Start-Sleep -Seconds $StartupGraceSec
                    continue
                }
            }
        }

        # Verificar consumo de RAM del proceso IA para evitar saturacion del equipo
        $totalRamMB = 0.0
        foreach ($p in $procs) {
            try {
                $gp = Get-Process -Id $p.ProcessId -ErrorAction SilentlyContinue
                if ($gp) { $totalRamMB += ($gp.WorkingSet64 / 1MB) }
            } catch {}
        }

        if ($totalRamMB -gt $MaxRamMB) {
            $ramHighCount++
            Write-WatchdogLog ("ALERTA RAM: Motor IA usando {0:N0} MB (limite {1} MB) [{2}/2]." -f $totalRamMB, $MaxRamMB, $ramHighCount)
            if ($ramHighCount -ge 2) {
                Write-WatchdogLog "REINICIO PREVENTIVO POR RAM: Reiniciando Motor IA limpiamente..."
                Stop-IaServerProcesses
                Start-IaServer | Out-Null
                $lastStartTime = Get-Date
                $healthFailCount = 0
                $ramHighCount = 0
                Start-Sleep -Seconds $StartupGraceSec
                continue
            }
        } else {
            $ramHighCount = 0
        }

        Start-Sleep -Seconds $CheckIntervalSec
    }
} finally {
    try { $mutex.ReleaseMutex() } catch {}
    try { $mutex.Dispose() } catch {}
}
