import type { Review } from '../api'

export type ScheduleBoard={
  id:number; identifier:string; board_name:string|null; active:boolean; board_types:string[];
  programs:{id:number;name:string}[]; board_ri_ids:number[]; schematic_ri_id:number|null; layout_ri_id:number|null;
  reviews:Review[];
}
export type ScheduleData={today:string;boards:ScheduleBoard[]}
export type ScheduledReview={board:ScheduleBoard;review:Review}
export const roles=['board','schematic','layout','reviewer'] as const
export type Role=typeof roles[number]
export const roleLabels:Record<Role,string>={board:'Board RI',schematic:'Schematic RI',layout:'Layout RI',reviewer:'Assigned reviewer'}
export const groupings=['none','program','type',...roles] as const
export type Grouping=typeof groupings[number]
export const zooms=['week','month','quarter','year'] as const
export type Zoom=typeof zooms[number]
export type Period={start:number;end:number}

const dayMs=86400000
export const day=(value:string)=>Date.parse(value)/dayMs
export const iso=(value:number)=>new Date(value*dayMs).toISOString().slice(0,10)
const formatter=new Intl.DateTimeFormat(undefined,{month:'short',day:'numeric',timeZone:'UTC'})
export const shortDate=(value:number)=>formatter.format(value*dayMs)
const monthFormatter=new Intl.DateTimeFormat(undefined,{month:'short',year:'numeric',timeZone:'UTC'})
export const monthLabel=(value:number)=>monthFormatter.format(value*dayMs)
export const localCalendarDate=()=>new Intl.DateTimeFormat('sv-SE',{year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())

export function periodFor(anchor:number,zoom:Zoom):Period {
  const date=new Date(anchor*dayMs)
  if(zoom==='week'){
    const start=anchor-(date.getUTCDay()+6)%7
    return {start,end:start+6}
  }
  const months=zoom==='month'?1:zoom==='quarter'?3:12
  const month=Math.floor(date.getUTCMonth()/months)*months
  const boundary=new Date(0)
  boundary.setUTCFullYear(date.getUTCFullYear(),month,1)
  const start=boundary.getTime()/dayMs
  boundary.setUTCMonth(month+months,0)
  return {start,end:boundary.getTime()/dayMs}
}

export function allReviews(boards:ScheduleBoard[]):ScheduledReview[] {
  return boards.flatMap(board=>board.reviews.map(review=>({board,review})))
}

export function reviewPeriod(review:Review):Period|null {
  if(!review.date)return null
  return {start:day(review.effective_review_start_date||review.date),end:day(review.date)}
}

export function intersects(a:Period,b:Period){
  return a.start<=b.end&&a.end>=b.start
}

export function fitReviews(events:ScheduledReview[],today:number):Period {
  const fitted=events.reduce<Period|null>((range,{review})=>{
    const period=reviewPeriod(review)
    if(!period)return range
    return range?{start:Math.min(range.start,period.start),end:Math.max(range.end,period.end)}:period
  },null)
  return fitted||{start:today,end:today}
}

export function personIds(board:ScheduleBoard,review:Review,role:Role):number[]{
  if(role==='board')return board.board_ri_ids
  if(role==='reviewer')return review.assignments.map(item=>item.reviewer_id)
  const id=role==='schematic'?board.schematic_ri_id:board.layout_ri_id
  return id===null?[]:[id]
}

function contributors(board:ScheduleBoard,review:Review,selected:Role[]):Set<number> {
  return new Set(selected.flatMap(role=>personIds(board,review,role)))
}

export function groupBoards(boards:ScheduleBoard[],grouping:Grouping,names:Map<number,string>){
  const groups=new Map<string,{key:string;label:string;boards:ScheduleBoard[]}>()
  function add(key:string,label:string,board:ScheduleBoard) {
    const group=groups.get(key)||{key,label,boards:[]}
    group.boards.push(board)
    groups.set(key,group)
  }
  for(const board of boards){
    if(grouping==='none'){
      add('all','Boards',board)
      continue
    }
    if(grouping==='program'||grouping==='type'){
      const values=grouping==='program'?board.programs:board.board_types.map(name=>({id:name,name}))
      for(const {id,name} of values)add(String(id),name,board)
      if(!values.length)add('unassigned','Unassigned',board)
      continue
    }
    const ids=new Set(board.reviews.flatMap(review=>personIds(board,review,grouping)))
    if(!board.reviews.length&&grouping!=='reviewer'){
      if(grouping==='board')board.board_ri_ids.forEach(id=>ids.add(id))
      else {
        const id=grouping==='layout'?board.layout_ri_id:board.schematic_ri_id
        if(id!==null)ids.add(id)
      }
    }
    for(const id of ids){
      const groupedBoard=grouping==='reviewer'?{...board,reviews:board.reviews.filter(review=>
        review.assignments.some(item=>item.reviewer_id===id))}:board
      add(String(id),names.get(id)||'User '+id,groupedBoard)
    }
    const unassigned=grouping==='reviewer'?board.reviews.filter(review=>!review.assignments.length):[]
    if(!ids.size||unassigned.length)add('unassigned','Unassigned',grouping==='reviewer'?{...board,reviews:unassigned}:board)
  }
  return [...groups.values()].sort((a,b)=>a.key==='unassigned'?1:b.key==='unassigned'?-1:a.label.localeCompare(b.label))
}

export const isOverdue=(review:Review,today:number)=>!!review.date&&day(review.date)<today&&review.state!=='Complete'
export function summaries(boards:ScheduleBoard[],events:ScheduledReview[],today:number) {
  const inDays=(days:number)=>events.filter(({review})=>review.date&&review.state!=='Complete'&&
    day(review.date)>=today&&day(review.date)<today+days).length
  return {
    active:boards.filter(board=>board.active).length,
    next30:inDays(30),next90:inDays(90),
    overdue:events.filter(({review})=>isOverdue(review,today)).length,
    unscheduled:events.filter(({review})=>!review.date).length,
    inProgress:events.filter(({review})=>['In-Review','Working Action Items'].includes(review.state)).length,
  }
}

export function workloadBuckets(range:Period,cadence:'week'|'month'):Period[] {
  const result:Period[]=[]
  for(let start=range.start;start<=range.end;){
    const end=Math.min(range.end,periodFor(start,cadence).end)
    result.push({start,end})
    start=end+1
  }
  return result
}

export type WorkloadRow={person:number;cells:Map<number,ScheduledReview[]>}
export function aggregateWorkload(events:ScheduledReview[],buckets:Period[],selectedRoles:Role[],
                                  mode:'preparation'|'meetings',selectedPeople:number[]):WorkloadRow[] {
  const people=new Map<number,WorkloadRow>()
  const allowed=new Set(selectedPeople)
  for(const event of events){
    const period=reviewPeriod(event.review)
    if(!period)continue
    if(mode==='meetings')period.start=period.end
    let low=0,high=buckets.length
    while(low<high){
      const middle=(low+high)>>>1
      if(buckets[middle].end<period.start)low=middle+1
      else high=middle
    }
    for(const person of contributors(event.board,event.review,selectedRoles)){
      if(allowed.size&&!allowed.has(person))continue
      const row=people.get(person)||{person,cells:new Map<number,ScheduledReview[]>()}
      people.set(person,row)
      for(let index=low;index<buckets.length&&buckets[index].start<=period.end;index++){
        const cell=row.cells.get(index)||[]
        cell.push(event)
        row.cells.set(index,cell)
      }
    }
  }
  return [...people.values()].filter(row=>row.cells.size)
}

export type Concern={kind:string;label:string;date?:number;count:number}
export function planningConcerns(events:ScheduledReview[],names:Map<number,string>,threshold:number,range?:Period):Concern[]{
  const meetings=new Map<string,Concern>()
  const windows=new Map<number,Period[]>()
  function increment(key:string,value:Omit<Concern,'count'>){
    const entry=meetings.get(key)||{...value,count:0}
    entry.count++
    meetings.set(key,entry)
  }
  for(const {board,review} of events){
    const period=reviewPeriod(review)
    if(!period||review.state==='Complete')continue
    const month=periodFor(period.end,'month')
    if(!range||intersects(month,range))increment('month:'+month.start,{kind:'Month concentration',label:'All meetings',date:month.start})
    if(range&&!intersects(period,range))continue
    const meeting=!range||(period.end>=range.start&&period.end<=range.end)
    if(meeting){
      for(const program of board.programs){
        increment('program:'+program.id+':'+period.end,{kind:'Same-day program reviews',label:program.name,date:period.end})
      }
    }
    for(const person of contributors(board,review,[...roles])){
      const name=names.get(person)||'User '+person
      if(meeting)increment('person:'+person+':'+period.end,{kind:'Same-day personnel reviews',label:name,date:period.end})
      const list=windows.get(person)||[]
      list.push(period)
      windows.set(person,list)
    }
  }
  const result=[...meetings.values()].filter(item=>item.count>=(item.kind==='Month concentration'?threshold:2))
  for(const [person,list] of windows){
    let latest=-Infinity, overlaps=0
    for(const period of list.sort((a,b)=>a.start-b.start)){
      if(period.start<=latest)overlaps++
      latest=Math.max(latest,period.end)
    }
    if(overlaps)result.push({kind:'Overlapping preparation',label:names.get(person)||'User '+person,count:overlaps})
  }
  return result.sort((a,b)=>b.count-a.count||a.label.localeCompare(b.label))
}
