import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronDown, ChevronRight } from 'lucide-react'
import { reviews, stateColors, reviewName } from '../fields'
import { packMilestones } from '../review-timeline'
import { intersects, isOverdue, monthLabel, reviewPeriod, shortDate, workloadBuckets,
  type Period, type ScheduleBoard, type ScheduledReview, type Zoom } from './planning'
import { VirtualScroller } from './virtual-scroller'

type Group={key:string;label:string;boards:ScheduleBoard[]}
type Marker={left:number;start:number;meeting:boolean;review:ScheduleBoard['reviews'][number];lane:number}
type Row={key:string;group:Group;collapsed:boolean}|{key:string;board:ScheduleBoard;markers:Marker[];height:number}
const labelWidth=250
const laneHeight=25
const height=(row:Row)=>'group' in row?32:row.height
const boardLabel=(board:ScheduleBoard,review:ScheduleBoard['reviews'][number],late:boolean)=>
  [board.identifier,reviewName(review.kind),review.state,review.date,late?'Overdue':null].filter(Boolean).join(' · ')

export function ScheduleTimeline({groups,grouped,isCollapsed,toggle,range,zoom,today,fit,onReview,onShift,description}:{
  groups:Group[];grouped:boolean;isCollapsed:(key:string)=>boolean;toggle:(key:string)=>void;
  range:Period;zoom:Zoom;today:number;fit:boolean;onReview:(event:ScheduledReview)=>void;
  description:(event:ScheduledReview)=>string;onShift:(event:ScheduledReview,days:number)=>void
}){
  const wrapper=useRef<HTMLDivElement>(null)
  const drag=useRef<{id:number;x:number;pixelsPerDay:number}|null>(null)
  const suppressedClick=useRef(false)
  const [movement,setMovement]=useState<{id:number;days:number;pixels:number}|null>(null)
  const [available,setAvailable]=useState(1010)
  useEffect(()=>{
    const node=wrapper.current
    if(!node)return
    const observer=new ResizeObserver(()=>setAvailable(node.clientWidth))
    observer.observe(node)
    return ()=>observer.disconnect()
  },[])
  const duration=range.end-range.start+1
  const trackWidth=fit?Math.max(130,available-labelWidth-18):
    Math.max(760,Math.min(12000,duration*(zoom==='week'?114:zoom==='month'?27:zoom==='quarter'?13:5)))
  const percent=(date:number)=>(date-range.start+0.5)/duration*100
  const cadence=duration>125?'month':'week'
  const segments=workloadBuckets(range,cadence)
  const tickStride=Math.max(1,Math.ceil(segments.length/(trackWidth/75)))
  const dailyStride=Math.max(1,Math.ceil(48/(trackWidth/duration)))
  const ticks=duration<=45
    ? Array.from({length:Math.ceil(duration/dailyStride)},(_,index)=>range.start+index*dailyStride)
    : segments.filter((_,index)=>index%tickStride===0).map(segment=>segment.start)
  const line=today>=range.start&&today<=range.end?percent(today):null
  const rows=useMemo(()=>{
    const result:Row[]=[]
    const x=(date:number)=>Math.min(100-14/trackWidth*100,Math.max(8/trackWidth*100,(date-range.start+0.5)/duration*100))
    for(const group of groups){
      const collapsed=grouped&&isCollapsed(group.key)
      if(grouped)result.push({key:'header:'+group.key,group,collapsed})
      if(collapsed)continue
      for(const board of group.boards){
        const intervals=[...board.reviews].sort((a,b)=>reviews.indexOf(a.kind)-reviews.indexOf(b.kind)).flatMap(review=>{
          const span=reviewPeriod(review)
          if(!span||!intersects(span,range))return []
          return [{start:span.start<range.start?0:x(span.start),left:span.end>range.end?100:x(span.end),
            meeting:span.end<=range.end,review}]
        })
        const markers=packMilestones(intervals,20/trackWidth*100)
        const lanes=markers.reduce((max,marker)=>Math.max(max,marker.lane+1),1)
        result.push({key:group.key+':'+board.id,board,markers,height:Math.max(43,lanes*laneHeight+10)})
      }
    }
    return result
  },[groups,grouped,isCollapsed,range,duration,trackWidth])

  const grid=ticks.map(tick=><i key={tick} style={{left:((tick-range.start)/duration*100)+'%'}}/>)
  const todayLine=line===null?null:<i className="schedule-today-line" style={{left:line+'%'}}/>
  return <div ref={wrapper}><VirtualScroller label="Engineering review timeline" rows={rows} width={trackWidth+labelWidth} height={height}
    identity={row=>row.key}
    header={<div className="schedule-grid schedule-sticky-header">
      <div className="schedule-sticky-label">Board</div>
      <div className="schedule-track schedule-axis">
        {ticks.map(tick=><span key={tick} style={{left:((tick-range.start)/duration*100)+'%'}}>
          {duration>125?monthLabel(tick):shortDate(tick)}
        </span>)}
        {line!==null&&<b className="schedule-today-tag" style={{left:line+'%',transform:line>90?'translateX(-100%)':undefined}}>Today</b>}
      </div>
    </div>}
    render={row=>{
      if('group' in row)return <div className="schedule-group-row" style={{height:32}}>
        <button className="schedule-sticky-label" aria-expanded={!row.collapsed} onClick={()=>toggle(row.group.key)}>
          {row.collapsed?<ChevronRight size={15}/>:<ChevronDown size={15}/>}
          <span title={row.group.label}>{row.group.label}</span><small>{row.group.boards.length}</small>
        </button>
      </div>
      return <div className="schedule-grid schedule-board-row" style={{height:row.height}}>
        <div className="schedule-sticky-label"><Link to={'/boards/'+row.board.id}>{row.board.identifier}</Link>
          {row.board.board_name&&<small title={row.board.board_name}>{row.board.board_name}</small>}</div>
        <div className="schedule-track">
          <div className="schedule-grid-lines" aria-hidden="true">{grid}{todayLine}</div>
          {row.markers.map(({review,lane,left,start,meeting})=>{
            const event={board:row.board,review}
            const label=description(event)
            const late=isOverdue(review,today)
            return <button type="button" key={review.id} title={label} aria-label={
                boardLabel(row.board,review,late)}
              className={'schedule-marker'+(review.review_start_date?' manual':'')+(late?' overdue':'')}
              style={{left:start+'%',width:(left-start)+'%',top:lane*laneHeight+6,color:stateColors[review.state],
                transform:movement?.id===review.id?'translateX('+movement.pixels+'px)':undefined}}
              onPointerDown={pointer=>{
                if(pointer.button!==0||!review.date)return
                suppressedClick.current=false
                pointer.currentTarget.setPointerCapture(pointer.pointerId)
                drag.current={id:review.id,x:pointer.clientX,
                  pixelsPerDay:(pointer.currentTarget.parentElement?.clientWidth||trackWidth)/duration}
              }} onPointerMove={pointer=>{
                const current=drag.current
                if(current?.id!==review.id)return
                const distance=pointer.clientX-current.x
                if(Math.abs(distance)>=4)suppressedClick.current=true
                const days=Math.round(distance/current.pixelsPerDay)
                setMovement({id:review.id,days,pixels:days*current.pixelsPerDay})
              }} onPointerUp={pointer=>{
                const current=drag.current
                if(current?.id!==review.id)return
                const delta=pointer.clientX-current.x
                const days=Math.round(delta/current.pixelsPerDay)
                drag.current=null
                setMovement(null)
                if(Math.abs(delta)>=4&&days){suppressedClick.current=true;onShift(event,days)}
              }} onPointerCancel={()=>{drag.current=null;setMovement(null)}}
              onClick={click=>{
                if(click.detail===0||!suppressedClick.current)onReview(event)
                suppressedClick.current=false
              }}>
              <span className="schedule-preparation" aria-hidden="true"/>
              {(left-start)*trackWidth/100>63&&<span className="schedule-abbreviation" aria-hidden="true">
                {['FOR','DDR','SCH','ART','BUP'][reviews.indexOf(review.kind)]}
              </span>}
              {meeting&&<i className="schedule-meeting" aria-hidden="true"/>}
              {meeting&&late&&<b className="schedule-late" aria-hidden="true">{review.state==='Working Action Items'?'•':'!'}</b>}
            </button>
          })}
        </div>
      </div>
    }}/></div>
}
