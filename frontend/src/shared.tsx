import { createContext, useContext, useState, type ReactNode } from 'react'
import type { Person, Program } from './api'

type Context = {person:Person; people:Person[]; programs:Program[]; toast:(message:string)=>void; refresh:()=>void}
export const Tracker = createContext<Context>(null!)
export const useTracker = () => useContext(Tracker)

export function Failure({message}:{message:string}) { return <div className="error" role="alert">{message}</div> }
export function Loading() {return <div className="skeleton" role="status" aria-label="Loading"><div/><div/><div/></div>}
export function Empty({children}:{children:ReactNode}) {return <div className="empty">{children}</div>}
export function PageHeading({title,description,action}:{title:string;description?:string;action?:ReactNode}) {
  return <header className="page-heading"><div><h1>{title}</h1>{description && <p>{description}</p>}</div>{action}</header>
}

// Preferences are scoped to the signed-in user in this browser.
export function usePreference<T>(name:string,defaultValue:T,decode:(value:unknown)=>T) {
  const {person}=useTracker()
  const key=name+'.'+person.id
  const [value,setValue]=useState(()=>{
    try {return decode(JSON.parse(localStorage.getItem(key)||'null'))}
    catch {return defaultValue}
  })
  function update(next:T) {
    setValue(next)
    try {localStorage.setItem(key,JSON.stringify(next))}
    catch { /* The preference remains usable for this session. */ }
  }
  return [value,update] as const
}

export function ScopeControl({includeInactive,onChange}:{includeInactive:boolean;onChange:(value:boolean)=>void}) {
  return <div className="section-heading chart-scope">
    <h2>{includeInactive?'All boards':'Active boards only'}</h2>
    <label className="check"><input type="checkbox" checked={includeInactive} onChange={event=>onChange(event.target.checked)}/> Include inactive boards</label>
  </div>
}
