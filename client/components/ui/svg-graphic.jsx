import { createElement } from 'react';

const elements = new Set([
  'svg', 'defs', 'g', 'path', 'circle', 'ellipse', 'rect', 'line', 'polyline', 'polygon', 'title', 'desc',
  'text', 'tspan', 'clipPath', 'mask', 'pattern', 'linearGradient', 'radialGradient', 'stop', 'use', 'image'
]);
const properties = new Set([
  'id', 'width', 'height', 'x', 'y', 'x1', 'x2', 'y1', 'y2', 'cx', 'cy', 'r', 'rx', 'ry', 'fx', 'fy',
  'd', 'points', 'viewBox', 'preserveAspectRatio', 'transform', 'opacity', 'fill', 'stroke', 'offset',
  'focusable', 'role', 'aria-label', 'aria-hidden', 'aria-labelledby', 'aria-describedby',
  'gradientUnits', 'gradientTransform', 'patternUnits', 'patternContentUnits', 'patternTransform', 'maskUnits'
]);
const aliases = {
  class:'className', 'stroke-width':'strokeWidth', 'stroke-linecap':'strokeLinecap', 'stroke-linejoin':'strokeLinejoin',
  'stroke-dasharray':'strokeDasharray', 'stroke-dashoffset':'strokeDashoffset', 'stroke-opacity':'strokeOpacity',
  'fill-rule':'fillRule', 'clip-rule':'clipRule', 'fill-opacity':'fillOpacity', 'stop-opacity':'stopOpacity',
  'stop-color':'stopColor', 'clip-path':'clipPath', 'text-anchor':'textAnchor', mask:'mask'
};
const localFragment = /^#[A-Za-z_][\w:.-]*$/;
const localReference = /^url\(#[A-Za-z_][\w:.-]*\)$/;
const paint = /^(?:[a-z]+|#[\da-f]{3,8}|rgba?\([\d.% ,/]+\)|var\(--[\w-]+\))$/i;

function renderNode(node, key) {
  const tag = node.localName;
  if (node.namespaceURI !== 'http://www.w3.org/2000/svg' || !elements.has(tag)) return null;
  const props = { key };
  for (const { name, value } of node.attributes) {
    if (name === 'href' || name === 'xlink:href') {
      if (tag === 'use' && localFragment.test(value) ||
        tag === 'image' && value === '/assets/dashboard-category-illustrations.webp') props.href = value;
      continue;
    }
    if (!properties.has(name) && !Object.hasOwn(aliases, name)) continue;
    if ((name === 'clip-path' || name === 'mask') && !localReference.test(value)) continue;
    if (['fill','stroke','stop-color'].includes(name) && !paint.test(value) && !localReference.test(value)) continue;
    props[aliases[name] || name] = value;
  }
  const children = Array.from(node.childNodes, (child, index) => child.nodeType === Node.TEXT_NODE
    ? child.textContent : child.nodeType === Node.ELEMENT_NODE ? renderNode(child, index) : null);
  return createElement(tag, props, ...children);
}

export function SvgGraphic({ node }) {
  return renderNode(node, node.id || 'icon');
}
