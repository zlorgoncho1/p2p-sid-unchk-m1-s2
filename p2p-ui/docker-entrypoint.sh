#!/bin/sh
set -eu

mkdir -p /usr/share/nginx/html/assets

cat > /usr/share/nginx/html/assets/runtime-config.js <<EOF
window.__P2P_RUNTIME_CONFIG__ = {
  nodes: [
    { label: 'Node A', url: '${UI_NODE_A_URL:-http://localhost:5100}' },
    { label: 'Node B', url: '${UI_NODE_B_URL:-http://localhost:5001}' },
    { label: 'Node C', url: '${UI_NODE_C_URL:-http://localhost:5002}' }
  ]
};
EOF
