import { Link } from 'react-router';
import { Page } from '../ui/Page';

export function NotFound() {
  return (
    <Page title="Page not found" intro="There is no page or work order at this address.">
      <Link className="btn primary" to="/orders">See all work orders</Link>
    </Page>
  );
}
