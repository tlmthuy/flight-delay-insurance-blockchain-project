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
    <section className="panel">
      <h2>Chọn chuyến bay</h2>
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
                  <strong>
                    {flight.carrier} {flight.flightNumber}
                  </strong>
                  <span className={`chip chip-${status.tone}`}>{status.text}</span>
                </div>
                <div className="route">
                  {flight.origin} → {flight.destination}
                </div>
                <div className="muted small">
                  Khởi hành {formatAirportTime(flight.scheduledDepartureUtc, flight.originTimeZone)}
                </div>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
