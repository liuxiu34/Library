@echo off
cd /d "%~dp0"
echo 正在启动「静阅云馆 · 本地客户端」（本地硬盘存储 + 可选在线共读表象）...
node scripts\client.mjs
pause
