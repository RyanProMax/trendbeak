import type { ComponentProps } from 'react';
import CollapsiblePanel from './CollapsiblePanel';
import ValuationMap from './ValuationMap';
import './market-overview.css';

export default function ValuationPanel({ title, ...chart }: ComponentProps<typeof ValuationMap> & { title: string }) {
  return <CollapsiblePanel panelKey="valuations" title={title} className="index-valuations">
    <ValuationMap {...chart} />
  </CollapsiblePanel>;
}
