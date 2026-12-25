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
import { Run } from './pages/Run';
import { Runs } from './pages/Runs';
import { LiveProvider } from './live/LiveProvider';
import { LiveRecords, LiveRuns, LiveShell } from './live/LiveShell';
import { LiveHistory } from './live/pages/LiveHistory';
import { LiveOrder } from './live/pages/LiveOrder';
import { LiveOrders } from './live/pages/LiveOrders';
import { LiveReport } from './live/pages/LiveReport';
import { LiveReview } from './live/pages/LiveReview';
import { LiveStart } from './live/pages/LiveStart';
import { DemoContext } from './ui/demo';
import { Shell } from './ui/Shell';

const runs = [
  { path: 'runs', element: <Runs /> },
  { path: 'runs/:id', element: <Run /> },
];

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
      { path: '/live', element: <LiveStart /> },
      ...runs,
      { path: '*', element: <NotFound /> },
    ],
  },
  {
    path: '/live',
    element: <LiveShell />,
    children: [
      {
        element: <LiveRecords />,
        children: [
          { path: 'orders', element: <LiveOrders /> },
          { path: 'orders/:id', element: <LiveOrder /> },
          { path: 'report', element: <LiveReport /> },
          { path: 'review', element: <LiveReview /> },
          { path: 'history', element: <LiveHistory /> },
        ],
      },
      { element: <LiveRuns />, children: runs },
    ],
  },
]);

export function App() {
  const [state, act] = useReducer(reduce, undefined, initialState);
  const value = useMemo(() => ({ state, act }), [state]);
  return (
    <DemoContext value={value}>
      <LiveProvider>
        <RouterProvider router={router} />
      </LiveProvider>
    </DemoContext>
  );
}
