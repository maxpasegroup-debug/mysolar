'use client';

import {useEffect, useMemo, useRef, useState} from 'react';
import {motion, useReducedMotion} from 'framer-motion';
import {Button, Card, Link} from '@heroui/react';
import {ArrowUpRight, Minus, TrendingDown, TrendingUp} from 'lucide-react';

const number = new Intl.NumberFormat('en-IN');
const rupees = new Intl.NumberFormat('en-IN', {style:'currency',currency:'INR',maximumFractionDigits:0});
const compact = new Intl.NumberFormat('en-IN', {style:'currency',currency:'INR',notation:'compact',maximumFractionDigits:2});
const day = new Intl.DateTimeFormat('en-IN', {day:'numeric',month:'short',timeZone:'UTC'});
const dateLabel = date => day.format(new Date(date));

const plots = {
  sales: {type:'area', unit:'leads', fields:{leads:'Leads',quotations:'Quotations'}},
  work: {type:'bar', unit:'jobs', sum:true, stacked:true, fields:{installations:'Installations',service:'Service'}},
  stock: {type:'donut', unit:'units dispatched', sum:true, fields:{panels:'Panels',inverters:'Inverters',batteries:'Batteries'}},
  team: {type:'bar', unit:'work reports', sum:true, horizontal:true, fields:{field:'Field',sales:'Sales',support:'Support'}},
  booster: {type:'line', unit:'online leads', fields:{online:'Online leads',followups:'Follow-ups'}},
  money: {type:'bar', unit:'invoiced', currency:true, fields:{invoices:'Invoices',bills:'Supplier bills'}},
  customers: {type:'donut', unit:'new customers', fields:{new:'New',active:'Active',returning:'Returning'}},
  quotations: {type:'area', unit:'quoted', currency:true, fields:{quoted:'Quoted',accepted:'Accepted'}},
  orders: {type:'bar', unit:'order value', currency:true, stacked:true, sum:true, fields:{delivered:'Delivered',pending:'Pending'}},
  procurement: {type:'bar', unit:'purchased', currency:true, horizontal:true, sum:true,
    fields:{ordered:'Ordered',transit:'In transit',received:'Received'}},
  service: {type:'donut', unit:'resolved', share:true, fields:{resolved:'Resolved',scheduled:'Scheduled',open:'Open'}},
  payables: {type:'line', unit:'unpaid', currency:true, cumulative:true, fields:{unpaid:'Unpaid',paid:'Paid'}}
};

export function plotShape(id) {
  return plots[id].horizontal ? 'horizontal' : plots[id].type;
}

function totals(rows, keys) {
  return keys.map(key => rows.reduce((sum,row) => sum + row[key], 0));
}

// Limit the number of bars in small cards. Keep partial intervals and show
// their exact dates on hover. Each daily record contributes exactly once.
function plotData(config, rows, period) {
  const keys = Object.keys(config.fields);
  const labels = Object.values(config.fields);
  const current = rows.slice(-period);
  const sums = totals(current,keys);
  const metric = values => config.sum ? values.reduce((a,b)=>a+b,0) : values[0];
  const value = metric(sums);
  const previous = period * 2 <= rows.length ? metric(totals(rows.slice(-2*period,-period),keys)) : 0;
  const change = previous ? Math.round(1000 * (value-previous)/previous)/10 : null;
  if (config.horizontal || config.type==='donut') return {labels,sums,value,change};
  const step = Math.ceil(period / (config.type==='bar' ? 12 : 32));
  const buckets = [];
  for (let start=0; start<current.length; start+=step) {
    const batch = current.slice(start,start+step);
    const first = dateLabel(config.cumulative ? current[0].date : batch[0].date);
    const last = dateLabel(batch.at(-1).date);
    const values = totals(batch,keys);
    if (config.cumulative && buckets.length) {
      const previous = buckets.at(-1).values;
      values.forEach((value,i)=>{values[i]=value+previous[i];});
    }
    buckets.push({label:first===last ? first : first+' – '+last,values});
  }
  return {labels, sums, value, change, buckets};
}

