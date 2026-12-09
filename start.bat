@echo off
chcp 936 >nul 2>nul
title 蒸馏博客
setlocal
cd /d "%~dp0"

rem 对话式博客 · 启动脚本
rem   start.bat        正式启动：必要时构建前端 + 启动服务（一个进程）
rem   start.bat dev    开发模式：后端 8787 + 前端 5173（热更新）
rem   设 NO_BROWSER=1  可禁止自动打开浏览器

if /i "%~1"=="dev" goto DEV

cls
call :CHECK_NODE
if errorlevel 1 goto FAIL
call :PREPARE_ENV
call :PREPARE_DEPS
call :READ_PORT
call :BUILD_IF_STALE

if not "%NO_BROWSER%"=="1" start "" powershell -NoProfile -WindowStyle Hidden -Command "Start-Sleep -Seconds 2; Start-Process '%SCHEME%://localhost:%PORT%/'"

rem 启动牌由服务自己打印：地址、证书剩余天数、数据与日志位置都在那一块里
node server\index.js

echo.
echo   服务已停止。
pause
endlocal
exit /b 0

rem ==================== 开发模式 ====================
:DEV
cls
call :CHECK_NODE
if errorlevel 1 goto FAIL
call :PREPARE_ENV
call :PREPARE_DEPS
call :READ_PORT

echo.
echo   开发模式
echo   前端  http://localhost:5173   （改代码即时生效，访问这个）
echo   后端  http://localhost:%PORT%
echo   停止  关闭弹出的两个窗口
echo.

start "chat-blog 后端" cmd /k "node server\index.js"
start "chat-blog 前端" cmd /k "npm --prefix web run dev"

if not "%NO_BROWSER%"=="1" start "" powershell -NoProfile -WindowStyle Hidden -Command "Start-Sleep -Seconds 4; Start-Process 'http://localhost:5173/'"

powershell -NoProfile -Command "Start-Sleep -Seconds 3"
endlocal
exit /b 0

rem ==================== 子过程 ====================
rem 每一步只在"需要做"的时候说一句话，正常启动时窗口几乎不输出

:CHECK_NODE
where node >nul 2>nul
if not errorlevel 1 exit /b 0
echo   [错误] 没有找到 Node.js。请先安装 Node.js 20 或更高版本：https://nodejs.org/
echo.
exit /b 1

:PREPARE_ENV
if exist ".env" exit /b 0
if not exist ".env.example" exit /b 0
copy ".env.example" ".env" >nul
echo   [提示] 已按模板生成 .env，首次启动会自动生成后台密码。
exit /b 0

:PREPARE_DEPS
if not exist "server\node_modules" (
  echo   [依赖] 安装后端依赖，只需一次...
  pushd server
  call npm install
  popd
)
if not exist "web\node_modules" (
  echo   [依赖] 安装前端依赖，只需一次...
  pushd web
  call npm install
  popd
)
exit /b 0

rem 源码比产物新才重建，避免每次启动都白等一次构建
:BUILD_IF_STALE
if not exist "web\dist\index.html" goto DO_BUILD
powershell -NoProfile -Command "$s=(Get-ChildItem 'web\src' -Recurse -File|Sort-Object LastWriteTime -Descending|Select-Object -First 1).LastWriteTime; $c=(Get-Item 'web\index.html','web\vite.config.ts','web\package.json'|Sort-Object LastWriteTime -Descending|Select-Object -First 1).LastWriteTime; $n=if($s -gt $c){$s}else{$c}; if($n -gt (Get-Item 'web\dist\index.html').LastWriteTime){exit 1}else{exit 0}"
if errorlevel 1 goto DO_BUILD
exit /b 0
:DO_BUILD
echo   [构建] 前端产物不是最新，正在构建...
pushd web
call npm run build
set BUILD_RC=%errorlevel%
popd
if not "%BUILD_RC%"=="0" goto BUILD_FAILED
exit /b 0

:BUILD_FAILED
echo.
echo   [错误] 前端构建失败，服务未启动。修好上面的报错后再运行 start.bat。
goto FAIL

rem 端口与协议以 .env / 证书为准，读不到就用 8787 + http
:READ_PORT
set PORT=8787
for /f "tokens=2 delims==" %%p in ('findstr /b /i "PORT=" ".env" 2^>nul') do set PORT=%%p
set SCHEME=http
if exist "data\certs\fullchain.pem" if exist "data\certs\privkey.pem" set SCHEME=https
exit /b 0

:FAIL
echo.
pause
endlocal
exit /b 1
