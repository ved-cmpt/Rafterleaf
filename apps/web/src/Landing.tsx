import { PRODUCT_BENEFIT, PRODUCT_NAME } from './product';

export function Landing() {
  return (
    <main className="holding">
      <h1>{PRODUCT_NAME}</h1>
      <p className="lede">{PRODUCT_BENEFIT}</p>
      <p className="status">Demo in progress</p>
    </main>
  );
}