function options(host, {type,stacked,horizontal,currency,unit}, {labels,sums,buckets}, reduced, focus) {
  const style = getComputedStyle(host);
  const token = key => style.getPropertyValue('--dashboard-'+key).trim();
  const colors = ['action','accent','muted'].map(token);
  const format = value => (currency ? rupees : number).format(value);
  const base = {
    chart: {
      type, height:'100%', width:'100%', parentHeightOffset:0, stacked:!!stacked,
      fontFamily:style.fontFamily, foreColor:token('muted'),
      toolbar:{show:false}, zoom:{enabled:false}, selection:{enabled:false},
      animations:{enabled:false},
      accessibility:{enabled:false}
    },
    colors, legend:{show:false}, dataLabels:{enabled:false},
    tooltip:{style:{fontSize:'12px'}, y:{formatter:format}}
  };
  if (type==='donut') return {
    ...base, labels, series:sums.slice(), stroke:{width:3,colors:[token('paper')]},
    plotOptions:{pie:{donut:{size:'73%'},expandOnClick:!reduced}},
    grid:{padding:{top:-6,bottom:-6,left:-6,right:-6}}
  };
  const bar = type==='bar';
  const shown = labels.map((_,i)=>i).filter(i=>focus===null || focus===i);
  const peak = horizontal ? Math.max(...sums) : Math.max(...buckets.map(({values})=>
    stacked ? shown.reduce((sum,i)=>sum+values[i],0) : Math.max(...shown.map(i=>values[i]))));
  return {
    ...base,
    colors:shown.map(i=>colors[i]),
    series:horizontal ? [{name:unit,data:sums.slice()}] :
      shown.map(i=>({name:labels[i],data:buckets.map(batch=>batch.values[i])})),
    stroke:bar ? {width:0} : {curve:'smooth',width:2.5,dashArray:shown.map(i=>type==='line' && i===1 ? 5 : 0)},
    fill:type==='area' ? {type:'gradient',gradient:{shadeIntensity:0,opacityFrom:.38,opacityTo:.04,stops:[0,100]}} : {opacity:1},
    plotOptions:{bar:{horizontal:!!horizontal,distributed:!!horizontal,columnWidth:stacked?'54%':'74%',barHeight:'46%',
      dataLabels:{position:'top'},
      borderRadius:4,borderRadiusApplication:'end',borderRadiusWhenStacked:'last'}},
    grid:{show:!horizontal,borderColor:token('line'),strokeDashArray:3,
      padding:{left:horizontal?6:1,right:horizontal?(currency?72:38):3,top:-18,bottom:horizontal?-6:19}},
    xaxis:{categories:horizontal ? labels : buckets.map(b=>b.label),axisTicks:{show:false},
      labels:{show:false},axisBorder:{show:false},tooltip:{enabled:false}},
    yaxis:{min:0,max:Math.ceil(peak*1.09),tickAmount:3,labels:{show:!!horizontal,style:{fontSize:'12px',fontWeight:500}}},
    dataLabels:{enabled:!!horizontal,formatter:currency ? compact.format : format,textAnchor:'start',offsetX:11,
      style:{fontSize:'12px',fontWeight:600,colors:[token('ink')]},background:{enabled:false}},
    tooltip:{...base.tooltip,shared:!horizontal,intersect:false}
  };
}

function Plot({id, config, data, reduced, focus, onDraw}) {
  const ref = useRef(null);
  const [status,setStatus] = useState('loading');
  useEffect(()=>{
    const host = ref.current;
    let chart, disposed = false;
    setStatus('loading');
    async function draw() {
      const {default:ApexCharts} = await import('apexcharts');
      if (disposed) return;
      chart = new ApexCharts(host,options(host,config,data,reduced,focus));
      await chart.render();
    }
    function finish(result) {
      if (disposed) return;
      setStatus(result);
      // A failed plot has a text alternative and must not block the other cards.
      onDraw(id);
    }
    draw().then(()=>finish('ready'),()=>finish('failed'));
    return ()=>{ disposed=true; chart?.destroy(); };
  },[config,data,reduced,focus,id,onDraw]);
  return <>
    <div ref={ref} aria-hidden="true" hidden={status==='failed'} className="overview-plot"/>
    {status==='failed' && <span role="status" className="overview-chart-error">Chart unavailable. {data.labels.map((label,i)=>
      label+' '+(config.currency ? rupees : number).format(data.sums[i])).join(' · ')}</span>}
  </>;
}

