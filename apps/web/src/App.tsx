import { useMemo, useReducer } from 'react';
import { createHashRouter, RouterProvider } from 'react-router';
import { initialState, reduce } from './domain/workflow';
import { Case } from './pages/Case';
import { History } from './pages/History';
import { Landing } from './pages/Landing';
import { NotFound } from './pages/NotFound';
import { Order } from './pages/Order';
import { Orders } from './pages/Orders';
import { Report } from './pages/Report';
import { Review } from './pages/Review';
import { DemoContext } from './ui/demo';
import { Shell } from './ui/Shell';

const router = createHashRouter([
  { path: '/', element: <Landing /> },
  {
    element: <Shell />,
    children: [
      { path: '/orders', element: <Orders /> },
      { path: '/orders/:id', element: <Order /> },
      { path: '/cases/:id', element: <Case /> },
      { path: '/report/:group?', element: <Report /> },
      { path: '/review', element: <Review /> },
      { path: '/history', element: <History /> },
      { path: '*', element: <NotFound /> },
    ],
  },
]);

export function App() {
  const [state, act] = useReducer(reduce, undefined, initialState);
  const value = useMemo(() => ({ state, act }), [state]);
  return (
    <DemoContext value={value}>
      <RouterProvider router={router} />
    </DemoContext>
  );
}
