const { runCompose } = require('./helpers');

module.exports = async () => {
  runCompose(['down', '--remove-orphans', '--volumes']);
};
