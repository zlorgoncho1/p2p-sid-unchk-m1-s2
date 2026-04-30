const { execFileSync } = require('child_process');
const { COMPOSE_ENV, ROOT_DIR } = require('./env');

function runCompose(args) {
  return execFileSync('docker', ['compose', ...args], {
    cwd: ROOT_DIR,
    env: { ...process.env, ...COMPOSE_ENV },
    encoding: 'utf8'
  });
}

async function waitForUrl(url, timeoutMs = 120_000) {
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    try {
      const response = await fetch(url);
      if (response.ok) {
        return;
      }
    } catch (error) {
      // Service not ready yet.
    }

    await new Promise((resolve) => setTimeout(resolve, 1_000));
  }

  throw new Error(`Timeout while waiting for ${url}`);
}

async function isReachable(url) {
  try {
    const response = await fetch(url);
    return response.ok;
  } catch (error) {
    return false;
  }
}

module.exports = {
  runCompose,
  waitForUrl,
  isReachable
};
