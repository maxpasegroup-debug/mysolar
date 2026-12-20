'use client';

import {useEffect, useRef, useState} from 'react';
import {PlotSkeleton} from './dashboard-skeleton.jsx';

const axisCurrency = new Intl.NumberFormat('en-IN', {
  style: 'currency', currency: 'INR', notation: 'compact', maximumFractionDigits: 2
});

function plotLayout(host, style, allZero) {
  const horizontal = style.getPropertyValue('--sales-bar-direction').trim() === 'horizontal';
  const fontSize = Math.round(parseFloat(style.fontSize)) + 'px';
  return {
    chart: {width: host.clientWidth, height: host.clientHeight},
    plotOptions: {bar: {horizontal, distributed: true, barHeight: '46%', columnWidth: '40%',
      borderRadius: 4, borderRadiusApplication: 'end'}},
    grid: {xaxis: {lines: {show: horizontal}}, yaxis: {lines: {show: !horizontal}},
      padding: horizontal ? {top: 0, right: 12, bottom: 0, left: 8} : {top: -9, right: 4, bottom: -6, left: 0}},
    xaxis: {type: 'category', labels: {show: horizontal, style: {fontSize}, formatter: horizontal ? value => axisCurrency.format(value) : undefined},
      axisBorder: {show: false}, axisTicks: {show: false}, tooltip: {enabled: false}},
    yaxis: {min: 0, max: allZero ? 1 : undefined, tickAmount: 2,
      labels: {show: !horizontal, style: {fontSize}, formatter: value => axisCurrency.format(value)}},
    tooltip: {style: {fontSize}}
  };
}

export function OwnerSalesChart({source, children}) {
  const plot = useRef(null);
  const [loading,setLoading] = useState(true);
  const title = source.getAttribute('aria-label');

  useEffect(() => {
    const host = plot.current;
    host.hidden = false;
    setLoading(true);
    let disposed = false;
    let chart, observer, frame;
    async function draw() {
      const {default: ApexCharts} = await import('apexcharts/bar');
      if (disposed) return;
      const points = Array.from(source.querySelectorAll('[data-paise]'), period => ({
        x: period.querySelector('dt').textContent,
        y: Number(period.dataset.paise) / 100,
        exact: period.querySelector('dd').textContent
      }));
      const style = getComputedStyle(host);
      const token = name => style.getPropertyValue('--dashboard-' + name).trim();
      const allZero = points.every(point => point.y === 0);
      const layout = plotLayout(host, style, allZero);
      chart = new ApexCharts(host, {
        ...layout,
        chart: {
          ...layout.chart, type: 'bar', parentHeightOffset: 0, redrawOnParentResize: false, redrawOnWindowResize: false,
          fontFamily: style.fontFamily, foreColor: token('muted'),
          toolbar: {show: false}, zoom: {enabled: false},
          animations: {enabled: false},
          accessibility: {enabled: false}
        },
        series: [{name: title, data: points}],
        colors: [token('ink'), token('accent')],
        fill: {opacity: 1}, stroke: {width: 0}, legend: {show: false}, dataLabels: {enabled: false},
        grid: {...layout.grid, borderColor: token('line'), strokeDashArray: 3},
        tooltip: {...layout.tooltip, shared: false, intersect: false,
          y: {formatter: (_value, {dataPointIndex}) => points[dataPointIndex]?.exact}}
      });
      await chart.render();
      if (disposed) return;
      setLoading(false);
      // The rail and the viewport can resize independently. Measure the plot's
      // own box so the SVG, bar direction and axis type size change together.
      let lastWidth = layout.chart.width, lastHeight = layout.chart.height, lastSize = layout.tooltip.style.fontSize;
      let wasHorizontal = layout.plotOptions.bar.horizontal;
      function fit() {
        const next = plotLayout(host, getComputedStyle(host), allZero);
        const {width, height} = next.chart;
        const horizontal = next.plotOptions.bar.horizontal;
        if (!width || !height || (width === lastWidth && height === lastHeight &&
          horizontal === wasHorizontal && next.tooltip.style.fontSize === lastSize)) return;
        lastWidth = width;
        lastHeight = height;
        lastSize = next.tooltip.style.fontSize;
        wasHorizontal = horizontal;
        chart.updateOptions(next, true, false, false);
      }
      observer = new ResizeObserver(() => {
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(fit);
      });
      observer.observe(host);
    }
    // The text totals remain visible if the chart chunk cannot be loaded.
    draw().catch(() => { if (!disposed) {host.hidden = true;setLoading(false);} });
    return () => {
      disposed = true;
      observer?.disconnect();
      cancelAnimationFrame(frame);
      chart?.destroy();
    };
  }, [source, title]);

  return <figure className="boss-sales-figure" aria-label={title}>
    {children}
    <div className="boss-sales-plot" aria-hidden="true"><div ref={plot} data-loading={loading}/>{loading && <PlotSkeleton/>}</div>
  </figure>;
}
