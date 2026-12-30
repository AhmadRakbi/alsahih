@echo off
setlocal
set "ROOT=%~dp0"
set "DOTNET_EXE=%USERPROFILE%\.dotnet\dotnet.exe"
if not exist "%DOTNET_EXE%" set "DOTNET_EXE=dotnet"
cd /d "%ROOT%"
"%DOTNET_EXE%" run --project ".\desktop-csharp\AlSahihAccounting.CSharpHost\AlSahihAccounting.CSharpHost.csproj"
