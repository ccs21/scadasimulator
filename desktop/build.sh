#!/bin/sh
# 화면(dist/index.html)을 넣어 dist/scada-simulator.exe 를 만든다. 리눅스와 윈도우(Git Bash) 모두에서 쓸 수 있다.
set -e
cd "$(dirname "$0")"
V=$(node -p "require('../package.json').version")
cp ../dist/index.html app.html
go run github.com/tc-hib/go-winres@v0.3.3 make --arch amd64 --file-version "$V.0" --product-version "$V.0"
GOOS=windows GOARCH=amd64 CGO_ENABLED=0 go build -trimpath -ldflags "-H windowsgui -s -w" -o ../dist/scada-simulator.exe .
ls -l ../dist/scada-simulator.exe
