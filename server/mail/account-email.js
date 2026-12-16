import {fileURLToPath} from 'node:url';

const artworkId = 'solar-hills@mysolar.solutions';
const artwork = fileURLToPath(new URL('./solar-hills.png', import.meta.url));
const escapeHtml = value => String(value).replace(/[&<>"']/g, char => ({
  '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'
})[char]);

// Attach once at delivery, keeping image bytes out of encrypted database jobs.
export function inlineArtwork(html) {
  if (!html?.includes(`src="cid:${artworkId}"`)) return {};
  return {attachments:[{
    filename:'solar-hills.png', path:artwork, contentType:'image/png',
    contentDisposition:'inline', cid:artworkId
  }]};
}

function actionLink({url, label}) {
  const target = new URL(url);
  if (!['https:', 'http:'].includes(target.protocol) || target.username || target.password) {
    throw new TypeError('Account links require an HTTP or HTTPS URL.');
  }
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
    <tr><td align="center" bgcolor="#123D1C" style="background:#123D1C;border-radius:14px;mso-padding-alt:17px 20px">
      <a href="${escapeHtml(target.href)}" style="display:block;padding:17px 20px;color:#ffffff;text-decoration:none;font-size:17px;line-height:22px;font-weight:bold">${escapeHtml(label)}</a>
    </td></tr>
  </table>`;
}

function codePanel(code) {
  if (!/^\d{6}$/.test(code)) throw new TypeError('Email verification codes must contain six digits.');
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
    <tr><td align="center" bgcolor="#EFF7E9" style="background:#EFF7E9;border-radius:18px;padding:20px 4px">
      <div style="color:#406244;font-size:12px;line-height:18px;letter-spacing:1.5px;font-weight:bold">ONE-TIME CODE</div>
      <div dir="ltr" class="digits" style="color:#123D1C;font:bold 42px/54px 'Courier New',monospace;letter-spacing:9px;padding:4px 0 0 9px;white-space:nowrap">${escapeHtml(code)}</div>
    </td></tr>
  </table>`;
}

// Transactional email uses inline styles and presentation tables so the content
// still reads in mail clients that strip embedded styles and block imagery.
export function accountEmail({title, description, code, action, expiry, warning, footer}) {
  if ((code === undefined) === (action === undefined)) throw new TypeError('Expected one email action.');
  const isCode = code !== undefined;
  const summary = `${title}. Your ${isCode?'code':'link'} expires in ${expiry}.`;
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <meta name="color-scheme" content="light">
  <title>${escapeHtml(title)}</title>
  <style>
    @media only screen and (max-width:540px) {
      .canvas {padding:16px 10px!important}
      .body {padding:26px 21px 24px!important}
      .brand {padding-left:21px!important}
      .wordmark {font-size:18px!important;line-height:22px!important}
      .subtitle {font-size:10px!important;letter-spacing:2.5px!important}
      .heading {font-size:25px!important;line-height:31px!important}
      .digits {font-size:34px!important;line-height:44px!important;letter-spacing:5px!important;padding-left:5px!important}
    }
  </style>
</head>
<body style="margin:0;padding:0;background:#EDF0ED;color:#141B16;font-family:Arial,Helvetica,sans-serif">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all">${escapeHtml(summary)}</div>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" bgcolor="#EDF0ED">
    <tr><td class="canvas" align="center" style="padding:36px 16px">
      <!--[if mso]><table role="presentation" width="560" cellspacing="0" cellpadding="0" border="0"><tr><td><![endif]-->
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:560px;margin:0 auto;border-spacing:0;font-family:Arial,Helvetica,sans-serif">
        <tr><td bgcolor="#123D1C" style="background:#123D1C;border-radius:24px 24px 0 0;overflow:hidden">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
            <tr>
              <td class="brand" align="left" valign="middle" style="padding:18px 0 18px 36px;color:#FFFFFF">
                <div class="wordmark" style="font-size:23px;line-height:27px;letter-spacing:-0.7px;font-weight:800;white-space:nowrap"><span style="color:#B3ED70">MY</span> SOLAR</div>
                <div class="subtitle" style="font-size:11px;line-height:17px;letter-spacing:3.7px;color:#D8EBD6;font-weight:bold">SOLUTIONS</div>
              </td>
              <td align="right" valign="bottom" width="54%" style="font-size:0;line-height:0"><img src="cid:${artworkId}" alt="" width="300" height="132" style="display:block;width:100%;max-width:300px;height:auto;border:0;border-radius:0 24px 0 0"></td>
            </tr>
          </table>
        </td></tr>
        <tr><td class="body" align="left" bgcolor="#FFFFFF" style="background:#FFFFFF;border-radius:0 0 24px 24px;padding:34px 36px 30px;overflow-wrap:anywhere">
          <h1 class="heading" style="margin:0;color:#141B16;font-size:30px;line-height:36px;font-weight:700;letter-spacing:-0.9px">${escapeHtml(title)}</h1>
          <p style="margin:10px 0 24px;color:#49584D;font-size:16px;line-height:25px">${escapeHtml(description)}</p>
          ${isCode ? codePanel(code) : actionLink(action)}
          <p style="margin:14px 0 0;text-align:center;color:#536356;font-size:14px;line-height:21px">Expires in <strong style="color:#244E2D">${escapeHtml(expiry)}</strong>${isCode?' &nbsp;&#183;&nbsp; Single use':''}</p>
          <p style="margin:26px 0 0;border-top:1px solid #E5EBE4;padding-top:20px;color:#425247;font-size:14px;line-height:22px">${escapeHtml(warning)}</p>
          <p style="margin:7px 0 0;color:#607065;font-size:14px;line-height:22px">${escapeHtml(footer)}</p>
        </td></tr>
      </table>
      <!--[if mso]></td></tr></table><![endif]-->
    </td></tr>
  </table>
</body>
</html>`;
}
