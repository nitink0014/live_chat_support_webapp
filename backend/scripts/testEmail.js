
import 'dotenv/config';
import { verifyEmailConnection } from '../services/emailService.js';

const testConnection = async () => {
  try {
    await verifyEmailConnection();
    console.log('✅ Brevo SMTP connection successful!');
  } catch (error) {
    console.error('❌ Brevo SMTP connection failed:');
    console.error(error.message);
  }
};

testConnection();
