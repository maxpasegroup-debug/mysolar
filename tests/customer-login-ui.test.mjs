import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const source=file=>readFileSync(new URL('../client/'+file,import.meta.url),'utf8');

test('customer and business sign-in use the shared password form and Google option',()=>{
 const account=source('features/account/account.js');
 const form=source('components/ui/business-email-signin.jsx');
 assert.match(account,/distributor\?'business':'customer'/);
 assert.match(account,/api\('\/auth\/login'/);
 assert.match(form,/<GoogleLogin role=\{accountType\?\.value\|\|purpose.value\}/);
 assert.match(form,/type="email"/);
 assert.match(form,/type="password"/);
 assert.doesNotMatch(account+form+source('features/account/login-dialog.js'),/\/auth\/pin|Forgot PIN|name="mobile"|name="pin"/);
});

test('signup uses HeroUI controls and limits company setup to business owners',()=>{
 const signup=source('components/ui/signup.jsx');
 assert.match(signup,/from '@heroui\/react'/);
 assert.match(signup,/business&&!invited&&<AuthInput[^>]+name="companyName"/);
 assert.match(signup,/<Checkbox name="legalAgree"/);
 assert.match(signup,/name="otp"/);
 assert.doesNotMatch(signup,/<(?:input|select|button)\b|name="(?:pin|mobile)"/);
});
