const jwt = require('jsonwebtoken');
const otpService = require('../services/otp.service');

const jwtSecret = process.env.JWT_SECRET || 'default_jwt_secret_key';

/**
 * Controller for OTP endpoints
 */
class OtpController {
  /**
   * POST /api/otp/send
   */
  async sendOtp(req, res) {
    try {
      const { mobile, channel } = req.body;
      const result = await otpService.requestOtp(mobile, channel);

      return res.status(200).json({
        success: true,
        message: result.mock
          ? 'OTP generated and sent (Mock Mode)'
          : 'OTP sent successfully to your mobile number via APITxT',
        data: result
      });
    } catch (error) {
      const status = error.statusCode || 500;
      return res.status(status).json({
        success: false,
        message: error.message || 'Internal server error while sending OTP'
      });
    }
  }

  /**
   * POST /api/otp/verify
   */
  async verifyOtp(req, res) {
    try {
      const { mobile, otp } = req.body;
      const verification = otpService.verifyOtp(mobile, otp);

      // Issue JWT access token for verified session
      const accessToken = jwt.sign(
        {
          mobile: verification.mobile,
          verifiedAt: verification.verifiedAt
        },
        jwtSecret,
        { expiresIn: '24h' }
      );

      return res.status(200).json({
        success: true,
        message: 'OTP verified successfully!',
        data: {
          mobile: verification.mobile,
          verifiedAt: verification.verifiedAt,
          token: accessToken
        }
      });
    } catch (error) {
      const status = error.statusCode || 500;
      return res.status(status).json({
        success: false,
        message: error.message || 'Verification failed'
      });
    }
  }

  /**
   * POST /api/otp/resend
   */
  async resendOtp(req, res) {
    try {
      const { mobile, channel } = req.body;
      const result = await otpService.requestOtp(mobile, channel);

      return res.status(200).json({
        success: true,
        message: 'New OTP resent successfully',
        data: result
      });
    } catch (error) {
      const status = error.statusCode || 500;
      return res.status(status).json({
        success: false,
        message: error.message || 'Failed to resend OTP'
      });
    }
  }
}

module.exports = new OtpController();
