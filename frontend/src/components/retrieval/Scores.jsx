import { Badge } from '../common/ui.jsx';

// Hybrid results carry several scores on very different scales, so each is named.
// A missing one is left out, never filled in.
export function scoreList(chunk) {
  if (chunk.fusionScore === undefined) return [['Score', chunk.score]];
  return [
    ['Dense', chunk.denseScore],
    ['Keyword', chunk.sparseScore],
    ['Fused', chunk.fusionScore],
    ['Rerank', chunk.rerankScore],
  ].filter(([, value]) => value !== null && value !== undefined);
}

export const formatScore = (value) => value.toFixed(Math.abs(value) < 0.1 ? 4 : 3);

export default function Scores({ chunk }) {
  return scoreList(chunk).map(([label, value]) => (
    <Badge key={label} tone="indigo">{label} {formatScore(value)}</Badge>
  ));
}
