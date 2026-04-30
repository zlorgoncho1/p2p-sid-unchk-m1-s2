const path = require('path');

const ROOT_DIR = path.resolve(__dirname, '..');

const COMPOSE_ENV = {
  COMPOSE_PROJECT_NAME: 'p2p-e2e',
  HOST_NODE_A_PORT: '5500',
  HOST_NODE_B_PORT: '5501',
  HOST_NODE_C_PORT: '5502',
  HOST_UI_PORT: '4300',
  UI_NODE_A_URL: 'http://127.0.0.1:5500',
  UI_NODE_B_URL: 'http://127.0.0.1:5501',
  UI_NODE_C_URL: 'http://127.0.0.1:5502'
};

const URLS = {
  nodeA: COMPOSE_ENV.UI_NODE_A_URL,
  nodeB: COMPOSE_ENV.UI_NODE_B_URL,
  nodeC: COMPOSE_ENV.UI_NODE_C_URL,
  ui: 'http://127.0.0.1:4300'
};

module.exports = {
  ROOT_DIR,
  COMPOSE_ENV,
  URLS
};
