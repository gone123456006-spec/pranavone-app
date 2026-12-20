import { env } from '../config/env';
import { logger } from '../utils/logger';

export interface SmsSendResult {
  delivered: boolean;
  provider: string;
}

export interface SmsProvider {
  sendOtp(phone: string, code: string): Promise<SmsSendResult>;
}

class ConsoleDevSmsProvider implements SmsProvider {
  async sendOtp(phone: string, code: string): Promise<SmsSendResult> {
    const maskedPhone = `${phone.slice(0, 4)}****${phone.slice(-2)}`;
    if (env.NODE_ENV === 'development') {
      logger.info({ phone: maskedPhone, otp: code }, 'DEV SMS OTP dispatched');
    } else {
      logger.info({ phone: maskedPhone }, 'SMS OTP dispatched');
    }
    return { delivered: true, provider: 'console-dev' };
  }
}

export const smsProvider: SmsProvider = new ConsoleDevSmsProvider();
