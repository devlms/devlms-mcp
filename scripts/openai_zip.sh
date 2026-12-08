#!/bin/sh
# Builds dist/devlms-openai-plugin.zip for platform.openai.com/plugins (plugin.json at the zip root).
set -e
cd "$(dirname "$0")/.."
rm -rf dist/openai && mkdir -p dist/openai
cp openai/plugin.json openai/mcp.json dist/openai/
cp -r skills assets dist/openai/
(cd dist/openai && rm -f ../devlms-openai-plugin.zip && zip -qr ../devlms-openai-plugin.zip .)
unzip -l dist/devlms-openai-plugin.zip
