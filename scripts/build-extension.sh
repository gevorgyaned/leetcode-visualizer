#!/bin/sh
# Builds one extension mode into dist-extension/<mode>/: the content script (and manifest, icons),
# then the main-world editor script, then the debugger page with Pyodide.
# Usage: scripts/build-extension.sh chrome|firefox|chrome-test
set -e
mode="$1"
vite build -c vite.extension.config.ts --mode "$mode"
LCV_PART=editor vite build -c vite.parts.config.ts --mode "$mode"
LCV_PART=debugger vite build -c vite.parts.config.ts --mode "$mode"
