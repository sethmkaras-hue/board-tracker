import { flushSync } from 'react-dom'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'

function firstVisible(offsets:number[],scroll:number) {
  let low=0,high=offsets.length-1
  while(low<high){
    const middle=(low+high)>>>1
    if(offsets[middle+1]<=scroll)low=middle+1
    else high=middle
  }
  return low
}

export function VirtualScroller<Row>({label,rows,width,header,height,render,identity}:{
  label:string;rows:Row[];width:number;header:ReactNode;height:(row:Row)=>number;
  render:(row:Row)=>ReactNode;identity:(row:Row)=>string|number
}) {
  const ref=useRef<HTMLDivElement>(null)
  const [scroll,setScroll]=useState(0)
  const [viewport,setViewport]=useState(600)
  const [printing,setPrinting]=useState(false)
  const offsets=useMemo(()=>{
    const values=[0]
    for(const row of rows)values.push(values[values.length-1]+height(row))
    return values
  },[rows,height])
  useEffect(()=>{
    const element=ref.current
    if(!element)return
    const resize=new ResizeObserver(()=>setViewport(element.clientHeight))
    resize.observe(element)
    const before=()=>flushSync(()=>setPrinting(true))
    const after=()=>setPrinting(false)
    window.addEventListener('beforeprint',before)
    window.addEventListener('afterprint',after)
    return ()=>{
      resize.disconnect()
      window.removeEventListener('beforeprint',before)
      window.removeEventListener('afterprint',after)
    }
  },[])
  const first=printing?0:firstVisible(offsets,Math.max(0,scroll-250))
  const end=printing?rows.length:Math.min(rows.length,firstVisible(offsets,scroll+viewport+250)+1)
  return <div className="schedule-scroller" tabIndex={0} role="region" aria-label={label} ref={ref}
    onScroll={event=>setScroll(event.currentTarget.scrollTop)}>
    <div style={{minWidth:width}} className="schedule-scroll-content">
      {header}
      <div style={{height:offsets[first]}} aria-hidden="true"/>
      {rows.slice(first,end).map(row=><div key={identity(row)}>{render(row)}</div>)}
      <div style={{height:offsets[offsets.length-1]-offsets[end]}} aria-hidden="true"/>
    </div>
  </div>
}
