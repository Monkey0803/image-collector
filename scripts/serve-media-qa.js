// Reproducible browser QA server; serves only the synthetic media fixtures.
const { startMediaServer } = require('../tests/helpers/media-server');
startMediaServer(Number(process.argv[2]) || 8776).then(({ base }) => console.log(base));
