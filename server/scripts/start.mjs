process.env.MYSOLAR_SPLIT_API = '1';
process.env.API_PORT ||= '3001';
process.env.API_HOST ||= '127.0.0.1';
const { startServer } = await import('../index.js');
startServer({withMail:process.argv.includes('--with-mail')});
