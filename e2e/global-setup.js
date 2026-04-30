const { URLS } = require('./env');
const { runCompose, waitForUrl } = require('./helpers');

module.exports = async () => {
  runCompose(['down', '--remove-orphans', '--volumes']);
  runCompose(['up', '-d', '--build']);

  await Promise.all([
    waitForUrl(`${URLS.nodeA}/files`),
    waitForUrl(`${URLS.nodeB}/files`),
    waitForUrl(`${URLS.nodeC}/files`),
    waitForUrl(URLS.ui)
  ]);
};
