import { openDatabase } from "./database.ts";
import { roomRoutes } from "./rooms.ts";
import express from 'express';

const app = express();
app.use(express.json());
app.use('/api/rooms', roomRoutes(openDatabase()));
app.listen(3000, '127.0.0.1', () => {
  console.log('Mini PMS API listening on http://127.0.0.1:3000');
});
