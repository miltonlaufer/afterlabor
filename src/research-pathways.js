const dayMs = 86_400_000

export const researchPathways = {
  baseline: { id: 0, label: 'Baseline model' },
  race: {
    id: 1,
    label: 'AI 2027 · Race',
    source: 'https://ai-2027.com/race',
    milestones: ['2027-07-01', '2028-07-01'],
    description: 'Rapid AI research automation in 2027 and a mid-2028 superintelligence milestone increase rollout and the chance of losing control.',
  },
  planA: {
    id: 2,
    label: 'AI 2040 · Plan A',
    source: 'https://ai-2040.com/',
    milestones: ['2027-07-01', '2029-03-01', '2029-10-01', '2040-01-01', '2033-01-01'],
    description: 'A temporary frontier training pause in 2029 is followed by transparent, reversible development. A permit-funded dividend starts in 2033, with superintelligence modeled around 2040.',
  },
}

export function researchSchedule(key, start) {
  const { id, milestones = [] } = researchPathways[key]
  const days = [0, 0, 0, 0, 0]
  milestones.forEach((date, index) => {
    days[index] = (Date.parse(date) - start) / dayMs
  })
  return [id, ...days]
}
