import { Link } from 'react-router';
import { casePath, CASES, type GuidedCase } from '../domain/cases';
import { CASE_STATUS_LABEL } from './labels';

/** The guided questions, each with the kind of result it leads to. */
export function CaseList({ except }: { except?: GuidedCase['id'] }) {
  return (
    <ul className="cases">
      {CASES.filter((c) => c.id !== except).map((c) => (
        <li key={c.id}>
          <Link to={casePath(c)}>{c.question}</Link>
          <span><strong>{CASE_STATUS_LABEL[c.status]}.</strong> {c.headline}.</span>
        </li>
      ))}
    </ul>
  );
}
