import { useAnimatedNumber } from '../../hooks/useAnimatedNumber';

const SIZE = 200;
const CENTER = 100;
const STROKE = 18;
/** A slightly narrow ellipse: the arc is pressed in from both sides, but the
 *  line keeps one width all the way round. */
const RADIUS_X = 67;
const RADIUS_Y = 76;
/** A half circle: it starts at the left, rises over the top, ends at the right. */
const CY = 90;
const HEIGHT = CY + STROKE / 2 + 2;
const START = 180;
const SWEEP = 180;

/** One flat moss, one flat track — no second shade anywhere on the dial. */
const RING = '#14cfae';
const TRACK = 'rgba(9,61,45,0.07)';

const polar = (angle: number) => {
  const rad = (angle * Math.PI) / 180;
  return { x: CENTER + RADIUS_X * Math.cos(rad), y: CY + RADIUS_Y * Math.sin(rad) };
};

const from = polar(START);
const to = polar(START + SWEEP);
const LARGE_ARC = SWEEP > 180 ? 1 : 0;
/** One path for both the track and the settled share, normalised to 100 units. */
const ARC = `M ${from.x.toFixed(2)} ${from.y.toFixed(2)} A ${RADIUS_X} ${RADIUS_Y} 0 ${LARGE_ARC} 1 ${to.x.toFixed(2)} ${to.y.toFixed(2)}`;

/**
 * The home gauge: a half circle that reads left to right, with the settled
 * share in moss and the unpaid share in a quiet track. The middle carries the
 * numbers themselves — paid and unpaid — straight under the arc.
 */
export function DonutChart({
  paidPercent,
  total,
}: {
  paidPercent: number;
  total: number;
}) {
  const animated = useAnimatedNumber(total === 0 ? 0 : paidPercent);
  const shownPaid = Math.round(animated);
  const shownUnpaid = total === 0 ? 0 : 100 - shownPaid;

  return (
    <div
      className="relative mx-auto mt-1 w-[min(86vw,296px)] md:mt-1.5 md:w-[348px]"
      role="img"
      aria-label={
        total === 0 ? 'No students yet' : `${shownPaid}% paid, ${shownUnpaid}% unpaid`
      }
    >
      <svg viewBox={`0 0 ${SIZE} ${HEIGHT}`} className="block w-full">
        <path
          d={ARC}
          fill="none"
          stroke={TRACK}
          strokeWidth={STROKE}
          strokeLinecap="round"
          pathLength={100}
        />
        {/* The numbers already move the arc every frame, so there is no CSS
            transition here and no drop-shadow: both would repaint the ring a
            second time and make the count-up stutter on a phone. */}
        {animated > 0.5 ? (
          <path
            d={ARC}
            fill="none"
            stroke={RING}
            strokeWidth={STROKE}
            strokeLinecap="round"
            pathLength={100}
            strokeDasharray={`${animated} 100`}
          />
        ) : null}
      </svg>

      <div className="pointer-events-none absolute inset-x-0 bottom-[1%] top-[24%] flex flex-col items-center justify-center">
        {total === 0 ? (
          <span className="text-[12.5px] font-medium text-muted">No students yet</span>
        ) : (
          <>
            <span className="num text-[34px] font-bold leading-none tracking-[-0.03em] text-ink md:text-[38px]">
              {shownPaid}%
            </span>
            <span className="mt-1.5 flex items-baseline gap-1.5">
              <span className="num text-[17px] font-semibold leading-none text-muted md:text-[18px]">
                {shownUnpaid}%
              </span>
              <span className="text-[10px] font-bold uppercase tracking-[0.13em] text-muted/80">
                unpaid
              </span>
            </span>
          </>
        )}
      </div>
    </div>
  );
}
