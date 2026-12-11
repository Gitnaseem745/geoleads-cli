import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatPhone, emailType, pickPrimaryEmail, countryFromAddress, phoneDigits } from '../src/enrich/contact';
import { scoreBusiness } from '../src/enrich/score';
import { rejectBeforeVisit, rejectAfterVisit, DoNotContact, renderTemplate } from '../src/enrich/filters';
import { parseRobots, isAllowed } from '../src/parser/robots';
import { detectPlatform, isMobileFriendly } from '../src/scraper/website';
import { emptyBusiness, type Business } from '../src/types';

const biz = (over: Partial<Business>): Business => ({ ...emptyBusiness(), name: 'Test', ...over });

test('formatPhone gives international format and WhatsApp for mobiles', () => {
  const mobile = formatPhone('096361 80333', 'Jaipur, Rajasthan 302021', 'IN');
  assert.equal(mobile.phoneIntl, '+91 96361 80333');
  assert.equal(mobile.whatsapp, 'https://wa.me/919636180333');
  const landline = formatPhone('011 4175 9072', 'New Delhi', 'IN');
  assert.equal(landline.phoneIntl, '+91 11 4175 9072');
  assert.equal(landline.whatsapp, '');
});

test('formatPhone takes the country from the address', () => {
  assert.equal(formatPhone('030 1234567', 'Hauptstr. 1, 10115 Berlin, Germany').phoneIntl, '+49 30 1234567');
  assert.equal(countryFromAddress('1 Main St, Springfield, United States'), 'US');
});

test('formatPhone returns empty values for invalid numbers', () => {
  assert.deepEqual(formatPhone('12', '', 'IN'), { phoneIntl: '', whatsapp: '' });
  assert.deepEqual(formatPhone('', '', 'IN'), { phoneIntl: '', whatsapp: '' });
});

test('emailType separates role and personal addresses', () => {
  assert.equal(emailType('info@shop.com'), 'role');
  assert.equal(emailType('Sales@shop.com'), 'role');
  assert.equal(emailType('contact-us@shop.com'), 'role');
  assert.equal(emailType('ravi.sharma@gmail.com'), 'personal');
  assert.equal(pickPrimaryEmail(['ravi@shop.com', 'hello@shop.com']), 'hello@shop.com');
});

test('phoneDigits compares the last 10 digits', () => {
  assert.equal(phoneDigits('+91 96361 80333'), phoneDigits('096361 80333'));
});

test('web-design score ranks businesses without a website first', () => {
  const noSite = scoreBusiness(biz({ rating: 4.6, reviews: 310, phone: '1' }), 'web-design');
  const goodSite = scoreBusiness(biz({ website: 'https://x.com', websiteStatus: 'OK', https: true, mobileFriendly: true, rating: 4.6, reviews: 310 }), 'web-design');
  assert.ok(noSite.score > goodSite.score);
  assert.match(noSite.reasons, /^no website/);
});

test('score is 0 for closed businesses and stays within 0-100', () => {
  assert.equal(scoreBusiness(biz({ businessStatus: 'Permanently closed', rating: 5 })).score, 0);
  for (const preset of ['general', 'web-design', 'seo', 'social-media'] as const) {
    const { score } = scoreBusiness(biz({ rating: 5, reviews: 9999, phone: '1', email: 'a@b.c', whatsapp: 'x' }), preset);
    assert.ok(score >= 0 && score <= 100, `${preset}: ${score}`);
  }
});

test('filters reject before and after the website visit', () => {
  assert.equal(rejectBeforeVisit(biz({ website: 'https://a.com' }), { website: false }), 'has a website');
  assert.equal(rejectBeforeVisit(biz({}), { website: true }), 'no website');
  assert.equal(rejectBeforeVisit(biz({ rating: 3.9 }), { minRating: 4 }), 'rating below 4');
  assert.equal(rejectBeforeVisit(biz({ businessStatus: 'Permanently closed' }), {}), 'permanently closed');
  assert.equal(rejectBeforeVisit(biz({ businessStatus: 'Permanently closed' }), { includeClosed: true }), null);
  assert.equal(rejectAfterVisit(biz({}), { hasEmail: true }), 'no email');
});

test('do-not-contact list matches phones, emails, domains and names', () => {
  const dnc = new DoNotContact(['# comment', '+91 96361 80333', 'boss@acme.com', 'competitor.com', 'Rival Gym']);
  assert.equal(dnc.size, 4);
  assert.ok(dnc.matches(biz({ phone: '096361 80333' })));
  assert.ok(dnc.matches(biz({ emails: ['BOSS@acme.com'] })));
  assert.ok(dnc.matches(biz({ website: 'https://www.competitor.com/about' })));
  assert.ok(dnc.matches(biz({ name: 'rival gym' })));
  assert.ok(!dnc.matches(biz({ name: 'Friendly Gym', phone: '0123456789' })));
});

test('renderTemplate fills fields and leaves unknown ones', () => {
  assert.equal(renderTemplate('Hi {name} in {city} {nope}', biz({ name: 'Cafe X', city: 'Pune' })), 'Hi Cafe X in Pune {nope}');
});

test('robots.txt rules: longest match wins, our group overrides *', () => {
  const rules = parseRobots('User-agent: *\nDisallow: /private\nAllow: /private/contact\n\nUser-agent: OtherBot\nDisallow: /');
  assert.equal(isAllowed(rules, '/contact'), true);
  assert.equal(isAllowed(rules, '/private/data'), false);
  assert.equal(isAllowed(rules, '/private/contact'), true);
  assert.equal(isAllowed(parseRobots('User-agent: geoleads\nDisallow: /\n\nUser-agent: *\nAllow: /'), '/'), false);
  assert.equal(isAllowed(parseRobots('User-agent: *\nDisallow: /*.pdf$'), '/a.pdf'), false);
  assert.equal(isAllowed(parseRobots(''), '/anything'), true);
});

test('website audit helpers', () => {
  assert.equal(detectPlatform('<link href="/wp-content/themes/x.css">'), 'WordPress');
  assert.equal(detectPlatform('<script src="https://cdn.shopify.com/s.js">'), 'Shopify');
  assert.equal(detectPlatform('<meta name="generator" content="Hugo 0.120">'), 'Hugo');
  assert.ok(isMobileFriendly('<meta name="viewport" content="width=device-width, initial-scale=1">'));
  assert.ok(!isMobileFriendly('<meta name="description" content="x">'));
});
