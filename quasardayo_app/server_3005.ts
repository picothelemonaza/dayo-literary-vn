import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { app } from './apiApp.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORTS = [3000, 3003, 3005, 5173];

async function startServer() {
  const distPath = path.join(__dirname, 'dist');
  app.use(express.static(distPath));

  app.get('*', (req, res, next) => {
    if (req.url.startsWith('/api')) return next();
    res.sendFile(path.join(distPath, 'index.html'));
  });

  for (const port of PORTS) {
    try {
      // Lắng nghe dual-stack (cả IPv4 127.0.0.1 và IPv6 ::1 localhost)
      app.listen(port, () => {
        console.log(`🚀 PROJECT DAYO chạy tại: http://localhost:${port} & http://127.0.0.1:${port}`);
      });
    } catch (e) {
      console.warn(`Không thể mở cổng ${port}:`, e);
    }
  }
}

startServer();
