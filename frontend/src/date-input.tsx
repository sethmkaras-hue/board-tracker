import { useEffect, useRef, useState, type ComponentProps } from 'react'
import { CalendarDays } from 'lucide-react'

export function isCalendarDate(value:string) {
  if(!/^\d{4}-\d{2}-\d{2}$/.test(value)||value.startsWith('0000'))return false
  const date=new Date(value)
  return Number.isFinite(+date)&&date.toISOString().slice(0,10)===value
}

export function DateInput({value='',defaultValue='',onChange,max,...props}:
  Omit<ComponentProps<'input'>,'value'|'defaultValue'|'onChange'> & {
    value?:string;defaultValue?:string;onChange?:(date:string)=>void
  }) {
  const [draft,setDraft]=useState(value||defaultValue)
  const input=useRef<HTMLInputElement>(null)
  useEffect(()=>{
    if(onChange){
      setDraft(value)
      input.current?.setCustomValidity('')
    }
  },[value])
  function update(next:string) {
    setDraft(next)
    const invalid=next&&(!isCalendarDate(next)||!!max&&next>String(max))
    input.current?.setCustomValidity(invalid?'Enter a valid date in YYYY-MM-DD format within the allowed range.':'')
    if(!invalid)onChange?.(next)
  }
  return <span className="date-entry">
    <input {...props} ref={input} data-calendar-date type="text" placeholder="YYYY-MM-DD"
      autoComplete="off" maxLength={10} value={draft} onChange={event=>update(event.target.value)}/>
    <span className="date-calendar" title="Choose date on calendar">
      <CalendarDays size={16} aria-hidden="true"/>
      <input type="date" aria-label="Choose date on calendar" max={max}
        value={isCalendarDate(draft)?draft:''} onChange={event=>update(event.target.value)}/>
    </span>
  </span>
}
