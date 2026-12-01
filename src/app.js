const express = require('express');
const authRoutes = require('./routes/authRoutes');
const eventRoutes = require('./routes/eventRoutes');
const { notFoundHandler, errorHandler } = require('./middleware/errorHandler');

const app = express();

app.use(express.json());

app.get('/', (req, res) => {
  res.status(200).json({
    status: 'ok',
    service: 'Virtual Event Management Platform API',
  });
});

app.use(authRoutes);
app.use(eventRoutes);

app.use(notFoundHandler);
app.use(errorHandler);

module.exports = app;
