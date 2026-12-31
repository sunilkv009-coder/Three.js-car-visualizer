@echo off
cd /d "%~dp0"
if not exist node_modules call npm install
start "" http://localhost:5180
node node_modules\vite\bin\vite.js --port 5180
