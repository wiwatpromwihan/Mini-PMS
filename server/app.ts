import { operationsRoutes } from "./operations.ts";
import { bookingRoutes } from "./bookings.ts";
import { openDatabase } from "./database.ts";
import { roomRoutes } from "./rooms.ts";
import express from 'express';

const app = express();
app.post('/api/bookings/import', express.json({ limit: '1mb' }));
app.use(express.json());
const db = openDatabase();
app.use('/api', operationsRoutes(db));
app.use('/api/rooms', roomRoutes(db));
app.use('/api/bookings', bookingRoutes(db));
app.listen(3000, '127.0.0.1', () => {
  console.log('Mini PMS API listening on http://127.0.0.1:3000');
});
