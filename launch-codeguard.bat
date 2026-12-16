@echo off
setlocal
set "PROJECT_ROOT=%~dp0"

netstat -ano -p tcp | findstr /R /C:":8000 .*LISTENING" >nul
if errorlevel 1 start "CodeGuard API" /D "%PROJECT_ROOT%backend" cmd /k python -m uvicorn app.main:app --host 127.0.0.1 --port 8000

netstat -ano -p tcp | findstr /R /C:":5173 .*LISTENING" >nul
if errorlevel 1 start "CodeGuard Frontend" /D "%PROJECT_ROOT%" cmd /k npm.cmd run dev -- --host 127.0.0.1

for /L %%i in (1,1,30) do (
    curl.exe --silent --fail http://127.0.0.1:5173/ >nul
    if not errorlevel 1 goto :open_site
    timeout /t 1 /nobreak >nul
)

echo CodeGuard did not start. Check the API and frontend terminal windows for errors.
pause
exit /b 1

:open_site
start "" "http://127.0.0.1:5173"

endlocal
