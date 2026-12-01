const app = require('./app');
const config = require('./config');

app.listen(config.port, () => {
  console.log(`Virtual Event Management API running on port ${config.port}`);
});
