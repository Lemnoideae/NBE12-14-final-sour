import type { GaugeState } from '../hooks/useClickRateGauge';

interface ClickRateGaugeProps {
  gauge: GaugeState;
}

/** Vertical RPG CPS meter pinned inside the right edge of the campus stage. */
export function ClickRateGauge({ gauge }: ClickRateGaugeProps) {
  return (
    <div data-testid="campus-cps-gauge" className="game-cps-gauge-slot" aria-hidden="true">
      <div data-testid="campus-cps-body" className="game-cps-gauge">
        <div data-testid="campus-cps-value" className="game-cps-gauge-value font-press-start">
          {gauge.label}
        </div>
        <div className="game-cps-gauge-track">
          <div
            data-testid="campus-cps-fill"
            className="game-cps-gauge-fill"
            style={{
              height: `${(gauge.fillRatio * 100).toFixed(1)}%`,
              backgroundColor: gauge.color,
            }}
          />
        </div>
      </div>
    </div>
  );
}
