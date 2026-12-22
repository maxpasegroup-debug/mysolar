import assert from "node:assert/strict";
import test from "node:test";
import { accountEmail, inlineArtwork } from "../server/mail/account-email.js";
import { otpEmail } from "../server/auth/otp-email.js";

const fields = {
  title: "Verify your email",
  description: "Verify your business account.",
  expiry: "15 minutes",
  warning: "Keep this private.",
  footer: "Ignore unexpected requests.",
};

test("OTP is one copyable text string, preserves leading zeros and stays out of the preview", () => {
  const html = otpEmail({ ...fields, code: "000123" });
  assert.match(html, />000123<\/div>/);
  assert.equal(html.match(/000123/g)?.length, 1);
  assert.doesNotMatch(html.split("<table")[0], /000123/);
  assert.match(html, /15 minutes/);
  assert.match(html, /Single use/);
  assert.doesNotMatch(html, /<script|<form|src="https?:/i);
  for (const code of ["12345", "1234567", "<b>123456", "123 456", undefined]) {
    assert.throws(() => otpEmail({ ...fields, code }), TypeError);
  }
});

test("invitation details are escaped and action links preserve fragments and query parameters", () => {
  const action = {
    label: "Review & accept",
    url: "https://example.invalid/#/invitation?kind=employee&token=example",
  };
  const html = accountEmail({
    ...fields,
    action,
    description: "A & B <script>untrusted</script>",
  });
  assert.match(html, /A &amp; B &lt;script&gt;/);
  assert.match(
    html,
    /href="https:\/\/example\.invalid\/#\/invitation\?kind=employee&amp;token=example"/,
  );
  assert.match(html, /Review &amp; accept/);
  assert.doesNotMatch(html, /ONE-TIME CODE|Single use|<script>/);
  assert.throws(
    () =>
      accountEmail({
        ...fields,
        action: { ...action, url: "javascript:void(0)" },
      }),
    TypeError,
  );
  assert.throws(
    () => accountEmail({ ...fields, action, code: "000123" }),
    TypeError,
  );
});

test("only branded HTML messages get the fixed inline artwork", () => {
  assert.deepEqual(inlineArtwork(), {});
  assert.deepEqual(inlineArtwork("<p>Older queued message</p>"), {});
  const html = otpEmail({ ...fields, code: "012345" });
  const { attachments } = inlineArtwork(html);
  assert.equal(attachments.length, 1);
  assert.equal(attachments[0].contentDisposition, "inline");
  assert.equal(attachments[0].contentType, "image/png");
  assert.ok(html.includes('src="cid:' + attachments[0].cid + '"'));
});
