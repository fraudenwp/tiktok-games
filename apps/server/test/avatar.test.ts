import { describe, expect, it } from 'vitest';
import { allowedAvatarUrl, sniffImageType } from '../src/avatar';

describe('avatar proxy guards', () => {
  it('only allows https TikTok CDN hosts', () => {
    expect(allowedAvatarUrl('https://p16-sign-va.tiktokcdn.com/abc.webp')).not.toBeNull();
    expect(allowedAvatarUrl('https://p77-sign.tiktokcdn-us.com/x.jpeg')).not.toBeNull();
    expect(allowedAvatarUrl('http://p16.tiktokcdn.com/abc.webp')).toBeNull();
    expect(allowedAvatarUrl('https://evil.com/?tiktokcdn.com')).toBeNull();
    expect(allowedAvatarUrl('https://tiktokcdn.com.evil.com/a.png')).toBeNull();
    expect(allowedAvatarUrl('https://169.254.169.254/latest')).toBeNull();
    expect(allowedAvatarUrl('not a url')).toBeNull();
  });

  it('accepts only real image bytes', () => {
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]);
    const webp = Buffer.from('RIFF0000WEBPVP8 ', 'ascii');
    expect(sniffImageType(jpeg)).toBe('image/jpeg');
    expect(sniffImageType(webp)).toBe('image/webp');
    expect(sniffImageType(Buffer.from('<html>hello</html>'))).toBeNull();
  });
});
