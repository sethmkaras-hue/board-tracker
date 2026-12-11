export const types = ['External IO','Power','Digital','RF','Antenna','Backplane','Other']
export const levels = ['Low','Medium','High','Very High']
export const tools = ['Altium','PADS','Other']
export const checks = ['Not Started','In Progress','Complete']
export const states = ['Not Started','Scheduled','In-Review','Working Action Items','Complete']
export const reviews = ['Functional Overview Review','Detailed Design Review','Schematic Review','Artwork Review','Board Verification (Unit Test)']
export const reviewName=(kind:string)=>kind.replaceAll(reviews[4],'Board Bring-Up Plan')
export const labels:Record<string,string> = {
  identifier:'Board identifier', board_name:'Board Name', board_types:'Board Type', active:'Active', schematic_ri_id:'Schematic RI', layout_ri_id:'Layout RI', board_ri_ids:'Board RIs',
  program_ids:'Programs', board_type:'Board type', complexity:'Complexity', reuse_level:'Reuse level', maturity:'Maturity level',
  schematic_tool:'Schematic tool', layout_tool:'Layout tool', components_status:'Components checking', aras_board_url:'ARAS Board Top Level', unit_test_procedure_url:'Board Unit Test Procedure', export_classification_complete:'Export Classification Complete',
  aras_export_url:'Legacy ARAS export classification', overview_url:'Functional overview', notes:'Notes', manager_ids:'Program managers',
  deputy_ids:'Deputy program managers', epm_id:'EPM', name:'Name', quantity:'Quantity per system', url:'Parent system ARAS URL',
  state:'State', date:'Review date', deleted_at:'Deleted', created_at:'Created', updated_at:'Last modified',
}

export const stateColors:Record<string,string>={
  'Not Started':'#acb6c9', Scheduled:'#e5a049', 'In-Review':'#8272ef',
  'Working Action Items':'#4eabe0', Complete:'#22a77a',
}

export const boardTypeGuidance:Record<string,{label:string;description:string}>={
  'External IO': {label:'External I/O (ExtIO)',description:'Primarily provides external system interfaces, signal routing, connectivity, or interface conversion.'},
  Power: {label:'Power (Pwr)',description:'Primarily generates, converts, distributes, controls, or manages electrical power.'},
  Digital: {label:'Digital (Dig)',description:'Primarily performs digital processing, computation, digital control, FPGA processing, or data movement.'},
  RF: {label:'RF',description:'Primarily generates, receives, conditions, converts, or processes radio-frequency signals.'},
  Antenna: {label:'Antenna (Ant)',description:'Primarily provides electromagnetic radiation, reception, or antenna-related functionality.'},
  Backplane: {label:'Backplane',description:'Primarily interconnects circuit cards and distributes signals, communications, or power within an assembly.'},
  Other: {label:'Other',description:'Primary functionality does not fit the established board classifications.'},
}

export const classificationExamples=[
  'An RF receiver board containing voltage regulators is RF.',
  'An FPGA processing board with Ethernet interfaces and voltage regulators is Digital when its primary function is digital processing.',
  'A dedicated DC/DC converter card is Power.',
  'A board intentionally designed for both substantial RF and digital signal processing may be both RF and Digital.',
  'A backplane distributing power and digital signals is Backplane when its primary function is circuit card interconnection.',
  'A dedicated external interface conversion board is External I/O.',
]
