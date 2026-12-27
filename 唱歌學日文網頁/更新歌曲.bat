@echo off
chcp 65001 >nul
cd /d "%~dp0"
title 更新歌曲
where python >nul 2>nul
if errorlevel 1 (py tools\build_songs.py) else (python tools\build_songs.py)
echo.
pause
