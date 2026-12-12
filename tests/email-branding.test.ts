import test from 'node:test';
import assert from 'node:assert/strict';
import { renderBrandedEmail } from '../lib/email.ts';

test('branded email layout includes getotp logo, responsive email structure and CTA', () => {
  const html = renderBrandedEmail({
    eyebrow: 'WELCOME TO GETOTP',
    preheader: 'Activate your account',
    heading: 'Verify your email address',
    paragraphs: ['Hello Jamie', 'Confirm your email to activate your account.'],
    cta: { label: 'Verify email address', url: 'https://getotp.info/verify?token=abc' },
    note: 'This link expires in 30 minutes.',
  });
  assert.match(html, /getotp/);
  assert.match(html, /role="presentation"/);
  assert.match(html, /Verify email address/);
  assert.match(html, /This link expires in 30 minutes/);
  assert.match(html, /viewport/);
});

test('branded email escapes untrusted text and CTA URLs', () => {
  const html = renderBrandedEmail({
    heading: '<script>alert(1)</script>',
    paragraphs: ['Hello <img src=x onerror=alert(1)>'],
    cta: { label: 'Continue', url: 'https://example.com/?x=" onclick="alert(1)' },
  });
  assert.doesNotMatch(html, /<script>/);
  assert.doesNotMatch(html, /<img/);
  assert.match(html, /&lt;script&gt;/);
  assert.match(html, /&quot;/);
});
