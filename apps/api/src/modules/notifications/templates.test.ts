import { describe, expect, it } from 'vitest';
import { drawDoneMail, inviteMail } from './templates';

describe('mail templates', () => {
  it('escapes HTML in group names and strips header breaks', () => {
    const mail = inviteMail(
      'Familie <img src=x onerror=alert(1)>\r\nBcc: evil@example.com',
      'http://localhost:5173/s/abc',
    );
    expect(mail.subject).not.toMatch(/[\r\n]/);
    expect(mail.html).not.toContain('<img');
    expect(mail.html).toContain('&lt;img');
    expect(mail.text).toContain('Familie');
    expect(mail.text).toContain('/s/abc');
  });

  it('escapes generated URLs in anchors', () => {
    const mail = drawDoneMail('Test', 'http://localhost:5173/s/abc?x="quote"');
    expect(mail.html).toContain('&quot;quote&quot;');
    expect(mail.html).not.toContain('href="http://localhost:5173/s/abc?x="quote""');
  });
});
