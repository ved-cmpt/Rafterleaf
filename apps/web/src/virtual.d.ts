declare module 'virtual:comparison' {
  export interface Summary {
    cases: number;
    statusCorrect: number;
    passedFirstTime: number;
    withheld: number;
    factsShown: number;
    factsExpected: number;
    firstDraftClaimsSupported: number;
    firstDraftClaims: number;
    missingHandled: number;
    missingCases: number;
    secondsMedian: number;
  }
  export interface Half {
    split: 'development' | 'holdout';
    model: string;
    workflowRunUrl: string;
    summary: Record<'v1' | 'v2', Summary>;
  }
  export const COMPARISON: [Half, Half];
}
