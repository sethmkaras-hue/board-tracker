import { useMemo, useRef, useState } from 'react'
import { Button } from '../components/ui/button'
import { iso, reviewPeriod, type Period, type ScheduledReview } from './planning'

export function ScheduleNavigator({events,range,onChange}:{
  events:ScheduledReview[];range:Period;onChange:(value:Period)=>void
}) {
  const drag=useRef<{x:number;range:Period}|null>(null)
  const [preview,setPreview]=useState<Period|null>(null)
  const bounds=useMemo(()=>events.reduce((current,event)=>{
    const review=reviewPeriod(event.review)
    return review?{start:Math.min(current.start,review.start),end:Math.max(current.end,review.end)}:current
  },{start:range.start-7,end:range.end+7}),[events,range])
  const span=bounds.end-bounds.start+1
  const bins=useMemo(()=>{
    const values=Array<number>(60).fill(0)
    for(const event of events){
      const period=reviewPeriod(event.review)
      if(period)values[Math.min(59,Math.floor((period.end-bounds.start)/span*60))]++
    }
    return values
  },[events,bounds.start,span])
  const peak=Math.max(1,...bins)
  const shown=preview||range
  const pan=(start:number)=>{
    const offset=Math.min(bounds.end-range.end,Math.max(bounds.start-range.start,start-range.start))
    return {start:range.start+offset,end:range.end+offset}
  }
  return <section className="schedule-navigator" aria-label="Schedule navigator">
    <div className="schedule-controls">
      <strong>Schedule navigator</strong>
      <Button variant="ghost" onClick={()=>onChange(pan(range.start-Math.max(1,Math.round((range.end-range.start+1)/2))))}>Pan earlier</Button>
      <Button variant="ghost" onClick={()=>onChange(pan(range.start+Math.max(1,Math.round((range.end-range.start+1)/2))))}>Pan later</Button>
      <small>{iso(shown.start)} through {iso(shown.end)}</small>
    </div>
    <div className="schedule-overview" onPointerDown={event=>{
      if(event.button!==0)return
      event.currentTarget.setPointerCapture(event.pointerId)
      drag.current={x:event.clientX,range}
    }} onPointerMove={event=>{
      if(!drag.current)return
      const days=Math.round((event.clientX-drag.current.x)/event.currentTarget.clientWidth*span)
      setPreview(pan(drag.current.range.start+days))
    }} onPointerUp={event=>{
      if(!drag.current)return
      const start=drag.current.range.start
      const delta=event.clientX-drag.current.x
      const rect=event.currentTarget.getBoundingClientRect()
      drag.current=null
      setPreview(null)
      onChange(pan(Math.abs(delta)>=3?start+Math.round(delta/rect.width*span):
        bounds.start+Math.round((event.clientX-rect.left)/rect.width*span)-Math.floor((range.end-range.start)/2)))
    }} onPointerCancel={()=>{drag.current=null;setPreview(null)}}>
      {bins.map((count,index)=><i key={index} style={{height:(count/peak*100)+'%'}}/>)}
      <span className="schedule-overview-window" style={{left:(shown.start-bounds.start)/span*100+'%',width:(shown.end-shown.start+1)/span*100+'%'}}/>
    </div>
    <div className="schedule-controls schedule-navigator-zoom">
      <label>Zoom start <input type="range" min={bounds.start} max={range.end} value={range.start}
        aria-valuetext={iso(range.start)} onChange={event=>onChange({...range,start:Number(event.target.value)})}/></label>
      <label>Zoom end <input type="range" min={range.start} max={bounds.end} value={range.end}
        aria-valuetext={iso(range.end)} onChange={event=>onChange({...range,end:Number(event.target.value)})}/></label>
    </div>
  </section>
}
