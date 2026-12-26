import { Link } from 'react-router';
import { useBase } from '../ui/base';
import { Page } from '../ui/Page';

export function NotFound() {
  return (
    <Page title="Page not found" sub="There is no page or work order at this address.">
      <Link className="btn primary" to={`${useBase()}/orders`}>See all work orders</Link>
    </Page>
  );
}
