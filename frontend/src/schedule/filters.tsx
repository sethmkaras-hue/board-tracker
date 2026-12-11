import { DateInput } from '../date-input'
import type { FormEvent } from 'react'
import { Filter } from 'lucide-react'
import type { Person, Program } from '../api'
import { Dropdown } from '../dropdown'
import { labels, levels, reviews, states, types, reviewName } from '../fields'
import { FieldEditor } from '../forms'
import { Button } from '../components/ui/button'

export type Change=(key:string,values:(string|number)[])=>void
export const filterKeys=new Set(['active','identifier','board_name','program_ids','board_type','complexity','maturity',
  'board_ri_ids','schematic_ri_id','layout_ri_id','reviewer_id','review_kind','review_state','schedule_from','schedule_to','mine','metric','include_inactive_programs'])
const filterLabels:Record<string,string>={identifier:'Board identifier',board_name:'Board name',program_ids:'Program',
  board_type:'Board type',complexity:'Complexity',maturity:'Maturity',reviewer_id:'Assigned reviewer',
  review_kind:'Review type',review_state:'Review status',schedule_from:'From',schedule_to:'Through',
  mine:'My Reviews',include_inactive_programs:'Include inactive programs',metric:'Summary filter',person:'Person'}

export function PersonFilter({field,label,params,change,directory}:{
  field:string;label:string;params:URLSearchParams;change:Change;directory:{value:number;label:string}[]
}){
  return <FieldEditor field={{key:field,label,kind:'many',options:directory,optionLimit:60}}
    value={params.getAll(field).map(Number)}
    onChange={value=>change(field,Array.isArray(value)?value.filter((item):item is number=>typeof item==='number'):[])}/>
}

export function ScheduleFilters({params,change,applySearch,people,programs,directory,reset}:{
  params:URLSearchParams;change:Change;applySearch:(identifier:string,name:string)=>void;
  people:Person[];programs:Program[];directory:{value:number;label:string}[];reset:()=>void;
}){
  const choices=[
    {key:'board_type',values:types},{key:'complexity',values:levels},{key:'maturity',values:['1','2','3','4']},
    {key:'review_kind',values:reviews},{key:'review_state',values:states},
  ]
  const details=[...params.entries()].filter(([key])=>filterKeys.has(key)&&key!=='active')
  const personNames=new Map(people.map(person=>[String(person.id),person.display_name]))
  const programNames=new Map(programs.map(program=>[String(program.id),program.name]))
  const scope=params.get('active')||'true'
  function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault()
    const values=new FormData(event.currentTarget)
    applySearch(String(values.get('identifier')||'').trim(),String(values.get('board_name')||'').trim())
  }
  return <>
    <label className="schedule-inline">Boards<select value={scope} onChange={event=>change('active',event.target.value==='true'?[]:[event.target.value])}>
      <option value="true">Active boards</option><option value="false">Inactive boards</option><option value="all">All boards</option>
    </select></label>
    <label className="check schedule-inline"><input type="checkbox"
      checked={params.get('include_inactive_programs')==='true'}
      onChange={event=>change('include_inactive_programs',event.target.checked?['true']:[])}/> Include inactive programs</label>
    <Dropdown label={<><Filter size={15}/> Filters{details.length?' ('+details.length+')':''}</>} wide>
      <div className="schedule-filter-panel">
        <form onSubmit={submit} className="schedule-filter-search" key={params.get('identifier')+'|'+params.get('board_name')}>
          <label>Board identifier<input name="identifier" defaultValue={params.get('identifier')||''}/></label>
          <label>Board name<input name="board_name" defaultValue={params.get('board_name')||''}/></label>
          <Button type="submit" variant="outline">Apply search</Button>
        </form>
        <div className="form-grid">
          <PersonFilter field="program_ids" label="Program" params={params} change={change}
            directory={programs.filter(program=>program.active||params.get('include_inactive_programs')==='true'||params.getAll('program_ids').includes(String(program.id))).map(program=>({label:program.name,value:program.id}))}/>
          {['board_ri_ids','schematic_ri_id','layout_ri_id','reviewer_id'].map(field=><PersonFilter key={field} field={field}
            label={filterLabels[field]||labels[field]} params={params} change={change} directory={directory}/>)}
          {choices.map(({key,values})=><label key={key}>{filterLabels[key]}
            <select multiple value={params.getAll(key)} onChange={event=>change(key,Array.from(event.target.selectedOptions,option=>option.value))}>
              {values.map(value=><option key={value} value={value}>{key==='review_kind'?reviewName(value):value}</option>)}
            </select></label>)}
        </div>
        <div className="schedule-date-filters">
          {(['schedule_from','schedule_to'] as const).map(key=><label key={key}>{filterLabels[key]}
            <DateInput value={params.get(key)||''} onChange={value=>change(key,value?[value]:[])}/>
          </label>)}
          <small>Dates include overlapping review preparation and meetings. Unscheduled reviews have no date range.</small>
        </div>
      </div>
    </Dropdown>
    <Button type="button" variant={params.has('mine')?'default':'outline'} aria-pressed={params.has('mine')}
      onClick={()=>change('mine',params.has('mine')?[]:['true'])}>My Reviews</Button>
    <Button type="button" variant="ghost" disabled={!details.length&&!params.has('active')&&!params.has('person')}
      onClick={reset}>Reset Filters</Button>
    {details.length>0&&<div className="schedule-chips" aria-label="Active filters">
      {details.map(([key,value])=>{
        const display=key==='program_ids'?programNames.get(value):key.endsWith('_id')||key==='board_ri_ids'?personNames.get(value):value
        const label=(filterLabels[key]||labels[key]||key)+(key==='mine'||key==='include_inactive_programs'?'':': '+(display||value))
        return <button className="badge" key={key+':'+value} title={'Remove '+label} aria-label={'Remove '+label}
          onClick={()=>change(key,params.getAll(key).filter(item=>item!==value))}>{label} ×</button>
      })}
    </div>}
  </>
}
