import nodemailer from 'nodemailer';
import { config } from './config.js';
import {createResendTransport} from './mail/resend.js';

export const mailTransport = !config.mailEnabled ? null
  : config.mailTransport === 'resend' ? createResendTransport(config.smtp.auth.pass)
  : nodemailer.createTransport(config.smtp);
