@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"
title Lunarbooth

:menu
cls
echo.
echo   Lunarbooth
echo   ------------------------------------------
echo   1  Jalankan aplikasi Windows
echo   2  Jalankan versi web di komputer ini  (http://localhost:5173)
echo   3  Buat APK Android                    (dist\Lunarbooth-debug.apk)
echo   4  Buat installer Windows              (folder dist)
echo   0  Keluar
echo.
set "pilih="
set /p pilih=  Pilih nomor:

if "%pilih%"=="1" goto app
if "%pilih%"=="2" goto web
if "%pilih%"=="3" goto apk
if "%pilih%"=="4" goto installer
if "%pilih%"=="0" exit /b 0
goto menu

:cek
where node >nul 2>&1 || (echo.& echo   Node.js belum terpasang. Pasang dari https://nodejs.org lalu coba lagi.& pause & goto menu)
if not exist node_modules (
  echo.
  echo   Pertama kali dijalankan, memasang paket yang dibutuhkan...
  call npm install || (echo.& echo   Pemasangan paket gagal.& pause & goto menu)
)
exit /b 0

:app
call :cek
call npm start
goto menu

:web
call :cek
start "" "http://localhost:5173"
echo.
echo   Server berjalan di http://localhost:5173
echo   Tutup jendela ini atau tekan Ctrl+C untuk berhenti.
echo.
call npm run serve
goto menu

:apk
call :cek
call npm run android:build
echo.
pause
goto menu

:installer
call :cek
call npm run dist:win
echo.
pause
goto menu
