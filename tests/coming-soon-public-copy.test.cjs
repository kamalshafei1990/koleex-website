const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const test = require("node:test");

const page = readFileSync(join(__dirname, "../src/components/coming-soon/ComingSoon.tsx"), "utf8");

test("landing copy distinguishes the family business from the date the brand launched", () => {
  assert.match(page, /family’s sewing machine business began in Cairo in 1955\./);
  assert.match(page, /The Koleex brand launched in 2012\./);
  assert.doesNotMatch(page, /established in 1960/i);
});

test("landing does not advertise email updates without a subscription backend", () => {
  assert.doesNotMatch(page, /NotifyForm|Launch notification|One email when the new site goes live/);
});

test("Coming Soon still links to the official catalog and existing contact form", () => {
  assert.match(page, /NEW WEBSITE/);
  assert.match(page, /IN DEVELOPMENT/);
  assert.match(page, /id="contact"/);
  assert.match(page, /<ContactCard companyEmail=\{EMAIL\} \/>/);
  assert.equal((page.match(/href=\{CATALOG_HREF\}/g) || []).length, 2);
  assert.match(page, /releases\/download\/catalog-2025\/KOLEEX-Catalog-2025\.pdf/);
});
