const http = require('http');
const server = require('./server');

const PORT = 3000;
let mockOtpCode = '';

function makeRequest(path, method, body = null) {
  return new Promise((resolve, reject) => {
    const postData = body ? JSON.stringify(body) : null;
    const options = {
      hostname: 'localhost',
      port: PORT,
      path: path,
      method: method,
      headers: {
        'Content-Type': 'application/json',
        ...(postData ? { 'Content-Length': Buffer.byteLength(postData) } : {})
      }
    };

    const req = http.request(options, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode, data: JSON.parse(data) });
        } catch (e) {
          resolve({ status: res.statusCode, raw: data });
        }
      });
    });

    req.on('error', reject);
    if (postData) req.write(postData);
    req.end();
  });
}

async function runTests() {
  console.log('=== STARTING AUTOMATED API INTEGRATION TESTS ===\n');

  try {
    // 1. Health Test
    console.log('[Test 1] GET /api/health');
    const health = await makeRequest('/api/health', 'GET');
    console.log(`Status: ${health.status}, Response:`, health.data);
    if (health.status !== 200 || health.data.status !== 'UP') throw new Error('Health check failed');
    console.log('✅ Test 1 Passed\n');

    // 2. Send OTP Test
    console.log('[Test 2] POST /api/otp/send');
    const sendRes = await makeRequest('/api/otp/send', 'POST', {
      mobile: '919876543210',
      channel: 'sms'
    });
    console.log(`Status: ${sendRes.status}, Response:`, sendRes.data);
    if (sendRes.status !== 200 || !sendRes.data.success) throw new Error('Send OTP failed');
    mockOtpCode = sendRes.data.data.mockOtp;
    console.log(`Extracted Mock OTP Code: ${mockOtpCode}`);
    console.log('✅ Test 2 Passed\n');

    // 3. Verify Invalid OTP Test
    console.log('[Test 3] POST /api/otp/verify (Invalid OTP: 000000)');
    const invalidRes = await makeRequest('/api/otp/verify', 'POST', {
      mobile: '919876543210',
      otp: '000000'
    });
    console.log(`Status: ${invalidRes.status}, Response:`, invalidRes.data);
    if (invalidRes.status !== 400 || invalidRes.data.success) throw new Error('Invalid OTP test failed');
    console.log('✅ Test 3 Passed (Correctly rejected invalid code)\n');

    // 4. Verify Correct OTP Test
    console.log(`[Test 4] POST /api/otp/verify (Valid OTP: ${mockOtpCode})`);
    const validRes = await makeRequest('/api/otp/verify', 'POST', {
      mobile: '919876543210',
      otp: mockOtpCode
    });
    console.log(`Status: ${validRes.status}, Response:`, validRes.data);
    if (validRes.status !== 200 || !validRes.data.success || !validRes.data.data.token) {
      throw new Error('Valid OTP verification failed');
    }
    console.log('✅ Test 4 Passed (JWT token issued)\n');

    // 5. Re-use OTP Protection Test
    console.log('[Test 5] POST /api/otp/verify (Re-using already verified OTP)');
    const reuseRes = await makeRequest('/api/otp/verify', 'POST', {
      mobile: '919876543210',
      otp: mockOtpCode
    });
    console.log(`Status: ${reuseRes.status}, Response:`, reuseRes.data);
    if (reuseRes.status !== 404) throw new Error('Re-use protection test failed');
    console.log('✅ Test 5 Passed (OTP single-use protection verified)\n');

    console.log('🎉 ALL INTEGRATION TESTS PASSED CLEANLY! 🎉');
    process.exit(0);
  } catch (err) {
    console.error('❌ INTEGRATION TEST FAILED:', err.message);
    process.exit(1);
  }
}

// Give server time to bind port
setTimeout(runTests, 1000);
