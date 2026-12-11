import { useMemo, useState } from 'react'
import { aggregateWorkload, intersects, monthLabel, periodFor, shortDate, workloadBuckets,
  type Period, type Role, type ScheduledReview, type WorkloadRow } from './planning'
import { Button } from '../components/ui/button'
import { VirtualScroller } from './virtual-scroller'

const rowHeight=()=>36
export function Workload({events,range,roles,people,names,cadence,metric,threshold,onSelect}:{
  events:ScheduledReview[];range:Period;roles:Role[];people:number[];names:Map<number,string>;
  cadence:'week'|'month';metric:'preparation'|'meetings';threshold:number;
  onSelect:(name:string,events:ScheduledReview[])=>void;
}){
  const buckets=useMemo(()=>workloadBuckets(range,cadence),[range,cadence])
  const [page,setPage]=useState(0)
  const pageSize=24
  const lastPage=Math.max(0,Math.ceil(buckets.length/pageSize)-1)
  const current=Math.min(page,lastPage)
  const displayed=useMemo(()=>buckets.slice(current*pageSize,(current+1)*pageSize),[buckets,current])
  const rows=useMemo(()=>aggregateWorkload(events,displayed,roles,metric,people)
    .sort((a,b)=>(names.get(a.person)||'').localeCompare(names.get(b.person)||'')||a.person-b.person),
    [events,displayed,roles,metric,people,names])
  const monthlyCounts=useMemo(()=>{
    const visibleMonths=workloadBuckets({
      start:periodFor(displayed[0].start,'month').start,
      end:periodFor(displayed[displayed.length-1].end,'month').end,
    },'month')
    const counts=aggregateWorkload(events,visibleMonths,roles,metric,people)
    return {visibleMonths,byPerson:new Map(counts.map(row=>[row.person,row.cells]))}
  },[events,displayed,roles,metric,people])
  const width=250+displayed.length*106
  const columns={gridTemplateColumns:'250px repeat('+displayed.length+',minmax(106px,1fr))'}
  const label=(bucket:Period)=>cadence==='month'?monthLabel(bucket.start):shortDate(bucket.start)+' – '+shortDate(bucket.end)
  const personName=(row:WorkloadRow)=>names.get(row.person)||'User '+row.person
  return <>
    {buckets.length>pageSize&&<div className="schedule-controls"><small>Intervals {current*pageSize+1}–{Math.min((current+1)*pageSize,buckets.length)} of {buckets.length}</small>
      <Button variant="outline" disabled={!current} onClick={()=>setPage(current-1)}>Earlier intervals</Button>
      <Button variant="outline" disabled={current===lastPage} onClick={()=>setPage(current+1)}>Later intervals</Button>
    </div>}
    {!rows.length?<p className="schedule-note">No personnel activity matches this period and selection.</p>:<VirtualScroller label="Personnel workload heatmap" rows={rows} width={width} height={rowHeight}
    identity={row=>row.person}
    header={<div className="workload-grid schedule-sticky-header" style={columns}>
      <div className="schedule-sticky-label">Person</div>
      {displayed.map(bucket=><strong key={bucket.start} title={shortDate(bucket.start)+' through '+shortDate(bucket.end)}>{label(bucket)}</strong>)}
    </div>}
    render={row=><div className="workload-grid workload-row" style={columns}>
      <div className="schedule-sticky-label" title={personName(row)}>{personName(row)}</div>
      {displayed.map((bucket,index)=>{
        const records=row.cells.get(index)
        const count=records?.length||0
        if(!records)return <span key={bucket.start} className="workload-empty" aria-label="No reviews">—</span>
        const detail=personName(row)+' · '+label(bucket)
        const cells=monthlyCounts.byPerson.get(row.person)
        const monthCount=Math.max(0,...monthlyCounts.visibleMonths.map((month,index)=>
          intersects(bucket,month)?cells?.get(index)?.length||0:0))
        const high=monthCount>=threshold
        return <button key={bucket.start} type="button" className={'workload-cell'+(high?' high':'')} data-load={monthCount>=threshold*2?'peak':count>1&&!high?'medium':undefined}
          aria-label={detail+' · '+count+' '+metric+(high?' · high monthly concentration':'')}
          title={detail+' · '+count+(high?' · high monthly concentration':'')}
          onClick={()=>onSelect(detail,records)}>{count}{high&&<span aria-hidden="true"> ▲</span>}</button>
      })}
    </div>}/>}
  </>
}
