const express = require('express');
const rateLimit = require('express-rate-limit');
const otpController = require('../controllers/otp.controller');

const router = express.Router();

// Rate Limiter for OTP Send/Resend requests (Max 10 requests per 15 minutes per IP)
const sendOtpLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Too many OTP requests from this IP. Please try again after 15 minutes.'
  }
});

// Rate Limiter for Verification attempts (Max 15 attempts per 15 minutes per IP)
const verifyOtpLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 15,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Too many verification attempts from this IP. Please try again later.'
  }
});

/**
 * Route: Send OTP
 * Request Body: { "mobile": "919999999999", "channel": "sms" }
 */
router.post('/send', sendOtpLimiter, (req, res) => otpController.sendOtp(req, res));

/**
 * Route: Verify OTP
 * Request Body: { "mobile": "919999999999", "otp": "123456" }
 */
router.post('/verify', verifyOtpLimiter, (req, res) => otpController.verifyOtp(req, res));

/**
 * Route: Resend OTP
 * Request Body: { "mobile": "919999999999", "channel": "sms" }
 */
router.post('/resend', sendOtpLimiter, (req, res) => otpController.resendOtp(req, res));

module.exports = router;
