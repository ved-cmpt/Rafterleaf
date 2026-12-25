import type { ReactNode } from 'react';
import { Link, Navigate, useParams } from 'react-router';
import { PRODUCT_NAME } from '../product';
import { casePath, CASES, type GuidedCase } from '../domain/cases';
import { runPath } from '../domain/runs';
import { findOrder } from '../domain/findings';
import { CaseList } from '../ui/CaseList';
import { Citation } from '../ui/Citation';
import { Paper } from '../ui/records';
import { Answer, claimSources, WithEvidence, type OpenSource } from '../ui/Investigation';
import { Page } from '../ui/Page';
import { NotFound } from './NotFound';

function Readings({ readings, open, selected }: Pick<GuidedCase, 'readings'> & { open: OpenSource; selected: string }) {
  return (
    <div className="readings">
      {readings.map((r) => (
        <section key={r.key} className={r.verdict === 'Not used' ? 'reading unused' : 'reading'}>
          <h3>Revision {r.document.revision}: {r.verdict.toLowerCase()}</h3>
          <Paper document={r.document} clause={r.clause} />
          <p>{r.reason}</p>
          <p className="cites"><Citation source={r.key} open={open} selected={selected} /></p>
        </section>
      ))}
    </div>
  );
}

/** What a person can do with the result. */
const NEXT: Record<GuidedCase['id'], ReactNode> = {
  'delivery-1042': null,
  'revision-rc07': (
    <section className="next">
      <h2>See the rule at work</h2>
      <p>WO-1042 has a purchase order number but no equipment tag, so its follow-up stays blocked until someone confirms the tag.</p>
      <Link className="btn primary" to="/orders/WO-1042">Open WO-1042</Link>
    </section>
  ),
  'conflict-1048': (
    <section className="next needs-person">
      <h2>A person needs to decide</h2>
      <p>
        Which revision of ST-09 applies? Ask whoever approves storage instructions to withdraw one revision or issue a new
        one. {PRODUCT_NAME} does not choose, and the kits have no agreed place until someone does.
      </p>
      <Link className="btn" to="/orders/WO-1048">Open WO-1048</Link>
    </section>
  ),
  'no-date-1044': (
    <section className="next">
      <h2>Ask for the date</h2>
      <p>The next step is a question to receiving. You can draft that follow-up on the work order.</p>
      <Link className="btn primary" to="/orders/WO-1044">Open WO-1044</Link>
    </section>
  ),
};

export function Case() {
  const { id } = useParams();
  const found = CASES.find((c) => c.id === id);
  if (!found) return <NotFound />;
  if (casePath(found) !== `/cases/${found.id}`) return <Navigate to={casePath(found)} replace />;

  const sources = claimSources(found.claims);
  const lead = found.readings[0]?.key ?? sources.find((key) => key.includes(':Deliveries:')) ?? sources[0];
  if (!lead) throw new Error(`${found.id} has no sources`);
  const order = found.orderId ? findOrder(found.orderId) : null;
  const noAnswer = found.status === 'insufficient_evidence';

  return (
    <Page
      key={found.id}
      title={found.question}
      intro={
        <>
          Guided case{order && `, ${order.id} ${order.title}`}. <Link to="/orders">All work orders</Link>
          <span className="case-link">Real AI answer to this question: <Link to={runPath(found.id)}>see the recorded run</Link></span>
        </>
      }
    >
      <WithEvidence
        sources={sources}
        initial={lead}
        main={(open, selected) => (
          <Answer
            heading={found.headline}
            status={found.status}
            claims={found.claims}
            claimsTitle={noAnswer ? 'What is known' : undefined}
            limits={found.limits}
            limitsTitle={noAnswer ? 'What no record says' : undefined}
            open={open}
            selected={selected}
          >
            {found.readings.length > 0 && <Readings readings={found.readings} open={open} selected={selected} />}
          </Answer>
        )}
        extra={() => NEXT[found.id]}
      />
      <section className="more-cases">
        <h2>Other guided cases</h2>
        <CaseList except={found.id} />
      </section>
    </Page>
  );
}
