import { stateColors } from './fields'

export function ReviewStatus({state}:{state:string}) {
  return <span className="badge review-status"><i aria-hidden="true" style={{background:stateColors[state]}}/>{state}</span>
}
