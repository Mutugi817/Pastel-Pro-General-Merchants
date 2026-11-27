import { useEffect, useRef } from 'react';
import Chart from 'chart.js/auto';

/** Owns a Chart.js instance and disposes it before replacing the canvas chart. */
export default function ChartCanvas({ type, data, options = {}, className = '' }) {
  const canvasRef = useRef(null);
  const chartRef = useRef(null);

  useEffect(() => {
    if (!canvasRef.current) return undefined;
    chartRef.current?.destroy();
    chartRef.current = new Chart(canvasRef.current, { type, data, options });
    return () => {
      chartRef.current?.destroy();
      chartRef.current = null;
    };
  }, [type, data, options]);

  return <canvas ref={canvasRef} className={className} role="img" aria-label={`${type} analytics chart`} />;
}