function Delta({change,period}) {
  if (change===null) return null;
  const Icon = change>0 ? TrendingUp : change<0 ? TrendingDown : Minus;
  const comparison = (change>0?'Up ':change<0?'Down ':'') + Math.abs(change) + '% vs previous ' + period + ' days';
  return <span className="overview-change inline-flex items-center gap-1 rounded-full" data-up={change>0} title={comparison}>
    <Icon size={14} aria-hidden="true"/><span aria-hidden="true">{Math.abs(change)}%</span>
    <span className="sr-only">{comparison}</span>
  </span>;
}

export function AreaChart({area, rows, period, pressEvents, onDraw, detail=false}) {
  const {id, title, Icon, path, description} = area;
  const config = plots[id];
  const reduced = useReducedMotion();
  const [focus, setFocus] = useState(null);
  const data = useMemo(()=>plotData(config,rows,period),[config,rows,period]);
  const format = value => (config.currency ? rupees : number).format(value);
  const heading = <>
    <span className="overview-icon"><Icon size={19} strokeWidth={1.9} aria-hidden="true"/></span>
    <strong>{title}</strong>
  </>;
  const donut = config.type==='donut';
  const start = dateLabel(rows.at(-period).date), end = dateLabel(rows.at(-1).date);
  return <motion.div className="min-w-0" initial={false}
    whileHover={reduced?undefined:{y:-3,transition:{duration:.2}}}>
    <Card shadow="none" className="overview-chart" data-area={id} as="article">
      {detail ? <h2 className="overview-chart-title">{heading}</h2> :
        <Link {...pressEvents} className="overview-area overview-chart-title" color="foreground"
          href={'#'+path} aria-label={title+' · '+description}>
          {heading}<ArrowUpRight size={18} aria-hidden="true" className="overview-arrow"/>
        </Link>}
      <div className="overview-stat flex items-center gap-2">
        <strong title={format(data.value)}>{(config.currency ? compact : number).format(data.value)}</strong>
        <span>{config.unit}</span>
        <Delta change={data.change} period={period}/>
      </div>
      <div className={donut?'overview-distribution':config.horizontal?'overview-horizontal':'overview-trend'}>
        <Plot id={id} config={config} data={data} reduced={reduced} focus={focus} onDraw={onDraw}/>
        {config.share && <span className="overview-share">
          {Math.round(100*data.value/(data.sums.reduce((a,b)=>a+b,0)||1))}%<span className="sr-only"> resolved</span>
        </span>}
        {!config.horizontal && !donut && <div className="overview-dates" aria-hidden="true">
          <span>{start}</span><span>{dateLabel(rows.at(-Math.ceil(period/2)).date)}</span><span>{end}</span>
        </div>}
        <ul className={config.horizontal?'sr-only':'overview-legend'}>
          {data.labels.map((label,i)=><li key={label}>
            {donut || config.horizontal ? <>
              <span aria-hidden="true"/>{label}<b>{format(data.sums[i])}</b>
            </> : <Button size="sm" type="button" variant="light" radius="full" className="overview-series"
              title={focus===i?'Show both series':'Show only '+label} aria-pressed={focus===i}
              onPress={()=>setFocus(focus===i ? null : i)}>
              <span aria-hidden="true"/>{label}<b className="sr-only">{format(data.sums[i])}</b>
            </Button>}
          </li>)}
          {config.cumulative && <li className="overview-running">Running totals</li>}
        </ul>
      </div>
    </Card>
  </motion.div>;
}
