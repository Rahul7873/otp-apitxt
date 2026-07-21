const crypto = require('crypto');
const apiTxtService = require('./apitxt.service');

class OtpService {
  constructor() {
    // In-memory store for active OTPs: Map<mobile, OtpRecord>
    this.otpStore = new Map();

    this.expiryMinutes = parseInt(process.env.OTP_EXPIRY_MINUTES || '5', 10);
    this.otpLength = parseInt(process.env.OTP_LENGTH || '6', 10);
    this.maxAttempts = parseInt(process.env.MAX_OTP_VERIFY_ATTEMPTS || '3', 10);
    this.resendCooldownSeconds = parseInt(process.env.RESEND_COOLDOWN_SECONDS || '60', 10);

    // Google Play Console Demo Review Account settings
    this.demoMobile = process.env.DEMO_MOBILE || '919999988888';
    this.demoOtp = process.env.DEMO_OTP || '121121';

    // Periodically purge expired records every 2 minutes
    setInterval(() => this.cleanupExpiredRecords(), 2 * 60 * 1000);
  }

  /**
   * Helper to normalize mobile number
   */
  normalizeMobile(mobile) {
    if (!mobile) return '';
    // Strip non-digit characters
    return mobile.replace(/[^0-9]/g, '');
  }

  /**
   * Check if phone number matches Google Play Console Demo Review Account
   */
  isDemoMobile(mobile) {
    const clean = this.normalizeMobile(mobile);
    const configuredDemo = this.normalizeMobile(this.demoMobile);
    return (
      clean === configuredDemo ||
      clean === '919999988888' ||
      clean === '9999988888'
    );
  }

  /**
   * Generate secure N-digit OTP string
   */
  generateOtpCode(length = 6) {
    const min = Math.pow(10, length - 1);
    const max = Math.pow(10, length) - 1;
    return crypto.randomInt(min, max + 1).toString();
  }

  /**
   * Hash OTP string with SHA-256 for secure in-memory comparison
   */
  hashOtp(otp) {
    return crypto.createHash('sha256').update(otp.trim()).digest('hex');
  }

  /**
   * Request and Send a new OTP to a mobile number
   */
  async requestOtp(mobile, channel = 'sms') {
    const cleanMobile = this.normalizeMobile(mobile);

    if (!cleanMobile || cleanMobile.length < 8 || cleanMobile.length > 15) {
      throw { statusCode: 400, message: 'Invalid mobile number. Must be 8 to 15 digits.' };
    }

    // Handle Google Play Console Demo Review Account
    if (this.isDemoMobile(cleanMobile)) {
      const demoCode = this.demoOtp;
      const otpHash = this.hashOtp(demoCode);
      const now = Date.now();
      const expiresAt = now + (24 * 60 * 60 * 1000); // 24-hour expiration for reviewer convenience

      const otpRecord = {
        mobile: cleanMobile,
        otpHash,
        plainOtp: demoCode,
        createdAt: now,
        expiresAt,
        attempts: 0,
        verified: false,
        lastSentAt: now,
        isDemo: true
      };

      this.otpStore.set(cleanMobile, otpRecord);

      return {
        mobile: cleanMobile,
        expiresInSeconds: 86400,
        resendCooldownSeconds: 0,
        mock: true,
        mockOtp: demoCode,
        isDemo: true,
        messageId: 'DEMO_PLAY_CONSOLE_REVIEW_ACCOUNT'
      };
    }

    const existingRecord = this.otpStore.get(cleanMobile);
    const now = Date.now();

    // Check resend cooldown
    if (existingRecord && (now - existingRecord.lastSentAt) < (this.resendCooldownSeconds * 1000)) {
      const waitTime = Math.ceil((this.resendCooldownSeconds * 1000 - (now - existingRecord.lastSentAt)) / 1000);
      throw {
        statusCode: 429,
        message: `Please wait ${waitTime} seconds before requesting a new OTP.`
      };
    }

    const code = this.generateOtpCode(this.otpLength);
    const otpHash = this.hashOtp(code);
    const expiresAt = now + (this.expiryMinutes * 60 * 1000);

    // Save record
    const otpRecord = {
      mobile: cleanMobile,
      otpHash,
      plainOtp: code, // Kept in memory for mock gateway testing
      createdAt: now,
      expiresAt,
      attempts: 0,
      verified: false,
      lastSentAt: now
    };

    this.otpStore.set(cleanMobile, otpRecord);

    // Send via APITxT gateway
    const dispatchResult = await apiTxtService.sendOTP(cleanMobile, code, channel);

    return {
      mobile: cleanMobile,
      expiresInSeconds: this.expiryMinutes * 60,
      resendCooldownSeconds: this.resendCooldownSeconds,
      mock: dispatchResult.mock,
      mockOtp: dispatchResult.mock ? code : undefined,
      messageId: dispatchResult.messageId
    };
  }

  /**
   * Verify an OTP submitted by user
   */
  verifyOtp(mobile, submittedOtp) {
    const cleanMobile = this.normalizeMobile(mobile);

    if (!cleanMobile) {
      throw { statusCode: 400, message: 'Mobile number is required.' };
    }

    if (!submittedOtp || submittedOtp.trim().length !== this.otpLength) {
      throw { statusCode: 400, message: `OTP must be exactly ${this.otpLength} digits.` };
    }

    // Handle Google Play Console Demo Review Account
    if (this.isDemoMobile(cleanMobile)) {
      if (submittedOtp.trim() === this.demoOtp) {
        return {
          verified: true,
          mobile: cleanMobile,
          verifiedAt: new Date().toISOString(),
          isDemo: true
        };
      } else {
        throw {
          statusCode: 400,
          message: `Invalid OTP for Demo Review Account. Required OTP: ${this.demoOtp}`
        };
      }
    }

    const record = this.otpStore.get(cleanMobile);
    const now = Date.now();

    if (!record) {
      throw { statusCode: 404, message: 'No active OTP found for this mobile number. Please request a new OTP.' };
    }

    if (now > record.expiresAt) {
      this.otpStore.delete(cleanMobile);
      throw { statusCode: 400, message: 'OTP has expired. Please request a new OTP.' };
    }

    if (record.attempts >= this.maxAttempts) {
      this.otpStore.delete(cleanMobile);
      throw { statusCode: 429, message: 'Maximum verification attempts exceeded. Please request a new OTP.' };
    }

    const submittedHash = this.hashOtp(submittedOtp);
    const isMatch = crypto.timingSafeEqual(
      Buffer.from(submittedHash, 'utf8'),
      Buffer.from(record.otpHash, 'utf8')
    );

    if (!isMatch) {
      record.attempts += 1;
      const remaining = this.maxAttempts - record.attempts;
      if (remaining <= 0) {
        this.otpStore.delete(cleanMobile);
        throw { statusCode: 400, message: 'Invalid OTP. Attempt limit reached. OTP invalidated.' };
      }
      throw {
        statusCode: 400,
        message: `Invalid OTP code. ${remaining} attempt(s) remaining.`
      };
    }

    // Success! Mark verified and delete OTP so it cannot be reused
    record.verified = true;
    this.otpStore.delete(cleanMobile);

    return {
      verified: true,
      mobile: cleanMobile,
      verifiedAt: new Date().toISOString()
    };
  }

  /**
   * Purge expired OTPs from memory
   */
  cleanupExpiredRecords() {
    const now = Date.now();
    for (const [mobile, record] of this.otpStore.entries()) {
      if (!record.isDemo && now > record.expiresAt) {
        this.otpStore.delete(mobile);
      }
    }
  }
}

module.exports = new OtpService();
