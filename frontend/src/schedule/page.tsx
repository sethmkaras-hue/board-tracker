import { DateInput } from '../date-input'
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { CalendarDays, ChevronLeft, ChevronRight, Download, Maximize2, Minimize2, Printer, Trash2 } from 'lucide-react'
import { api, browserTimezone, useData } from '../api'
import { Button } from '../components/ui/button'
import { Dropdown } from '../dropdown'
import { reviews, stateColors, states, reviewName } from '../fields'
import { Modal } from '../forms'
import { reviewDateLabel } from '../review-fields'
import { StartBadge } from '../review-fields'
import { ScheduleNavigator } from './navigator'
import { ReviewStatus } from '../review-status'
import { Empty, Failure, Loading, PageHeading, useTracker } from '../shared'
import { filterKeys, PersonFilter, ScheduleFilters, type Change } from './filters'
import { allReviews, day, fitReviews, groupBoards, groupings, isOverdue, iso, localCalendarDate, periodFor,
  planningConcerns, roleLabels, roles, shortDate, summaries, zooms, type Grouping, type Period, type Role,
  type ScheduleData, type ScheduledReview, type Zoom } from './planning'
import { ScheduleTimeline } from './timeline'
import { Workload } from './workload'

const groups:Record<Grouping,string>={none:'None',program:'Program',type:'Board type',...roleLabels}
const abbreviations=['FOverview','DDR','Sch','Art','Verify']
const metricLabels={active:'Active boards',next30:'Next 30 days',next90:'Next 90 days',overdue:'Overdue',
  unscheduled:'Unscheduled',inProgress:'In progress'} as const
const metricHelp={active:'Unique active boards in the filtered scope',next30:'Incomplete reviews from today through the next 29 days',
  next90:'Incomplete reviews from today through the next 89 days',overdue:'Incomplete reviews with meetings before today',
  unscheduled:'Review records with no meeting date',inProgress:'Reviews in In-Review or Working Action Items'}
type SavedView={id:number;name:string;query:string}
type Selection={kind:'review';event:ScheduledReview}|{kind:'cell';title:string;events:ScheduledReview[]}

const cap=(value:string)=>value[0].toUpperCase()+value.slice(1)
const dates=(value:string|null)=>value?reviewDateLabel(value):'—'
const reviewPath=({board,review}:ScheduledReview)=>'/boards/'+board.id+'#review-'+review.id

function safeAnchor(value:string|null,fallback:number) {
  const parsed=value&&/^\d{4}-\d{2}-\d{2}$/.test(value)?day(value):NaN
  return Number.isFinite(parsed)&&parsed>day('0002-01-01')&&parsed<day('9998-01-01')?parsed:fallback
}

