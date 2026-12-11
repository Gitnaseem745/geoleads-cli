import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  extractEmails, extractSocialLinks, socialNetworkOf, dedupeKey, deduplicateBusinesses,
  parseMapsUrl, isMapsPlaceUrl, parseLocaleNumber,
} from '../src/parser/extractData';
import { emptyBusiness } from '../src/types';

test('extractEmails finds text and mailto addresses, without junk', () => {
  const html = `<html><body>
    <p>Write to Info@Clinic.in or sales@clinic.in.</p>
    <a href="mailto:hello%40clinic.in?subject=Hi">Mail</a>
    <img src="logo@2x.png"> <span>user@example.com</span> <span>abc@sentry.io</span>
    <script>var x = "hidden@script.com";</script>
  </body></html>`;
  assert.deepEqual(extractEmails(html).map((e) => e.toLowerCase()).sort(), ['hello@clinic.in', 'info@clinic.in', 'sales@clinic.in']);
});

test('extractEmails de-duplicates case-insensitively', () => {
  assert.equal(extractEmails('<p>A@B.com a@b.com</p>').length, 1);
});

test('socialNetworkOf matches hostnames exactly, not substrings', () => {
  assert.equal(socialNetworkOf('https://www.facebook.com/mybiz'), 'facebook');
  assert.equal(socialNetworkOf('https://x.com/mybiz'), 'twitter');
  assert.equal(socialNetworkOf('https://in.linkedin.com/company/mybiz'), 'linkedin');
  assert.equal(socialNetworkOf('https://www.fedex.com/track'), null);
  assert.equal(socialNetworkOf('https://box.com/x'), null);
});

test('socialNetworkOf ignores share buttons and bare home pages', () => {
  assert.equal(socialNetworkOf('https://www.facebook.com/'), null);
  assert.equal(socialNetworkOf('https://www.facebook.com/sharer/sharer.php?u=x'), null);
  assert.equal(socialNetworkOf('https://twitter.com/intent/tweet?text=x'), null);
});

test('extractSocialLinks keeps the first profile per network', () => {
  const html = '<a href="https://www.instagram.com/first/">a</a><a href="https://instagram.com/second">b</a><a href="https://www.facebook.com/sharer.php">s</a>';
  const social = extractSocialLinks(html);
  assert.equal(social.instagram, 'https://www.instagram.com/first/');
  assert.equal(social.facebook, undefined);
});

test('dedupeKey prefers Google IDs, then name + address', () => {
  const a = { ...emptyBusiness(), name: 'Anytime Fitness', address: 'Sector 1' };
  const b = { ...emptyBusiness(), name: 'Anytime Fitness', address: 'Sector 2' };
  assert.notEqual(dedupeKey(a), dedupeKey(b));
  assert.equal(dedupeKey({ ...a, cid: '0x1:0x2' }), 'cid:0x1:0x2');
});

test('deduplicateBusinesses keeps chain branches', () => {
  const branch = (address: string) => ({ ...emptyBusiness(), name: 'Anytime Fitness', address });
  const result = deduplicateBusinesses([branch('A'), branch('B'), branch('A')]);
  assert.equal(result.length, 2);
});

test('parseMapsUrl reads IDs and coordinates', () => {
  const url = 'https://www.google.com/maps/place/X/data=!4m7!3m6!1s0x396db49c40000001:0x46bb61692699a5b8!8m2!3d26.9165673!4d75.7433272!16s%2Fg%2F1td31fvk!19sChIJAQAAQJy0bTkRuKWZJmlhu0Y?hl=en';
  const parsed = parseMapsUrl(url);
  assert.equal(parsed.cid, '0x396db49c40000001:0x46bb61692699a5b8');
  assert.equal(parsed.placeId, 'ChIJAQAAQJy0bTkRuKWZJmlhu0Y');
  assert.equal(parsed.latitude, 26.9165673);
  assert.equal(parsed.longitude, 75.7433272);
});

test('isMapsPlaceUrl recognises place and short links only', () => {
  assert.ok(isMapsPlaceUrl('https://www.google.com/maps/place/Foo/@1,2,3z'));
  assert.ok(isMapsPlaceUrl('https://maps.app.goo.gl/abc123'));
  assert.ok(!isMapsPlaceUrl('dentists in Jaipur'));
  assert.ok(!isMapsPlaceUrl('https://example.com/maps/place/x'));
});

test('parseLocaleNumber handles thousands and decimal separators', () => {
  assert.equal(parseLocaleNumber('4.9'), 4.9);
  assert.equal(parseLocaleNumber('4,3'), 4.3);
  assert.equal(parseLocaleNumber('(2,039)'), 2039);
  assert.equal(parseLocaleNumber('(1.234)'), 1234);
  assert.equal(parseLocaleNumber(''), undefined);
});
