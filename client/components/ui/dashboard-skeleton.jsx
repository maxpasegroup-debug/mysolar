'use client';

import {Card, Skeleton} from '@heroui/react';

function Block({shape}) {
  return <Skeleton disableAnimation className={'dash-placeholder dash-'+shape}/>;
}

function Panel({children, className=''}) {
  return <Card shadow="none" aria-hidden="true" className={'dash-loader-panel '+className}>{children}</Card>;
}

function Heading() {
  return <div className="dash-loader-heading">
    <Block shape="symbol"/><Block shape="title"/><Block shape="pill"/>
  </div>;
}

function Records({count=5}) {
  return <Panel className="dash-loader-records">
    <Heading/>
    {Array.from({length:count},(_,i)=><div className="dash-loader-row" key={i}>
      <div><Block shape="title"/><Block shape="caption"/></div>
      <Block shape="caption"/><Block shape="pill"/>
    </div>)}
  </Panel>;
}

// Also covers the interval between the JSON response and the chart library loading.
export function PlotSkeleton({shape='bar'}) {
  return <div className={'dash-plot-loader dash-plot-'+shape} aria-hidden="true">
    {shape==='bar' ? [35,53,44,67,59,81,70,92,76,88].map((height,i)=>
      <Skeleton disableAnimation key={i} className="dash-placeholder" style={{height:height+'%'}}/>) :
      shape==='horizontal' ? <><Block shape="title"/><Block shape="caption"/><Block shape="title"/></> :
      <Block shape={shape==='donut'?'ring':'curve'}/>}
  </div>;
}

function Chart({shape}) {
  const distribution=shape==='donut';
  return <Panel className="dash-loader-chart">
    <Heading/>
    <div className="dash-loader-value"><Block shape="value"/><Block shape="caption"/></div>
    {distribution ? <div className="dash-loader-split">
      <PlotSkeleton shape={shape}/>
      <div><Block shape="title"/><Block shape="caption"/><Block shape="title"/></div>
    </div> : <>
      <PlotSkeleton shape={shape}/>
      {shape!=='horizontal' && <div className="dash-loader-key"><Block shape="caption"/><Block shape="caption"/></div>}
    </>}
  </Panel>;
}

function Overview({shapes,menu}) {
  return <>
    <div className="overview-filters dash-loader-range" aria-hidden="true">
      <Block shape="pill"/><Block shape="control"/>
    </div>
    <div className={menu?'overview-details':'overview-areas overview-charts'}>
      {shapes.map((shape,index)=><Chart key={index} shape={shape}/>)}
      {menu && <Panel className="dash-loader-chart">
        <Heading/><Block shape="value"/><Block shape="segment"/>
        <div className="dash-loader-actions">{Array.from({length:4},(_,i)=><Block shape="control" key={i}/>)}</div>
      </Panel>}
    </div>
    {menu && <Records/>}
  </>;
}

export function DashboardSkeleton({kind='dashboard', label='Loading dashboard', shapes}) {
  const customer=kind==='customer-dashboard';
  return <div className="dashboard-skeleton" data-skeleton-kind={kind} role="status">
    <span className="sr-only">{label}</span>
    {shapes ? <Overview shapes={shapes} menu={kind==='business-menu'}/> :
      kind==='dashboard-list' ? <Records count={7}/> : <>
        {!customer && <Panel><Heading/></Panel>}
        {kind==='platform-dashboard' ? <Records count={7}/> : <>
          <div className={customer?'cd-metrics dash-loader-metrics':'dash-loader-metrics'}>
            {Array.from({length:customer?6:4},(_,i)=><Panel key={i}>
              <Block shape="title"/><Block shape="value"/>
            </Panel>)}
          </div>
          {customer && <Panel>
            <Heading/>
            <div className="dash-loader-products">{Array.from({length:6},(_,i)=><Block key={i} shape="product"/>)}</div>
          </Panel>}
          <div className="dash-loader-pair">
            {customer ? <Records count={3}/> : <Chart shape="bar"/>}
            <Records count={3}/>
          </div>
        </>}
      </>}
  </div>;
}
