import { boardTypeGuidance, classificationExamples, types } from './fields'
import type { Value } from './forms'

export function BoardTypeField({value,onChange}:{value:Value;onChange:(value:Value)=>void}) {
  const selected=Array.isArray(value)?value.filter((item):item is string=>typeof item==='string'):[]
  return <fieldset className="classification-field">
    <legend>Board Type</legend>
    <p>Select the primary functional purposes of this board. Do not select additional types solely because the board contains supporting circuitry associated with those types.</p>
    <details className="classification-picker">
      <summary>{selected.length?selected.join(', '):'Select board types'}</summary>
      {types.map(type=><label className="classification-option" key={type}>
        <input type="checkbox" checked={selected.includes(type)} onChange={event=>{
          const checked=event.target.checked
          onChange(types.filter(kind=>kind===type?checked:selected.includes(kind)))
        }}/>
        <span>{boardTypeGuidance[type].label}<small>{boardTypeGuidance[type].description}</small></span>
      </label>)}
    </details>
    <details className="classification-examples">
      <summary>Classification examples</summary>
      <ul>{classificationExamples.map(example=><li key={example}>{example}</li>)}</ul>
    </details>
  </fieldset>
}
