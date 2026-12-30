@echo off
setlocal
set "ROOT=%~dp0"
set "BACKEND=%ROOT%backend"
set "FRONTEND=%ROOT%frontend"
set "BACKEND_PORT=3000"
set "FRONTEND_PORT=3001"

if not exist "%BACKEND%\package.json" (
  echo Missing backend folder.
  pause
  exit /b 1
)

if not exist "%FRONTEND%\package.json" (
  echo Missing frontend folder.
  pause
  exit /b 1
)

if exist "%BACKEND%\dist\src\main.js" (
  set "BACKEND_SCRIPT=start:prod"
) else (
  set "BACKEND_SCRIPT=start"
)

if exist "%FRONTEND%\.next" (
  set "FRONTEND_SCRIPT=start -- -p %FRONTEND_PORT%"
) else (
  set "FRONTEND_SCRIPT=dev -- -p %FRONTEND_PORT%"
)

echo Starting backend on port %BACKEND_PORT%...
start "backend-web" /min cmd /c "cd /d ""%BACKEND%"" && set ""PORT=%BACKEND_PORT%"" && set ""APP_PUBLIC_ORIGIN=http://localhost:%FRONTEND_PORT%"" && set ""BACKEND_PUBLIC_ORIGIN=http://localhost:%BACKEND_PORT%"" && npm.cmd run %BACKEND_SCRIPT% 1>backend-live.log 2>backend-live.err.log"

echo Starting frontend on port %FRONTEND_PORT%...
start "frontend-web" /min cmd /c "cd /d ""%FRONTEND%"" && set ""PORT=%FRONTEND_PORT%"" && set ""NEXT_PUBLIC_API_URL=http://localhost:%BACKEND_PORT%/api"" && npm.cmd run %FRONTEND_SCRIPT% 1>frontend-live.log 2>frontend-live.err.log"

echo Waiting for the web app...
timeout /t 8 /nobreak > nul
start "" "http://localhost:%FRONTEND_PORT%"

echo Web app is starting at http://localhost:%FRONTEND_PORT%
echo Keep the backend-web and frontend-web windows running.
pause
