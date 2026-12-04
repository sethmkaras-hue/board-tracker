import type { ColumnDef, VisibilityState } from '@tanstack/react-table'
import { CircuitBoard } from 'lucide-react'
import { Link } from 'react-router-dom'
import { displayDate, show, type Board, type Person } from './api'
import { Badge } from './dashboard'
import { labels, reviews } from './fields'
import { reviewDateLabel } from './review-fields'
import { ReviewStatus } from './review-status'

const reviewColumns=reviews.flatMap((kind,index)=>[
  {id:'review_'+index+'_date',kind,field:'date' as const},
  {id:'review_'+index+'_state',kind,field:'state' as const},
])

export const columnGroups=[
  {name:'Identification', ids:['identifier','board_name','active','board_type','complexity','maturity','reuse_level','programs']},
  {name:'Responsibilities', ids:['board_ri_ids','schematic_ri_id','layout_ri_id']},
  {name:'Review scheduling and progress', ids:[...reviewColumns.map(column=>column.id),'next_review','next_review_date']},
  {name:'Design readiness', ids:['components_status','export_classification_complete']},
  {name:'Record information', ids:['created_at','updated_at']},
]

const defaultColumns=['identifier','board_name','active','board_type','board_ri_ids','complexity','maturity','updated_at']
const previousColumns=['identifier','active','board_type','schematic_ri_id','complexity','maturity','updated_at']

export function columnVisibility(stored:unknown):VisibilityState {
  const saved=stored&&typeof stored==='object'?stored as Record<string,unknown>:null
  // Older preferences recorded only the toggled IDs. Preserve their previous defaults.
  const defaults=saved&&!('board_name' in saved)?previousColumns:defaultColumns
  return Object.fromEntries(columnGroups.flatMap(group=>group.ids).map(id=>{
    const value=saved?.[id]
    return [id,typeof value==='boolean'?value:defaults.includes(id)]
  }))
}

function TextCell({value,full=value}:{value:string;full?:string}) {
  return <span className="board-cell-text" title={full} aria-label={full===value?undefined:full}>{value}</span>
}

export function boardColumns(people:Person[]):ColumnDef<Board>[] {
  const directory = new Map(people.map(person=>[person.id,person.display_name]))
  const name=(id:number|null)=>id===null?'—':directory.get(id)||'—'
  return [
    {accessorKey:'identifier',header:'Board identifier',cell:({row})=><Link className="board-link" title={row.original.board_name||undefined} to={'/boards/'+row.original.id}><CircuitBoard size={15}/>{row.original.identifier}</Link>},
    {accessorKey:'board_name',header:labels.board_name,cell:({getValue})=><TextCell value={show(getValue())}/>},
    {accessorKey:'active',header:'Status',cell:({row})=><Badge active={row.original.active}/>},
    {accessorKey:'board_type',header:'Board Type',cell:({row})=><TextCell value={show(row.original.board_types)}/>},
    {accessorKey:'board_ri_ids',header:'Board RI',enableSorting:false,cell:({row})=>{
      const names=row.original.board_ri_ids.map(name)
      return <TextCell value={names.length>1?names[0]+' +'+(names.length-1):names[0]||'—'} full={show(names)}/>
    }},
    {accessorKey:'schematic_ri_id',header:'Schematic RI',enableSorting:false,cell:({row})=><TextCell value={name(row.original.schematic_ri_id)}/>},
    {accessorKey:'layout_ri_id',header:'Layout RI',cell:({row})=><TextCell value={name(row.original.layout_ri_id)}/>},
    {accessorKey:'complexity',header:'Complexity',cell:({getValue})=>show(getValue())},
    {accessorKey:'maturity',header:'Maturity',cell:({getValue})=>getValue()===0?'0 (legacy)':show(getValue())},
    {accessorKey:'reuse_level',header:'Reuse',cell:({getValue})=>show(getValue())},
    {accessorKey:'programs',header:'Associated programs',enableSorting:false,cell:({row})=><TextCell value={show(row.original.programs.map(program=>program.name))}/>},
    ...reviewColumns.map(({id,kind,field}):ColumnDef<Board>=>({
      id, accessorFn:board=>board.reviews.find(review=>review.kind===kind)?.[field], header:kind+' '+(field==='state'?'status':'date'),
      cell:({row})=>{
        const review=row.original.reviews.find(item=>item.kind===kind)
        if(field==='state')return review?<ReviewStatus state={review.state}/>:'—'
        return review?.date?reviewDateLabel(review.date):'—'
      },
    })),
    {accessorKey:'next_review',header:'Next upcoming review',enableSorting:false,cell:({getValue})=><TextCell value={show(getValue())}/>},
    {accessorKey:'next_review_date',header:'Next review date',cell:({row})=>row.original.next_review_date?reviewDateLabel(row.original.next_review_date):'—'},
    {accessorKey:'components_status',header:'Components checking status',cell:({getValue})=>show(getValue())},
    {accessorKey:'export_classification_complete',header:labels.export_classification_complete,cell:({getValue})=>getValue()?'Complete':'Not Complete'},
    ...(['created_at','updated_at'] as const).map(key=>({accessorKey:key,header:labels[key],cell:({row}:{row:{original:Board}})=>displayDate(row.original[key])})),
  ]
}
