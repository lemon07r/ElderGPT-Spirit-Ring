import { extractContext } from '../../integration/contextEngine';
import { estimateTokens } from '../tokenEstimator';
import { selectKnowledge } from './index';

test.each([
  ['Crafting', 'CRAFTING SYSTEM'],
  ['InCombat', 'COMBAT SYSTEM'],
  ['Battle', 'COMBAT SYSTEM'],
  ['Idle', 'CULTIVATION & PROGRESSION'],
])('keeps the refreshed %s knowledge within the normal budget', (status, heading) => {
  const knowledge = selectKnowledge({ ...extractContext(null), status }, 2000);
  expect(knowledge).toContain(`${heading} (AFNM 0.7.27)`);
  expect(estimateTokens(knowledge)).toBeLessThanOrEqual(2000);
  if (status === 'Crafting') {
    expect(knowledge).toContain('Captivating Cadence x1.5');
    expect(knowledge).toContain('Returning Cycle x1.3');
    expect(knowledge).toContain('adds 1.5% crit multiplier');
    expect(knowledge).toContain('qiCostReduction');
    expect(knowledge).toContain('extraFlameSlots');
  }
});

test('respects a zero knowledge budget', () => {
  expect(selectKnowledge(extractContext(null), 0)).toBe('');
});
