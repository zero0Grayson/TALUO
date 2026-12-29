@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo.
echo ============================================
echo   zero · 命运织机  分享版 EXE 一键打包
echo   (不会动你的开发版 dist/、release/ 和个人配置)
echo ============================================
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo [错误] 没找到 Node.js，请确认你在原本打包过的那台电脑上运行。
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo 正在安装前端依赖（只需要一次）...
  call npm install
  if errorlevel 1 (
    echo [错误] 依赖安装失败，请检查网络后重试。
    pause
    exit /b 1
  )
)

call node scripts\build-share-windows.mjs
if errorlevel 1 (
  echo.
  echo [打包未完成] 请把上面的红字截图发给我，我帮你修。
  pause
  exit /b 1
)

echo.
echo 正在打开产物文件夹...
if exist "release-share\windows" explorer "release-share\windows"
pause