export function EngineeringSchedule() {
  const {people,programs,toast}=useTracker()
  const [params,setParams]=useSearchParams()
  const [selection,select]=useState<Selection|null>(null)
  const [saving,setSaving]=useState(false)
  const [error,setError]=useState('')
  const [expanded,setExpanded]=useState(false)
  const [fullscreen,setFullscreen]=useState(false)
  const [unscheduledPage,setUnscheduledPage]=useState(0)
  const [concernsPage,setConcernsPage]=useState(0)
  const [selectionPage,setSelectionPage]=useState(0)
  const opener=useRef<HTMLElement|null>(null)
  const {data:views,error:viewError,reload:reloadViews}=useData<SavedView[]>('/views?workspace=schedule')
  const query=new URLSearchParams([...params].filter(([key])=>filterKeys.has(key)))
  if(params.get('mode')==='workload'&&params.has('person')){
    for(const field of ['person','role'])for(const value of params.getAll(field))query.append(field,value)
  }
  query.set('tz',browserTimezone())
  query.sort()
  const {data,error:loadError,reload:reloadSchedule}=useData<ScheduleData>('/schedule?'+query)
  const boards=data?.boards
  const events=useMemo(()=>allReviews(boards||[]),[boards])
  const today=day(data?.today||localCalendarDate())
  const grouping=groupings.find(value=>value===params.get('group'))||'program'
  const zoom=zooms.find(value=>value===params.get('zoom'))||'month'
  const mode=params.get('mode')==='workload'?'workload':'timeline'
  const names=useMemo(()=>new Map(people.map(person=>[person.id,person.display_name])),[people])
  const directory=useMemo(()=>people.map(person=>({value:person.id,label:person.display_name+' · '+person.username})),[people])
  const scheduledBoards=useMemo(()=>(boards||[]).flatMap(board=>{
    const reviews=board.reviews.filter(review=>!!review.date)
    return reviews.length?[{...board,reviews}]:[]
  }),[boards])
  const grouped=useMemo(()=>groupBoards(scheduledBoards,grouping,names),[scheduledBoards,grouping,names])
  const counts=useMemo(()=>summaries(boards||[],events,today),[boards,events,today])
  const unscheduled=useMemo(()=>events.filter(({review})=>!review.date),[events])
  const missingBoards=useMemo(()=>(boards||[]).filter(board=>board.reviews.some(review=>!review.date)||!board.reviews.length),[boards])
  const parsedThreshold=Number(params.get('threshold')||2)
  const threshold=Number.isInteger(parsedThreshold)?Math.min(100,Math.max(2,parsedThreshold)):2
  const anchor=safeAnchor(params.get('anchor'),today)
  const period=periodFor(anchor,zoom)
  const fitted=useMemo(()=>fitReviews(events,today),[events,today])
  const customStart=safeAnchor(params.get('schedule_from'),period.start)
  const customEnd=safeAnchor(params.get('schedule_to'),period.end)
  const viewportStart=safeAnchor(params.get('viewport_from'),period.start)
  const viewportEnd=safeAnchor(params.get('viewport_to'),period.end)
  const range=useMemo<Period>(()=>params.has('fit')?fitted:
    params.has('viewport_from')&&viewportStart<=viewportEnd?{start:viewportStart,end:viewportEnd}:
    params.get('range')==='custom'&&customEnd>=customStart?{start:customStart,end:customEnd}:period,
    [params,fitted,customStart,customEnd,viewportStart,viewportEnd,period.start,period.end])
  const concernsSection=useRef<HTMLDetailsElement>(null)
  const updatingReview=useRef(false)
  const concerns=useMemo(()=>planningConcerns(events,names,threshold,range),[events,names,threshold,range])
  const selectedRoles=useMemo<Role[]>(()=>params.has('role')?roles.filter(role=>params.getAll('role').includes(role)):[...roles],[params])
  const chosenPeople=useMemo(()=>params.getAll('person').map(Number),[params])
  const groupState=params.getAll('collapsed').join('|')
  const allCollapsed=params.get('collapse')==='all'
  const opened=params.getAll('opened').join('|')
  const isCollapsed=useCallback((key:string)=>allCollapsed?!opened.split('|').includes(key):groupState.split('|').includes(key),
    [allCollapsed,opened,groupState])

  useEffect(()=>{
    if(!fullscreen)return
    const handler=(event:KeyboardEvent)=>{
      if(event.key==='Escape'&&!document.querySelector('dialog[open],:popover-open'))setFullscreen(false)
    }
    document.addEventListener('keydown',handler)
    return ()=>document.removeEventListener('keydown',handler)
  },[fullscreen])
  useEffect(()=>{setUnscheduledPage(0)},[data])
  useEffect(()=>{setConcernsPage(0)},[concerns])

  const change:Change=(key,values)=>setParams(previous=>{
    const next=new URLSearchParams(previous)
    next.delete(key)
    for(const value of values)next.append(key,String(value))
    if(key==='group'){for(const item of ['collapse','collapsed','opened'])next.delete(item)}
    return next
  },{replace:true})

  function changePeriod(value:number,resetCustom=false) {
    setParams(previous=>{
      const next=new URLSearchParams(previous)
      next.set('anchor',iso(value))
      if(resetCustom&&next.get('range')==='custom'){
        next.delete('schedule_from')
        next.delete('schedule_to')
      }
      next.delete('fit')
      next.delete('range')
      next.delete('viewport_from')
      next.delete('viewport_to')
      return next
    },{replace:true})
  }

  function changeViewport(window:Period){
    setParams(previous=>{
      const next=new URLSearchParams(previous)
      next.delete('fit')
      next.set('viewport_from',iso(window.start))
      next.set('viewport_to',iso(window.end))
      return next
    },{replace:true})
  }

  async function shiftReview({board,review}:ScheduledReview,days:number){
    if(!review.date||updatingReview.current)return
    const meeting=day(review.date)+days
    const start=review.review_start_date?day(review.review_start_date)+days:null
    if(meeting<day('0001-01-01')||meeting>day('9999-12-31')||start!==null&&start<day('0001-01-01')){
      toast('The move is outside the supported date range.')
      return
    }
    const date=iso(meeting)
    if(!window.confirm('Move '+reviewName(review.kind)+' on '+board.identifier+' to '+reviewDateLabel(date)+'?'))return
    updatingReview.current=true
    try{
      await api('/boards/'+board.id+'/reviews/'+encodeURIComponent(review.kind),'PUT',{
        changes:{date,review_start_date:start===null?null:iso(start)},
        expected:{date:review.date,review_start_date:review.review_start_date},
        overwrite:false,
      })
      reloadSchedule()
      toast('Review schedule updated')
    }catch(error){toast('Review dates unchanged. '+(error as Error).message)}
    finally{updatingReview.current=false}
  }

  function movePeriod(direction:-1|1) {
    if(params.has('viewport_from')&&!params.has('fit')){
      const offset=direction*(range.end-range.start+1)
      changeViewport({start:range.start+offset,end:range.end+offset})
      return
    }
    if(params.get('range')!=='custom'||params.has('fit')){
      changePeriod(direction<0?period.start-1:period.end+1)
      return
    }
    const offset=direction*(range.end-range.start+1)
    setParams(previous=>{
      const next=new URLSearchParams(previous)
      next.set('schedule_from',iso(range.start+offset))
      next.set('schedule_to',iso(range.end+offset))
      next.set('anchor',iso(range.start+offset))
      return next
    },{replace:true})
  }

  function controlGroups(collapse:boolean) {
    setParams(previous=>{
      const next=new URLSearchParams(previous)
      for(const key of ['collapse','collapsed','opened'])next.delete(key)
      if(collapse)next.set('collapse','all')
      return next
    },{replace:true})
  }

  function toggleGroup(key:string) {
    const field=allCollapsed?'opened':'collapsed'
    const values=params.getAll(field)
    change(field,values.includes(key)?values.filter(value=>value!==key):[...values,key])
  }

  function search(identifier:string,boardName:string) {
    setParams(previous=>{
      const next=new URLSearchParams(previous)
      for(const [key,value] of [['identifier',identifier],['board_name',boardName]]){
        if(value)next.set(key,value)
        else next.delete(key)
      }
      return next
    },{replace:true})
  }

  function reset() {
    setParams(previous=>new URLSearchParams([...previous].filter(([key])=>!filterKeys.has(key)&&key!=='person'&&key!=='range')),
      {replace:true})
  }

  function name(id:number|null) {return id===null?'—':names.get(id)||'User '+id}
  function descriptions({board,review}:ScheduledReview) {
    const late=isOverdue(review,today)?review.state==='Working Action Items'?'Meeting passed · action items in progress':'Overdue':''
    return [board.identifier,board.board_name,reviewName(review.kind),review.state,late,
      'Start '+dates(review.effective_review_start_date)+(review.date?(review.review_start_date?' (manual)':' (automatic)'):''),
      'Meeting '+dates(review.date),'Programs '+(board.programs.map(program=>program.name).join(', ')||'Unassigned'),
      'Board type '+(board.board_types.join(', ')||'—'),'Board RIs '+(board.board_ri_ids.map(name).join(', ')||'—'),
      'Schematic RI '+name(board.schematic_ri_id),'Layout RI '+name(board.layout_ri_id),
      'Reviewers '+(review.assignments.map(item=>item.reviewer_name).join(', ')||'Unassigned')].filter(Boolean).join(' · ')
  }

  function selectDetails(value:Selection) {
    opener.current=document.activeElement instanceof HTMLElement?document.activeElement:null
    setSelectionPage(0)
    select(value)
  }
  function closeDetails() {
    select(null)
    requestAnimationFrame(()=>opener.current?.focus())
  }
  async function save(event:FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const configuration=new URLSearchParams(params)
    configuration.set('workspace','schedule')
    try{
      await api('/views','POST',{name:new FormData(event.currentTarget).get('name'),query:configuration.toString()})
      reloadViews()
      setSaving(false)
      toast('Planning view saved')
    }catch(e){setError((e as Error).message)}
  }
  async function remove(view:SavedView) {
    if(!window.confirm('Remove planning view '+view.name+'?'))return
    try{await api('/views/'+view.id,'DELETE');reloadViews();toast('Planning view removed')}
    catch(e){toast((e as Error).message)}
  }

  const appearanceCount=grouped.reduce((sum,group)=>sum+group.boards.length,0)
  const selectMetric=(key:keyof typeof counts)=>{
    if(key==='active'){change('active',[]);return}
    change('metric',params.get('metric')===key?[]:[key])
    if(key==='unscheduled')setExpanded(true)
  }
  const showSchedule=data&&!!boards?.length
  const hasBars=useMemo(()=>events.some(({review})=>review.date&&day(review.date)>=range.start&&
    day(review.effective_review_start_date||review.date)<=range.end),[events,range])
  return <div className="engineering-schedule">
    <PageHeading title="Review Schedule" description="Plan review schedules and coordinate personnel across circuit boards."/>
    <section className="panel schedule-main" aria-label="Schedule workspace">
      <p className="schedule-print-range">Displayed period {iso(range.start)} through {iso(range.end)}</p>
      <div className="toolbar schedule-toolbar">
        <ScheduleFilters params={params} change={change} applySearch={search} people={people} programs={programs} directory={directory} reset={reset}/>
        <Dropdown label="Saved planning views" closeOnAction>
          {viewError&&<Failure message={viewError}/>}
          {views?.map(view=><div className="view-row" key={view.id}><button onClick={()=>{
            const saved=new URLSearchParams(view.query);saved.delete('workspace');setParams(saved)
          }}>{view.name}</button><button aria-label={'Delete '+view.name} onClick={()=>void remove(view)}><Trash2 size={15}/></button></div>)}
          <button onClick={()=>{setError('');setSaving(true)}}>Save planning view</button>
        </Dropdown>
        <Dropdown label={<><Download size={15}/> Export</>} closeOnAction>
          <a href={'/api/export/schedule?'+query+'&fmt=xlsx'}>Excel (.xlsx)</a>
          <a href={'/api/export/schedule?'+query+'&fmt=csv'}>CSV (.csv)</a>
          <button onClick={()=>window.print()}><Printer size={15}/> Print / Save as PDF</button>
        </Dropdown>
      </div>
      {loadError?<Failure message={loadError}/>:!data?<Loading/>:<div className="schedule-metrics" aria-label="Schedule summary">
        {(Object.keys(counts) as (keyof typeof counts)[]).map(key=><button key={key}
          aria-pressed={key==='active'?false:params.get('metric')===key} title={metricHelp[key]} onClick={()=>selectMetric(key)}>
          <strong>{counts[key]}</strong><span>{metricLabels[key]}</span></button>)}
      </div>}
      <section className={'schedule-planning'+(fullscreen?' fullscreen':'')} aria-label="Planning view">
        <div className="schedule-controls">
          <div className="schedule-switch" role="group" aria-label="Planning mode">
            <Button type="button" variant={mode==='timeline'?'default':'outline'} aria-pressed={mode==='timeline'}
              onClick={()=>change('mode',[])}>Timeline</Button>
            <Button type="button" variant={mode==='workload'?'default':'outline'} aria-pressed={mode==='workload'}
              onClick={()=>change('mode',['workload'])}>Personnel Workload</Button>
          </div>
          <Button variant="outline" aria-label="Previous period" onClick={()=>movePeriod(-1)}><ChevronLeft size={16}/></Button>
          <Button variant="outline" aria-label="Next period" onClick={()=>movePeriod(1)}><ChevronRight size={16}/></Button>
          <Button variant="outline" onClick={()=>changePeriod(today,true)}><CalendarDays size={15}/> Today</Button>
          <label className="schedule-inline">Zoom<select value={zoom} onChange={event=>setParams(previous=>{
            const next=new URLSearchParams(previous);next.set('zoom',event.target.value);next.delete('fit');next.delete('range');next.delete('viewport_from');next.delete('viewport_to');return next
          },{replace:true})}>{zooms.map(item=><option key={item} value={item}>{cap(item)}</option>)}</select></label>
          <Dropdown label="Custom date range" closeOnAction={false}>
            <form key={range.start+':'+range.end} className="schedule-custom-range" onSubmit={event=>{
              event.preventDefault()
              const values=new FormData(event.currentTarget)
              const from=String(values.get('from'))
              const to=String(values.get('to'))
              if(to<from){toast('Through date must be on or after the start date');return}
              setParams(previous=>{
                const next=new URLSearchParams(previous);next.delete('fit');next.delete('viewport_from');next.delete('viewport_to');next.set('range','custom')
                next.set('schedule_from',from);next.set('schedule_to',to);next.set('anchor',from);return next
              },{replace:true})
              event.currentTarget.closest<HTMLElement>('[popover]')?.hidePopover()
            }}>
              <label>From<DateInput name="from" required defaultValue={iso(range.start)}/></label>
              <label>Through<DateInput name="to" required defaultValue={iso(range.end)}/></label>
              <Button type="submit" variant="outline">Apply date range</Button>
            </form>
          </Dropdown>
          <Button variant="outline" disabled={!events.some(event=>event.review.date)}
            onClick={()=>change('fit',params.has('fit')?[]:['true'])} aria-pressed={params.has('fit')}>Fit all filtered reviews</Button>
          <Button variant="outline" aria-pressed={fullscreen} aria-label={fullscreen?'Exit full screen':'Full screen'}
            onClick={()=>setFullscreen(!fullscreen)}>{fullscreen?<Minimize2 size={16}/>:<Maximize2 size={16}/>}</Button>
        </div>
        <div className="schedule-controls schedule-view-controls">
          {mode==='timeline'?<>
            <label className="schedule-inline">Group by<select value={grouping} onChange={event=>change('group',[event.target.value])}>
              {groupings.map(key=><option key={key} value={key}>{groups[key]}</option>)}
            </select></label>
            {grouping!=='none'&&<>
              <Button variant="ghost" onClick={()=>controlGroups(false)}>Expand All</Button>
              <Button variant="ghost" onClick={()=>controlGroups(true)}>Collapse All</Button>
            </>}
            {!!boards&&<small>{boards.length} unique boards{grouping!=='none'?' · '+appearanceCount+' scheduled group appearances':''}</small>}
          </>:<>
            <label className="schedule-inline">Interval<select value={params.get('cadence')==='week'?'week':'month'}
              onChange={event=>change('cadence',[event.target.value])}><option value="week">Weekly</option><option value="month">Monthly</option></select></label>
            <label className="schedule-inline">Count<select value={params.get('work')==='meetings'?'meetings':'preparation'}
              onChange={event=>change('work',[event.target.value])}><option value="preparation">Preparation periods</option><option value="meetings">Review meetings</option></select></label>
            <Dropdown label="People and responsibilities">
              <div className="schedule-workload-filters">
                <PersonFilter field="person" label="Person" params={params} change={change} directory={directory}/>
                <fieldset><legend>Include responsibilities</legend>{roles.map(role=><label className="check" key={role}>
                  <input type="checkbox" checked={selectedRoles.includes(role)} onChange={event=>{
                    const next=event.target.checked?[...selectedRoles,role]:selectedRoles.filter(value=>value!==role)
                    change('role',next.length?next:['none'])
                  }}/>{roleLabels[role]}</label>)}</fieldset>
              </div>
            </Dropdown>
            <label className="schedule-inline">Reviews per month for high activity<input type="number" min="2" max="100" value={threshold}
              onChange={event=>{if(event.target.validity.valid&&event.target.value)change('threshold',[event.target.value])}}/></label>
            <small>{selectedRoles.length} responsibilities{chosenPeople.length?' · '+chosenPeople.length+' people selected':''}</small>
          </>}
          <Button variant="ghost" onClick={()=>{
            if(concernsSection.current){concernsSection.current.open=true;concernsSection.current.scrollIntoView({block:'start'})}
          }}>Potential Planning Concerns ({concerns.length})</Button>
          <small className="schedule-range-label">{shortDate(range.start)} – {shortDate(range.end)} · {iso(range.end).slice(0,4)}</small>
        </div>
        {mode==='timeline'&&showSchedule&&!hasBars&&<p className="schedule-note">No review bars in this period. Change the dates or fit all filtered reviews.</p>}
        {mode==='workload'&&<p className="schedule-note">Counts show review activity. They do not estimate labor, utilization, or confirmed meeting conflicts.</p>}
        {showSchedule?(mode==='timeline'?
          <ScheduleTimeline groups={grouped} grouped={grouping!=='none'} isCollapsed={isCollapsed} toggle={toggleGroup}
            range={range} zoom={zoom} today={today} fit={params.has('fit')} onReview={event=>selectDetails({kind:'review',event})} description={descriptions} onShift={(event,days)=>void shiftReview(event,days)}/>:
          <Workload events={events} range={range} roles={selectedRoles} people={chosenPeople} names={names}
            cadence={params.get('cadence')==='week'?'week':'month'} metric={params.get('work')==='meetings'?'meetings':'preparation'}
            threshold={threshold} onSelect={(title,events)=>selectDetails({kind:'cell',title,events})}/>)
          :data&&<Empty>No boards match the selected filters.</Empty>}
        {mode==='timeline'&&showSchedule&&<ScheduleNavigator events={events} range={range} onChange={changeViewport}/>}
        {mode==='timeline'&&showSchedule&&<ul className="schedule-legend" aria-label="Timeline legend">
          {states.map(state=><li key={state}><i style={{background:stateColors[state]}}/>{state}</li>)}
          <li>▬ Preparation</li><li>● Meeting</li><li>┄ Manual start</li><li>! Overdue</li><li>• Meeting passed, action items open</li>
        </ul>}
      </section>
      {data&&<details className="schedule-disclosure" ref={concernsSection} open>
        <summary>Potential Planning Concerns <span>{concerns.length} concentrations · {counts.overdue} overdue · {missingBoards.length} boards missing dates</span></summary>
        <p className="schedule-note">Same-day meetings are potential conflicts. The schedule contains dates without meeting times. Monthly concentrations count meetings across each calendar month touched by the displayed period. Completed reviews are excluded. Overdue and missing-date totals use all filtered reviews.</p>
        {concerns.length?<><div className="table-scroll"><table><thead><tr><th>Concern</th><th>Applies to</th><th>Date / month of</th><th>Count</th></tr></thead>
          <tbody>{concerns.slice(concernsPage*20,concernsPage*20+20).map((item,index)=><tr key={index}>
            <td>{item.kind}</td><td>{item.label}</td><td>{item.date===undefined?'—':reviewDateLabel(iso(item.date))}</td><td>{item.count}</td>
          </tr>)}</tbody></table></div><Paging page={concernsPage} size={20} total={concerns.length} onChange={setConcernsPage}/></>:<Empty>No concentrations match the selected scope.</Empty>}
      </details>}
      {data&&<details className="schedule-disclosure" open={expanded} onToggle={event=>setExpanded(event.currentTarget.open)}>
        <summary>Unscheduled Reviews <span>{unscheduled.length} reviews · {missingBoards.length} boards missing dates</span></summary>
        {unscheduled.length?<><div className="table-scroll"><table><thead><tr><th>Board</th><th>Board name</th><th>Programs</th><th>Review</th><th>Status</th><th>Responsible individuals</th></tr></thead>
          <tbody>{unscheduled.slice(unscheduledPage*25,unscheduledPage*25+25).map(event=><tr key={event.review.id}>
            <td><Link to={reviewPath(event)}>{event.board.identifier}</Link></td><td>{event.board.board_name||'—'}</td>
            <td>{event.board.programs.map(program=>program.name).join(', ')||'Unassigned'}</td>
            <td>{reviewName(event.review.kind)}</td><td><ReviewStatus state={event.review.state}/></td>
            <td>{[...new Set([...event.board.board_ri_ids,event.board.schematic_ri_id,event.board.layout_ri_id,
              ...event.review.assignments.map(item=>item.reviewer_id)].filter((id):id is number=>id!==null))].map(name).join(', ')||'Unassigned'}</td>
          </tr>)}</tbody></table></div><Paging page={unscheduledPage} size={25} total={unscheduled.length} onChange={setUnscheduledPage}/></>
          :<Empty>No unscheduled review records match the filters.</Empty>}
        {missingBoards.filter(board=>!board.reviews.length).map(board=><p key={board.id} className="schedule-note">
          <Link to={'/boards/'+board.id}>{board.identifier}</Link> · {board.board_name||'No board name'} · No review records
        </p>)}
      </details>}
    </section>
    {saving&&<Modal title="Save planning view" onClose={()=>setSaving(false)}>
      <form className="editor" onSubmit={save}>
        {error&&<Failure message={error}/>}<label>View name<input name="name" required maxLength={120}/></label>
        <div className="form-actions"><Button type="submit">Save planning view</Button></div>
      </form>
    </Modal>}
    {selection&&<Modal title={selection.kind==='review'?reviewName(selection.event.review.kind):selection.title} onClose={closeDetails}>
      {selection.kind==='review'?(()=>{
        const {board,review}=selection.event
        const values=[
          ['Board name',board.board_name||'—'],['Programs',board.programs.map(program=>program.name).join(', ')||'Unassigned'],
          ['Board type',board.board_types.join(', ')||'—'],
          ['Status',<ReviewStatus state={review.state}/>],['Review start',dates(review.effective_review_start_date)],
          ['Review meeting',dates(review.date)],['Start date mode',review.date?<StartBadge manual={!!review.review_start_date}/>: 'Unscheduled'],
          ['Board RIs',board.board_ri_ids.map(name).join(', ')||'—'],['Schematic RI',name(board.schematic_ri_id)],
          ['Layout RI',name(board.layout_ri_id)],['Assigned reviewers',review.assignments.map(item=>item.reviewer_name).join(', ')||'Unassigned'],
        ] as const
        return <div className="record-section"><dl>{values.map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
          <Button asChild variant="outline"><Link to={reviewPath(selection.event)}>Open review on {board.identifier}</Link></Button>
        </div>
      })():<>
        <ul className="board-list schedule-cell-list">{selection.events.slice(selectionPage*20,selectionPage*20+20).map(event=><li key={event.review.id}>
          <Link to={reviewPath(event)}>{event.board.identifier} · {abbreviations[reviews.indexOf(event.review.kind)]||event.review.kind}</Link>
          <span>{event.board.board_name}</span><span>{reviewName(event.review.kind)} · {dates(event.review.date)}</span><ReviewStatus state={event.review.state}/>
        </li>)}</ul>
        <Paging page={selectionPage} size={20} total={selection.events.length} onChange={setSelectionPage}/>
      </>}
    </Modal>}
  </div>
}

function Paging({page,size,total,onChange}:{page:number;size:number;total:number;onChange:(page:number)=>void}){
  if(total<=size)return null
  return <div className="pagination"><span>{page*size+1}–{Math.min((page+1)*size,total)} of {total}</span>
    <Button variant="outline" aria-label="Previous results" disabled={!page} onClick={()=>onChange(page-1)}><ChevronLeft size={15}/></Button>
    <Button variant="outline" aria-label="Next results" disabled={(page+1)*size>=total} onClick={()=>onChange(page+1)}><ChevronRight size={15}/></Button>
  </div>
}
