import {accountEmail} from '../mail/account-email.js';

export function otpEmail({title,code,description,expiry,warning,footer}){
  return accountEmail({
    title,code,description,expiry,
    warning:warning ?? 'Keep this code private. MY SOLAR support will never ask for it.',
    footer:footer ?? 'If you didn’t request this code, you can ignore this email.'
  });
}
