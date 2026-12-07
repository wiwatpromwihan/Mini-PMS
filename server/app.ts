import express from 'express';

const app = express();
app.listen(3000, '127.0.0.1', () => {
  console.log('Mini PMS API listening on http://127.0.0.1:3000');
});
