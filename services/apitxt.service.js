/**
 * APITxT Gateway Service
 * Handles communication with the APITxT SMS API platform.
 */

class ApiTxtService {
  constructor() {
    this.authKey = process.env.APITXT_AUTH_KEY || '';
    this.senderId = process.env.APITXT_SENDER_ID || 'APITXT';
    this.baseUrl = process.env.APITXT_BASE_URL || 'https://apitxt.com/api';
    this.mockMode = process.env.APITXT_MOCK_MODE === 'true' || !this.authKey || this.authKey.includes('your_apitxt');
  }

  /**
   * Send OTP via APITxT SMS Gateway
   * @param {string} mobile - Target phone number with country code (e.g., '919876543210')
   * @param {string} otp - 6-digit OTP code to send
   * @param {string} [channel='sms'] - Delivery channel ('sms', 'whatsapp', 'voice')
   * @returns {Promise<{success: boolean, messageId?: string, rawResponse?: any, mock?: boolean}>}
   */
  async sendOTP(mobile, otp, channel = 'sms') {
    const cleanMobile = mobile.replace(/[^0-9]/g, '');
    const authKey = process.env.APITXT_AUTH_KEY || '';
    const baseUrl = process.env.APITXT_BASE_URL || 'https://apitxt.com/api';
    const isMock = process.env.APITXT_MOCK_MODE === 'true' || !authKey || authKey.includes('your_apitxt');

    if (isMock) {
      console.log('\n==================================================');
      console.log('       [APITxT MOCK GATEWAY - OTP DISPATCH]       ');
      console.log(` Recipient Mobile : +${cleanMobile}`);
      console.log(` Generated OTP    : ${otp}`);
      console.log(` Delivery Channel : ${channel.toUpperCase()}`);
      console.log(` Timestamp        : ${new Date().toISOString()}`);
      console.log('==================================================\n');

      return {
        success: true,
        mock: true,
        message: 'OTP delivered via APITxT Mock Gateway',
        messageId: `MOCK_${Date.now()}_${Math.floor(1000 + Math.random() * 9000)}`,
        otp: otp // Included in mock response for ease of dev testing
      };
    }

    try {
      const endpoint = `${baseUrl}/sendOTP`;

      // 3-parameter payload for Without DLT Registration on APITxT
      const params = new URLSearchParams({
        authkey: authKey,
        mobile: cleanMobile,
        otp: otp
      });

      // Send request (supports URLSearchParams payload)
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded'
        },
        body: params.toString()
      });

      const data = await response.json();

      if (!response.ok || data.type === 'error' || data.status === 'failure' || data.status === 'error') {
        throw new Error(data.message || `APITxT HTTP ${response.status}: Failed to dispatch SMS`);
      }

      return {
        success: true,
        mock: false,
        message: 'OTP dispatched successfully via APITxT',
        messageId: data.messageId || data.requestId || `APITXT_${Date.now()}`,
        rawResponse: data
      };
    } catch (error) {
      console.error('[APITxT Gateway Error]:', error.message);
      throw new Error(`APITxT SMS Dispatch Failed: ${error.message}`);
    }
  }
}

module.exports = new ApiTxtService();
