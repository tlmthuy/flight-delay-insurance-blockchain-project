import type { Flight } from "../types";
import { formatAirportTime } from "../lib/format";
import { purchaseBlockReason } from "../lib/policyV1";

interface Props {
  flights: Flight[];
  selectedId: string | null;
  now: number;
  onSelect(flightKey: string): void;
}

function statusLabel(flight: Flight, now: number): { text: string; tone: "ok" | "muted" | "warn" } {
  const block = purchaseBlockReason(now, flight, null);
  if (block === "flight-finalized") {
    const kind = flight.finalResult?.kind;
    return { text: kind === "Cancelled" ? "Đã hủy" : "Đã có kết quả", tone: "warn" };
  }
  if (block === "deadline-passed") return { text: "Hết hạn mua", tone: "muted" };
  return { text: "Đang mở bán", tone: "ok" };
}

export function FlightList({ flights, selectedId, now, onSelect }: Props) {
  return (
    <section className="panel departures" aria-labelledby="departures-heading">
      <div className="departures-heading">
        <h2 id="departures-heading">Chọn chuyến bay</h2>
        <span className="muted small">{flights.length} chuyến</span>
        <a className="jump-to-quote" href="#quote-heading">Xem báo giá</a>
      </div>
      <ul className="flight-list">
        {flights.map((flight) => {
          const status = statusLabel(flight, now);
          return (
            <li key={flight.flightKey}>
              <button
                className={`flight-card ${flight.flightKey === selectedId ? "selected" : ""}`}
                onClick={() => onSelect(flight.flightKey)}
                aria-pressed={flight.flightKey === selectedId}
              >
                <div className="flight-card-top">
                  <strong className="flight-number">
                    {flight.carrier} {flight.flightNumber}
                  </strong>
                  <span className={`chip chip-${status.tone}`}>{status.text}</span>
                </div>
                <div className="route" aria-label={`${flight.origin} đến ${flight.destination}`}>
                  <span>{flight.origin}</span><span className="route-arrow" aria-hidden="true">→</span><span>{flight.destination}</span>
                </div>
                <div className="flight-departure">
                  {formatAirportTime(flight.scheduledDepartureUtc, flight.originTimeZone)}
                </div>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
