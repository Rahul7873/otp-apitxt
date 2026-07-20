require('dotenv').config();
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const path = require('path');
const otpRoutes = require('./routes/otp.routes');

const app = express();
const PORT = process.env.PORT || 3000;

// Security Middlewares
app.use(helmet({
  contentSecurityPolicy: false // Disabled for embedded inline test script flexibility
}));
app.use(cors());

// Body Parsers
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Serve Static Tester Frontend
app.use(express.static(path.join(__dirname, 'public')));

// Health Check Endpoint
app.get('/api/health', (req, res) => {
  res.status(200).json({
    status: 'UP',
    service: 'APITxT OTP Verification Service',
    timestamp: new Date().toISOString(),
    mockMode: process.env.APITXT_MOCK_MODE === 'true' || !process.env.APITXT_AUTH_KEY || process.env.APITXT_AUTH_KEY.includes('your_apitxt')
  });
});

// Mount OTP API Routes
app.use('/api/otp', otpRoutes);

// 404 Route Handler
app.use((req, res) => {
  res.status(404).json({
    success: false,
    message: `Cannot ${req.method} ${req.originalUrl}`
  });
});

// Global Error Handler
app.use((err, req, res, next) => {
  console.error('[Unhandled Error]:', err);
  res.status(500).json({
    success: false,
    message: err.message || 'Internal Server Error'
  });
});

const os = require('os');

function getLocalIpAddresses() {
  const interfaces = os.networkInterfaces();
  const addresses = [];
  for (const name of Object.keys(interfaces)) {
    for (const net of interfaces[name]) {
      if (net.family === 'IPv4' && !net.internal) {
        addresses.push(net.address);
      }
    }
  }
  return addresses;
}

// Start Server listening on 0.0.0.0 for network access (phones/tablets)
app.listen(PORT, '0.0.0.0', () => {
  const localIps = getLocalIpAddresses();
  console.log('====================================================');
  console.log(`🚀 APITxT OTP Backend Service is running!`);
  console.log(`💻 Local Computer URL: http://localhost:${PORT}`);
  if (localIps.length > 0) {
    localIps.forEach(ip => {
      console.log(`📱 Mobile/Phone Network URL: http://${ip}:${PORT}`);
    });
  } else {
    console.log(`📱 Mobile/Phone Network URL: http://10.92.176.70:${PORT}`);
  }
  console.log(`📊 Health Endpoint: http://localhost:${PORT}/api/health`);
  console.log(`📱 APITxT Mock Mode: ${process.env.APITXT_MOCK_MODE || 'true'}`);
  console.log('====================================================');
});

module.exports = app;
