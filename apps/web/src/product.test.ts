import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { PRODUCT_BENEFIT, PRODUCT_NAME } from './product';

it('keeps the page metadata in step with the product copy', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  expect(html).toContain(`<title>${PRODUCT_NAME}</title>`);
  expect(html).toContain(PRODUCT_BENEFIT);
});
