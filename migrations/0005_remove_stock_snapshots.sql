DELETE FROM market_snapshot
WHERE (key GLOB 'CN/*' OR key GLOB 'US/*')
  AND json_extract(payload, '$.view.instrument.kind') = 'stock';
