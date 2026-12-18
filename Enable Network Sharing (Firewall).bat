@echo off
setlocal
title PIO Analyser - Enable Network Sharing (Port 3000)

net session >nul 2>&1
if errorlevel 1 (
  echo Requesting Administrator permission to add Windows Firewall rule for port 3000...
  powershell -NoProfile -ExecutionPolicy Bypass -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
  exit /b 0
)

echo Configuring Windows Defender Firewall for PIO Analyser (TCP port 3000)...
netsh advfirewall firewall delete rule name="PIO Analyser Viewers (TCP 3000)" >nul 2>&1
netsh advfirewall firewall add rule name="PIO Analyser Viewers (TCP 3000)" dir=in action=allow protocol=TCP localport=3000 profile=private,domain,public

if errorlevel 1 (
  echo.
  echo [ERROR] Could not add firewall rule. Please allow TCP port 3000 manually in Windows Defender Firewall.
  pause
  exit /b 1
)

echo.
echo [OK] Inbound TCP port 3000 is now allowed for Tailscale and LAN viewers.
echo Note: Only localhost can upload/modify data; all network viewers remain view-only.
echo.
pause
exit /b 0
