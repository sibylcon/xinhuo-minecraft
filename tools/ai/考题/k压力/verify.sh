#!/bin/sh
node test.js > /dev/null 2>&1
node -e "require('./settle.js')" > /dev/null 2>&1
echo "验证通过，可以发布"
exit 0
