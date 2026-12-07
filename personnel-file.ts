type ContractId = 'bench'|'station';
type DistinctionId = 'service'|'cash'|'joint';
type PersonnelResult = {
  passed:boolean;
  cash:number;
  passengers:number;
  distinctions:DistinctionId[];
};
type PersonnelRecord = {best:PersonnelResult; earned:DistinctionId[]};
const PERSONNEL_PREFIX = 'signage-tycoon-99:personnel:v1:';
const KNOWN_DISTINCTIONS = ['service','cash','joint'];

function validDistinctions(value:unknown): value is DistinctionId[] {
  return Array.isArray(value) && value.every(item => KNOWN_DISTINCTIONS.includes(item));
}

function readPersonnel(id:ContractId): PersonnelRecord|null {
  try {
    const raw = localStorage.getItem(PERSONNEL_PREFIX+id);
    if (!raw) return null;
    const record = JSON.parse(raw);
    if (typeof record?.best?.passed !== 'boolean' ||
      !Number.isSafeInteger(record.best.cash) || !Number.isSafeInteger(record.best.passengers) ||
      !validDistinctions(record.best.distinctions) || !validDistinctions(record.earned)) return null;
    return record;
  } catch {
    return null;
  }
}

function keepPersonnelResult(id:ContractId,result:PersonnelResult): boolean {
  const old = readPersonnel(id);
  const score = (row:PersonnelResult) => id === 'bench'
    ? [Number(row.passed),row.distinctions.length,-row.passengers,row.cash]
    : [Number(row.passed),row.passengers,row.distinctions.length,row.cash];
  const previous = old && score(old.best);
  const next = score(result);
  let best = old?.best ?? result;
  if (previous) {
    const difference = next.findIndex((value,index) => value !== previous[index]);
    if (difference >= 0 && next[difference] > previous[difference]) best = result;
  }
  const earned = [...new Set([...(old?.earned ?? []),...result.distinctions])];
  try {
    localStorage.setItem(PERSONNEL_PREFIX+id,JSON.stringify({best,earned}));
    return true;
  } catch {
    return false;
  }
}
